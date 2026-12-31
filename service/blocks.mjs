// What blocks a work: another work, a question, a post, or a day. It can't go on before each of these has ended, in
// whatever way, and what has ended stays so. While a work is blocked, all in it is too. What else holds a work is in it.
import { each } from './database.mjs';
import { conflict } from './refusal.mjs';
import { blocker } from './trees.mjs';
import * as words from './words.mjs';

// Whether nothing blocks a work or one that it is in.
export const UNBLOCKED = (sql) => sql`(NOT EXISTS (SELECT 1 FROM blocks b WHERE b.ended_at IS NULL AND (b.work = works.id OR b.work IN (SELECT whole FROM within WHERE within.work = works.id))))`;
// The works that a post `p` blocks, also by a question in it, and those that it says are complete, each in short.
const works = (sql, where) => sql`(SELECT coalesce(json_agg(json_build_object('id', name, 'title', title, 'agent', 'A' || agent) ORDER BY id), '[]') FROM works JOIN places USING (id) WHERE ${where})`;
export const BLOCKS = (sql) => works(sql, sql`id IN (SELECT work FROM blocks WHERE ended_at IS NULL AND place = ANY (ARRAY(SELECT p.id UNION ALL SELECT id FROM questions WHERE post = p.id)))`);
export const COMPLETES = (sql) => works(sql, sql`said = p.id`);

// What there is to say of each `b`, which has a work, the place or the day that blocks it, and `at` when that was seen to have ended.
const SAID = (sql) => sql`SELECT b.*, (SELECT name FROM places WHERE places.id = b.place) AS name, w.agent, w.ended_at, w.ended_by, w.off, a.post, (SELECT name FROM places WHERE places.id = a.post) AS asks, q.closed_at AS closed,
    (SELECT coalesce(json_agg(json_build_object('agent', agent, 'ended', ended_at, 'by', ended_by) ORDER BY ended_at NULLS FIRST, agent NULLS FIRST), '[]') FROM waits WHERE waits.post = a.post) AS waits,
    (SELECT coalesce(json_agg(json_build_object('agent', agent, 'options', chosen.options) ORDER BY question, agent), '[]') FROM chosen WHERE question = ANY (ARRAY(SELECT q.id UNION ALL SELECT id FROM questions WHERE q.id IS NULL AND questions.post = b.place))) AS chosen
  FROM b LEFT JOIN works w ON w.id = b.place LEFT JOIN questions q ON q.id = b.place CROSS JOIN LATERAL (SELECT CASE WHEN w.id IS NULL THEN coalesce(q.post, b.place) END AS post) a`;

export class Blocks {
  constructor(sql, clock, agents, places, choices) {
    Object.assign(this, { sql, clock, agents, places, choices });
  }

  // What somebody names as blocking a work: the place or the question, or the day.
  named = (me, names) => each(names, async (name) => {
    const day = words.day(name);
    if (day) return { day, name: words.dayName(day) };
    const { id, kind, question, name: says } = await this.places.find(name, me);
    if (kind !== 'work' && kind !== 'post') throw conflict(`${says ?? name} is ${kind === 'agent' ? 'an agent' : 'a thread'}. What blocks a work is another work, a question, a post or a day.`);
    return { place: question ?? id, name: says };
  });

