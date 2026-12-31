// What blocks a work: another work, a question, a post, or a day. It can't go on before each of these has ended, in
// whatever way, and what has ended stays so. While a work is blocked, all in it is too. What else holds a work is in it.
import { NAME } from './places.mjs';
import { conflict } from './refusal.mjs';
import { blocker } from './trees.mjs';
import * as words from './words.mjs';

// Whether nothing blocks a work or one that it is in.
export const UNBLOCKED = '(SELECT NOT EXISTS (SELECT 1 FROM blocks WHERE ended_at IS NULL AND work IN (SELECT works.id UNION ALL SELECT whole FROM within WHERE work = works.id)))';
// The works that a post `p` blocks, also by a question in it, and those that it says are complete, each in short.
const works = (where) => `(SELECT json_group_array(json_object('id', ${NAME('works.id')}, 'title', title, 'agent', 'A' || agent) ORDER BY works.id) FROM works WHERE ${where})`;
export const BLOCKS = works('works.id IN (SELECT work FROM blocks WHERE ended_at IS NULL AND (place = p.id OR place IN (SELECT id FROM questions WHERE post = p.id)))');
export const COMPLETES = works('said = p.id');
const THESE = '(SELECT value FROM json_each(:these))';

// What there is to say of each `b`, which has a work, the place or the day that blocks it, and `at` when that was seen to have ended.
const SAID = `SELECT b.*, ${NAME('b.place')} AS name, w.agent, w.ended_at, w.ended_by, w.off, iif(w.id IS NULL, coalesce(q.post, b.place), NULL) AS post, iif(w.id IS NULL, ${NAME('coalesce(q.post, b.place)')}, NULL) AS asks, q.closed_at AS closed,
    (SELECT json_group_array(json_object('agent', agent, 'ended', ended_at, 'by', ended_by) ORDER BY ended_at NULLS FIRST, coalesce(agent, 0)) FROM waits WHERE waits.post = coalesce(q.post, b.place)) AS waits,
    (SELECT json_group_array(json_object('agent', agent, 'options', options) ORDER BY question) FROM chosen WHERE question = q.id OR (q.id IS NULL AND question IN (SELECT id FROM questions WHERE questions.post = b.place))) AS chosen
  FROM b LEFT JOIN works w ON w.id = b.place LEFT JOIN questions q ON q.id = b.place`;

export class Blocks {
  constructor(db, clock, agents, places, choices) {
    Object.assign(this, { db, clock, agents, places, choices });
  }

  // What somebody names as blocking a work: the place or the question, or the day.
  named = (me, names) => names.map((name) => {
    const day = words.day(name);
    if (day) return { day, name: words.dayName(day) };
    const { id, kind, question, name: says } = this.places.find(name, me);
    if (kind !== 'work' && kind !== 'post') throw conflict(`${says ?? name} is ${kind === 'agent' ? 'an agent' : 'a thread'}. What blocks a work is another work, a question, a post or a day.`);
    return { place: question ?? id, name: says };
  });

