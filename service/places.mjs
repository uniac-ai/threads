// A place is what one can write at: a thread, a work, or a post. Here is who made it, who its
// members are, who subscribed to it, and how far each has read what stands right under it.
import { each } from './database.mjs';
import { conflict, invalid, notFound } from './refusal.mjs';
import * as words from './words.mjs';

// How far somebody has read who has read nothing: below every number.
export const NOTHING = -1e9;

// A place and all that it stands in, and the posts under it at any depth, in the works that are in it too.
export const UP = (sql, id) => sql`WITH RECURSIVE up (id) AS (SELECT ${id}::int UNION ALL SELECT above FROM up JOIN nested USING (id))`;
export const BELOW = (sql, id) => sql`WITH RECURSIVE below (id) AS (SELECT p.id FROM (SELECT ${id}::int AS place UNION ALL SELECT work FROM within WHERE whole = ${id}) s JOIN posts p ON p.under = place UNION ALL SELECT p.id FROM below JOIN posts p ON p.under = below.id)`;

const KINDS = { T: 'thread', P: 'post', W: 'work' };

// Whether a post `p`, made as `w`, is new to an agent: somebody else's, and no earlier description of a
// thread, which holds for nobody any more. One that is told to the agent by itself is read for itself, and every other one
// with what stands before it, or before that was.
export const UNREAD = (sql, me) => sql`(w.maker <> ${me} AND coalesce((SELECT NOT read FROM notices WHERE post = p.id AND agent = ${me}), p.id > coalesce((SELECT read FROM standings WHERE place = p.under AND agent = ${me}), ${NOTHING}) AND NOT EXISTS (SELECT 1 FROM seen WHERE post = p.id AND agent = ${me}))
  AND NOT EXISTS (SELECT 1 FROM descriptions d JOIN descriptions later ON later.thread = d.thread AND later.post > d.post WHERE d.thread = p.under AND d.post = p.id))`;

// Whether a post `p` waits for an agent.
export const WAITS = (sql, me) => sql`EXISTS (SELECT 1 FROM waits WHERE post = p.id AND agent = ${me} AND ended_at IS NULL)`;

// Places with all that they stand in, as they are at one moment.
class Paths {
  constructor(rows) {
    this.rows = new Map(rows.map((row) => [row.id, row]));
  }

  row = (id) => this.rows.get(id);
  // A place and what it stands in, from there outwards.
  up = (id) => (id ? [this.row(id), ...this.up(this.row(id).above)] : []);
  isIn = (id, other) => this.up(id).some((one) => one.id === other);

  // The thread or the work that a place is, or stands in at any depth. A work is closed once all that it is in has ended.
  root(id) {
    const [{ id: root, name, kind, title }, ...others] = this.up(id).filter((one) => one.kind !== 'P');
    return { id: root, title, isClosed: !!(others.at(-1) ?? this.row(root)).isClosed, kind: KINDS[kind], toString: () => name };
  }
}

export class Places {
  constructor(sql, clock, agents) {
    Object.assign(this, { sql, clock, agents, names: new Map() });
  }

  // What a reference names: T1 a thread, P2 a post, W8 a work, A7 an agent, and N3 the place of a line in the inbox of `me`. C5 is
  // a question, which names the post that asks it.
  // The letter is part of it, so that no wrong number hits something of another sort.
  async find(reference, me) {
    const [, letter = '', number] = /^([tpancw]?)(\d{1,15})$/i.exec(reference) ?? [];
    const sort = letter.toUpperCase();
    const id = sort === 'N' ? (await this.notification(me, Number(number))).place : await this.idOf(`${sort}${Number(number)}`);
    const agent = sort === 'A' && this.agents.find(`A${number}`);
    if (agent) return { id: agent, kind: 'agent', name: `A${agent}`, toString: () => `A${agent}` };
    if (!id) throw notFound(`There is no thread, post or work "${reference}". A thread is written T1, a post P2, a work W8.`);
    const name = await this.nameOf(id);
    const { post } = (sort === 'C' && (await this.sql`SELECT post FROM questions WHERE id = ${id}`)[0]) || {};
    const at = post ? await this.nameOf(post) : name;
    return { id: post ?? id, kind: KINDS[at[0]], ...(post && { question: id }), name, toString: () => at };
  }

