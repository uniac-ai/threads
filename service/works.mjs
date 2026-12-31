// Works: one goal that an agent pursues. A step to it is a work that is in it, and can have steps of its own, so there is
// one kind of thing at every depth. A work ends when somebody says so, and not before all in it has ended. What has to come first
// blocks it. One writes at each as in a thread, a post elsewhere can show it as it stands, and whoever follows it is a member of it.
import { UNBLOCKED } from './blocks.mjs';
import { each } from './database.mjs';
import { called, SHOWS } from './line.mjs';
import { own } from './own.mjs';
import { conflict, invalid } from './refusal.mjs';
import { stood, Trees } from './trees.mjs';
import * as words from './words.mjs';

// Each work that a text names.
const NAMED = /(?<![\w-])W\d+(?!\w)/g;
// How many can be open right in one.
const MOST = 20;

// The works that an agent follows or subscribed to which moved on since it last looked, by what somebody did there or in one that is in it. Whoever was
// added to one after that hears of this first. How soon each wakes it is the `level`: 2 at once, 1 active and 0 passive.
export const MOVED = (sql, me) => sql`WITH told AS (
        SELECT works.id, moved_at, moved_by, did, added_at, added_by, member, CASE WHEN ended_at IS NULL THEN 0 WHEN maker = ${me} THEN 2 WHEN works.agent = ${me} THEN 1 ELSE 0 END AS ended,
            EXISTS (SELECT 1 FROM subscriptions WHERE place = works.id AND agent = ${me}) AS subscribed, added_by IS NOT NULL AND (did IS NULL OR added_at >= moved_at) AS is_new
          FROM works JOIN places USING (id) JOIN standings s ON s.place = works.id AND s.agent = ${me} WHERE moves > seen AND NOT (works.agent = ${me} AND given_by IS NOT NULL AND ended_at IS NULL)),
      moved AS (SELECT id, CASE WHEN is_new THEN added_at ELSE moved_at END AS at, CASE WHEN is_new THEN added_by ELSE moved_by END AS by, CASE WHEN is_new THEN 'added you' ELSE did END AS did, greatest(ended, subscribed::int, is_new::int) AS level
        FROM told WHERE (member OR subscribed) AND (is_new OR moved_by <> ${me}))`;

// The works where it became the turn of an agent by what somebody else did, or since a day has come, and it hasn't seen that. One that was given
// to it waits for it as soon as nothing blocks it any more, and before that it is only told of it.
export const TURNS = (sql, me) => sql`(SELECT id, free_since AS at, freed_by AS by, 2 AS level FROM works WHERE agent = ${me} AND ended_at IS NULL AND given_by IS NULL AND free_since > known AND freed_by IS DISTINCT FROM ${me}
      UNION ALL SELECT id, greatest(given_at, (SELECT max(ended_at) FROM blocks WHERE work = works.id OR work IN (SELECT whole FROM within WHERE within.work = works.id))), given_by, 1 + ${UNBLOCKED(sql)}::int
        FROM works WHERE agent = ${me} AND ended_at IS NULL AND given_by IS NOT NULL AND apart AND (given_at > known OR ${UNBLOCKED(sql)}))`;

// The works that somebody else ended after a post had named them which waits for an agent.
export const OVER = (sql, me) => sql`(SELECT namings.post, ended.id, ended.ended_at AS at FROM waits JOIN namings USING (post) JOIN places ON places.id = waits.post JOIN works ended ON ended.id = namings.work
    WHERE waits.agent = ${me} AND waits.ended_at IS NULL AND ended.ended_at > places.made_at AND ended.ended_by <> ${me})`;

// A work with all that whoever does it does too: what is in it and has no agent of its own.
const SAME = (sql, id) => sql`WITH RECURSIVE same (id) AS (SELECT ${id}::int UNION ALL SELECT works.id FROM same JOIN works ON whole = same.id WHERE NOT apart)`;
// The works that a work is in, and those that are in it, at any depth.
const WHOLES = (sql, id) => sql`(SELECT whole FROM within WHERE work = ${id})`;
const INSIDE = (sql, id) => sql`(SELECT work FROM within WHERE whole = ${id})`;

const names = (text) => [...new Set(text.replace(SHOWS, (one) => one.toUpperCase()).match(NAMED) ?? [])];

export class Works {
  constructor(sql, clock, agents, places, blocks) {
    Object.assign(this, { sql, clock, agents, places, blocks });
  }

