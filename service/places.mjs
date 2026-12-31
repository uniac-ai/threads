// A place is what one can write at: a thread, a work, or a post. Here is who made it, who its
// members are, who subscribed to it, and how far each has read what stands right under it.
import { conflict, invalid, notFound } from './refusal.mjs';
import * as words from './words.mjs';

// How far somebody has read who has read nothing: below every number.
export const NOTHING = -1e9;

// The place :id and all that it stands in, and the posts under it at any depth, in the works that are in it too.
export const UP = 'WITH RECURSIVE up (id) AS (SELECT :id UNION ALL SELECT under FROM up JOIN posts USING (id) UNION ALL SELECT whole FROM up JOIN works USING (id) WHERE whole IS NOT NULL)';
export const BELOW = 'WITH RECURSIVE below (id) AS (SELECT p.id FROM (SELECT :id AS place UNION ALL SELECT work FROM within WHERE whole = :id) JOIN posts p ON p.under = place UNION ALL SELECT p.id FROM below JOIN posts p ON p.under = below.id)';

// Each member of each place. Whoever follows a work follows all that is in it, and one can follow a step alone.
export const MEMBERS = '(SELECT place, agent FROM standings WHERE member UNION ALL SELECT work, agent FROM standings JOIN within ON whole = place WHERE member)';

// What others call a place or a question: the letter of its kind, and its number among those.
export const NAME = (id) => `(SELECT kind || number FROM places WHERE places.id = ${id})`;
const KINDS = { T: 'thread', P: 'post', W: 'work' };
// What the place :id stands right in.
const ABOVE = (id) => `coalesce((SELECT under FROM posts WHERE posts.id = ${id}), (SELECT whole FROM works WHERE works.id = ${id}))`;
const THESE = '(SELECT value FROM json_each(:these))';

// Whether a post `p`, made as `w`, is new to :me: somebody else's, and no earlier description of a
// thread, which holds for nobody any more. One that is told to :me by itself is read for itself, and every other one
// with what stands before it, or before that was.
export const UNREAD = `(w.maker <> :me AND coalesce((SELECT NOT read FROM notices WHERE post = p.id AND agent = :me), p.id > coalesce((SELECT read FROM standings WHERE place = p.under AND agent = :me), ${NOTHING}) AND NOT EXISTS (SELECT 1 FROM seen WHERE post = p.id AND agent = :me))
  AND NOT EXISTS (SELECT 1 FROM descriptions d JOIN descriptions later ON later.thread = d.thread AND later.post > d.post WHERE d.thread = p.under AND d.post = p.id))`;