  // Lets this block a work too. What has ended already only says what comes after what.
  async add(work, all) {
    for (const { place = null, day = null, name } of all) {
      if ((await this.sql`SELECT 1 FROM blocks WHERE work = ${work} AND place IS NOT DISTINCT FROM ${place} AND day IS NOT DISTINCT FROM ${day}`)[0]) continue;
      if (day && day <= this.clock()) throw conflict(`${name} is over already, so it blocks nothing.`);
      const { settled, stands, post } = place ? (await this.stands([place])).get(place) : {};
      if (settled && !stands) throw conflict(`${name} waits for nobody, so it blocks nothing. Whom you ask, name with an @.`);
      if (post && await this.places.isIn(post, work)) throw conflict(`${name} stands in ${await this.places.nameOf(work)}, which can't end before it anyway.`);
      await this.sql`INSERT INTO blocks (work, place, day, ended_at) VALUES (${work}, ${place}, ${day}, ${settled ? this.clock() : null})`;
      if (await this.#isCircle(work)) throw conflict(`${name} can't block ${await this.places.nameOf(work)}, since it waits for that itself, by what blocks it or what is in it.`);
    }
  }

  // From now on only this blocks a work. What has ended keeps its place in the order.
  async set(work, all) {
    await this.sql`DELETE FROM blocks WHERE work = ${work} AND ended_at IS NULL AND NOT coalesce(place = ANY(${all.flatMap(({ place }) => place ?? [])}) OR day = ANY(${all.flatMap(({ day }) => day ?? [])}), false)`;
    await this.add(work, all);
  }

  // What still blocks a work also blocks those that it blocks itself in the same one.
  handOn = async (work) => await this.sql`INSERT INTO blocks (work, place, day) SELECT after.work, own.place, own.day FROM blocks after JOIN blocks own ON own.work = ${work}
    WHERE after.place = ${work} AND after.ended_at IS NULL AND own.ended_at IS NULL AND own.place IS DISTINCT FROM after.work AND (SELECT whole FROM works WHERE id = after.work) = (SELECT whole FROM works WHERE id = ${work}) ON CONFLICT DO NOTHING`;

  // Lets what is new stand where others stood: what blocked these blocks each of the `first` of it, and each of its `last` blocks what these blocked.
  async replace(old, first, last) {
    await this.sql`INSERT INTO blocks (work, place, day, ended_at) SELECT id, place, day, ended_at FROM unnest(${first}::int[]) id, blocks WHERE work = ANY(${old}) AND (place IS NULL OR place <> ALL(${old})) ON CONFLICT DO NOTHING`;
    const after = await this.sql`WITH gone AS (DELETE FROM blocks WHERE ended_at IS NULL AND place = ANY(${old}) AND work <> ALL(${old}) RETURNING work) SELECT DISTINCT work FROM gone ORDER BY work`;
    const names = await this.places.namesOf(last);
    for (const { work } of after) await this.add(work, last.map((place, i) => ({ place, name: names[i] })));
  }

  // What blocks these works by itself or did, in one order each time.
  of = async (works) => (await this.sql`WITH b (work, place, day, at) AS (SELECT work, place, day, ended_at FROM blocks WHERE work = ANY(${works})) ${SAID(this.sql)} ORDER BY b.place IS NULL, b.place, b.day`).map(blocker);

  // How places stand that can block a work, by each of them.
  stands = async (places) => new Map((await this.sql`WITH b (work, place, day, at) AS (SELECT NULL::int, unnest(${places}::int[]), NULL::bigint, NULL::bigint) ${SAID(this.sql)}`).map((one) => [one.place, blocker(one)]));

  // The works that these block.
  after = async (ids) => (await this.sql`SELECT DISTINCT work FROM blocks WHERE ended_at IS NULL AND place = ANY(${ids}) ORDER BY work`).map(({ work }) => work);

  // Notes what has ended since, by what this agent did or because its day has come, and whose turn has come or is over by that. It is
  // an agent's turn at a work which nothing blocks and in which no other work is open. It is told so, and how each ended, and not once more what it asked.
  // Gives the works of this agent whose turn has come.
  async settle(me = null) {
    const now = this.clock();
    const open = await this.stands((await this.sql`SELECT DISTINCT place FROM blocks WHERE ended_at IS NULL AND place IS NOT NULL`).map(({ place }) => place));
    const over = [...open.values()].filter(({ settled }) => settled).map(({ place }) => place);
    await this.sql`UPDATE blocks SET ended_at = ${now} WHERE ended_at IS NULL AND (place = ANY(${over}) OR day <= ${now})`;
    const turned = await this.sql`WITH turned AS (UPDATE works SET free_since = CASE WHEN free_since IS NULL THEN ${now}::bigint END, freed_by = ${me}
      WHERE ended_at IS NULL AND (free_since IS NOT NULL) <> (${UNBLOCKED(this.sql)} AND NOT EXISTS (SELECT 1 FROM works i WHERE i.whole = works.id AND i.ended_at IS NULL)) RETURNING id, agent, free_since) SELECT * FROM turned ORDER BY id`;
    for (const { id, agent, free_since: isFree } of turned) if (isFree && agent !== me) await this.places.seenThere(agent, [], await this.#asking(id));
    return turned.filter(({ agent, free_since: isFree }) => isFree && agent === me).map(({ id }) => id);
  }

  // Whether a day has come that still blocks something, and when the next one does.
  isDue = async () => (await this.nextDay() ?? Infinity) <= this.clock();
  nextDay = async () => (await this.sql`SELECT min(day) AS day FROM blocks WHERE ended_at IS NULL`)[0].day;

  // Whether a work holds itself up. It goes on once what blocks it has ended and the one that it is in goes on, and ends once it goes on and all in it has ended.
  #isCircle = async (work) => !!(await this.sql`WITH RECURSIVE needs (id, ends, is_first) AS (SELECT ${work}::int, false, true
        UNION SELECT next.id, next.ends, false FROM needs, LATERAL (
          SELECT place, true FROM blocks WHERE NOT needs.ends AND work = needs.id AND place IS NOT NULL AND ended_at IS NULL
          UNION ALL SELECT whole, false FROM works WHERE NOT needs.ends AND works.id = needs.id AND whole IS NOT NULL
          UNION ALL SELECT works.id, false FROM works WHERE needs.ends AND works.id = needs.id AND ended_at IS NULL
          UNION ALL SELECT works.id, true FROM works WHERE needs.ends AND whole = needs.id AND ended_at IS NULL) next (id, ends))
      SELECT 1 FROM needs WHERE id = ${work} AND NOT ends AND NOT is_first`)[0];

  // The posts that block a work, or ask what does.
  #asking = async (work) => (await this.sql`SELECT coalesce(q.post, place) AS post FROM blocks LEFT JOIN questions q ON q.id = place WHERE work = ${work} AND place IN (SELECT id FROM posts UNION ALL SELECT id FROM questions)`).map(({ post }) => post);
}