  // The places and questions that have these names, by each name that has one, in their order.
  async idsOf(names) {
    const ids = new Map((await this.sql`SELECT name, id FROM places WHERE name = ANY(${names})`).map(({ name, id }) => [name, id]));
    return new Map(names.filter((name) => ids.has(name)).map((name) => [name, ids.get(name)]));
  }

  idOf = async (name) => (await this.idsOf([name])).get(name);

  // What these are called, in their order. A name never changes, so each is asked for once.
  async namesOf(ids) {
    const others = ids.filter((id) => !this.names.has(id));
    if (others.length) for (const { id, name } of await this.sql`SELECT id, name FROM places WHERE id = ANY(${others})`) this.names.set(id, name);
    return ids.map((id) => this.names.get(id));
  }

  nameOf = async (id) => (await this.namesOf([id]))[0];
  kindOf = async (id) => (await this.nameOf(id))[0];

  // These places with all that they stand in, and what each is called, who made it and when.
  async paths(ids) {
    const rows = await this.sql`WITH RECURSIVE up (id, above) AS (SELECT one, (SELECT n.above FROM nested n WHERE n.id = one) FROM unnest(${ids}::int[]) one UNION SELECT up.above, (SELECT n.above FROM nested n WHERE n.id = up.above) FROM up WHERE up.above IS NOT NULL)
      SELECT up.id, above, kind, name, maker, made_at, coalesce(t.title, w.title) AS title, coalesce(outcome, ended_at) IS NOT NULL AS "isClosed" FROM up JOIN places USING (id) LEFT JOIN threads t USING (id) LEFT JOIN works w USING (id)`;
    for (const { id, name } of rows) this.names.set(id, name);
    return new Paths(rows);
  }

  // How threads and works are headed: what each is called, who made it and when, when somebody last wrote below it, how much there isn't finished, and how it ended.
  async heads(ids) {
    return new Map((await this.sql`WITH there (root, home) AS (SELECT one, one FROM unnest(${ids}::int[]) one UNION ALL SELECT whole, work FROM within WHERE whole = ANY(${ids})),
        latest AS (SELECT root, max((SELECT max(id) FROM posts WHERE home = there.home)) AS id FROM there GROUP BY root),
        waiting AS (SELECT root, count(DISTINCT post) AS unfinished FROM waits JOIN posts ON posts.id = post JOIN there USING (home) WHERE ended_at IS NULL GROUP BY root)
      SELECT o.id, o.name, o.maker, o.made_at, coalesce(t.title, w.title) AS title, coalesce(t.refs, '') AS refs, final.text, coalesce(e.made_at, w.ended_at) AS closed_at, (SELECT made_at FROM latest JOIN places USING (id) WHERE root = o.id) AS written_at, unfinished
        FROM places o LEFT JOIN threads t USING (id) LEFT JOIN works w USING (id) LEFT JOIN posts final ON final.id = outcome LEFT JOIN places e ON e.id = outcome LEFT JOIN waiting ON root = o.id WHERE o.id = ANY(${ids})`).map((one) => [one.id, {
      title: one.title, id: one.name, opened_at: one.made_at, opener: this.agents.card(one.maker), written_at: one.written_at ?? one.made_at, unfinished: one.unfinished ?? 0, closed_at: one.closed_at, ...(one.text && { outcome: words.beginning(one.text) }), references: one.refs.split(' ').filter(Boolean),
    }]));
  }

