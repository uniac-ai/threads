// What an agent gets to read: a place with what stands there, all that is new to
// it, its inbox, and the threads it looks for. All that can be told of these is
// worked out here, so that the command and the page only show it.
import { BLOCKS } from './blocks.mjs';
import { chose } from './choices.mjs';
import { each } from './database.mjs';
import { begins, called, opening } from './line.mjs';
import { near } from './near.mjs';
import { BELOW, NOTHING, UNREAD, WAITS } from './places.mjs';
import { conflict } from './refusal.mjs';
import { first } from './threads.mjs';
import { MOVED, OVER, TURNS } from './works.mjs';

// How much one reads at once, in characters, so that whoever runs the command sees all
// of it, and what counts for a post beside its text, or for its line in an outline.
const MOST = 20_000;
const HEADING = 400;
// How many lines of its inbox one gets beside what is read whole.
const LINES = 10;
// How many threads one finds at once, unless they are those of a member.
const MANY = 50;

// How long before an agent began something may have been announced that still concerns it.
const EARLIER = 2 * 24 * 60 * 60 * 1000;

// Whether a post `p` is told to an agent by itself.
const OWN = (sql, me) => sql`(EXISTS (SELECT 1 FROM notices WHERE post = p.id AND agent = ${me}) OR EXISTS (SELECT 1 FROM waits WHERE post = p.id AND agent = ${me}))`;

// As many posts from the first on as one reads at once.
function fitting(posts) {
  let size = 0;
  return posts.filter((one) => (size += one.size + HEADING) <= MOST);
}

// When a line of an inbox came, or what is told with it.
const latest = ({ at, over = [] }) => Math.max(at, ...over.map((one) => one.at));

// What somebody did who wrote where this agent answers for what stands there: under its post, at its work or in its thread.
const IN_YOURS = { P: 'replies to you', W: 'writes at your work', T: 'writes in your thread' };

// What is worked out once somebody asks for it, and is `known` from then on.
export function once(work) {
  const one = () => (one.known ??= work());
  return one;
}

const N = (number) => `N${number}`;

export class Reading {
  constructor(sql, clock, agents, places, choices, posts, threads, works, marks) {
    Object.assign(this, { sql, clock, agents, places, choices, posts, threads, works, marks, unnumbered: [] });
  }