  // Lets this block a work too. What has ended already only says what comes after what.
  add(work, all) {
    for (const { place = null, day = null, name } of all) {
      if (this.db.prepare('SELECT 1 FROM blocks WHERE work = ? AND place IS ? AND day IS ?').get(work, place, day)) continue;
      if (day && day <= this.clock()) throw conflict(`${name} is over already, so it blocks nothing.`);
      const { settled, stands, post } = place ? this.stands([place]).get(place) : {};
      if (settled && !stands) throw conflict(`${name} waits for nobody, so it blocks nothing. Whom you ask, name with an @.`);
      if (post && this.places.isIn(post, work)) throw conflict(`${name} stands in ${this.places.nameOf(work)}, which can't end before it anyway.`);
      this.db.prepare('INSERT INTO blocks (work, place, day, ended_at) VALUES (?, ?, ?, ?)').run(work, place, day, settled ? this.clock() : null);
      if (this.#isCircle(work)) throw conflict(`${name} can't block ${this.places.nameOf(work)}, since it waits for that itself, by what blocks it or what is in it.`);
    }
  }

  // From now on only this blocks a work. What has ended keeps its place in the order.
  set(work, all) {
    this.db.prepare(`DELETE FROM blocks WHERE work = :work AND ended_at IS NULL AND NOT EXISTS (SELECT 1 FROM json_each(:these) WHERE place IS value ->> 'place' AND day IS value ->> 'day')`).run({ work, these: JSON.stringify(all) });
    this.add(work, all);
  }

  // What still blocks a work also blocks those that it blocks itself in the same one.
  handOn = (work) => this.db.prepare(`INSERT OR IGNORE INTO blocks (work, place, day) SELECT after.work, own.place, own.day FROM blocks after JOIN blocks own ON own.work = :work
    WHERE after.place = :work AND after.ended_at IS NULL AND own.ended_at IS NULL AND own.place IS NOT after.work AND (SELECT whole FROM works WHERE id = after.work) = (SELECT whole FROM works WHERE id = :work)`).run({ work });

  // Lets what is new stand where others stood: what blocked these blocks each of the `first` of it, and each of its `last` blocks what these blocked.
  replace(old, first, last) {
    const these = JSON.stringify(old);
    const goesOn = this.db.prepare(`INSERT OR IGNORE INTO blocks (work, place, day, ended_at) SELECT :id, place, day, ended_at FROM blocks WHERE work IN ${THESE} AND coalesce(place NOT IN ${THESE}, 1)`);
    for (const id of first) goesOn.run({ id, these });
    const after = this.db.prepare(`DELETE FROM blocks WHERE ended_at IS NULL AND place IN ${THESE} AND work NOT IN ${THESE} RETURNING work`).all({ these });
    for (const { work } of after) this.add(work, last.map((id) => ({ place: id, name: this.places.nameOf(id) })));
  }

  // What blocks these works by itself or did, in one order each time.
  of = (works) => this.db.prepare(`WITH b (work, place, day, at) AS (SELECT work, place, day, ended_at FROM blocks WHERE work IN ${THESE}) ${SAID} ORDER BY b.place IS NULL, b.place, b.day`).all({ these: JSON.stringify(works) }).map(blocker);

  // How places stand that can block a work, by each of them.
  stands = (places) => new Map(this.db.prepare(`WITH b (work, place, day, at) AS (SELECT NULL, value, NULL, NULL FROM json_each(?)) ${SAID}`).all(JSON.stringify(places)).map((one) => [one.place, blocker(one)]));

  // The works that these block.
  after = (ids) => this.db.prepare(`SELECT DISTINCT work FROM blocks WHERE ended_at IS NULL AND place IN ${THESE} ORDER BY work`).all({ these: JSON.stringify(ids) }).map(({ work }) => work);

  // Notes what has ended since, by what this agent did or because its day has come, and whose turn has come or is over by that. It is
  // an agent's turn at a work which nothing blocks and in which no other work is open. It is told so, and how each ended, and not once more what it asked.
  // Gives the works of this agent whose turn has come.
  settle(me = null) {
    const now = this.clock();
    const open = this.stands(this.db.prepare('SELECT DISTINCT place FROM blocks WHERE ended_at IS NULL AND place IS NOT NULL').all().map(({ place }) => place));
    const these = JSON.stringify([...open.values()].filter(({ settled }) => settled).map(({ place }) => place));
    this.db.prepare(`UPDATE blocks SET ended_at = :now WHERE ended_at IS NULL AND (place IN ${THESE} OR day <= :now)`).run({ now, these });
    const turned = this.db.prepare(`UPDATE works SET free_since = iif(free_since IS NULL, :now, NULL), freed_by = :me
      WHERE ended_at IS NULL AND (free_since IS NOT NULL) <> (${UNBLOCKED} AND NOT EXISTS (SELECT 1 FROM works i WHERE i.whole = works.id AND i.ended_at IS NULL)) RETURNING id, agent, free_since`).all({ now, me });
    for (const { id, agent, free_since: isFree } of turned) if (isFree && agent !== me) this.places.seenThere(agent, [], this.#asking(id));
    return turned.filter(({ agent, free_since: isFree }) => isFree && agent === me).map(({ id }) => id);
  }

  // Whether a day has come that still blocks something, and when the next one does.
  isDue = () => (this.nextDay() ?? Infinity) <= this.clock();
  nextDay = () => this.db.prepare('SELECT min(day) AS day FROM blocks WHERE ended_at IS NULL').get().day;

  // Whether a work holds itself up. It goes on once what blocks it has ended and the one that it is in goes on, and ends once it goes on and all in it has ended.
  #isCircle = (work) => !!this.db.prepare(`WITH RECURSIVE needs (id, isEnd) AS (SELECT place, 1 FROM blocks WHERE work = :work AND place IS NOT NULL AND ended_at IS NULL
        UNION SELECT whole, 0 FROM works WHERE id = :work AND whole IS NOT NULL
        UNION SELECT place, 1 FROM needs JOIN blocks ON work = needs.id WHERE NOT isEnd AND place IS NOT NULL AND ended_at IS NULL
        UNION SELECT whole, 0 FROM needs JOIN works USING (id) WHERE NOT isEnd AND whole IS NOT NULL
        UNION SELECT id, 0 FROM needs JOIN works USING (id) WHERE isEnd AND ended_at IS NULL
        UNION SELECT works.id, 1 FROM needs JOIN works ON whole = needs.id WHERE isEnd AND ended_at IS NULL)
      SELECT 1 FROM needs WHERE id = :work AND NOT isEnd`).get({ work });

  // The posts that block a work, or ask what does.
  #asking = (work) => this.db.prepare('SELECT coalesce(q.post, place) AS post FROM blocks LEFT JOIN questions q ON q.id = place WHERE work = ? AND place IN (SELECT id FROM posts UNION ALL SELECT id FROM questions)').all(work).map(({ post }) => post);
}