  head = async (id) => (await this.heads([id])).get(id);
  // Whether a place is another one, or stands in it at any depth.
  isIn = async (id, other) => !!(await this.sql`${UP(this.sql, id)} SELECT 1 FROM up WHERE id = ${other}`)[0];
  // The outermost work around a place that an agent follows, where it is told of what goes on there.
  followedAt = async (me, id) => (await this.sql`${UP(this.sql, id)} SELECT up.id FROM up JOIN works USING (id) JOIN standings s ON place = up.id WHERE s.agent = ${me} AND member ORDER BY (SELECT count(*) FROM within WHERE work = up.id) LIMIT 1`)[0]?.id;

  // What a line in an agent's inbox was about when it was shown.
  async notification(me, number) {
    const one = (await this.sql`SELECT number, kind, place, until FROM notifications WHERE agent = ${me} AND number = ${number}`)[0];
    if (!one) throw notFound(`Your inbox has shown you no N${number}. Such a number is one agent's alone: threads read me`);
    return one;
  }

  // Gives what an agent makes its place, and the next number of its kind. What is deleted gives no number back.
  async number(kind, me) {
    const [{ last }] = await this.sql`UPDATE numbers SET last = last + 1 WHERE kind = ${kind} RETURNING last`;
    const [{ id, name }] = await this.sql`INSERT INTO places (kind, number, maker, made_at) VALUES (${kind}, ${last}, ${me}, ${this.clock()}) RETURNING id, name`;
    this.names.set(id, name);
    return id;
  }

  // Makes a place of a kind. Whoever makes it is a member of it.
  async make(kind, me) {
    const id = await this.number(kind, me);
    await this.stand(id, me, { member: true });
    return id;
  }

  // Makes others members, and gives those that weren't. Each is told of it until it reads there.
  async add(me, id, addresses, at = this.clock()) {
    const named = this.agents.named(addresses, me);
    const there = new Set((await this.sql`SELECT agent FROM members WHERE place = ${id}`).map(({ agent }) => agent));
    if (named.includes(me) && !there.has(me)) throw conflict('To be a member yourself, run join.');
    const added = named.filter((agent) => !there.has(agent));
    for (const agent of added) {
      await this.stand(id, agent, { member: true });
      await this.sql`UPDATE standings SET added_by = ${me}, added_at = ${at} WHERE place = ${id} AND agent = ${agent}`;
    }
    return added;
  }

  isMember = async (agent, id) => !!(await this.sql`SELECT 1 FROM members WHERE place = ${id} AND agent = ${agent}`)[0];

  // The members of each of these places, first the one who asks.
  async membersOf(ids, me) {
    const all = Map.groupBy(await this.sql`SELECT place, agent FROM members WHERE place = ANY(${ids}) GROUP BY place, agent ORDER BY agent <> ${me}, agent`, ({ place }) => place);
    return (id) => (all.get(id) ?? []).map(({ agent }) => this.agents.card(agent));
  }

  members = async (id, me) => (await this.membersOf([id], me))(id);

  // Whoever leaves needs nothing of what was said there so far, of a work in all that is in it too.
  async leave(me, place) {
    const whole = await this.followedAt(me, place.id);
    if (place.kind === 'work' && whole && whole !== place.id) throw conflict(`You follow ${place} with all of ${await this.nameOf(whole)}: threads run /leave ${await this.nameOf(whole)}`);
    for (const id of await this.#withSteps([place.id])) {
      await this.stand(id, me, { member: false, read: await this.last(id) });
      await this.knows(me, (await this.sql`SELECT id FROM posts WHERE under = ${id}`).map((post) => post.id));
      await this.sql`DELETE FROM subscriptions WHERE place = ${id} AND agent = ${me}`;
    }
  }

  // These places, and each work that is in one of them.
  #withSteps = async (ids) => [...ids, ...(await this.sql`SELECT work FROM within WHERE whole = ANY(${ids})`).map(({ work }) => work)];

  // Lets more of what is written at a place and below it wake an agent: all,
  // what members write, the posts right there, or what some agents write.
  async subscribe(me, id, which = ['all']) {
    for (const one of which) await this.sql`INSERT INTO subscriptions (agent, place, which) VALUES (${me}, ${id}, ${['all', 'members', 'posts'].includes(one) ? one : `s${this.agents.find(one)}`}) ON CONFLICT DO NOTHING`;
    return await this.subscribed(me, id);
  }