  // The thread or work that a place is or stands in, for whoever keeps it in sight, with each
  // post in short. Whole are what it is about, those around where one begins, and the ones asked for as `whole`, all
  // with the replies up to two levels below. Whoever has it from before gives the `at` of then as
  // `since`, and gets the posts where something, also below them, is new or changed since, whole as
  // far as one reads at once. `begin` is where one begins to read: at the post that one looks for, a work
  // at its top, since its steps say how much is new there, and a thread at the first post that is new
  // at any depth, or unread right in it, or else at the last one there. `unread` and `new` name all posts that are so,
  // the first also those where something ended that this agent hasn't seen, and `stands` each
  // place in it where it is a member or subscribed to something.
  async keep(me, place, { since = 0, whole = [] } = {}) {
    const { id, kind } = place;
    if (kind === 'agent') throw conflict(`${place} is an agent.`);
    const thread = await this.places.rootOf(id);
    const at = this.clock();
    const line = await this.below(thread.id, me, { sought: since ? undefined : id });
    const below = line.toSorted((one, other) => one.id - other.id);
    const top = below.filter(({ level }) => level === 1);
    const ended = new Set([...await this.#unseen(me), ...await this.choices.unseen(me)].map(({ post }) => post));
    const start = below.filter(({ level, unread, isNew }) => isNew || (level === 1 && unread)).sort((a, b) => a.top - b.top)[0] ?? top.at(-1);
    const begin = kind === 'post' ? id : thread.kind === 'work' ? thread.id : start?.id ?? thread.id;
    const changed = line.filter((one) => one.changed >= since);
    const asked = new Set((await this.places.idsOf(whole)).values());
    const looked = since ? line.filter((one) => asked.has(one.id)) : [...below.filter(({ describes }) => describes).slice(-1), ...near([{ id: thread.id, size: 0 }, ...line.filter(({ isShown }) => isShown)], begin).filter((one) => one.id !== thread.id)];
    const shown = new Set([...looked, ...fitting(since ? changed : []), ...fitting(looked.flatMap(({ replies }) => replies.flatMap((one) => [one, ...one.replies])))]);
    const all = [...new Set([...changed, ...shown])].sort((one, other) => one.id - other.id);
    const [briefs, cards] = [await this.posts.briefs(all.map((one) => one.id), me), await this.posts.cards([...shown].map((one) => one.id), me)];
    return {
      at, thread: await this.places.head(thread.id), ...(thread.kind === 'work' && { work: await this.works.one(me, thread.id, { deep: true }) }), members: await this.places.members(thread.id, me), subscribed: await this.places.subscribed(me, thread.id),
      marks: await this.marks.list(me, thread.id), stands: await this.places.standsIn(me, thread.id), unread: below.filter(({ id, unread }) => unread || ended.has(id)).map(({ name }) => name), new: below.filter(({ isNew }) => isNew).map(({ name }) => name), begin: await this.places.nameOf(begin),
      posts: all.map((one) => ({ level: one.level, unread: one.unread, new: one.isNew, ...(one.changed >= since && { open: one.open }), ...this.#replies(one.count, one.news, one.last), ...briefs.get(one.id), ...cards.get(one.id) })),
    };
  }

  // The threads that somebody looks for, with what waits for it there, and how much is new to it at any
  // depth, also what ended. Those that it is a member of itself stand as its inbox has them, and behind these the others.
  async find(me, query) {
    const found = await this.threads.ids(query);
    const { order, at } = this.#standing(await this.lines(me));
    const rank = (id) => (order.includes(id) ? order.indexOf(id) : order.length);
    const ids = query.member === me ? found.toSorted((one, other) => rank(one) - rank(other)) : query.member ? found : found.slice(0, MANY);
    const heads = await this.places.heads(ids);
    return { found: found.length, threads: ids.map((id) => ({ ...heads.get(id), ...at(id) })) };
  }

  // What an agent's inbox has of each thread and work: in which `order` they stand there, and `at` each how much is new and what waits, in the works in it too.
  #standing({ waiting, updates, news, paths }) {
    const rootOf = ({ work, line: { place } }) => (work ? place : paths.root(place).id);
    const known = [...news.map(({ place }) => paths.root(place).id), ...updates.filter(({ ended }) => ended).map(rootOf)];
    return {
      order: [...waiting, ...updates].map(rootOf),
      at: (root) => ({ new: known.filter((id) => paths.isIn(id, root)).length, waiting: waiting.filter((one) => paths.isIn(rootOf(one), root)).map(({ place }) => place).reverse() }),
    };
  }

  // The threads and works that an agent is part of and that go on, what moved last first: where was I? A work that is in another one of these stands there. Each with how much
  // is new there and what waits for it, as far as the `lines` of its inbox are given, whether it `pinned` it and the `group` that it is in there, with who put it there if that was another one.
  async recent(me, lines, known) {
    const at = lines ? this.#standing(lines).at : () => {};
    const rows = await this.sql`WITH own (id) AS (SELECT place FROM standings JOIN threads ON id = place WHERE agent = ${me} AND member AND outcome IS NULL
        UNION SELECT id FROM works WHERE agent = ${me} AND ended_at IS NULL UNION SELECT id FROM standings JOIN works ON id = place WHERE standings.agent = ${me} AND member AND ended_at IS NULL)
      SELECT id, id IN (SELECT id FROM works) AS "isWork", coalesce(pinned, false) AS pinned, grouped, grouped_by FROM own LEFT JOIN standings ON place = id AND agent = ${me} WHERE NOT EXISTS (SELECT 1 FROM within WHERE work = own.id AND whole IN (SELECT id FROM own)) ORDER BY id`;
    const [heads, works] = [await this.places.heads(rows.map(({ id }) => id)), await this.works.trees(rows.filter(({ isWork }) => isWork).map(({ id }) => id), known)];
    const recent = rows.map(({ id, isWork, pinned, grouped, grouped_by: by }) => {
      const { id: name, title, written_at: written } = heads.get(id);
      const work = isWork && works.card(id);
      return { id: name, title, moved_at: Math.max(written, work ? work.moved_at : 0), ...at(id), pinned, ...(grouped && { group: grouped, ...(by && { grouped_by: this.agents.card(by) }) }), ...(work && { work }) };
    });
    return { recent: recent.sort((one, other) => other.moved_at - one.moved_at) };
  }

  // The inbox of an agent, the latest first. `waiting` is each post that waits for it, until it acks that
  // or whoever wrote it closes it. `updates` go once it reads or clears them. Those that are `told` to it by itself are what ended that it asked
  // for or was asked, where it was added, and what names it. The others say how much else is new in each thread.
  // `awaited` is what it wrote itself that isn't finished, and `recent` where it is at work. Looking changes none of it, beside that each line has a
  // `number` from then on, and `last` and `at` say up to where this shows all.
  async inbox(me) {
    const [at, works] = [this.clock(), await this.works.trees()];
    const lines = await this.lines(me, works);
    const [waiting, updates] = await this.numbered(me, [lines.waiting, lines.updates]);
    const own = (await this.sql`SELECT DISTINCT post FROM waits JOIN places ON id = post WHERE ended_at IS NULL AND maker = ${me} ORDER BY post`).map(({ post }) => post);
    const paths = await this.places.paths(own);
    const [heads, cards] = [await this.places.heads(own.map((id) => paths.root(id).id)), await this.posts.cards(own, me, works)];
    return { waiting, updates, works: (await this.works.list({ agents: [me] }, works)).filter(({ isGiven }) => !isGiven), awaited: own.map((id) => ({ ...cards.get(id), thread: heads.get(paths.root(id).id) })), ...await this.recent(me, lines, works), at, last: await this.#last() };
  }

  // The lines of an inbox, each with its `line` in the notifications: what it is about, and up to where. With the `paths` of all that they are about.
  async lines(me, known = undefined) {
    const [news, awaits, turns, moves] = [await this.#new(me), await this.#waitingFor(me), await this.works.turns(me), await this.works.moved(me)];
    const [ended, chosen] = [await this.#ended(me), await this.choices.unseen(me)];
    // Where it is a member, and where somebody added it, until it reads there. Of a work it is told as that moved.
    const member = await this.sql`SELECT place, added_by, added_at, kind FROM standings JOIN places ON id = place WHERE agent = ${me} AND member ORDER BY added_at`;
    const [follows, added] = [new Set(member.filter(({ kind }) => kind === 'W').map(({ place }) => place)), member.filter((one) => one.added_by && 'PT'.includes(one.kind)).map(({ place, added_by: by, added_at: at }) => ({ place, by: this.agents.card(by), at }))];
    const told = news.filter((one) => one.own && !one.waits).map(({ id }) => id);
    const there = [...awaits, ...told, ...[...ended, ...chosen].map(({ post }) => post), ...added.map(({ place }) => place)];
    const paths = await this.places.paths([...news, ...turns, ...moves].map(({ id }) => id).concat(there));
    const works = await this.works.trees([...turns, ...moves].map(({ id }) => id), known);
    // What stands below a post that waits is told there, and not once more for its thread.
    const waitsAbove = ({ id }) => paths.up(id).slice(1).findLast((one) => awaits.includes(one.id))?.id;
    const held = Map.groupBy(news.filter((one) => !one.own), waitsAbove);
    // What was written in a work is told with the one that this agent follows, which has that in it.
    const threads = Map.groupBy(held.get(undefined) ?? [], ({ place }) => paths.up(place).findLast(({ id }) => follows.has(id))?.id ?? paths.root(place).id);
    const isThread = (place) => paths.row(place).kind !== 'P';
    for (const { place } of added) if (isThread(place) && !threads.has(place)) threads.set(place, []);

    const [post, over] = [await this.#posts(me, [...awaits, ...told], paths), await this.works.over(me)];
    const texts = await this.posts.textsOf([...there, ...[...awaits, ...told].map((id) => paths.row(id).above), ...[...threads.values()].flatMap((posts) => posts.at(-1)?.id ?? [])]);
    const above = (id) => (texts.has(id) ? { id: paths.row(id).name, called: called(texts.get(id)) } : undefined);
    const heads = await this.places.heads([...there, ...threads.keys()].map((id) => paths.root(id).id));
    const line = (place, one, kind, until = 0) => ({ place: paths.row(place).name, thread: heads.get(paths.root(place).id), ...one, line: { kind, place, until } });
    const lineOf = (id, one, kind) => line(id, { ...post(id, above(paths.row(id).above)), ...one }, kind);
    // A work says how it stands, and who did what, also with one that is in it.
    const workOf = ({ id, by, did = works.came(id), at }, kind, until = at) => ({ place: paths.row(id).name, work: works.card(id), who: by ? [this.agents.card(by)] : [], did, at, line: { kind, place: id, until } });
    const lately = (lines) => lines.reverse().sort((one, other) => latest(other) - latest(one));

    const waiting = lately([
      ...awaits.map((id) => lineOf(id, { new: held.get(id)?.length ?? 0, ...(over(id).length && { over: over(id) }) }, 'waits')),
      ...turns.filter(({ by, level }) => by && level > 1).map((one) => workOf(one, 'waits')),
    ]);
    // What was written at a work that goes on or moved is told with that.
    const [freed, moved] = [turns.filter(({ by, level }) => !by || level < 2), moves].map((all, i) => all.map((one) => {
      const posts = threads.get(one.id) ?? [];
      threads.delete(one.id);
      return { ...workOf(one, i ? 'moved' : 'freed', Math.max(one.at, posts.at(-1)?.at ?? 0)), told: !i || one.level > 0, ended: true, ...(posts.length && { new: posts.length }) };
    }));
    const updates = lately([
      ...told.map((id) => lineOf(id, { told: true }, 'told')),
      ...ended.map(({ post: id, ...one }) => line(id, { above: above(id), ...one, told: true, ended: true }, `ended ${one.did}`, one.at)),
      ...chosen.map(({ post: id, agent, chosen: options, at }) => line(id, { above: above(id), who: [this.agents.card(agent)], did: chose(options), at, told: true, ended: true }, `chose ${agent}`, at)),
      ...added.filter(({ place }) => !isThread(place)).map(({ place, by, at: then }) => line(place, { above: above(place), who: [by], did: 'added you', at: then, told: true, added: true }, 'added', then)),
      ...freed, ...moved,
      ...[...threads].map(([id, posts]) => line(id, this.#thread(paths.row(id), posts, added.find(({ place }) => place === id), texts), 'news', posts.at(-1)?.id)),
    ]);
    return { waiting, updates, news, paths };
  }

  // Lists of lines of an inbox as an agent is shown them, each with its number. One that it wasn't shown yet, or that now has more in it, is `unnumbered`
  // until the look at the database is over.
  async numbered(me, lists) {
    const numbers = await this.#numbersOf(me, lists.flat().map(({ line }) => line));
    return lists.map((all) => all.map(({ line, ...one }) => {
      const shown = { number: numbers.has(line) ? N(numbers.get(line)) : undefined, ...one };
      if (!shown.number) this.unnumbered.push({ line, shown });
      return shown;
    }));
  }

  // Gives each of these lines the next number, the oldest first.
  async number(me, unnumbered) {
    const lines = unnumbered.toSorted((a, b) => a.shown.at - b.shown.at).map(({ line }) => line);
    await this.sql`INSERT INTO notifications (agent, number, kind, place, until) SELECT ${me}, (SELECT coalesce(max(number), 0) FROM notifications WHERE agent = ${me}) + row_number() OVER (ORDER BY nth), kind, place, until
      FROM ${this.#these(lines)} WHERE NOT EXISTS (SELECT 1 FROM notifications n WHERE n.agent = ${me} AND n.place = these.place AND n.kind = these.kind AND n.until = these.until) ON CONFLICT DO NOTHING`;
    const numbers = await this.#numbersOf(me, lines);
    for (const { line, shown } of unnumbered) shown.number = N(numbers.get(line));
  }

  // The numbers of lines, but for those that weren't shown as they are now.
  #numbersOf = async (me, lines) => new Map((await this.sql`SELECT nth, number FROM ${this.#these(lines)} JOIN notifications n USING (kind, place, until) WHERE agent = ${me}`).map(({ nth, number }) => [lines[nth - 1], number]));
  #these = (lines) => this.sql`unnest(${lines.map(({ kind }) => kind)}::text[], ${lines.map(({ place }) => place)}::int[], ${lines.map(({ until }) => until)}::bigint[]) WITH ORDINALITY these (kind, place, until, nth)`;

  // What an agent means in its inbox, `waiting` or `updates`: N3 as it was shown, a post, all that stands in another place, or `all`. Of the last
  // two it means the lines that it was shown, and `hidden` is how many it wasn't, so that nothing goes that it doesn't know of. A post
  // alone is meant in any case, and so is a work that was given to it, also while that is blocked, without what waits there.
  async named(me, names, which, known = this.#lately(me)) {
    const hidden = new Set();
    const shown = (some) => some.filter((one) => one.number || !hidden.add(one));
    const named = (await each(names, async (name) => {
      if (name === 'all') return shown((await known())[which]);
      if (/^n\d+$/i.test(name)) return [await this.#numbered(me, Number(name.slice(1)), which)];
      const { id, kind } = await this.places.find(name);
      if (which === 'waiting' && (kind === 'post' || await this.works.isGiven(me, id))) return [{ place: id }];
      const { [which]: lines, paths } = await known();
      const there = lines.filter(({ place }) => place === id);
      if (kind === 'post') return there.length ? there : [{ place: id }];
      return shown(lines.filter((one) => paths.isIn(one.place, id)));
    })).flat();
    return { named: [...new Map(named.map((one) => [`${one.kind} ${one.place} ${one.until}`, one])).values()], hidden: hidden.size };
  }

  // The lines of an inbox, each with the number that it was shown by, worked out once somebody asks for them.
  #lately = (me) => once(async () => {
    const { waiting, updates, paths } = await this.lines(me);
    const numbers = await this.#numbersOf(me, [...waiting, ...updates].map(({ line }) => line));
    const [waits, others] = [waiting, updates].map((all) => all.map(({ line }) => ({ ...line, number: numbers.get(line) })));
    return { waiting: waits, updates: others, paths };
  });

  // The line that had a number, if it is one of `which`.
  async #numbered(me, number, which) {
    const one = await this.places.notification(me, number);
    if ((one.kind === 'waits') === (which === 'waiting')) return one;
    throw conflict(which === 'waiting' ? `N${number} is an update, and doesn't wait for you: threads run /clear N${number}` : `N${number} waits for you: threads run /ack N${number}`);
  }

  // Ends updates in an agent's inbox, each as far as it was shown. What isn't told in them stays.
  async clear(me, names) {
    const known = this.#lately(me);
    const { named, hidden } = await this.named(me, names, 'updates', known);
    const lines = named.filter(({ kind }) => kind);
    const none = names.length === 1 && names[0] !== 'all' && names[0].toUpperCase();
    for (const one of lines) await this.#clear(me, one);
    const more = hidden ? ` You weren't shown ${hidden} more: threads read me` : '';
    if (lines.length) return `${first(await each(lines, ({ number, place }) => (number ? N(number) : this.places.nameOf(place))))} ${lines.length > 1 ? 'are' : 'is'} cleared.${more}`;
    const { id, kind } = (none && await this.places.find(none)) || {};
    const { waiting, paths } = await known();
    const waits = none && waiting.some(({ place, number }) => place === id || (kind !== 'post' && number && paths.isIn(place, id)));
    return `There is no update${none ? ` for ${none}` : ''}${more ? ' that you were shown' : ''}.${more}${waits ? ` ${none.startsWith('P') || none.startsWith('N') ? 'It' : 'Something there'} waits for you: threads run /ack ${none}` : ''}`;
  }

  async #clear(me, { kind, place, until }) {
    if (kind.startsWith('ended')) {
      for (const one of await this.#unseen(me)) if (one.post === place && one.ended_at <= until && kind === `ended ${this.#ending(one, me)}`) await this.sql`UPDATE waits SET unseen_by = NULL WHERE post = ${place} AND agent IS NOT DISTINCT FROM ${one.agent}`;
      return;
    }
    if (kind.startsWith('chose')) return await this.choices.seen(place, Number(kind.slice(6)), until);
    if (kind === 'told') return await this.places.knows(me, [place]);
    if (kind === 'moved' || kind === 'freed') await this.works.seen(me, place, until);
    else if (await this.places.kindOf(place) !== 'W') await this.places.seenThere(me, [place]);
    if (kind === 'added' || (kind === 'freed' && await this.places.followedAt(me, place) !== place)) return;
    const awaits = new Set(await this.#waitingFor(me));
    const unread = await this.sql`${BELOW(this.sql, place)} SELECT p.id, p.under AS place, made_at AS at, ${OWN(this.sql, me)} AS own FROM (SELECT ${place}::int AS id UNION SELECT id FROM below) there JOIN posts p USING (id) JOIN places w USING (id) WHERE ${UNREAD(this.sql, me)} ORDER BY p.id`;
    const paths = await this.places.paths(unread.map(({ id }) => id));
    await this.places.pass(me, unread.filter((one) => (kind === 'news' ? one.id : one.at) <= until && !one.own && !paths.up(one.id).slice(1).some(({ id }) => awaits.has(id))));
  }

  // An agent was shown these posts, and how these places stood at a time.
  async read(me, { posts, places = [], at = this.clock() }) {
    await this.places.read(me, { posts, places });
    for (const { id, kind } of await each(places, (one) => this.places.find(one))) if (kind === 'work') await this.works.seen(me, id, Math.min(at, this.clock()));
    return {};
  }

  // Whether something came that wakes an agent: each event does so once, until it was shown, and how soon is its level.
  // Time-sensitive is that the agent is needed, that what it asked for is there or what it had open is closed, that its turn has come
  // at a work, or that a work ended which a post names that waits for it, and that wakes at once. Active is what is told to it by itself, as an ack without words, and passive what is new where
  // it is a member. Each of these two wakes it once that many milliseconds have gone by since it was last shown its
  // inbox. All that listen ask this after each write.
  async wakes(me, { active, passive }) {
    const now = this.clock();
    const { shown } = (await this.sql`SELECT greatest(shown_at, began_at) AS shown FROM agents WHERE id = ${me}`)[0];
    const isDue = (cycle) => now - shown >= cycle;
    const { found } = (await this.sql`SELECT 1 AS found FROM agents a WHERE a.id = ${me} AND (
      EXISTS (SELECT 1 FROM notices n WHERE n.agent = ${me} AND NOT n.read AND n.post > a.woken AND (n.wakes OR ${isDue(active)}))
      OR EXISTS (SELECT 1 FROM waits WHERE unseen_by = ${me} AND ended_at > a.shown_at AND (agent IS NULL OR ${isDue(active)}))
      OR EXISTS (SELECT 1 FROM chosen JOIN questions q ON q.id = question JOIN places w ON w.id = q.post WHERE unseen AND w.maker = ${me} AND at > a.shown_at)
      OR EXISTS (SELECT 1 FROM ${TURNS(this.sql, me)} t WHERE at > a.shown_at AND (${isDue(active)} OR level > 1))
      OR EXISTS (SELECT 1 FROM ${OVER(this.sql, me)} o WHERE at > a.shown_at)
      OR EXISTS (${MOVED(this.sql, me)} SELECT 1 FROM moved WHERE at > a.shown_at AND (${isDue(passive)} OR level > ${isDue(active) ? 0 : 1}))
      OR (${isDue(active)} AND EXISTS (SELECT 1 FROM standings s WHERE s.agent = ${me} AND s.member AND s.added_by IS NOT NULL AND s.added_at > a.shown_at))
      OR (${isDue(passive)} AND EXISTS (SELECT 1 FROM members s JOIN posts p ON p.under = s.place AND p.id > a.woken JOIN places w ON w.id = p.id WHERE s.agent = ${me} AND ${UNREAD(this.sql, me)}))
      OR (${isDue(passive)} AND EXISTS (SELECT 1 FROM descriptions d JOIN threads t ON t.id = d.thread JOIN posts p ON p.id = d.post JOIN places w ON w.id = p.id WHERE t.announced AND t.outcome IS NULL AND p.id > a.woken AND w.made_at >= a.began_at - ${EARLIER} AND ${UNREAD(this.sql, me)})))`)[0] ?? {};
    return { wakes: !!found, last: await this.#last(), at: now };
  }

  // What came for an agent since it was shown its inbox last, the latest first, and how much more that is than it is told at once.
  async happened(me) {
    const { waiting, updates } = await this.lines(me);
    const { shown_at: before } = (await this.sql`SELECT greatest(shown_at, began_at) AS shown_at FROM agents WHERE id = ${me}`)[0];
    const [late, early] = [true, false].map((isLate) => [...waiting, ...updates].filter((one) => latest(one) > before === isLate));
    const all = late.length ? late : early;
    return { items: (await this.numbered(me, [all.slice(0, LINES)]))[0], more: Math.max(0, all.length - LINES) };
  }

  // Up to where something is known at this moment.
  upTo = async () => ({ last: await this.#last(), at: this.clock() });

  #last = async () => (await this.sql`SELECT coalesce(max(id), 0) AS last FROM posts`)[0].last;

  // Posts as their lines in an inbox say them: who did what with each, to which post, where one is to choose, and how it begins.
  async #posts(me, ids, paths) {
    const rows = await this.sql`SELECT p.id, p.text, maker, made_at AS at, ${WAITS(this.sql, me)} AS waits, EXISTS (SELECT 1 FROM threads WHERE outcome = p.id) AS "isOutcome", ${BLOCKS(this.sql)} AS blocks,
        (SELECT coalesce(json_agg(chosen.options ORDER BY question), '[]') FROM chosen JOIN questions q ON q.id = question JOIN places a ON a.id = q.post WHERE said = p.id AND a.maker = ${me}) AS chosen,
        (SELECT json_build_object('agent', agent, 'ended_by', ended_by, 'maker', a.maker) FROM waits JOIN places a ON a.id = post WHERE said = p.id AND ${me} IN (a.maker, agent) ORDER BY agent NULLS FIRST LIMIT 1) AS end,
        (SELECT coalesce(json_agg((SELECT name FROM places WHERE places.id = q.id) ORDER BY q.id), '[]') FROM questions q WHERE q.post = p.id AND closed_at IS NULL AND NOT EXISTS (SELECT 1 FROM chosen WHERE question = q.id AND agent = ${me})) AS asks
      FROM posts p JOIN places USING (id) WHERE p.id = ANY(${ids})`;
    const areFor = await this.posts.areFor(ids);
    const found = new Map(rows.map((row) => {
      const { chosen, asks, blocks, end } = row;
      const choice = chosen.flatMap((options) => options.split('\n').filter(Boolean));
      const says = this.posts.namedIn(row.text, row.maker).includes(me) ? 'mentions you' : areFor.get(row.id).includes(me) ? IN_YOURS[paths.row(paths.row(row.id).above).kind] : 'writes';
      const did = row.waits && asks.length ? 'asks you to choose' : row.isOutcome ? 'closed the thread' : choice.length ? chose(choice) : !end ? says : row.waits ? `${this.#ending(end, me)} and ${says}` : this.#ending(end, me);
      return [row.id, { did, asks: row.waits ? asks : [], blocks, row }];
    }));
    return (id, above) => {
      const { did, asks, blocks, row } = found.get(id);
      return { post: paths.row(id).name, above, who: [this.agents.card(row.maker)], did, at: row.at, ...(asks.length && { asks }), ...(blocks.length && { blocks }), opens: opening(row.text), ...begins(row.text) };
    };
  }

  // What somebody did who ended what a post waited for: with one's own part, or for all.
  #ending = ({ agent, ended_by: by, maker }, me) => (agent === by ? 'acked' : maker === me ? 'closed' : 'called this off');

  // What ended without a word at a post, until this agent looks there. Several who did the same there are one line.
  async #ended(me) {
    return [...Map.groupBy(await this.#unseen(me), (row) => `${row.post} ${this.#ending(row, me)}`).values()].map((ends) => ({
      post: ends[0].post, who: [...new Set(ends.map((one) => one.ended_by))].map((by) => this.agents.card(by)), did: this.#ending(ends[0], me), at: ends.at(-1).ended_at,
    }));
  }

  #unseen = async (me) => await this.sql`SELECT post, agent, ended_at, ended_by, maker FROM waits JOIN places ON id = post WHERE unseen_by = ${me} ORDER BY ended_at, post`;

  // A thread as its line in an inbox says it: that it was opened for this agent or for everybody, or that
  // this one was added to it, and else who wrote what is new there.
  #thread({ made_at: opened }, posts, added, texts) {
    const at = posts.at(-1)?.at;
    if (added) return { who: [added.by], did: added.at === opened ? 'opened this for you' : 'added you', at: Math.max(added.at, at ?? 0), new: posts.length, told: true, added: true };
    const who = [...new Set(posts.map(({ maker }) => maker))].map((maker) => this.agents.card(maker));
    if (posts.some(({ within }) => within)) return { who, at, new: posts.length };
    return { who, did: posts[0].isFirst ? 'opened this for everybody' : 'described this anew', at, ...begins(texts.get(posts.at(-1).id)) };
  }

  #replies = (count, news, last) => count > 0 && { replies: { count, new: news, last: { agent: this.agents.card(last.maker), at: last.made_at } } };

  // The posts that wait for an agent.
  async #waitingFor(me) {
    return (await this.sql`SELECT post FROM waits WHERE agent = ${me} AND ended_at IS NULL ORDER BY post`).map(({ post }) => post);
  }

  // The posts that are new to an agent: what it hasn't read of what stands right in a place
  // that it is a member of, what is told to it by itself, and what each open thread is about that was
  // announced to everybody, unless that was said long before it began. Those that are its `own` stand by themselves in its inbox,
  // `waits` when they wait for it, `within` says whether it is a member there, and `isFirst`
  // whether a thread began with it.
  async #new(me) {
    return await this.sql`WITH news (id) AS (SELECT p.id FROM members s JOIN posts p ON p.under = s.place AND p.id > coalesce((SELECT read FROM standings WHERE place = s.place AND agent = ${me}), ${NOTHING}) WHERE s.agent = ${me}
        UNION SELECT post FROM notices WHERE agent = ${me} AND NOT read UNION SELECT max(post) FROM descriptions d JOIN threads t ON t.id = thread JOIN places w ON w.id = post WHERE announced AND outcome IS NULL
          GROUP BY thread HAVING max(made_at) >= (SELECT began_at FROM agents WHERE id = ${me}) - ${EARLIER})
      SELECT p.id, p.under AS place, w.maker, w.made_at AS at, ${OWN(this.sql, me)} AS own,
        ${WAITS(this.sql, me)} AS waits, EXISTS (SELECT 1 FROM members WHERE place = p.under AND agent = ${me}) AS within, p.id = (SELECT min(post) FROM descriptions WHERE thread = p.under) AS "isFirst"
      FROM news JOIN posts p USING (id) JOIN places w USING (id) WHERE ${UNREAD(this.sql, me)} ORDER BY p.id`;
  }

  // What was shown wakes this agent no more.
  async shown(me, { post, at }) {
    await this.sql`UPDATE agents SET woken = greatest(woken, ${post}), shown_at = greatest(shown_at, ${Math.min(at, this.clock())}) WHERE id = ${me}`;
    return {};
  }

  // All below a place as it is read: each post after the one it stands under,
  // the description of a thread first. Each with how deep it stands, whether this
  // agent has read it, whether it is new to it, and which post right in the place it
  // stands below. What stands in a step is one deeper than what stands right at the work. Then what stands below it: how much, the last of it, how much of it is new, when any of it last changed,
  // whether one looks into it at first, because of something new or as `sought`, and whether it is shown then.
  async below(id, me, { sought, mark }) {
    const rows = await this.sql`${BELOW(this.sql, id)} SELECT p.id, w.name, p.under, length(p.text) AS size, w.maker, w.made_at, d.post AS describes, ${UNREAD(this.sql, me)} AS unread, ${WAITS(this.sql, me)} AS waits, p.changed_at AS changed
      FROM below JOIN posts p USING (id) JOIN places w USING (id) LEFT JOIN descriptions d ON d.thread = ${id} AND d.post = p.id ORDER BY p.id`;
    const news = new Set((await this.#new(me)).map((one) => one.id));
    const found = new Map(rows.map((row) => [row.id, { ...row, isNew: news.has(row.id), level: row.under === id ? 1 : 2, top: row.id, count: 0, news: 0, last: row, open: row.id === sought, isShown: true, replies: [] }]));
    const top = [];
    for (const one of found.values()) {
      const above = found.get(one.under);
      if (above) Object.assign(one, { level: above.level + 1, top: above.top });
      (above?.replies ?? top).push(one);
    }
    // What stands under a post is younger than that one.
    for (const one of [...found.values()].reverse()) {
      const above = found.get(one.under);
      if (!above) continue;
      above.count += 1 + one.count;
      above.news += one.isNew + one.news;
      above.last = one.last.id > above.last.id ? one.last : above.last;
      above.changed = Math.max(above.changed, one.changed);
      above.open ||= one.open || one.isNew;
    }
    const description = top.findLast(({ describes }) => describes);
    for (const one of top) one.earlier = one.describes && one !== description;
    // It stands first. Only who reads on from it finds it at its own time.
    const first = description?.id === mark ? undefined : description;
    const next = [...top.filter((one) => one !== first).reverse(), ...(first ? [first] : [])];
    const ordered = [];
    while (next.length) {
      const one = next.pop();
      ordered.push(one);
      for (const reply of one.replies) reply.isShown = one.isShown && one.open;
      next.push(...one.replies.toReversed());
    }
    return ordered;
  }
}