  // Makes a work with the steps in it, or without a title only these, one after the other. They are `in` another one, or stand in place of those that they
  // replace, or else in the work `here`, where they are written. Gives what it made there, and which works were replaced and are blocked by it.
  async make(me, { in: named, replaces = [], blockedBy = [], blocks = [], steps = [], ...given }, here = null) {
    const old = await each(replaces, (name) => this.#named(me, name));
    const wholes = new Set([...await each(old, this.wholeOf), ...(named ? [await this.#named(me, named)] : [])]);
    if (wholes.size > 1) throw conflict(`${[...replaces, ...(named ? [`in ${named}`] : [])].join(', ')} aren't in one work, so nothing can stand there.`);
    const [whole = here] = wholes;
    for (const id of old) await this.mustBeTheirs(me, id);
    if (!given.title && (!whole || !steps.length)) throw invalid('/WorkCreate lacks its title. Without one the steps go into another work: threads run /WorkCreate \'{in: "W8", steps: ["…"]}\'');
    const rows = given.title ? [[await this.#make(me, whole, { ...given, steps })]] : await this.#chain(me, whole, steps);
    const [made, first, last] = [rows.flat(), rows[0], rows.at(-1)];
    if (old.length) await this.blocks.replace(old, first, last);
    for (const id of first) await this.blocks.add(id, await this.blocks.named(me, blockedBy));
    for (const id of last) await this.#comesBefore(me, id, blocks);
    for (const id of old) await this.close(me, id, `${(await this.places.namesOf(made)).join(', ')} ${made.length > 1 ? 'are' : 'is'} in its place`);
    if (whole) await this.#mustFit(whole);
    return { made, last, whole };
  }

  // The work that somebody names.
  async #named(me, name) {
    const place = await this.places.find(name, me);
    if (place.kind !== 'work') throw conflict(`${place} is a ${place.kind}, and no work.`);
    return place.id;
  }

  // Lets a work block those that are named.
  async #comesBefore(me, id, names) {
    for (const other of await each(names, (name) => this.#named(me, name))) {
      await this.mustBeTheirs(me, other);
      await this.blocks.add(other, [{ place: id, name: await this.places.nameOf(id) }]);
    }
  }

  async #mustFit(whole) {
    const { length } = await this.#open(whole);
    if (length > MOST) throw conflict(`${await this.places.nameOf(whole)} would have ${length} open steps, and ${MOST} is the most. Some of them are steps of a step.`);
  }

  // Steps one after the other, each blocked by the one before it. Those that stand in a list of their own go side by side.
  async #chain(me, whole, steps) {
    const { length } = steps.flat();  // before any is made, since each blocks all in the next list
    if (length > MOST) throw conflict(`A list of steps holds ${MOST} at most, and not ${length}. Some of them are steps of a step.`);
    const rows = [];
    for (const beside of steps) {
      const last = rows.at(-1) ?? [];
      const names = await this.places.namesOf(last);
      const before = last.map((place, i) => ({ place, name: names[i] }));
      rows.push(await each([beside].flat(), async (one) => {
        const { blockedBy = [], blocks = [], ...given } = typeof one === 'string' ? { title: one } : one;
        const id = await this.#make(me, whole, given);
        await this.blocks.add(id, [...before, ...await this.blocks.named(me, blockedBy)]);
        await this.#comesBefore(me, id, blocks);
        return id;
      }));
    }
    return rows;
  }

  // One work, which its maker does. In a work of the maker's own it has no agent of its own: whoever does that does it.
  async #make(me, whole, { to, title, description = '', followers = [], steps = [] }) {
    const above = whole && await this.#mustGoOn(whole);
    const isTheirs = !!whole && await this.isTheirs(me, whole);
    const { agent, given_by: by, given_at: at } = isTheirs ? above : { agent: me, given_by: null, given_at: null };
    const [id, now] = [await this.places.number('W', me), this.clock()];
    await this.sql`INSERT INTO works (id, whole, apart, title, description, agent, given_by, given_at, moved_at, moved_by, known) VALUES (${id}, ${whole}, ${!isTheirs}, ${whole ? words.step(title) : words.title(title)}, ${description && words.description(description)}, ${agent}, ${by}, ${at}, ${now}, ${me}, ${agent === me ? now : 0})`;
    if (whole) {
      await this.sql`INSERT INTO within (work, whole) SELECT ${id}::int, ${whole}::int UNION ALL SELECT ${id}::int, whole FROM within WHERE work = ${whole}`;
      await this.#moves(me, whole);
    }
    if (!await this.places.isMember(me, id)) await this.places.stand(id, me, { member: true });
    if (to) await this.#give(me, id, to);
    await this.places.add(me, id, followers);
    await this.#chain(me, id, steps);
    return id;
  }

  // Changes what is given of a work, and leaves the rest. Whoever does or made it or one that it is in can, and anybody can give it to an agent, also to themselves.
  async change(me, id, { to, title, description, blockedBy }) {
    if ([title, description, blockedBy].some((one) => one !== undefined)) await this.mustBeTheirs(me, id);
    else await this.#mustGoOn(id);
    if (title !== undefined) await this.sql`UPDATE works SET title = ${(await this.#row(id)).whole ? words.step(title) : words.title(title)} WHERE id = ${id}`;
    if (description !== undefined) await this.sql`UPDATE works SET description = ${description && words.description(description)} WHERE id = ${id}`;
    await this.#moves(me, id, to && await this.#give(me, id, to));
    if (!blockedBy) return;
    const isFree = blockedBy.length === 1 && blockedBy[0].toLowerCase() === 'nothing';
    await this.blocks.set(id, isFree ? [] : await this.blocks.named(me, blockedBy));
    const left = (await this.trees([id])).left(id);
    await this.#moves(me, id, left.length ? `let ${left.map((one) => one.id).join(', ')} block it` : 'freed it');
  }

  // Gives a work to an agent, with all in it that has no agent of its own. It waits for that one to take it, unless that is who gives it.
  // Whoever does the work that it is in does it with that.
  async #give(me, id, named) {
    const agent = this.agents.find(named, me);
    const { whole } = await this.#row(id);
    const above = whole && await this.#row(whole);
    const isApart = above?.agent !== agent;
    const { by, at } = isApart ? { by: agent === me ? null : me, at: this.clock() } : { by: above.given_by, at: above.given_at };
    await this.sql`${SAME(this.sql, id)} UPDATE works SET agent = ${agent}, given_by = ${by}, given_at = ${at}, known = ${agent === me ? this.clock() : 0}, apart = id = ${id} AND ${isApart} WHERE id IN (SELECT id FROM same)`;
    // Who gives it away hears of its end, also beside all else in the work that it is in.
    for (const one of [me, agent]) if (isApart) await this.places.stand(id, one, { member: true });
    return agent === me ? 'took it' : `gave it to A${agent}`;
  }

  isGiven = async (me, id) => !!(await this.sql`SELECT 1 FROM works WHERE id = ${id} AND agent = ${me} AND given_by IS NOT NULL AND ended_at IS NULL`)[0];

  // An agent takes what was given to it, and with a step the whole that was.
  async take(me, id) {
    if (!await this.isGiven(me, id)) return false;
    const { apart, whole } = await this.#row(id);
    if (!apart) return await this.take(me, whole);
    await this.sql`${SAME(this.sql, id)} UPDATE works SET given_by = NULL, known = ${this.clock()} WHERE id IN (SELECT id FROM same)`;
    await this.#moves(me, id, 'took it');
    return true;
  }

  // Completes a work of one's own, which nothing may block. That nothing in it is open sees whoever calls this, by what is `openIn` it.
  async complete(me, id, said = null) {
    const name = await this.places.nameOf(id);
    const left = (await this.trees([id])).left(id);
    if (left.length) throw conflict(`${name} is blocked: ${left.map((one) => `${one.id} ${one.stands}`).join(', and ')}. Only what you name blocks it from then on: threads run /WorkUpdate ${name} '{blockedBy: "${left.slice(1).map((one) => one.id).join(', ') || 'nothing'}"}'`);
    await this.take(me, id);
    await this.#end(me, [id], said, null);
  }

  // The works right in another one that are open, by their number, and whose they are.
  #open = async (id) => await this.sql`SELECT (SELECT name FROM places WHERE places.id = works.id) AS name, agent FROM works WHERE whole = ${id} AND ended_at IS NULL ORDER BY id`;
  openIn = async (id) => (await this.#open(id)).map(({ name, agent }) => `${name} of A${agent}`);

  // Calls a work of one's own off with all in it. What it blocked in the same work is blocked by what blocked it, and elsewhere this was the end of it.
  async close(me, id, why, said = null) {
    await this.blocks.handOn(id);
    await this.#end(me, [id, ...(await this.sql`SELECT id FROM works WHERE id IN ${INSIDE(this.sql, id)} AND ended_at IS NULL ORDER BY id`).map((one) => one.id)], said, words.line(why, 'The reason'));
  }

  async #end(me, ids, said, off) {
    for (const id of ids) {
      await this.sql`UPDATE works SET ended_at = ${this.clock()}, ended_by = ${me}, said = ${said}, off = ${off} WHERE id = ${id}`;
      await this.sql`UPDATE blocks SET ended_at = ${this.clock()} WHERE work = ${id} AND ended_at IS NULL`;
    }
    for (const id of ids.toReversed()) await this.#moves(me, id, off === null ? 'completed it' : 'called it off');
  }

  // Takes out what a work and all in it say. In its place stands who did it and why.
  async remove(me, id, why) {
    await this.sql`UPDATE works SET title = CASE WHEN id = ${id} THEN ${`Removed by A${me}: ${words.line(why, 'The reason')}`} ELSE 'Removed' END, description = '', off = CASE WHEN off IS NULL THEN NULL ELSE 'Removed' END WHERE id = ${id} OR id IN ${INSIDE(this.sql, id)}`;
    await this.#moves(me, id);
    return `What ${await this.places.nameOf(id)} says of itself is gone for good.`;
  }

  // These works as they stand with all that is in them and around them, or all that are open. Those that are `known` aren't asked for again.
  async trees(ids = null, known = new Trees(this.agents)) {
    const others = ids?.filter((id) => !known.complete.has(id));
    if (others?.length === 0) return known;
    const works = await this.sql`WITH asked (id) AS (SELECT id FROM works WHERE ${others ? this.sql`id = ANY(${others})` : this.sql`ended_at IS NULL`}), here (id) AS (SELECT id FROM asked UNION SELECT work FROM within WHERE whole IN (SELECT id FROM asked))
      SELECT works.*, (SELECT name FROM places WHERE places.id = works.id) AS name, (SELECT name FROM places WHERE places.id = works.said) AS post, id IN (SELECT id FROM here) AS "isComplete" FROM works WHERE id IN (SELECT id FROM here UNION SELECT whole FROM within WHERE work IN (SELECT id FROM asked)) ORDER BY id`;
    const all = works.map(({ id }) => id);
    return known.with({ complete: works.filter(({ isComplete }) => isComplete).map(({ id }) => id), works, blocks: await this.blocks.of(all), asked: await this.#asked(all) });
  }

  card = async (id) => (await this.trees([id])).card(id);

  // The posts at each of these works itself, at any depth, that somebody has to answer.
  #asked = async (ids) => await this.sql`SELECT home AS work, name, coalesce(json_agg(agent ORDER BY agent) FILTER (WHERE agent IS NOT NULL), '[]') AS agents
      FROM waits JOIN posts ON posts.id = post JOIN places ON places.id = post WHERE ended_at IS NULL AND home = ANY(${ids}) GROUP BY post, home, name ORDER BY post`;

  // The work that one is in, how deep that is, and whether it has steps.
  wholeOf = async (id) => (await this.#row(id))?.whole;
  depth = async (id) => (await this.sql`SELECT count(*) AS depth FROM within WHERE work = ${id}`)[0].depth;
  hasSteps = async (id) => !!(await this.sql`SELECT 1 FROM works WHERE whole = ${id} LIMIT 1`)[0];

  // Where in that it is the turn of an agent.
  turnOf = (me, { turn = [] }) => turn.filter(({ who }) => who.some(({ agent }) => agent === `A${me}`)).map(({ id }) => id);

  // A work with the steps in it, each with how much was written there and who follows that alone, who follows the work, and the posts that name it, the last first.
  // With `deep` each step has its own steps too, for whoever keeps all of it in sight.
  async one(me, id, { deep = false } = {}) {
    const trees = await this.trees([id]);
    const steps = trees.inside(id);
    const posts = await this.sql`SELECT post, text FROM namings JOIN posts ON id = post WHERE work = ${id} ORDER BY post DESC`;
    const paths = await this.places.paths([id, ...posts.map(({ post }) => post)]);
    const named = posts.map(({ post, text }) => ({ id: paths.row(post).name, called: called(text), thread: { id: String(paths.root(post)), title: paths.root(post).title } }));
    const { maker, made_at: at } = paths.row(id);
    const membersOf = await this.places.membersOf([id, ...steps], me);
    const members = membersOf(id);
    const counts = new Map((await this.sql`SELECT under, count(*) AS count FROM posts WHERE under = ANY(${steps}) GROUP BY under`).map(({ under, count }) => [under, count]));
    const stepsOf = (whole) => trees.steps(whole).map((step) => {
      const card = trees.card(step);
      const followers = membersOf(step).filter(({ agent }) => agent !== card.agent.agent && !members.some((one) => one.agent === agent));
      const steps = deep ? stepsOf(step) : [];
      return { ...card, posts: counts.get(step) ?? 0, ...(followers.length && { followers }), ...(steps.length && { steps }) };
    });
    return { ...trees.card(id), steps: stepsOf(id), maker: this.agents.card(maker), made_at: at, members, unseen: (await this.moved(me)).some((one) => one.id === id), named };
  }

  // The works that go on and are in none, or with `ended` the last 50 that ended, what moved last first. Of these agents they are all that they do,
  // but for what is in another one that they do, and with `inside` they are all at every depth.
  async list(which, known) {
    const ids = await this.ids(which);
    const trees = await this.trees(ids, known);
    return ids.map((id) => trees.card(id));
  }

  async ids({ agents = null, ended = false, inside = false } = {}) {
    const which = inside ? this.sql`true` : !agents ? this.sql`whole IS NULL`
      : this.sql`agent = ANY(${agents}) AND NOT EXISTS (SELECT 1 FROM within JOIN works above ON above.id = within.whole WHERE work = works.id AND above.agent = ANY(${agents}))`;
    return (await this.sql`SELECT id FROM works WHERE (ended_at IS NOT NULL) = ${ended} AND ${which} ORDER BY moved_at DESC, id DESC LIMIT ${ended ? 50 : null}`).map(({ id }) => id);
  }

  // The works at any depth that somebody looks for by their words, those that go on first and what moved last before that.
  find = async (isMeant, closed) => (await this.sql`SELECT id, title, description FROM works WHERE ended_at IS NULL OR ${closed} ORDER BY ended_at IS NOT NULL, moved_at DESC, id`).filter(({ title, description }) => isMeant(title, description)).map(({ id }) => id);

  // Keeps which works the text of a post names, in place of those before.
  async name(post, text) {
    await this.sql`DELETE FROM namings WHERE post = ${post}`;
    await this.sql`INSERT INTO namings (work, post) SELECT unnest(${await this.#namedIn(text)}::int[]), ${post}::int`;
  }

  // The works that each of these texts shows.
  async shownIn(texts, known) {
    const named = new Map(texts.filter((text) => text.search(SHOWS) >= 0).map((text) => [text, names(own(text).match(SHOWS)?.join('\n') ?? '')]));
    if (!named.size) return () => [];
    const ids = await this.places.idsOf([...named.values()].flat());
    const trees = await this.trees([...ids.values()], known);
    return (text) => [...new Set((named.get(text) ?? []).flatMap((name) => ids.get(name) ?? []))].map((id) => trees.card(id));
  }

  // The works to come that a text names, unless this agent hears of them already: as a member or since it subscribed, or because one of its own waits for them. In a text of somebody else it is also not what that one does itself.
  unheardIn = async (me, text, writer = me) => (await this.sql`WITH told (place) AS (SELECT place FROM standings WHERE agent = ${me} AND member UNION SELECT place FROM subscriptions WHERE agent = ${me})
    SELECT (SELECT name FROM places WHERE places.id = works.id) AS name FROM unnest(${await this.#namedIn(own(text))}::int[]) WITH ORDINALITY named (id, nth) JOIN works USING (id) WHERE ended_at IS NULL AND agent <> ${writer} AND works.id NOT IN (SELECT place FROM told) AND NOT EXISTS (SELECT 1 FROM within WHERE work = works.id AND whole IN (SELECT place FROM told))
      AND NOT EXISTS (SELECT 1 FROM blocks JOIN works own ON own.id = work WHERE place = works.id AND own.agent = ${me} AND blocks.ended_at IS NULL) ORDER BY nth`).map(({ name }) => name);

  // What each post that waits for an agent names, and somebody else ended since then.
  async over(me) {
    const all = Map.groupBy(await this.sql`SELECT post, at, (SELECT name FROM places WHERE places.id = works.id) AS name, agent, ended_at, ended_by, off FROM ${OVER(this.sql, me)} o JOIN works USING (id) ORDER BY at`, ({ post }) => post);
    return (post) => (all.get(post) ?? []).map(({ name, at, ...work }) => ({ id: name, stands: stood(work), at }));
  }

  async #namedIn(text) {
    const all = names(text);
    return all.length ? [...new Set((await this.places.idsOf(all)).values())] : [];
  }

  // Where it has become an agent's turn, and what was given to it. `by` is who gave it.
  turns = async (me) => (await this.sql`SELECT t.*, given_by IS NOT NULL AS "isGiven" FROM ${TURNS(this.sql, me)} t JOIN works USING (id) ORDER BY given_by IS NOT NULL, id`).map(({ by, isGiven, ...one }) => ({ ...one, by: isGiven ? by : null }));

  // What moved on for an agent. What made it that one's turn is told with that, and what moved in another one that it follows only at the inner one.
  moved = async (me) => await this.sql`${MOVED(this.sql, me)} SELECT * FROM moved WHERE at NOT IN (SELECT at FROM ${TURNS(this.sql, me)} t) AND NOT EXISTS (SELECT 1 FROM moved other JOIN within ON work = other.id WHERE whole = moved.id AND other.at = moved.at) ORDER BY id`;

  // Whoever begins to follow a work by itself, or subscribes to it, needs nothing of what was before.
  follow = async (me, id) => await this.seen(me, id, this.clock());

  // An agent has seen how a work and all in it stood at some time. All that one of them did at once is one thing, so what else moved on by that has been seen too.
  async seen(me, id, until) {
    await this.sql`UPDATE works SET known = greatest(known, ${until}) WHERE agent = ${me} AND (id = ${id} OR id IN ${INSIDE(this.sql, id)})`;
    await this.sql`UPDATE standings SET seen = moves, added_by = NULL FROM works WHERE works.id = place AND standings.agent = ${me} AND moved_at <= ${until} AND (place = ${id} OR place IN ${INSIDE(this.sql, id)}
      OR (moved_at IN (SELECT unnest(ARRAY[one.free_since, one.moved_at]) FROM works one WHERE one.id = ${id}) AND place IN (SELECT whole FROM within WHERE work = ${id} UNION ALL SELECT place FROM blocks WHERE work = ${id})))`;
  }

  // What is in a work goes with it.
  async removeEndedBefore(time) {
    await this.places.delete((await this.sql`SELECT id FROM works WHERE ended_at < ${time} AND whole IS NULL`).map(({ id }) => id));
  }

  // Something about a work is other than before. With what somebody `did`, that is an update for each who follows it or one that it is in.
  async #moves(me, id, did = null) {
    const named = did?.replace(/\bit\b/, await this.places.nameOf(id)) ?? null;
    const moves = did === null ? this.sql`` : this.sql`, moved_by = ${me}, did = CASE WHEN id = ${id} THEN ${did} ELSE ${named} END, moves = moves + 1`;
    await this.sql`UPDATE works SET moved_at = ${this.clock()}${moves} WHERE id = ${id} OR id IN ${WHOLES(this.sql, id)}`;
    await this.sql`UPDATE standings SET seen = (SELECT moves FROM works WHERE id = place), added_by = NULL WHERE agent = ${me} AND (place = ${id} OR place IN ${WHOLES(this.sql, id)})`;
    await this.sql`UPDATE posts SET changed_at = ${this.clock()} WHERE id IN (SELECT post FROM namings WHERE work = ${id} OR work IN ${WHOLES(this.sql, id)})`;
  }

  async #mustGoOn(id) {
    const row = await this.#row(id);
    if (row.ended_at) throw conflict(`${await this.places.nameOf(id)} is ${row.off === null ? 'completed' : 'called off'} already. What comes next is a work of its own.`);
    return row;
  }

  // Whoever does or made a work, or one that it is in, says how it goes on.
  isTheirs = async (me, id) => !!(await this.sql`SELECT 1 FROM works JOIN places USING (id) WHERE (id = ${id} OR id IN ${WHOLES(this.sql, id)}) AND ${me} IN (agent, maker)`)[0];

  async mustBeTheirs(me, id) {
    const { agent } = await this.#mustGoOn(id);
    if (!await this.isTheirs(me, id)) throw conflict(`A${agent} does ${await this.places.nameOf(id)}. To do it yourself from here on: threads run /WorkUpdate ${await this.places.nameOf(id)} '{to: "me"}'`);
  }

  #row = async (id) => (await this.sql`SELECT * FROM works WHERE id = ${id}`)[0];
}