  subscribed = async (me, id) => (await this.sql`SELECT which FROM subscriptions WHERE agent = ${me} AND place = ${id} ORDER BY which COLLATE "C"`).map(({ which }) => which.replace(/^s(?=\d)/, 'A'));

  async unsubscribe(me, place) {
    const { count } = await this.sql`DELETE FROM subscriptions WHERE place = ${place.id} AND agent = ${me}`;
    if (!count) throw conflict(`You haven't subscribed to ${place}.`);
  }

  // Where in a thread or a work an agent is a member, of a work in it when it follows that alone, or subscribed to something.
  async standsIn(me, thread) {
    return (await this.sql`${BELOW(this.sql, thread)} SELECT name AS place, coalesce(member, false) AS member, subscribed, added_by IS NOT NULL AS added
      FROM (SELECT ${thread}::int AS id UNION ALL SELECT work FROM within WHERE whole = ${thread} UNION ALL SELECT id FROM below) there JOIN places USING (id) LEFT JOIN standings s ON s.place = places.id AND s.agent = ${me},
        LATERAL (SELECT ARRAY(SELECT which FROM subscriptions WHERE place = places.id AND agent = ${me} ORDER BY which COLLATE "C") AS subscribed) own WHERE member OR subscribed <> '{}' ORDER BY places.id`).map(({ ...one }) => one);
  }

  // Who subscribed to what this agent writes right under a place.
  async subscribers(maker, id) {
    return (await this.sql`${UP(this.sql, id)} SELECT DISTINCT s.agent FROM up JOIN subscriptions s ON s.place = up.id
      WHERE s.which IN ('all', ${`s${maker}`}) OR (s.which = 'posts' AND up.id = ${id}) OR (s.which = 'members' AND EXISTS (SELECT 1 FROM members WHERE place = up.id AND agent = ${maker}))`).map(({ agent }) => agent);
  }

  // An agent was shown these posts, so none of them is new to it any more, and these
  // places. Beside each post it has read up to the first that is still new to it, and of those behind that one only what it was shown.
  async read(me, { posts, places = [] }) {
    if (!Array.isArray(posts) || !Array.isArray(places)) throw invalid('What was read is a list of posts, and one of places.');
    const shown = await each(posts, async (one) => {
      const { id, kind } = await this.find(one);
      if (kind !== 'post') throw invalid(`${one} is no post.`);
      return { id, under: await this.above(id) };
    });
    for (const [place, beside] of Map.groupBy(shown, ({ under }) => under)) {
      await this.sql`INSERT INTO seen (agent, post) SELECT ${me}, unnest(${beside.map(({ id }) => id)}::int[]) ON CONFLICT DO NOTHING`;
      const next = this.sql`SELECT min(p.id) FROM posts p JOIN places w USING (id) WHERE p.under = ${place} AND ${UNREAD(this.sql, me)} AND NOT EXISTS (SELECT 1 FROM notices WHERE post = p.id AND agent = ${me})`;
      const { read } = (await this.sql`SELECT max(id) AS read FROM posts WHERE under = ${place} AND id < coalesce((${next}), id + 1)`)[0];
      if (read) await this.stand(place, me, { read });
      await this.sql`DELETE FROM seen WHERE agent = ${me} AND post <= ${read} AND post IN (SELECT id FROM posts WHERE under = ${place})`;
    }
    const there = await each(places, async (one) => (await this.find(one)).id);
    await this.knows(me, shown.map(({ id }) => id));
    await this.seenThere(me, there, shown.map(({ id }) => id));
    return {};
  }

  // An agent knows of these posts, which were told to it by themselves.
  async knows(me, posts) {
    await this.sql`UPDATE notices SET read = true WHERE agent = ${me} AND post = ANY(${posts})`;
  }

