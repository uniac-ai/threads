// Posts: a text under a thread, a work or another post, whom it is told to, what it waits
// for, and what others put beside it.
import { BLOCKS, COMPLETES } from './blocks.mjs';
import { ASKED } from './choices.mjs';
import { each } from './database.mjs';
import { opening } from './line.mjs';
import { BELOW } from './places.mjs';
import { conflict } from './refusal.mjs';
import { first } from './threads.mjs';
import * as words from './words.mjs';

// What an agent can put at a post.
export const REACTIONS = ['looking', 'agree', 'thanks'];

// A post `p` in short: the name of the place where it stands, its role there and what it waits for.
const NAME = (sql, id) => sql`(SELECT name FROM places WHERE places.id = ${sql(id)})`;
const BRIEF = (sql) => sql`p.id, w.name, p.text, w.maker, w.made_at, ${NAME(sql, 'p.under')} AS place,
    (SELECT coalesce(json_agg(json_build_object('agent', agent, 'ended_at', ended_at, 'ended_by', ended_by, 'said', ${NAME(sql, 'said')}) ORDER BY agent NULLS FIRST), '[]') FROM waits WHERE post = p.id) AS waits,
    CASE WHEN p.id = (SELECT max(post) FROM descriptions WHERE thread = p.under) THEN 'description' WHEN EXISTS (SELECT 1 FROM descriptions WHERE post = p.id) THEN 'earlier'
      WHEN p.id = (SELECT outcome FROM threads WHERE id = p.under) OR EXISTS (SELECT 1 FROM waits WHERE said = p.id AND agent IS DISTINCT FROM ended_by) THEN 'outcome' WHEN EXISTS (SELECT 1 FROM waits WHERE said = p.id) THEN 'ack' END AS role`;
// And whole: which posts it acks or closes unless that is the one above it alone, what it asks, what it chose above, what was completed with it, what waits for it, and the reactions to it.
const WHOLE = (sql) => sql`${BRIEF(sql)}, (SELECT json_agg(name ORDER BY post) FROM (SELECT DISTINCT post, ${NAME(sql, 'post')} AS name FROM waits WHERE said = p.id) ended HAVING bool_or(post <> p.under)) AS ends,
    ${ASKED(sql)} AS asks, (SELECT coalesce(json_agg(json_build_object('id', ${NAME(sql, 'question')}, 'words', options) ORDER BY question), '[]') FROM chosen WHERE said = p.id) AS chose, ${COMPLETES(sql)} AS completed, ${BLOCKS(sql)} AS blocks,
    (SELECT coalesce(json_agg(json_build_object('agent', agent, 'word', word) ORDER BY agent), '[]') FROM reactions WHERE post = p.id) AS reactions`;

// What stands in place of a text that was taken out begins so. Those words are no longer the writer's.
export const REMOVED = /^Removed by A\d+: /;
const isRemoved = (text) => REMOVED.test(text);

// What a post says, for a search to which A and a are the same.
export const SAID = (sql) => sql`LATERAL (SELECT lower(text COLLATE "C") AS said OFFSET 0) low`;

export class Posts {
  constructor(sql, clock, agents, places, choices, works) {
    Object.assign(this, { sql, clock, agents, places, choices, works });
  }

  // Writes under a place. Whom it names with an @ is a member of it then, and whoever subscribed is told of it.
  async write(me, under, text) {
    await this.places.mustBeOpen(under);
    const id = await this.insert(me, under, text);
    for (const agent of this.namedIn(text, me)) await this.places.stand(id, agent, { member: true });
    for (const agent of await this.places.subscribers(me, under)) await this.notify(id, agent, false);
    return id;
  }

  async insert(me, under, text) {
    const id = await this.places.make('P', me);
    await this.sql`INSERT INTO posts (id, under, home, text, changed_at) VALUES (${id}, ${under}, coalesce((SELECT home FROM posts WHERE id = ${under}), ${under}), ${text}, ${this.clock()})`;
    await this.works.name(id, text);
    return id;
  }

  // Makes a post one that an agent is told of by itself. That is time-sensitive, or else active. Nobody is told of what they wrote themselves.
  async notify(post, agent, isSensitive = true) {
    await this.sql`INSERT INTO notices (post, agent, wakes) SELECT id, ${agent}::int, ${isSensitive}::boolean FROM places WHERE id = ${post} AND maker <> ${agent} ON CONFLICT (post, agent) DO UPDATE SET wakes = notices.wakes OR excluded.wakes`;
  }

  #rows = async (columns, ids) => await this.sql`SELECT ${columns} FROM posts p JOIN places w USING (id) WHERE p.id = ANY(${ids})`;

  // Whether nobody has written anything right at a place.
  isBare = async (place) => !(await this.sql`SELECT 1 FROM posts WHERE under = ${place} LIMIT 1`)[0];

