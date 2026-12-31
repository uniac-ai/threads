// One read for all objects. Each has a card, which says how it stands, and lists of other
// objects, each of these by its own card. So whoever shows them needs one way for each kind,
// wherever it stands.
import { opening, passage, subject, withoutSubject } from './line.mjs';
import { BELOW, NAME } from './places.mjs';
import { isRemoved } from './posts.mjs';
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
  constructor(db, agents, places, choices, posts, threads, works, marks, turns, reading) {
    Object.assign(this, { db, agents, places, choices, posts, threads, works, marks, turns, reading });
  }

  // How an object stands, such as W8, me or dev/database, with the first of each of its lists. Or one of these alone, W8.steps,
  // which can begin further on, W8.steps:W21. Posts begin at a mark as well, such as T1.posts:latest-10, and T1:latest-10 means them too. The page opens each level by itself, so it has all of them, `isDeep`.
  read(me, reference, { max = USUAL, isWhole = false, isDeep = false } = {}) {
    const [, whole, from] = /^(.*?)(?::([\w-]+))?$/.exec(reference);
    const { name, list } = this.#split(whole);
    if (!Number.isInteger(max) || max < 1 || max > MOST) throw invalid(`--max is a number from 1 to ${MOST}.`);
    const object = this.#find(me, name);
    const lists = this.#lists[object.kind];
    const alone = list ? Object.keys(lists).find((one) => one.toLowerCase() === list) : from && (object.kind === 'post' ? 'replies' : 'posts');
    if ((list || alone) && !Object.hasOwn(lists, alone ?? '')) throw invalid(`${object} has no ${alone ?? list}, but ${Object.keys(lists).join(', ')}.`);
    if (alone && isWhole && !ENDS.includes(alone)) throw invalid(`${alone} go on growing, so they come in parts: threads read ${reference} --max ${MOST}`);
    const upTo = this.reading.upTo();
    // All works that go on, what each post holds up of them, the inbox, and the work that is read.
    const open = once(() => this.works.trees());
    const how = { open, heldUp: once(() => open().heldUp()), lines: once(() => this.reading.lines(me, open())), work: once(() => this.works.one(me, object.id)) };
    const shown = (alone ? [alone] : Object.keys(lists)).flatMap((one) => {
      const most = isWhole && ENDS.includes(one) ? Infinity : max;
      const items = lists[one](me, object, { from, max: most, isAlone: !!alone, isDeep, ...how });
      return items ? [this.#cut(one, items, { from, max: most })] : [];
    });
    if (!shown.length) throw conflict(`What is new to ${object} is told to that agent alone.`);
    return { kind: object.kind, name: String(object), card: this.#cards[object.kind](me, object, !alone, how), lists: this.#dressed(me, shown, open.known), isAlone: !!alone, ...upTo };
  }

  // The threads, works, agents and posts that somebody looks for, by all of these words, or the posts at a place alone.
  find(me, query) {
    const words = query.text.toLowerCase().split(/\s+/).filter(Boolean);
    const isMeant = (...said) => words.every((word) => said.join('\n').toLowerCase().includes(word));
    const others = words.length && !query.references.length && !query.member && !query.within;
    const works = others ? this.works.find(isMeant, query.closed) : [];
    const agents = others ? this.agents.list().filter(({ name, title, about }) => isMeant(name, title, about)) : [];
    const list = (name, items) => ({ name, items: items.slice(0, USUAL), count: items.length });
    return { lists: this.#dressed(me, [list('threads', those('thread')(query.within ? [] : this.threads.ids(query))), list('works', those('work')(works)), list('agents', all('agent')(agents)), this.#said(query)].filter(({ count }) => count)) };
  }

  // The posts that have all of these words, the latest first, each by the passage with the first of them: at a place and at
  // any depth below it, or wherever something goes on. A reference and a member are a thread's alone.
  #said({ text, closed, within, references, member }) {
    const words = text.split(/\s+/).filter(Boolean);
    if (!within && (!words.length || references.length || member)) return { name: 'posts', items: [], count: 0 };
    const begin = within ? 'SELECT :within' : 'SELECT id FROM threads WHERE :closed OR outcome IS NULL UNION ALL SELECT id FROM works WHERE whole IS NULL AND (:closed OR ended_at IS NULL)';
    const found = this.db.prepare(`WITH RECURSIVE there (id) AS (${begin} UNION ALL SELECT works.id FROM there JOIN works ON whole = there.id UNION ALL SELECT p.id FROM there JOIN posts p ON p.under = there.id)
      SELECT id, text FROM there JOIN posts USING (id) WHERE NOT EXISTS (SELECT 1 FROM json_each(:words) WHERE NOT instr(lower(text), lower(value))) ORDER BY id DESC`).all({ words: JSON.stringify(words), ...(within ? { within: within.id } : { closed: Number(closed) }) }).filter((one) => !isRemoved(one.text));
    const shown = found.slice(0, USUAL);
    const paths = this.places.paths(shown.map(({ id }) => id));
    return { name: 'posts', items: shown.map(({ id, text: whole }) => ({ kind: 'post', id, in: String(paths.root(id)), opens: passage(whole, words[0] ?? '') })), count: found.length };
  }

  // The list behind a dot. A thing can have a dot in its name, such as prod/shop.example, so there it is one only when things have such a list.
  #split(whole) {
    const [, name, list] = /^(.+)\.([a-z]+)$/.exec(whole.toLowerCase()) ?? [];
    if (!list) return { name: whole };
    const isThing = whole.includes('/') || this.#turnsAt(whole).length > 0;
    return !isThing || Object.hasOwn(this.#lists.turn, list) ? { name: whole.slice(0, name.length), list } : { name: whole };
  }

  #find(me, name) {
    const named = (kind, id, says = name, more = {}) => ({ kind, id, ...more, toString: () => says });
    if (name === 'everybody') return named('everybody');
    if (name === 'me') return named('agent', me);
    if (/^[a-z]?\d+$/i.test(name)) {
      const { id, kind, question, name: says } = this.places.find(name, me);
      return question ? named('question', question, says, { post: id }) : named(kind, id, says);
    }
    const agent = this.agents.known(name);
    if (agent) return named('agent', agent, `A${agent}`);
    if (!name.includes('/') && !this.#turnsAt(name).length) throw notFound(`There is no "${name}": no agent has that name, and nobody has a turn there. threads find looks for words.`);
    return named('turn', name);
  }

  // What a list shows of its items: from one of them on, or from where it says itself. The next one is where the rest begins.
  #cut(name, given, { from, max }) {
    if (from && Array.isArray(given)) this.places.namesOf(given.map(({ id }) => id).filter(Number));
    const { items, begin = from ? given.findIndex((one) => this.#nameOf(one) === from.toUpperCase()) : 0, before, all: stands } = Array.isArray(given) ? { items: given } : given;
    if (begin < 0) throw notFound(`${from} isn't among these ${name}.`);
    let size = 0;
    const end = items.findIndex((one, i) => i > begin && (i - begin >= max || (size += one.isWhole ? one.size : 0) > LONGEST));
    const shown = items.slice(begin, end < 0 ? undefined : end);
    const more = items.length - begin - shown.length;
    return { name, count: items.length, items: shown, ...(more && { more, next: this.#nameOf(items[end]) }), ...(before && { before }), ...(stands && { all: stands }) };
  }

  #nameOf = ({ id, place, agent, thing }) => (typeof id === 'number' ? this.places.nameOf(id) : id ?? place ?? thing ?? agent);

  // Lists with their items as they are shown, all at once. A line of an inbox gets its number then, and a place its card. The works that are `known` needn't be asked for.
  #dressed(me, lists, known) {
    const isNote = ({ items }) => items[0]?.kind === 'note';
    const numbered = this.reading.numbered(me, lists.filter(isNote).map(({ items }) => items));
    const placed = lists.flatMap(({ items }) => items).filter(({ id }) => typeof id === 'number');
    const idsOf = (kind) => placed.filter((one) => one.kind === kind).map(({ id }) => id);
    const [heads, works] = [this.places.heads(idsOf('thread')), this.works.trees(idsOf('work'), known)];
    const posts = this.posts.cards([...idsOf('post'), ...placed.flatMap(({ above }) => above ?? [])], me, works);
    const dressed = ({ id, ...one }) => {
      if (typeof id !== 'number') return { id, ...one };
      if (one.kind !== 'post') return { ...one, ...(one.kind === 'work' ? this.#work(me, works.card(id)) : heads.get(id)) };
      return { ...asPost(posts.get(id), one.isWhole), ...one, ...(one.above && { above: asPost(posts.get(one.above)) }) };
    };
    return lists.map((list) => ({ ...list, items: isNote(list) ? all('note')(numbered.shift()) : list.items.map(dressed) }));
  }

  // A work, with where in it it is this agent's turn.
  #work = (me, card) => ({ ...card, yours: this.works.turnOf(me, card) });

  // How each kind stands. `isBrief` when all of its lists stand below that.
  #cards = {
    everybody: () => ({}),
    agent: (me, { id }) => this.agents.me(id),
    thread: (me, { id }, isBrief) => {
      const post = isBrief && this.threads.says(id);
      return { ...this.places.head(id), ...(post && { said: asPost(this.posts.one(post, me), true) }) };
    },
    work: (me, object, isBrief, { work }) => this.#work(me, work()),
    post: (me, { id }, isBrief) => {
      if (!isBrief) return asPost(this.posts.one(id, me));
      const { card, above } = this.#around(me, id);
      return { ...asPost(card, true), above };
    },
    question: (me, { id, post }) => {
      const { card, above } = this.#around(me, post);
      const asked = this.places.nameOf(id);
      const [[question], questions] = [true, false].map((is) => card.questions.filter((one) => (one.id === asked) === is));
      return { ...question, above: [...above, { ...asPost(card, true), questions }] };
    },
    turn: (me, { id }) => ({ turns: this.#turnsAt(id) }),
  };

  #turnsAt = (thing) => this.turns.list().filter((one) => overlap(one.thing, thing));

  // The lists of each kind, in the order in which one sees them: what waits comes first.
  #lists = {
    agent: {
      // First what blocks most.
      unanswered: (me, { id }, { lines, heldUp }) => {
        const items = id === me ? all('note')(lines().waiting) : this.#open('agent = :id', { id });
        return items.map((one) => ({ ...one, blocks: heldUp().get(one.kind === 'note' ? one.post : this.places.nameOf(one.id))?.map(([, work]) => work) ?? one.blocks ?? [] })).sort((one, other) => other.blocks.length - one.blocks.length);
      },
      notifications: (me, { id }, { lines }) => id === me && all('note')(lines().updates),
      // Those that it does, first where it is its turn, and where they are asked for alone those that it follows below them. Else these stand among the recent ones.
      works: (me, { id }, { isAlone, open, heldUp }) => {
        const asked = this.#heldBy(id, heldUp);
        const cards = new Map(open().doneBy(id).map((one) => [one, open().card(one)]));
        const [turn, others] = [true, false].map((is) => [...cards].filter(([, one]) => !!this.works.turnOf(id, one).length === is).map(([one, card]) => ({ kind: 'work', id: one, stands: this.#stands(id, card, asked) })));
        const own = [...turn, ...others];
        const followed = isAlone ? [...this.places.idsOf(this.reading.recent(id, undefined, open()).recent.filter(({ work }) => work).map(({ id: name }) => name)).values()] : [];
        return [...own, ...those('work')(followed.filter((one) => !own.some((work) => work.id === one)))];
      },
      asked: (me, { id }) => this.#open('maker = :id', { id }),
      turns: (me, { id }) => all('turn')(this.turns.list().filter(({ agent }) => agent.agent === `A${id}`)),
      children: (me, { id }, { isAlone, isDeep, open, heldUp }) => all('agent')(isAlone ? this.#below(me, id, isDeep, open(), heldUp) : this.agents.list().filter(({ parent }) => parent === `A${id}`)),
      // Beside its works, where these stand already, what else it is part of.
      recent: (me, { id }, { lines, open, isAlone }) => {
        const above = isAlone ? [] : open().doneBy(id);
        const { recent } = this.reading.recent(id, id === me ? lines() : undefined, open());
        const ids = this.places.idsOf(recent.map(({ id: name }) => name));
        return recent.map(({ id: name, work, new: count, waiting, group, grouped_by: by }) => ({ kind: work ? 'work' : 'thread', id: ids.get(name), ...(id === me && { new: count, waiting, group, grouped_by: by }) })).filter((one) => !above.includes(one.id));
      },
    },
    thread: {
      unanswered: (me, { id }) => this.#open('post IN (SELECT id FROM below)', { id }, me),
      posts: (...asked) => this.#posts(...asked),
      works: (me, { id }) => this.#named(id, 'below'),
      members: (me, { id }) => all('agent')(this.places.members(id, me)),
    },
    work: {
      steps: (me, object, { work, ...how }) => this.#steps(me, work(), how),
      blockedBy: (me, object, { work }) => all('need')(work().blockedBy ?? []),
      posts: (...asked) => this.#posts(...asked),
      followers: (me, object, { work }) => all('agent')(work().members),
    },
    post: { replies: (...asked) => this.#posts(...asked), works: (me, { id }) => this.#unshown(me, id), blocks: (me, { id }, { isAlone, heldUp }) => isAlone && those('work')([...this.places.idsOf((heldUp().get(this.places.nameOf(id)) ?? []).map(([, work]) => work.id)).values()]) },
    question: { choices: (me, { id, post }) => all('choice')(this.choices.of(post).find((one) => one.id === this.places.nameOf(id)).options) },
    turn: { queue: (me, { id }) => all('agent')(this.turns.queue(id)) },
    everybody: {
      works: () => those('work')(this.works.ids()),
      threads: () => those('thread')(this.threads.ids()),
      turns: () => all('turn')(this.turns.list()),
      agents: () => all('agent')(this.agents.list()),
    },
  };

  // The works that can't go on before an agent has answered. Most have nothing to answer, and then nobody has to work out what is held up.
  #heldBy = (id, heldUp) => new Set(this.db.prepare(`SELECT ${NAME('post')} AS name FROM waits WHERE agent = ? AND ended_at IS NULL`).all(id).flatMap(({ name }) => heldUp().get(name) ?? []).map(([, work]) => work.id));

  // How an open work stands as seen from an agent: somebody can go on with it, or it `waits for it`, to be taken or for an answer, as all in `asked` do, or it waits for something else.
  #stands(id, { id: name, agent: { agent: whose }, state, turn = [] }, asked) {
    if (asked.has(name) || (state === 'waits' && whose === `A${id}`) || turn.some(({ who, title }) => !title && who.some(({ agent }) => agent === `A${id}`))) return 'waits for it';
    return state === 'free' || (state === 'held' && turn.some(({ title }) => title)) ? 'goes on' : 'waits';
  }

  // Those that work for an agent, each with its open works, down to a level that says how many have something to do `below` it, and how many of their works wait for the agent. Those
  // with the most to do in them come first, and last those that rest: they don't listen, and neither they nor anybody below them has a work.
  #below(me, id, isDeep, open, heldUp) {
    const asked = this.#heldBy(id, heldUp);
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
  #open(where, { id }, me = null) {
    const found = this.db.prepare(`${BELOW} SELECT post AS id FROM waits JOIN places ON places.id = post WHERE ended_at IS NULL AND ${where} AND (:id NOTNULL) GROUP BY post ORDER BY max(agent IS :me) DESC, post DESC`).all({ id, me });
    const paths = me === null && this.places.paths(found.map((one) => one.id));
    return found.map((one) => ({ kind: 'post', id: one.id, ...(paths && { in: String(paths.root(one.id)) }) }));
  }

  // The works that posts name, the one that was named last first.
  #named(id, posts) {
    return this.db.prepare(`${BELOW} SELECT work AS id FROM namings WHERE post IN (SELECT id FROM ${posts}) GROUP BY work ORDER BY max(post) DESC`).all({ id }).map((one) => ({ kind: 'work', ...one }));
  }

  // Those that a post names and doesn't show.
  #unshown(me, id) {
    const named = this.#named(id, '(SELECT :id AS id)');
    if (!named.length) return named;
    const { works: shown = [] } = this.posts.one(id, me);
    const names = this.places.namesOf(named.map((one) => one.id));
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
  #posts(me, { id, kind }, { from, max, isAlone }) {
    const { mark, back } = this.marks.find(me, `${this.places.nameOf(id)}:${from ?? 'last_read'}`);
    const isNew = ({ unread, isNew: isTold }) => !!unread || isTold;
    const said = kind === 'thread' && this.threads.says(id);
    const below = this.reading.below(id, me, { mark }).filter((one) => !one.earlier || one.id === mark);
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
  #around(me, id) {
    const paths = this.places.paths([id]);
    const root = paths.root(id);
    const chain = paths.up(id).slice(1, 1 + ABOVE).filter(({ kind }) => kind === 'P').map((one) => one.id).reverse();
    const beside = chain.length ? [] : this.db.prepare('SELECT id FROM posts WHERE under = ? AND id < ? AND id NOT IN (SELECT post FROM descriptions) ORDER BY id DESC LIMIT ?').all(root.id, id, BESIDE).map((one) => one.id).reverse();
    const cards = this.posts.cards([id, ...chain, ...beside], me);
    const fits = (i) => chain.slice(i).reduce((sum, one) => sum + cards.get(one).text.length, 0) <= CONTEXT;
    return {
      card: cards.get(id),
      above: [root.kind === 'thread' ? { kind: 'thread', ...this.places.head(root.id) } : { kind: 'work', ...this.works.card(root.id) }, ...chain.map((one, i) => asPost(cards.get(one), fits(i))), ...beside.map((one) => ({ ...asPost(cards.get(one)), beside: true }))],
    };
  }
}