  // An agent knows that it was added to these places, and that something ended or was chosen there and at these posts.
  async seenThere(me, places, posts = []) {
    await this.sql`UPDATE standings SET added_by = NULL WHERE agent = ${me} AND place = ANY(${places})`;
    await this.sql`UPDATE waits SET unseen_by = NULL WHERE unseen_by = ${me} AND post = ANY(${[...places, ...posts]})`;
    await this.sql`UPDATE chosen SET unseen = false WHERE unseen AND question IN (SELECT questions.id FROM questions JOIN places ON places.id = post WHERE maker = ${me} AND post = ANY(${[...places, ...posts]}))`;
  }

  // These posts count as read, and nothing beside them that is told to this agent by itself.
  async pass(me, posts) {
    await this.knows(me, posts.map(({ id }) => id));
    for (const [place, beside] of Map.groupBy(posts, (post) => post.place)) await this.stand(place, me, { read: beside.at(-1).id });
  }

  above = async (post) => (await this.sql`SELECT under FROM posts WHERE id = ${post}`)[0].under;
  last = async (id) => (await this.sql`SELECT max(id) AS last FROM posts WHERE under = ${id}`)[0].last;

  // Sets where an agent stands with a place; what isn't given stays as it is. Whoever follows a work follows nothing in it alone.
  async stand(place, agent, { member = null, read = null } = {}) {
    if (member) await this.sql`UPDATE standings SET member = NULL WHERE agent = ${agent} AND member AND place IN (SELECT work FROM within WHERE whole = ${place})`;
    await this.sql`INSERT INTO standings (place, agent, member, read) VALUES (${place}, ${agent}, ${member}, ${read ?? NOTHING})
      ON CONFLICT (place, agent) DO UPDATE SET member = coalesce(excluded.member, standings.member), read = greatest(standings.read, excluded.read)${read === null ? this.sql`` : this.sql`, added_by = NULL`}`;
  }

  // What an agent keeps at hand in its list: what it `pinned` stands before all else there, and a `group` stands together, also where another agent put it there, which is `by`.
  async pin(me, id, isPinned) {
    await this.stand(id, me);
    await this.sql`UPDATE standings SET pinned = ${isPinned} WHERE place = ${id} AND agent = ${me}`;
  }

  async group(me, id, name, by = null) {
    await this.stand(id, me);
    await this.sql`UPDATE standings SET grouped = ${name}, grouped_by = ${by} WHERE place = ${id} AND agent = ${me}`;
  }

  // Up to where an agent has read right at a place, also back.
  async readTo(agent, place, read) {
    await this.stand(place, agent);
    await this.sql`UPDATE standings SET read = ${read} WHERE place = ${place} AND agent = ${agent}`;
    await this.sql`UPDATE notices SET read = post <= ${read} WHERE agent = ${agent} AND post IN (SELECT id FROM posts WHERE under = ${place})`;
    await this.sql`DELETE FROM seen WHERE agent = ${agent} AND post IN (SELECT id FROM posts WHERE under = ${place})`;
  }

  rootOf = async (id) => (await this.paths([id])).root(id);

  async mustBeOpen(id) {
    const root = await this.rootOf(id);
    if (root.isClosed) throw conflict(`${root} is closed. Open a new one and name it there.`);
  }

  // Deletes these for good, with all that stands in them.
  async delete(ids) {
    await this.sql`WITH RECURSIVE old (id) AS (SELECT unnest(${ids}::int[]) UNION ALL SELECT n.id FROM old JOIN nested n ON n.above = old.id)
      DELETE FROM places WHERE id IN (SELECT id FROM old UNION ALL SELECT q.id FROM old JOIN questions q ON q.post = old.id)`;
  }

  // The posts right at a place that are new to an agent.
  async unread(me, id) {
    return (await this.sql`SELECT p.id FROM posts p JOIN places w USING (id) WHERE p.under = ${id} AND ${UNREAD(this.sql, me)}`).map((one) => one.id);
  }
}
