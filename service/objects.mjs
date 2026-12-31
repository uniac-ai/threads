// One read for all objects. Each has a card, which says how it stands, and lists of other
// objects, each of these by its own card. So whoever shows them needs one way for each kind,
// wherever it stands.
import { each } from './database.mjs';
import { opening, passage, subject, withoutSubject } from './line.mjs';
import { BELOW } from './places.mjs';
import { REMOVED, SAID } from './posts.mjs';
import { once } from './reading.mjs';
import { conflict, invalid, notFound } from './refusal.mjs';
import { overlap } from './words.mjs';

// How many of a list one sees at once, how many are the most, and how many characters the posts have that stand there whole.
const [USUAL, MOST, LONGEST] = [10, 100, 20_000];
// The lists that end by themselves, so that one can have all of them. The others go on growing.
const ENDS = ['steps', 'followers', 'members', 'choices', 'replies', 'blockedBy', 'queue', 'children'];
// How many posts one sees above a post, and how many characters of them whole, how many beside one that answers nothing, how deep one looks below it, and below an agent.
const [ABOVE, CONTEXT, BESIDE, DEEP, KIN] = [3, 4000, 2, 3, 2];

// Cards of a kind, and places by their numbers alone, which get their cards once they are shown.
const all = (kind) => (cards) => cards.map((card) => ({ ...card, kind }));
const those = (kind) => (ids) => ids.map((id) => ({ kind, id }));

// A post by its subject, or whole.
const asPost = ({ text, ...card }, isWhole = false) => ({ kind: 'post', ...card, opens: isWhole && !subject(text) ? '' : opening(text), size: text.length, ...(isWhole && { text: withoutSubject(text), isWhole }) });

export class Objects {
  constructor(sql, agents, places, choices, posts, threads, works, marks, turns, reading) {
    Object.assign(this, { sql, agents, places, choices, posts, threads, works, marks, turns, reading });
  }