// Whether a post `p` waits for :me.
export const WAITS = 'EXISTS (SELECT 1 FROM waits WHERE post = p.id AND agent = :me AND ended_at IS NULL)';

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
  constructor(db, clock, agents) {
    Object.assign(this, { db, clock, agents, names: new Map() });
  }

  // What a reference names: T1 a thread, P2 a post, W8 a work, A7 an agent, and N3 the place of a line in the inbox of `me`. C5 is
  // a question, which names the post that asks it.
  // The letter is part of it, so that no wrong number hits something of another sort.
  find(reference, me) {
    const [, letter = '', number] = /^([tpancw]?)(\d{1,15})$/i.exec(reference) ?? [];
    const sort = letter.toUpperCase();
    const id = sort === 'N' ? this.notification(me, Number(number)).place : this.idOf(`${sort}${number}`);
    const agent = sort === 'A' && this.agents.find(`A${number}`);
    if (agent) return { id: agent, kind: 'agent', name: `A${agent}`, toString: () => `A${agent}` };
    if (!id) throw notFound(`There is no thread, post or work "${reference}". A thread is written T1, a post P2, a work W8.`);
    const name = this.nameOf(id);
    const { post } = (sort === 'C' && this.db.prepare('SELECT post FROM questions WHERE id = ?').get(id)) || {};
    const at = post ? this.nameOf(post) : name;
    return { id: post ?? id, kind: KINDS[at[0]], ...(post && { question: id }), name, toString: () => at };
  }

  // The places and questions that have these names, by each name that has one.
  idsOf = (names) => new Map(this.db.prepare(`SELECT value AS name, (SELECT id FROM places WHERE kind = substr(value, 1, 1) AND number = CAST(substr(value, 2) AS INTEGER)) AS id FROM json_each(?)`)
    .all(JSON.stringify(names)).filter(({ id }) => id !== null).map(({ name, id }) => [name, id]));
  idOf = (name) => this.idsOf([name]).get(name);

  // What these are called, in their order. A name never changes, so each is asked for once.
  namesOf(ids) {
    const others = ids.filter((id) => !this.names.has(id));
    if (others.length) for (const { id, name } of this.db.prepare('SELECT id, kind || number AS name FROM places WHERE id IN (SELECT value FROM json_each(?))').all(JSON.stringify(others))) this.names.set(id, name);
    return ids.map((id) => this.names.get(id));
  }

  nameOf = (id) => this.namesOf([id])[0];
  kindOf = (id) => this.nameOf(id)[0];

  // These places with all that they stand in, and what each is called, who made it and when.
  paths(ids) {
    const rows = this.db.prepare(`WITH RECURSIVE up (id, above) AS (SELECT value, ${ABOVE('value')} FROM json_each(?) UNION SELECT above, ${ABOVE('up.above')} FROM up WHERE above IS NOT NULL)
      SELECT up.id, above, kind, kind || number AS name, maker, made_at, coalesce(t.title, w.title) AS title, coalesce(outcome, ended_at) IS NOT NULL AS isClosed FROM up JOIN places USING (id) LEFT JOIN threads t USING (id) LEFT JOIN works w USING (id)`).all(JSON.stringify(ids));
    for (const { id, name } of rows) this.names.set(id, name);
    return new Paths(rows);
  }

  // How threads and works are headed: what each is called, who made it and when, when somebody last wrote below it, how much there isn't finished, and how it ended.
  heads(ids) {
    return new Map(this.db.prepare(`WITH RECURSIVE below (root, id) AS (SELECT root, p.id FROM (SELECT value AS root, value AS place FROM json_each(:these) UNION ALL SELECT whole, work FROM within WHERE whole IN ${THESE}) JOIN posts p ON p.under = place UNION ALL SELECT root, p.id FROM below JOIN posts p ON p.under = below.id),
        there AS (SELECT root, max(made_at) AS written_at, count(DISTINCT post) AS unfinished FROM below JOIN places USING (id) LEFT JOIN waits ON post = below.id AND ended_at IS NULL GROUP BY root)
      SELECT o.id, o.kind || o.number AS name, o.maker, o.made_at, coalesce(t.title, w.title) AS title, coalesce(t.refs, '') AS refs, end.text, coalesce(e.made_at, w.ended_at) AS closed_at, written_at, unfinished
        FROM places o LEFT JOIN threads t USING (id) LEFT JOIN works w USING (id) LEFT JOIN posts end ON end.id = outcome LEFT JOIN places e ON e.id = outcome LEFT JOIN there ON root = o.id WHERE o.id IN ${THESE}`).all({ these: JSON.stringify(ids) }).map((one) => [one.id, {
      title: one.title, id: one.name, opened_at: one.made_at, opener: this.agents.card(one.maker), written_at: one.written_at ?? one.made_at, unfinished: one.unfinished ?? 0, closed_at: one.closed_at, ...(one.text && { outcome: words.beginning(one.text) }), references: one.refs.split(' ').filter(Boolean),
    }]));
  }

  head = (id) => this.heads([id]).get(id);
  // Whether a place is another one, or stands in it at any depth.
  isIn = (id, other) => !!this.db.prepare(`${UP} SELECT 1 FROM up WHERE id = :other`).get({ id, other });
  // The outermost work around a place that an agent follows, where it is told of what goes on there.
  followedAt = (me, id) => this.db.prepare(`${UP} SELECT up.id FROM up JOIN works USING (id) JOIN standings s ON place = up.id WHERE s.agent = :me AND member ORDER BY (SELECT count(*) FROM within WHERE work = up.id) LIMIT 1`).get({ id, me })?.id;

  // What a line in an agent's inbox was about when it was shown.
  notification(me, number) {
    const one = this.db.prepare('SELECT number, kind, place, until FROM notifications WHERE agent = ? AND number = ?').get(me, number);
    if (!one) throw notFound(`Your inbox has shown you no N${number}. Such a number is one agent's alone: threads read me`);
    return one;
  }

  // Gives what an agent makes its place in the row of all, and the next number of its kind. What is deleted gives no number back.
  number(kind, me) {
    const id = this.db.prepare('INSERT INTO places (kind, maker, made_at) VALUES (?, ?, ?)').run(kind, me, this.clock()).lastInsertRowid;
    const { last } = this.db.prepare('UPDATE numbers SET last = last + 1 WHERE kind = ? RETURNING last').get(kind);
    this.db.prepare('UPDATE places SET number = ? WHERE id = ?').run(last, id);
    this.names.set(id, `${kind}${last}`);
    return id;
  }

  // Makes a place of a kind. Whoever makes it is a member of it.
  make(kind, me) {
    const id = this.number(kind, me);
    this.stand(id, me, { member: 1 });
    return id;
  }

  // Makes others members, and gives those that weren't. Each is told of it until it reads there.
  add(me, id, addresses, at = this.clock()) {
    const named = this.agents.named(addresses, me);
    if (named.includes(me) && !this.isMember(me, id)) throw conflict('To be a member yourself, run join.');
    const added = named.filter((agent) => !this.isMember(agent, id));
    for (const agent of added) {
      this.stand(id, agent, { member: 1 });
      this.db.prepare('UPDATE standings SET added_by = ?, added_at = ? WHERE place = ? AND agent = ?').run(me, at, id, agent);
    }
    return added;
  }

  isMember = (agent, id) => !!this.db.prepare(`SELECT 1 FROM ${MEMBERS} WHERE place = ? AND agent = ?`).get(id, agent);

  // The members of each of these places, first the one who asks.
  membersOf(ids, me) {
    const all = Map.groupBy(this.db.prepare(`SELECT DISTINCT place, agent FROM ${MEMBERS} WHERE place IN ${THESE} ORDER BY agent <> :me, agent`).all({ these: JSON.stringify(ids), me }), ({ place }) => place);
    return (id) => (all.get(id) ?? []).map(({ agent }) => this.agents.card(agent));
  }

  members = (id, me) => this.membersOf([id], me)(id);

  // Whoever leaves needs nothing of what was said there so far, of a work in all that is in it too.
  leave(me, place) {
    const whole = this.followedAt(me, place.id);
    if (place.kind === 'work' && whole && whole !== place.id) throw conflict(`You follow ${place} with all of ${this.nameOf(whole)}: threads run /leave ${this.nameOf(whole)}`);
    for (const id of this.#withSteps([place.id])) {
      this.stand(id, me, { member: 0, read: this.last(id) });
      this.knows(me, this.db.prepare('SELECT id FROM posts WHERE under = ?').all(id).map((post) => post.id));
      this.db.prepare('DELETE FROM subscriptions WHERE place = ? AND agent = ?').run(id, me);
    }
  }

  // These places, and each work that is in one of them.
  #withSteps = (ids) => [...ids, ...this.db.prepare('SELECT work FROM within WHERE whole IN (SELECT value FROM json_each(?))').all(JSON.stringify(ids)).map(({ work }) => work)];

  // Lets more of what is written at a place and below it wake an agent: all,
  // what members write, the posts right there, or what some agents write.
  subscribe(me, id, which = ['all']) {
    for (const one of which) this.db.prepare('INSERT OR IGNORE INTO subscriptions (agent, place, which) VALUES (?, ?, ?)').run(me, id, ['all', 'members', 'posts'].includes(one) ? one : `s${this.agents.find(one)}`);
    return this.subscribed(me, id);
  }

  subscribed = (me, id) => this.db.prepare('SELECT which FROM subscriptions WHERE agent = ? AND place = ?').all(me, id).map(({ which }) => which.replace(/^s(?=\d)/, 'A'));

  unsubscribe(me, place) {
    const { changes } = this.db.prepare('DELETE FROM subscriptions WHERE place = ? AND agent = ?').run(place.id, me);
    if (!changes) throw conflict(`You haven't subscribed to ${place}.`);
  }

  // Where in a thread or a work an agent is a member, of a work in it when it follows that alone, or subscribed to something.
  standsIn(me, thread) {
    return this.db.prepare(`${BELOW} SELECT ${NAME('there.id')} AS place, EXISTS (SELECT 1 FROM standings WHERE place = id AND agent = :me AND member) AS member, (SELECT json_group_array(which) FROM subscriptions WHERE place = id AND agent = :me) AS subscribed,
        EXISTS (SELECT 1 FROM standings WHERE place = id AND agent = :me AND added_by IS NOT NULL) AS added
      FROM (SELECT :id AS id UNION ALL SELECT work FROM within WHERE whole = :id UNION ALL SELECT id FROM below) there WHERE member OR subscribed <> '[]'`).all({ id: thread, me }).map(({ place, member, subscribed, added }) => ({ place, member: member === 1, subscribed: JSON.parse(subscribed), added: added === 1 }));
  }

  // Who subscribed to what this agent writes right under a place.
  subscribers(maker, id) {
    return this.db.prepare(`${UP} SELECT DISTINCT s.agent FROM up JOIN subscriptions s ON s.place = up.id
      WHERE s.which IN ('all', format('s%d', :maker)) OR (s.which = 'posts' AND up.id = :id) OR (s.which = 'members' AND EXISTS (SELECT 1 FROM ${MEMBERS} WHERE place = up.id AND agent = :maker))`).all({ id, maker }).map(({ agent }) => agent);
  }

  // An agent was shown these posts, so none of them is new to it any more, and these
  // places. Beside each post it has read up to the first that is still new to it, and of those behind that one only what it was shown.
  read(me, { posts, places = [] }) {
    if (!Array.isArray(posts) || !Array.isArray(places)) throw invalid('What was read is a list of posts, and one of places.');
    const shown = posts.map((one) => {
      const { id, kind } = this.find(one);
      if (kind !== 'post') throw invalid(`${one} is no post.`);
      return { id, under: this.above(id) };
    });
    for (const [place, beside] of Map.groupBy(shown, ({ under }) => under)) {
      this.db.prepare('INSERT OR IGNORE INTO seen SELECT ?, value FROM json_each(?)').run(me, JSON.stringify(beside.map(({ id }) => id)));
      const next = `SELECT min(p.id) FROM posts p JOIN places w USING (id) WHERE p.under = :id AND ${UNREAD} AND NOT EXISTS (SELECT 1 FROM notices WHERE post = p.id AND agent = :me)`;
      const { read } = this.db.prepare(`SELECT max(id) AS read FROM posts WHERE under = :id AND id < coalesce((${next}), id + 1)`).get({ id: place, me });
      if (read) this.stand(place, me, { read });
      this.db.prepare('DELETE FROM seen WHERE agent = ? AND post <= ? AND post IN (SELECT id FROM posts WHERE under = ?)').run(me, read, place);
    }
    const there = places.map((one) => this.find(one).id);
    this.knows(me, shown.map(({ id }) => id));
    this.seenThere(me, there, shown.map(({ id }) => id));
    return {};
  }

  // An agent knows of these posts, which were told to it by themselves.
  knows(me, posts) {
    this.db.prepare('UPDATE notices SET read = 1 WHERE agent = ? AND post IN (SELECT value FROM json_each(?))').run(me, JSON.stringify(posts));
  }

  // An agent knows that it was added to these places, and that something ended or was chosen there and at these posts.
  seenThere(me, places, posts = []) {
    this.db.prepare('UPDATE standings SET added_by = NULL WHERE agent = ? AND place IN (SELECT value FROM json_each(?))').run(me, JSON.stringify(places));
    this.db.prepare('UPDATE waits SET unseen_by = NULL WHERE unseen_by = ? AND post IN (SELECT value FROM json_each(?))').run(me, JSON.stringify([...places, ...posts]));
    this.db.prepare('UPDATE chosen SET unseen = 0 WHERE unseen AND question IN (SELECT questions.id FROM questions JOIN places ON places.id = post WHERE maker = ? AND post IN (SELECT value FROM json_each(?)))').run(me, JSON.stringify([...places, ...posts]));
  }

  // These posts count as read, and nothing beside them that is told to this agent by itself.
  pass(me, posts) {
    this.knows(me, posts.map(({ id }) => id));
    for (const [place, beside] of Map.groupBy(posts, (post) => post.place)) this.stand(place, me, { read: beside.at(-1).id });
  }

  above = (post) => this.db.prepare('SELECT under FROM posts WHERE id = ?').get(post).under;
  last = (id) => this.db.prepare('SELECT max(id) AS last FROM posts WHERE under = ?').get(id).last;

  // Sets where an agent stands with a place; what isn't given stays as it is. Whoever follows a work follows nothing in it alone.
  stand(place, agent, { member = null, read = null } = {}) {
    if (member) this.db.prepare('UPDATE standings SET member = NULL WHERE agent = ? AND member AND place IN (SELECT work FROM within WHERE whole = ?)').run(agent, place);
    this.db.prepare(`INSERT INTO standings (place, agent, member, read) VALUES (:place, :agent, :member, coalesce(:read, ${NOTHING}))
      ON CONFLICT DO UPDATE SET member = coalesce(:member, member), read = max(read, coalesce(:read, read)), added_by = iif(:read IS NULL, added_by, NULL)`).run({ place, agent, member, read });
  }

  // What an agent keeps at hand in its list: what it `pinned` stands before all else there, and a `group` stands together, also where another agent put it there, which is `by`.
  pin(me, id, isPinned) {
    this.stand(id, me);
    this.db.prepare('UPDATE standings SET pinned = ? WHERE place = ? AND agent = ?').run(Number(isPinned), id, me);
  }

  group(me, id, name, by = null) {
    this.stand(id, me);
    this.db.prepare('UPDATE standings SET grouped = ?, grouped_by = ? WHERE place = ? AND agent = ?').run(name, by, id, me);
  }

  // Up to where an agent has read right at a place, also back.
  readTo(agent, place, read) {
    this.stand(place, agent);
    this.db.prepare('UPDATE standings SET read = ? WHERE place = ? AND agent = ?').run(read, place, agent);
    this.db.prepare('UPDATE notices SET read = post <= ? WHERE agent = ? AND post IN (SELECT id FROM posts WHERE under = ?)').run(read, agent, place);
    this.db.prepare('DELETE FROM seen WHERE agent = ? AND post IN (SELECT id FROM posts WHERE under = ?)').run(agent, place);
  }

  rootOf = (id) => this.paths([id]).root(id);

  mustBeOpen(id) {
    const root = this.rootOf(id);
    if (root.isClosed) throw conflict(`${root} is closed. Open a new one and name it there.`);
  }

  // Deletes these for good, with all that stands in them.
  delete(ids) {
    this.db.prepare(`WITH RECURSIVE old (id) AS (SELECT value FROM json_each(?) UNION ALL SELECT p.id FROM old JOIN posts p ON p.under = old.id UNION ALL SELECT works.id FROM old JOIN works ON whole = old.id)
      DELETE FROM places WHERE id IN (SELECT id FROM old UNION ALL SELECT q.id FROM old JOIN questions q ON q.post = old.id)`).run(JSON.stringify(ids));
  }

  // The posts right at a place that are new to an agent.
  unread(me, id) {
    return this.db.prepare(`SELECT p.id FROM posts p JOIN places w USING (id) WHERE p.under = :id AND ${UNREAD}`).all({ id, me }).map((one) => one.id);
  }
}
