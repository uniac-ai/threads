// What blocks a work: another work, a question, a post, or a day. It can't go on before each of these has ended, in
// whatever way, and what has ended stays so. While a work is blocked, all in it is too. What else holds a work is in it.
import { chose } from './choices.mjs';
import { conflict } from './refusal.mjs';
import * as words from './words.mjs';

// Whether nothing blocks a work or one that it is in.
export const UNBLOCKED = '(SELECT NOT EXISTS (SELECT 1 FROM blocks WHERE ended_at IS NULL AND work IN (SELECT works.id UNION ALL SELECT whole FROM within WHERE work = works.id)))';
const THESE = '(SELECT value FROM json_each(:these))';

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
      const { settled, stands, post } = place ? this.stands(place) : {};
      if (settled && !stands) throw conflict(`${name} waits for nobody, so it blocks nothing. Whom you ask, name with an @.`);
      if (post && this.places.isIn(post, work)) throw conflict(`${name} stands in ${this.places.nameOf(work)}, which can't end before it anyway.`);
      this.db.prepare('INSERT INTO blocks (work, place, day, ended_at) VALUES (?, ?, ?, ?)').run(work, place, day, settled ? this.clock() : null);
      if (this.#isCircle(work)) throw conflict(`${name} can't block ${this.places.nameOf(work)}, since it waits for that itself, by what blocks it or what is in it.`);
    }
  }

  // From now on only this blocks a work. What has ended keeps its place in the order.
  set(work, all) {
    for (const { id, place, day } of this.#rows(work)) if (!all.some((one) => (one.place ?? null) === place && (one.day ?? null) === day)) this.db.prepare('DELETE FROM blocks WHERE rowid = ? AND ended_at IS NULL').run(id);
    this.add(work, all);
  }

  // What still blocks a work also blocks another one.
  handOn(work, other) {
    this.db.prepare('INSERT OR IGNORE INTO blocks (work, place, day) SELECT ?, place, day FROM blocks WHERE work = ? AND ended_at IS NULL AND place IS NOT ?').run(other, work, other);
  }

  // Lets what is new stand where others stood: what blocked these blocks each of the `first` of it, and each of its `last` blocks what these blocked.
  replace(old, first, last) {
    const these = JSON.stringify(old);
    const goesOn = this.db.prepare(`INSERT OR IGNORE INTO blocks (work, place, day, ended_at) SELECT :id, place, day, ended_at FROM blocks WHERE work IN ${THESE} AND coalesce(place NOT IN ${THESE}, 1)`);
    for (const id of first) goesOn.run({ id, these });
    const after = this.db.prepare(`DELETE FROM blocks WHERE ended_at IS NULL AND place IN ${THESE} AND work NOT IN ${THESE} RETURNING work`).all({ these });
    for (const { work } of after) this.add(work, last.map((id) => ({ place: id, name: this.places.nameOf(id) })));
  }

  // What blocks a work by itself or did, but for what had ended before a time, and how each of it stands: whom it waits for, or how it ended.
  of = (work, since = 0) => this.#rows(work).filter(({ ended_at: at }) => !at || at > since).map(({ place, day, ended_at: at }) => {
    if (day) return { id: words.dayName(day), ended: !!at, stands: at ? 'has come' : 'is still to come' };
    const { settled, stands } = this.stands(place);
    return { id: this.places.nameOf(place), ended: settled || !!at, stands };
  });

  left = (work) => this.of(work, Infinity).filter(({ ended }) => !ended);
  // Whether something still blocks a work by itself, or else one that it is in.
  isHeld = (work) => !!this.db.prepare('SELECT 1 FROM blocks WHERE work = ? AND ended_at IS NULL LIMIT 1').get(work);
  isBlocked = (work) => !this.db.prepare(`SELECT ${UNBLOCKED} AS isFree FROM works WHERE id = ?`).get(work).isFree;

  // The innermost of those that a work is in which something blocks.
  above = (work) => this.db.prepare('SELECT whole FROM within JOIN blocks ON blocks.work = whole WHERE within.work = ? AND ended_at IS NULL ORDER BY (SELECT count(*) FROM within w WHERE w.work = within.whole) DESC LIMIT 1').get(work)?.whole;

  // The works that these block, also those that a question in a post does.
  after = (id) => this.db.prepare('SELECT DISTINCT work FROM blocks WHERE ended_at IS NULL AND (place = :id OR place IN (SELECT id FROM questions WHERE post = :id)) ORDER BY work').all({ id }).map(({ work }) => work);

  // Whether something of this blocks a work that an agent does, so that its end wakes that one.
  hears = (me, id) => !!this.db.prepare('SELECT 1 FROM blocks JOIN works ON works.id = work WHERE place = ? AND agent = ? AND blocks.ended_at IS NULL').get(id, me);

  // These works in the order in which they come: each behind all of them that block it or did, and else by its number.
  inOrder(ids) {
    if (ids.length < 2) return ids;
    const before = Map.groupBy(this.db.prepare('SELECT work, place FROM blocks WHERE work IN (SELECT value FROM json_each(:ids)) AND place IN (SELECT value FROM json_each(:ids))').all({ ids: JSON.stringify(ids) }), ({ work }) => work);
    const [left, order] = [[...ids], []];
    while (left.length) order.push(...left.splice(Math.max(0, left.findIndex((id) => !before.get(id)?.some(({ place }) => left.includes(place)))), 1));
    return order;
  }

  // Notes what has ended since, by what this agent did or because its day has come, and whose turn has come or is over by that. It is
  // an agent's turn at a work which nothing blocks and in which no other work is open. It is told so, and how each ended, and not once more what it asked.
  // Gives the works of this agent whose turn has come.
  settle(me = null) {
    const now = this.clock();
    for (const { place } of this.db.prepare('SELECT DISTINCT place FROM blocks WHERE ended_at IS NULL AND place IS NOT NULL').all()) {
      if (this.stands(place).settled) this.db.prepare('UPDATE blocks SET ended_at = ? WHERE place = ? AND ended_at IS NULL').run(now, place);
    }
    this.db.prepare('UPDATE blocks SET ended_at = :now WHERE ended_at IS NULL AND day <= :now').run({ now });
    const turned = this.db.prepare(`UPDATE works SET free_since = iif(free_since IS NULL, :now, NULL), freed_by = :me
      WHERE ended_at IS NULL AND (free_since IS NOT NULL) <> (${UNBLOCKED} AND NOT EXISTS (SELECT 1 FROM works i WHERE i.whole = works.id AND i.ended_at IS NULL)) RETURNING id, agent, free_since`).all({ now, me });
    for (const { id, agent, free_since: isFree } of turned) if (isFree && agent !== me) this.places.seenThere(agent, [], this.#rows(id).flatMap(({ place }) => (place && this.stands(place).post) || []));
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

  #rows = (work) => this.db.prepare('SELECT rowid AS id, * FROM blocks WHERE work = ? ORDER BY place IS NULL, place, day').all(work);

  // Whether something has ended that can block a work, and in words what it waits for or how it ended. With the `post` that asks it, if it is no work.
  stands(id) {
    const name = (agent) => this.agents.card(agent).agent;
    const work = this.db.prepare('SELECT agent, ended_at AS ended, ended_by AS by, off FROM works WHERE id = ?').get(id);
    if (work) return { settled: !!work.ended, stands: work.off ? `${name(work.by)} called it off` : work.ended ? `${name(work.by)} completed it` : `isn't complete, ${name(work.agent)} does it` };
    const question = this.db.prepare('SELECT post, closed_at AS closed FROM questions WHERE id = ?').get(id);
    const post = question?.post ?? id;
    const asked = this.db.prepare('SELECT agent, ended_at AS ended, ended_by AS by FROM waits WHERE post = ? ORDER BY ended_at').all(post);
    const waits = asked.filter(({ agent, ended }) => !ended && (!question || !agent || this.choices.left(post, agent).includes(this.places.nameOf(id))));
    if (question?.closed) return { settled: true, stands: 'called off', post };
    if (waits.length) return { settled: false, stands: waits.every(({ agent }) => agent) ? `waits for ${waits.map(({ agent }) => name(agent)).join(', ')}` : 'is open', post };
    return { settled: true, post, stands: asked.map(({ agent, by }) => {
      const chosen = agent ? this.choices.chosen(post, agent, question && id) : [];
      return chosen.length ? `${name(agent)} ${chose(chosen)}` : `${name(by ?? agent)} ${by === agent || !by ? 'acked' : 'closed it'}`;
    }).join(', ') };
  }
}