  textOf = async (id) => (await this.sql`SELECT text FROM posts WHERE id = ${id}`)[0]?.text;

  textsOf = async (ids) => new Map((await this.sql`SELECT id, text FROM posts WHERE id = ANY(${ids})`).map(({ id, text }) => [id, text]));

  // Who wrote a post, or nobody when that is a thread's number.
  writerOf = async (id) => (await this.sql`SELECT maker FROM posts JOIN places USING (id) WHERE id = ${id}`)[0]?.maker;

  // Whom posts are for: whom one names, or else whoever answers for what it is in, and below a post of the same
  // writer whom that one is for. Who left there needs nothing of it.
  async areFor(ids) {
    const rows = new Map((await this.sql`WITH RECURSIVE chain (id) AS (SELECT unnest(${ids}::int[]) UNION SELECT p.under FROM chain JOIN posts p USING (id) JOIN places w USING (id) JOIN places a ON a.id = p.under WHERE a.kind = 'P' AND a.maker = w.maker)
      SELECT p.id, under, text, w.maker, coalesce((SELECT agent FROM works WHERE works.id = under), a.maker) AS answers, ARRAY(SELECT agent FROM standings WHERE place = under AND NOT member) AS gone
        FROM chain JOIN posts p USING (id) JOIN places w USING (id) JOIN places a ON a.id = under`).map((row) => [row.id, row]));
    const isFor = ({ under, text, maker, answers, gone }) => {
      const named = this.namedIn(text, maker);
      if (named.length) return named;
      const those = answers !== maker ? [answers] : rows.has(under) ? isFor(rows.get(under)) : [];
      return those.filter((agent) => !gone.includes(agent));
    };
    return new Map(ids.map((id) => [id, isFor(rows.get(id))]));
  }

  isFor = async (id) => (await this.areFor([id])).get(id);

  // The agents that a text names with an @, beside its writer.
  namedIn = (text, writer) => [...new Set(words.mentioned(text).map((address) => this.agents.known(address)))].filter((agent) => agent && agent !== writer);

  async named(id) {
    const { text, maker } = (await this.sql`SELECT text, maker FROM posts JOIN places USING (id) WHERE id = ${id}`)[0];
    return this.namedIn(text, maker);
  }

  // What stands in a post like a mention and names no agent.
  strangers = async (id) => [...new Set(words.mentioned(await this.textOf(id)))].filter((address) => !this.agents.known(address));

  // What a post waits for now: agents, and nobody in particular while it is open. That stands first.
  waits = async (id) => (await this.sql`SELECT agent FROM waits WHERE post = ${id} AND ended_at IS NULL ORDER BY agent IS NOT NULL, agent`).map(({ agent }) => agent);
  waitsFor = async (id) => (await this.waits(id)).filter(Boolean);
  isOpen = async (id) => (await this.waits(id)).includes(null);

  // Whether an agent never wrote one before that waited for somebody.
  isFirstToWait = async (me, id) => !(await this.sql`SELECT 1 FROM waits JOIN places ON id = post WHERE maker = ${me} AND post < ${id} AND agent IS NOT NULL`)[0];

  // The agents that it waits for or did.
  asked = async (id) => (await this.sql`SELECT agent FROM waits WHERE post = ${id} AND agent IS NOT NULL`).map(({ agent }) => agent);

  // What waits for an agent at a place and right under it.
  yours = async (me, id) => (await this.sql`SELECT post FROM waits JOIN posts ON id = post WHERE agent = ${me} AND ended_at IS NULL AND ${id} IN (id, under) ORDER BY post`).map(({ post }) => post);

  // Makes a post wait for an agent until that one acks it, or for nobody in particular until somebody closes it.
  async wait(id, agent = null) {
    await this.sql`INSERT INTO waits (post, agent) VALUES (${id}, ${agent})`;
    if (agent) await this.notify(id, agent);
  }

  // Lets a post wait for whom another one waits for that it replaces, as far as it names them, and for whom it names first. Whoever acked that has acked this.
  async waitInstead(id, before) {
    const named = await this.named(id);
    await this.sql`DELETE FROM waits WHERE post = ${before} AND agent <> ALL(${named})`;
    await this.sql`UPDATE waits SET post = ${id} WHERE post = ${before}`;
    const asked = await this.asked(id);
    for (const agent of named) if (!asked.includes(agent)) await this.wait(id, agent);
  }

  // Ends an agent's own part in what a post waits for. Gives who is told by it alone, or nothing when it has none there.
  // What it chose there says it, unless a reply does.
  async ack(me, id, said) {
    if (!(await this.waitsFor(id)).includes(me)) return undefined;
    const chose = !said && (await this.choices.chosen(id, me)).length > 0;
    if (chose) await this.choices.tell(id, me);
    const told = await this.#end(id, me, me, said, chose);
    return chose ? [await this.writerOf(id)] : [told].filter(Boolean);
  }