  // How an object stands, such as W8, me or dev/database, with the first of each of its lists. Or one of these alone, W8.steps,
  // which can begin further on, W8.steps:W21. Posts begin at a mark as well, such as T1.posts:latest-10, and T1:latest-10 means them too. The page opens each level by itself, so it has all of them, `isDeep`.
  async read(me, reference, { max = USUAL, isWhole = false, isDeep = false } = {}) {
    const [, whole, from] = /^(.*?)(?::([\w-]+))?$/.exec(reference);
    const { name, list } = await this.#split(whole);
    if (!Number.isInteger(max) || max < 1 || max > MOST) throw invalid(`--max is a number from 1 to ${MOST}.`);
    const object = await this.#find(me, name);
    const lists = this.#lists[object.kind];
    const alone = list ? Object.keys(lists).find((one) => one.toLowerCase() === list) : from && (object.kind === 'post' ? 'replies' : 'posts');
    if ((list || alone) && !Object.hasOwn(lists, alone ?? '')) throw invalid(`${object} has no ${alone ?? list}, but ${Object.keys(lists).join(', ')}.`);
    if (alone && isWhole && !ENDS.includes(alone)) throw invalid(`${alone} go on growing, so they come in parts: threads read ${reference} --max ${MOST}`);
    const upTo = await this.reading.upTo();
    // All works that go on, what each post holds up of them, the inbox, and the work that is read.
    const open = once(() => this.works.trees());
    const how = { open, heldUp: once(async () => (await open()).heldUp()), lines: once(async () => this.reading.lines(me, await open())), work: once(() => this.works.one(me, object.id)) };
    const shown = (await each(alone ? [alone] : Object.keys(lists), async (one) => {
      const most = isWhole && ENDS.includes(one) ? Infinity : max;
      const items = await lists[one](me, object, { from, max: most, isAlone: !!alone, isDeep, ...how });
      return items ? [await this.#cut(one, items, { from, max: most })] : [];
    })).flat();
    if (!shown.length) throw conflict(`What is new to ${object} is told to that agent alone.`);
    return { kind: object.kind, name: String(object), card: await this.#cards[object.kind](me, object, !alone, how), lists: await this.#dressed(me, shown, await open.known), isAlone: !!alone, ...upTo };
  }

  // The threads, works, agents and posts that somebody looks for, by all of these words, or the posts at a place alone.
  async find(me, query) {
    const words = query.text.toLowerCase().split(/\s+/).filter(Boolean);
    const isMeant = (...said) => words.every((word) => said.join('\n').toLowerCase().includes(word));
    const others = words.length && !query.references.length && !query.member && !query.within;
    const works = others ? await this.works.find(isMeant, query.closed) : [];
    const agents = others ? this.agents.list().filter(({ name, title, about }) => isMeant(name, title, about)) : [];
    const list = (name, items) => ({ name, items: items.slice(0, USUAL), count: items.length });
    return { lists: await this.#dressed(me, [list('threads', those('thread')(query.within ? [] : await this.threads.ids(query))), list('works', those('work')(works)), list('agents', all('agent')(agents)), await this.#said(query)].filter(({ count }) => count)) };
  }

  // The posts that have all of these words, the latest first, each by the passage with the first of them: at a place and at
  // any depth below it, or wherever something goes on. A reference and a member are a thread's alone.
  async #said({ text, closed, within, references, member }) {
    const words = text.toLowerCase().split(/\s+/).filter(Boolean);
    if (!within && (!words.length || references.length || member)) return { name: 'posts', items: [], count: 0 };
    const there = within ? this.sql`${BELOW(this.sql, within.id)}, there (id) AS (SELECT ${within.id}::int UNION ALL SELECT id FROM below)`
      : this.sql`WITH whole (id) AS (SELECT id FROM threads WHERE ${closed} OR outcome IS NULL UNION ALL SELECT id FROM works WHERE whole IS NULL AND (${closed} OR ended_at IS NULL)),
        there AS (SELECT id FROM posts WHERE home IN (SELECT id FROM whole UNION ALL SELECT work FROM within JOIN whole ON whole.id = within.whole))`;
    const shown = await this.sql`${there},
        found AS (SELECT id FROM there JOIN posts USING (id), ${SAID(this.sql)} WHERE text !~ ${REMOVED.source} ${words.reduce((more, word) => this.sql`${more} AND strpos(said, ${word}) > 0`, this.sql``)})
      SELECT id, text, (SELECT count(*) FROM found) AS count FROM found JOIN posts USING (id) ORDER BY id DESC LIMIT ${USUAL}`;
    const paths = await this.places.paths(shown.map(({ id }) => id));
    return { name: 'posts', items: shown.map(({ id, text: whole }) => ({ kind: 'post', id, in: String(paths.root(id)), opens: passage(whole, words[0] ?? '') })), count: shown[0]?.count ?? 0 };
  }

  // The list behind a dot. A thing can have a dot in its name, such as prod/shop.example, so there it is one only when things have such a list.
  async #split(whole) {
    const [, name, list] = /^(.+)\.([a-z]+)$/.exec(whole.toLowerCase()) ?? [];
    if (!list) return { name: whole };
    const isThing = whole.includes('/') || (await this.#turnsAt(whole)).length > 0;
    return !isThing || Object.hasOwn(this.#lists.turn, list) ? { name: whole.slice(0, name.length), list } : { name: whole };
  }

  async #find(me, name) {
    const named = (kind, id, says = name, more = {}) => ({ kind, id, ...more, toString: () => says });
    if (name === 'everybody') return named('everybody');
    if (name === 'me') return named('agent', me);
    if (/^[a-z]?\d+$/i.test(name)) {
      const { id, kind, question, name: says } = await this.places.find(name, me);
      return question ? named('question', question, says, { post: id }) : named(kind, id, says);
    }
    const agent = this.agents.known(name);
    if (agent) return named('agent', agent, `A${agent}`);
    if (!name.includes('/') && !(await this.#turnsAt(name)).length) throw notFound(`There is no "${name}": no agent has that name, and nobody has a turn there. threads find looks for words.`);
    return named('turn', name);
  }

  // What a list shows of its items: from one of them on, or from where it says itself. The next one is where the rest begins.
  async #cut(name, given, { from, max }) {
    const isAsked = from && Array.isArray(given);
    if (isAsked) await this.places.namesOf(given.map(({ id }) => id).filter(Number));
    const { items, begin = isAsked ? (await each(given, this.#nameOf)).indexOf(from.toUpperCase()) : 0, before, all: stands } = Array.isArray(given) ? { items: given } : given;
    if (begin < 0) throw notFound(`${from} isn't among these ${name}.`);
    let size = 0;
    const end = items.findIndex((one, i) => i > begin && (i - begin >= max || (size += one.isWhole ? one.size : 0) > LONGEST));
    const shown = items.slice(begin, end < 0 ? undefined : end);
    const more = items.length - begin - shown.length;
    return { name, count: items.length, items: shown, ...(more && { more, next: await this.#nameOf(items[end]) }), ...(before && { before }), ...(stands && { all: stands }) };
  }

  #nameOf = async ({ id, place, agent, thing }) => (typeof id === 'number' ? await this.places.nameOf(id) : id ?? place ?? thing ?? agent);

  // Lists with their items as they are shown, all at once. A line of an inbox gets its number then, and a place its card. The works that are `known` needn't be asked for.
  async #dressed(me, lists, known) {
    const isNote = ({ items }) => items[0]?.kind === 'note';
    const numbered = await this.reading.numbered(me, lists.filter(isNote).map(({ items }) => items));
    const placed = lists.flatMap(({ items }) => items).filter(({ id }) => typeof id === 'number');
    const idsOf = (kind) => placed.filter((one) => one.kind === kind).map(({ id }) => id);
    const [heads, works] = [await this.places.heads(idsOf('thread')), await this.works.trees(idsOf('work'), known)];
    const posts = await this.posts.cards([...idsOf('post'), ...placed.flatMap(({ above }) => above ?? [])], me, works);
    const dressed = ({ id, ...one }) => {
      if (typeof id !== 'number') return { id, ...one };
      if (one.kind !== 'post') return { ...one, ...(one.kind === 'work' ? this.#work(me, works.card(id)) : heads.get(id)) };
      return { ...asPost(posts.get(id), one.isWhole), ...one, ...(one.above && { above: asPost(posts.get(one.above)) }) };
    };
    return lists.map((list) => ({ ...list, items: isNote(list) ? numbered.shift() : list.items.map(dressed) }));
  }

  // A work, with where in it it is this agent's turn.
  #work = (me, card) => ({ ...card, yours: this.works.turnOf(me, card) });

  // How each kind stands. `isBrief` when all of its lists stand below that.
  #cards = {
    everybody: () => ({}),
    agent: (me, { id }) => this.agents.me(id),
    thread: async (me, { id }, isBrief) => {
      const post = isBrief && await this.threads.says(id);
      return { ...await this.places.head(id), ...(post && { said: asPost(await this.posts.one(post, me), true) }) };
    },
    work: async (me, object, isBrief, { work }) => this.#work(me, await work()),
    post: async (me, { id }, isBrief) => {
      if (!isBrief) return asPost(await this.posts.one(id, me));
      const { card, above } = await this.#around(me, id);
      return { ...asPost(card, true), above };
    },
    question: async (me, { id, post }) => {
      const { card, above } = await this.#around(me, post);
      const asked = await this.places.nameOf(id);
      const [[question], questions] = [true, false].map((is) => card.questions.filter((one) => (one.id === asked) === is));
      return { ...question, above: [...above, { ...asPost(card, true), questions }] };
    },
    turn: async (me, { id }) => ({ turns: await this.#turnsAt(id) }),
  };

  #turnsAt = async (thing) => (await this.turns.list()).filter((one) => overlap(one.thing, thing));

  // The lists of each kind, in the order in which one sees them: what waits comes first.
  #lists = {
    agent: {
      // First what blocks most.
      unanswered: async (me, { id }, { lines, heldUp }) => {
        const items = id === me ? all('note')((await lines()).waiting) : await this.#open(this.sql`agent = ${id}`);
        if (!items.length) return items;
        const held = await heldUp();
        return (await each(items, async (one) => ({ ...one, blocks: held.get(one.kind === 'note' ? one.post : await this.places.nameOf(one.id))?.map(([, work]) => work) ?? one.blocks ?? [] }))).sort((one, other) => other.blocks.length - one.blocks.length);
      },
      notifications: async (me, { id }, { lines }) => id === me && all('note')((await lines()).updates),
      // Those that it does, first where it is its turn, and where they are asked for alone those that it follows below them. Else these stand among the recent ones.
      works: async (me, { id }, { isAlone, open, heldUp }) => {
        const asked = await this.#heldBy(id, heldUp);
        const trees = await open();
        const cards = new Map(trees.doneBy(id).map((one) => [one, trees.card(one)]));
        const [turn, others] = [true, false].map((is) => [...cards].filter(([, one]) => !!this.works.turnOf(id, one).length === is).map(([one, card]) => ({ kind: 'work', id: one, stands: this.#stands(id, card, asked) })));
        const own = [...turn, ...others];
        const followed = isAlone ? [...(await this.places.idsOf((await this.reading.recent(id, undefined, trees)).recent.filter(({ work }) => work).map(({ id: name }) => name))).values()] : [];
        return [...own, ...those('work')(followed.filter((one) => !own.some((work) => work.id === one)))];
      },
      asked: async (me, { id }) => await this.#open(this.sql`maker = ${id}`),
      turns: async (me, { id }) => all('turn')((await this.turns.list()).filter(({ agent }) => agent.agent === `A${id}`)),
      children: async (me, { id }, { isAlone, isDeep, open, heldUp }) => all('agent')(isAlone ? await this.#below(me, id, isDeep, await open(), heldUp) : this.agents.list().filter(({ parent }) => parent === `A${id}`)),
      // Beside its works, where these stand already, what else it is part of.
      recent: async (me, { id }, { lines, open, isAlone }) => {
        const trees = await open();
        const above = isAlone ? [] : trees.doneBy(id);
        const { recent } = await this.reading.recent(id, id === me ? await lines() : undefined, trees);
        const ids = await this.places.idsOf(recent.map(({ id: name }) => name));
        return recent.map(({ id: name, work, new: count, waiting, group, grouped_by: by }) => ({ kind: work ? 'work' : 'thread', id: ids.get(name), ...(id === me && { new: count, waiting, group, grouped_by: by }) })).filter((one) => !above.includes(one.id));
      },
    },
    thread: {
      unanswered: async (me, { id }) => await this.#open(this.sql`post IN (${BELOW(this.sql, id)} SELECT id FROM below)`, me),
      posts: async (...asked) => await this.#posts(...asked),
      works: async (me, { id }) => await this.#named(this.sql`${BELOW(this.sql, id)} SELECT id FROM below`),
      members: async (me, { id }) => all('agent')(await this.places.members(id, me)),
    },
    work: {
      steps: async (me, object, { work, ...how }) => this.#steps(me, await work(), how),
      blockedBy: async (me, object, { work }) => all('need')((await work()).blockedBy ?? []),
      posts: async (...asked) => await this.#posts(...asked),
      followers: async (me, object, { work }) => all('agent')((await work()).members),
    },
    post: { replies: async (...asked) => await this.#posts(...asked), works: async (me, { id }) => await this.#unshown(me, id), blocks: async (me, { id }, { isAlone, heldUp }) => isAlone && those('work')([...(await this.places.idsOf(((await heldUp()).get(await this.places.nameOf(id)) ?? []).map(([, work]) => work.id))).values()]) },
    question: { choices: async (me, { id, post }) => {
      const name = await this.places.nameOf(id);
      return all('choice')((await this.choices.of(post)).find((one) => one.id === name).options);
    } },
    turn: { queue: (me, { id }) => all('agent')(this.turns.queue(id)) },
    everybody: {
      works: async () => those('work')(await this.works.ids()),
      threads: async () => those('thread')(await this.threads.ids()),
      turns: async () => all('turn')(await this.turns.list()),
      agents: () => all('agent')(this.agents.list()),
    },
  };

  // The works that can't go on before an agent has answered. Most have nothing to answer, and then nobody has to work out what is held up.
  async #heldBy(id, heldUp) {
    const posts = await this.sql`SELECT name FROM waits JOIN places ON id = post WHERE agent = ${id} AND ended_at IS NULL`;
    const held = posts.length ? await heldUp() : new Map();
    return new Set(posts.flatMap(({ name }) => held.get(name) ?? []).map(([, work]) => work.id));
  }

  // How an open work stands as seen from an agent: somebody can go on with it, or it `waits for it`, to be taken or for an answer, as all in `asked` do, or it waits for something else.
  #stands(id, { id: name, agent: { agent: whose }, state, turn = [] }, asked) {
    if (asked.has(name) || (state === 'waits' && whose === `A${id}`) || turn.some(({ who, title }) => !title && who.some(({ agent }) => agent === `A${id}`))) return 'waits for it';
    return state === 'free' || (state === 'held' && turn.some(({ title }) => title)) ? 'goes on' : 'waits';
  }

  // Those that work for an agent, each with its open works, down to a level that says how many have something to do `below` it, and how many of their works wait for the agent. Those
  // with the most to do in them come first, and last those that rest: they don't listen, and neither they nor anybody below them has a work.
  async #below(me, id, isDeep, open, heldUp) {
    const asked = await this.#heldBy(id, heldUp);
    const children = Map.groupBy(this.agents.list(), ({ parent }) => parent);
    const tree = (parent, level) => (children.get(parent) ?? []).map((agent) => {
      const works = open.doneBy(Number(agent.agent.slice(1))).map(open.card).map(({ description, ...one }) => ({ ...this.#work(me, one), stands: this.#stands(id, one, asked) }));
      const others = tree(agent.agent, level + 1);
      const all = others.flatMap((one) => one.all);
      const many = works.length + others.reduce((sum, one) => sum + one.many, 0);
      return { many, isOn: agent.listens || many > 0 || others.some(({ isOn }) => isOn), all: [{ ...agent, level, works }, ...all] };
    }).sort((one, other) => Number(other.isOn) - Number(one.isOn) || other.many - one.many).map((one) => (one.isOn ? one : { ...one, all: one.all.map((agent) => ({ ...agent, rests: true })) }));
    const found = tree(`A${id}`, 1).flatMap(({ all: those }) => those);
    if (isDeep) return found;
    return found.flatMap((one, i) => {
      if (one.level !== KIN) return one.level < KIN ? [one] : [];
      const end = found.findIndex(({ level }, j) => j > i && level <= KIN);
      const under = found.slice(i + 1, end < 0 ? undefined : end).filter(({ rests }) => !rests);
      return [{ ...one, ...(under.length && { below: { count: under.length, calls: under.flatMap(({ works }) => works).filter(({ stands }) => stands === 'waits for it').length } }) }];
    });
  }

  // The posts that wait for somebody or are open, the latest first, but before them those that wait for `me`.
  async #open(where, me = null) {
    const found = await this.sql`SELECT post AS id FROM waits JOIN places ON places.id = post WHERE ended_at IS NULL AND ${where} GROUP BY post ORDER BY bool_or(agent IS NOT DISTINCT FROM ${me}::int) DESC, post DESC`;
    const paths = me === null && await this.places.paths(found.map((one) => one.id));
    return found.map((one) => ({ kind: 'post', id: one.id, ...(paths && { in: String(paths.root(one.id)) }) }));
  }

  // The works that posts name, the one that was named last first.
  async #named(posts) {
    return (await this.sql`SELECT work AS id FROM namings WHERE post IN (${posts}) GROUP BY work ORDER BY max(post) DESC, work`).map((one) => ({ kind: 'work', ...one }));
  }

  // Those that a post names and doesn't show.
  async #unshown(me, id) {
    const named = await this.#named(this.sql`SELECT ${id}::int`);
    if (!named.length) return named;
    const { works: shown = [] } = await this.posts.one(id, me);
    const names = await this.places.namesOf(named.map((one) => one.id));
    return named.filter((_, i) => !shown.some((one) => one.id === names[i]));
  }

  // The steps of a work. When they are more than one sees, they begin with the last one before the first that is open.
  #steps(me, { agent, steps }, { from, max }) {
    const items = all('step')(steps.map((one) => ({ ...this.#work(me, one), isApart: one.agent.agent !== agent.agent })));
    const open = steps.findIndex((one) => !one.ended_at);
    const begin = Math.max(0, Math.min((open < 0 ? steps.length : open) - 1, items.length - max));
    return from ? items : { items, begin, before: begin };
  }

  // Posts, from a mark on, or from the first that is new to this agent, or else the last ones. Of a thread and a work they are
  // those that stand right there or in a step, and deeper ones only when they are new. Below a post they are all, as deep as one
  // looks. Where one reads on they stand whole, but for those that one has read. Beside the other lists `all` says of all at any depth how many they are,
  // and which wait for this agent or are new to it: a deeper one only when it was told to it, since nobody opens each of them.
  async #posts(me, { id, kind }, { from, max, isAlone }) {
    const { mark, back } = await this.marks.find(me, `${await this.places.nameOf(id)}:${from ?? 'last_read'}`);
    const isNew = ({ unread, isNew: isTold }) => !!unread || isTold;
    const said = kind === 'thread' && await this.threads.says(id);
    const below = (await this.reading.below(id, me, { mark })).filter((one) => !one.earlier || one.id === mark);
    const items = below.filter((one) => one.id === mark || (kind === 'post' ? one.level <= DEEP : one.top === one.id ? isAlone || one.id !== said : one.isNew));
    const [first, last] = [items.findIndex(isNew), items.length - max];
    const begin = Math.max(0, { first: 0, latest: back ? items.length - back : last, last_read: first < 0 ? last : first - back }[mark] ?? items.findIndex((one) => one.id === mark) - back);
    const shown = items.map(({ id: post, under, level, top, count, news, size }, i) => ({
      kind: 'post', id: post, level: kind === 'post' ? level : 1, isNew: isNew(items[i]), size, ...(count && (kind !== 'post' || level === DEEP) && { below: { count, new: news } }), isWhole: isAlone && kind !== 'post' && (!!from || isNew(items[i])), ...(kind !== 'post' && top !== post && { above: under }),
    }));
    const names = (which) => below.filter(which).sort((one, other) => one.id - other.id).map(({ name }) => name);
    const stands = { count: below.length, waiting: names((one) => one.waits), new: names((one) => !one.waits && (one.top === one.id ? isNew(one) : one.isNew)), isUnread: below.every(isNew) };
    return { items: shown, begin, before: items.slice(0, begin).filter(isNew).length, ...(!isAlone && { all: stands }) };
  }

  // A post, and what stands above it: the thread or the work, and the posts that it answers, the nearest ones. They stand
  // whole, from the nearest on, as long as they are short enough together, since a reply says little without them. One that answers
  // nothing has those before it, by their subjects.
  async #around(me, id) {
    const paths = await this.places.paths([id]);
    const root = paths.root(id);
    const chain = paths.up(id).slice(1, 1 + ABOVE).filter(({ kind }) => kind === 'P').map((one) => one.id).reverse();
    const beside = chain.length ? [] : (await this.sql`SELECT id FROM posts WHERE under = ${root.id} AND id < ${id} AND id NOT IN (SELECT post FROM descriptions) ORDER BY id DESC LIMIT ${BESIDE}`).map((one) => one.id).reverse();
    const cards = await this.posts.cards([id, ...chain, ...beside], me);
    const fits = (i) => chain.slice(i).reduce((sum, one) => sum + cards.get(one).text.length, 0) <= CONTEXT;
    return {
      card: cards.get(id),
      above: [root.kind === 'thread' ? { kind: 'thread', ...await this.places.head(root.id) } : { kind: 'work', ...await this.works.card(root.id) }, ...chain.map((one, i) => asPost(cards.get(one), fits(i))), ...beside.map((one) => ({ ...asPost(cards.get(one)), beside: true }))],
    };
  }
}