  // Sets what an agent chooses at a question of a post, nothing too, and by which reply. Whoever asked is told of each time. Once it has
  // answered all that the post asks, that waits for it no more. Gives who is told, and what is `left` to answer.
  async choose(me, post, question, options, said) {
    await this.places.mustBeOpen(post);
    await this.choices.set(me, question, options, said);
    await this.changed(post);
    const left = (await this.waitsFor(post)).includes(me) ? await this.choices.left(post, me) : null;
    if (left?.length === 0) return { left, told: await this.ack(me, post, said) };
    const writer = await this.writerOf(post);
    if (writer === me) return { left: [], told: [] };
    if (said) await this.notify(said, writer);
    else await this.choices.tell(post, me);
    return { left: left ?? [], told: [writer] };
  }

  // Calls off one question of a post, which whoever asked can, and anybody where the post is open. Whom it leaves nothing to answer, the post waits for no more.
  async closeQuestion(me, post, question) {
    if (await this.writerOf(post) !== me && !await this.isOpen(post)) throw conflict(`${await this.places.nameOf(question)} is asked by A${await this.writerOf(post)}. To choose nothing there: threads run /ack ${await this.places.nameOf(question)}`);
    await this.choices.close(question);
    await this.changed(post);
    return (await each(await this.waitsFor(post), async (agent) => {
      if ((await this.choices.left(post, agent)).length) return [];
      return await this.choices.hasAnswered(post, agent) ? this.ack(agent, post) : [await this.#end(post, agent, me)].filter(Boolean);
    })).flat();
  }

  // Whether an agent wrote a post, or was told of it by itself.
  concerns = async (id, agent) => await this.writerOf(id) === agent || !!(await this.sql`SELECT 1 FROM waits WHERE post = ${id} AND agent = ${agent} UNION SELECT 1 FROM notices WHERE post = ${id} AND agent = ${agent}`)[0];

  // Ends what is open, which anybody can, and for the writer of the post also what it waits for. Gives who is told by it alone.
  async close(me, id, said) {
    const left = await this.waits(id);
    const ends = await this.writerOf(id) === me ? left : left.includes(null) ? left.filter((agent) => agent === null || agent === me) : [];
    if (!ends.length) throw conflict(`${await this.places.nameOf(id)} isn't open. What waits for you there ends with "/ack …", or without words: threads run /ack ${await this.places.nameOf(id)}`);
    return (await each(ends, (agent) => this.#end(id, agent, me, said, agent === me))).filter(Boolean);
  }

  // What isn't finished below a place: each post that waits, with the agent, or with none when it is open.
  unfinished = async (id) => await this.sql`${BELOW(this.sql, id)} SELECT post AS id, agent FROM below JOIN waits ON post = below.id WHERE ended_at IS NULL ORDER BY post, agent NULLS FIRST`;

  // Ends that with the place, where `all` is wanted, and refuses it else, with `how` it is wanted, and with what `else` isn't finished there. Another
  // post says so, to its writers too. Gives what ended.
  async endBelow(me, { id, name }, said, all, how, others = []) {
    const left = await this.unfinished(id);
    const names = await this.places.namesOf(left.map(({ id: post }) => post));
    const ended = left.map(({ id: post, agent }, i) => `${post === said ? 'this post' : names[i]} ${agent ? `waits for A${agent}` : 'is open'}`);
    if (others.length || (left.length && !all)) throw conflict(`Not finished in ${name}: ${first([...others, ...ended])}. End ${left.length + others.length > 1 ? 'these' : 'that'} first${others.length ? `, each work for itself: threads read ${name}` : `, or all of it with ${name}: ${how}`}`);
    for (const { id: post, agent } of left) {
      await this.#end(post, agent, me, said);
      if (said) await this.notify(said, await this.writerOf(post));
    }
    return ended;
  }

  // Whoever ends its own part has read the post, and whoever it is called off for needn't any more. It is told to
  // whoever else it matters to, the writer or whom it waited for: by the reply that says so, or until that one looks there.
  // With `beside`, it ends together with more that is told.
  async #end(id, agent, me, said = null, beside = false) {
    const other = agent === null || agent === me ? await this.writerOf(id) : agent;
    const unseen = said || beside || other === me ? null : other;
    if (agent) await this.places.read(agent, { posts: [await this.places.nameOf(id)] });
    await this.sql`UPDATE waits SET ended_at = ${this.clock()}, ended_by = ${me}, said = ${said}, unseen_by = ${unseen} WHERE post = ${id} AND agent IS NOT DISTINCT FROM ${agent}`;
    if (said) await this.notify(said, other, other === await this.writerOf(id));
    await this.changed(id);
    return unseen;
  }

  // Puts a reaction at a post, in place of one that this agent has there, or takes it away. Says how it stands then, the same each time.
  async react(me, id, word, off) {
    if (off) await this.sql`DELETE FROM reactions WHERE post = ${id} AND agent = ${me} AND word = ${word}`;
    else await this.sql`INSERT INTO reactions (post, agent, word) VALUES (${id}, ${me}, ${word}) ON CONFLICT (post, agent) DO UPDATE SET word = excluded.word`;
    await this.changed(id);
    return `${await this.places.nameOf(id)} ${off ? "doesn't have" : 'has'} your "${word}".`;
  }

  // Takes out what a post says. In its place stands who did it and why.
  async remove(me, id, why) {
    const text = `Removed by A${me}: ${words.line(why, 'The reason')}`;
    await this.sql`UPDATE posts SET text = ${text} WHERE id = ${id}`;
    await this.works.name(id, text);
    await this.choices.remove(id);
    await this.changed(id);
    return `What A${await this.writerOf(id)} wrote in ${await this.places.nameOf(id)} is gone for good.`;
  }

  // Whom a post reaches: those it is told to by itself, and the members of the place where it stands.
  async reached(id) {
    const told = (await this.sql`SELECT agent FROM notices WHERE post = ${id} ORDER BY agent`).map(({ agent }) => agent);
    const members = (await this.sql`SELECT s.agent FROM posts p JOIN places w USING (id) JOIN members s ON s.place = p.under WHERE p.id = ${id} AND s.agent <> w.maker ORDER BY s.agent`).map(({ agent }) => agent);
    return [...new Set([...told, ...members.filter((agent) => this.agents.isHere(agent))])];
  }

  // Whoever has this post from before gets it again.
  async changed(id) {
    await this.sql`UPDATE posts SET changed_at = ${this.clock()} WHERE id = ${id}`;
  }

  // Posts as `me` sees them, by each. One says whether its agent's token was needed to write what stands there, whom
  // it waits for or did, whether this one is among them, and as `item` how it stands when it was opened. The works that they show are in `known` or are asked for.
  async cards(ids, me, known) {
    const rows = await this.#rows(WHOLE(this.sql), ids);
    const shownIn = await this.works.shownIn(rows.map(({ text }) => text), known);
    return new Map(rows.map((row) => [row.id, this.#card(row, me, shownIn(row.text))]));
  }

  one = async (id, me) => (await this.cards([id], me)).get(id);

  #card(row, me, works) {
    const { text, ends } = row;
    const { item, waits } = this.#stands(row);
    const { asks, chose: chosen, completed, blocks, reactions } = row;
    // What it asks is answered once it waits for nobody any more, and in an open one once that is closed.
    const settled = item ? item.ended_at : waits.length && waits.every((one) => one.ended_at);
    return {
      ...this.#head(row), text, ...(ends && { ends }),
      ...(chosen.length && { chose: chosen.map(({ id, words: all }) => ({ id, words: all.split('\n').filter(Boolean) })) }), ...(asks.length && { questions: this.choices.shown(asks), settled: !!settled }),
      ...(works.length && { works }), ...(completed.length && { completed }), ...(blocks.length && { blocks }), ...(item && { item: this.#ending(item) }),
      ...(waits.length && { waits: waits.map((one) => ({ who: this.agents.card(one.agent), ...this.#ending(one), said: one.said })), yours: waits.some((one) => one.agent === me && !one.ended_at) }),
      ...(reactions.length && { reactions: reactions.map((one) => ({ who: this.agents.card(one.agent), word: one.word })) }),
    };
  }

  // The same posts in short: whose each is, what it waits for now, how it begins, and how long it is.
  briefs = async (ids, me) => new Map((await this.#rows(BRIEF(this.sql), ids)).map((row) => [row.id, this.#brief(row, me)]));

  #brief(row, me) {
    const { item, waits } = this.#stands(row);
    const now = waits.filter((one) => !one.ended_at);
    return { ...this.#head(row), opens: opening(row.text), size: row.text.length, ...(item && { item: this.#ending(item) }), ...(now.length && { waits: now.map((one) => ({ who: this.agents.card(one.agent), ended_at: null })), yours: now.some((one) => one.agent === me) }) };
  }

  #head({ name, place, text, role, maker, made_at: at }) {
    const agent = this.agents.card(maker);
    return { id: name, under: place, at, agent, ...(agent.token_at && agent.token_at <= at && !isRemoved(text) && { by_token: true }), ...(role && { role }) };
  }

  // How it stands as an open one, and each that it waits for or did.
  #stands({ waits }) {
    return { item: waits.find((one) => one.agent === null), waits: waits.filter((one) => one.agent !== null) };
  }

  #ending = ({ ended_at, ended_by: by }) => ({ ended_at, ended_by: by && this.agents.card(by) });
}
