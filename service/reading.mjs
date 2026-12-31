// What an agent gets to read: a place with what stands there, all that is new to
// it, its inbox, and the threads it looks for. All that can be told of these is
// worked out here, so that the command and the page only show it.
import { chose } from './choices.mjs';
import { transaction } from './database.mjs';
import { begins, called, opening } from './line.mjs';
import { POST } from './posts.mjs';
import { BELOW, MEMBERS, NOTHING, UNREAD, UP, WAITS } from './places.mjs';
import { conflict } from './refusal.mjs';
import { first } from './threads.mjs';
import { beginning } from './words.mjs';
import { MOVED, OVER, TURNS } from './works.mjs';

// How much one reads at once, in characters, so that whoever runs the command sees all
// of it, and what counts for a post beside its text, or for its line in an outline.
const MOST = 20_000;
const HEADING = 400;
const LINE = 200;
// How many lines of its inbox one gets beside what is read whole.
const LINES = 10;

// How long before an agent began something may have been announced that still concerns it.
const EARLIER = 2 * 24 * 60 * 60 * 1000;

// Whether a post `p` is told to :me by itself.
const OWN = 'EXISTS (SELECT 1 FROM notices WHERE post = p.id AND agent = :me UNION SELECT 1 FROM waits WHERE post = p.id AND agent = :me)';

// When a line of an inbox came, or what is told with it.
const latest = ({ at, over = [] }) => Math.max(at, ...over.map((one) => one.at));

const P = (id) => `P${id}`;
const N = (number) => `N${number}`;

export class Reading {
  constructor(db, clock, agents, places, choices, posts, threads, works, marks) {
    Object.assign(this, { db, clock, agents, places, choices, posts, threads, works, marks });
  }

  // What one reads from a mark on, as much as one reads at once: what stands right at the
  // place, or with `all` everything below it. Behind `last_read` is what this agent hasn't
  // read, and behind a post all from there on. `left` is how much more there is, `before`
  // how much is unread before it, and `elsewhere` is where something further down is new.
  show(me, reference, { all, outline, most = MOST }) {
    const { place, mark, back } = this.marks.find(me, reference);
    const id = typeof mark === 'number' && !all ? this.places.above(mark) : place.id;
    const below = this.below(id, me, { mark });
    const line = below.filter((one) => (all || one.level === 1) && (outline || !one.earlier || one.id === mark));
    const marked = line.findIndex((one) => one.id === mark);
    const isBehind = { first: () => true, latest: () => false, last_read: ({ unread }) => unread }[mark] ?? ((one, i) => i >= marked);
    const first = line.findIndex(isBehind);
    const from = first < 0 ? line.length : first;
    const begin = Math.max(0, from - back);
    const next = line.filter((one, i) => i >= begin && (i < from || isBehind(one, i)));
    let size = 0;
    const end = next.findIndex((one, i) => (size += outline ? LINE : one.size + HEADING) > most && i > 0);
    const shown = new Set(end < 0 ? next : next.slice(0, end));
    const before = line.slice(0, begin).filter(({ unread }) => unread).length;
    const passed = before && place.kind !== 'post' ? this.lines(me).updates.filter(({ line: one }) => ['news', 'moved'].includes(one.kind) && one.place === id) : [];
    const elsewhere = Map.groupBy(below.filter((one) => one.isNew && one.level > 1 && !shown.has(one)), ({ under }) => under);
    return {
      place: this.places.nameOf(id), ...this.#head(id, me), post: this.posts.one(id, me), posts: this.#cards([...shown], me).map((one) => (outline ? { ...one, text: beginning(one.text) } : one)), goes_on: end < 0 ? null : P(next[end].id), left: next.length - shown.size,
      before, ...(passed.length && { number: this.#shown(me, passed)[0][0].number }), elsewhere: [...elsewhere].map(([other, { length }]) => ({ id: this.places.nameOf(other), new: length })),
    };
  }

  // What is new to an agent, as much as one reads at once. Whole are the posts that wait for it or are
  // told to it by themselves, and the threads and posts that it was added to. The rest of its inbox comes
  // as lines: what `ended` and how much else is new in each thread, and what `stands` already read and waits
  // for it still, the latest ones, with how many more there are. `left` is how much more there is to read, and `last` and
  // `at` say up to where this shows all.
  news(me) {
    const [last, at] = [this.#last(), this.clock()];
    const { waiting, updates } = this.lines(me);
    const news = new Set(this.#new(me).map(({ id }) => P(id)));
    const headOf = this.#heads();
    const isWhole = ({ post }) => post && news.has(post);
    let size = 0;
    let left = 0;
    const whole = (lines) => lines.filter(isWhole).reverse().filter(({ post }) => {
      if (size > MOST) return (left += 1, false);
      size += this.posts.textOf(Number(post.slice(1))).length + HEADING;
      return true;
    });
    const known = [updates.filter((one) => !one.added && !isWhole(one)).sort((one, other) => Number(!!other.told) - Number(!!one.told)), waiting.filter((one) => !isWhole(one))];
    const [forIt, told, ...lines] = this.#shown(me, whole(waiting), whole(updates), ...known.map((all) => all.slice(0, LINES)));
    const [rest, stands] = lines.map((some, i) => ({ lines: some, more: known[i].length - some.length }));
    const card = ({ post, number }) => ({ ...this.posts.one(Number(post.slice(1)), me), number, thread: headOf(Number(post.slice(1))) });
    const places = updates.filter(({ added }) => added).reverse().flatMap(({ place }) => {
      if (size > MOST) return (left += 1, []);
      const one = this.show(me, place, { most: MOST - size });
      size += one.posts.reduce((sum, { text }) => sum + text.length + HEADING, HEADING);
      return [one];
    });
    return { waiting: forIt.map(card), told: told.map(card), places, updates: rest, stands, left, last, at };
  }

  // The whole thread or work that a place is or stands in, for whoever keeps it in sight.
  // `timeline` is what happened right in it, in time. Whoever has it from before gives
  // the `at` of then as `since`, and gets the posts where something, also below them,
  // is new or changed since. `begin` is where one begins to read: at the place,
  // or else at the first post in that order that is new at any depth, or unread right
  // in the thread, or else at the last one there. `unread` and `new` name all posts that are so,
  // the first also those where something ended that this agent hasn't seen, and `stands` each
  // place in it where it is a member or subscribed to something.
  keep(me, place, since) {
    const { id, kind } = place;
    if (kind === 'agent') throw conflict(`${place} is an agent.`);
    const thread = this.places.rootOf(id);
    const at = this.clock();
    const below = this.below(thread.id, me, { sought: since ? undefined : id }).sort((a, b) => a.id - b.id);
    const top = below.filter(({ level }) => level === 1);
    const ended = new Set([...this.#ended(me), ...this.choices.unseen(me)].map(({ post }) => post));
    const start = below.filter(({ level, unread, isNew }) => isNew || (level === 1 && unread)).sort((a, b) => a.top - b.top)[0] ?? top.at(-1);
    return {
      at, ...this.#head(thread.id, me, { deep: true }), marks: this.marks.list(me, thread.id), stands: this.places.standsIn(me, thread.id), unread: below.map(({ id, unread }) => (unread || ended.has(id)) && P(id)).filter(Boolean), new: below.filter(({ isNew }) => isNew).map(({ id }) => P(id)), begin: kind === 'post' ? String(place) : start ? P(start.id) : null,
      timeline: this.#timeline(thread, below), posts: this.#cards(below.filter(({ changed }) => changed >= since), me),
    };
  }

  // What happened right in a thread or at a work, by the name of what did it: each post, each
  // description, and the end.
  #timeline({ outcome }, below) {
    const did = ({ id, describes }) => (describes ? (id === below[0].id ? 'open' : 'describe') : id === outcome ? 'close' : 'post');
    return below.filter(({ level }) => level === 1).map((one) => ({ did: did(one), post: P(one.id), at: one.made_at, agent: this.agents.card(one.maker) })).sort((a, b) => a.at - b.at);
  }

  // What stands above a place's posts: its thread, or its work with all of that, its members, what this agent subscribed to there, and what isn't finished below it.
  #head(id, me, how) {
    const { id: root, kind } = this.places.rootOf(id);
    return { thread: this.#heads()(id), ...(kind === 'work' && { work: this.works.one(me, root, how) }), members: this.places.members(id, me), subscribed: this.places.subscribed(me, id), unfinished: this.#unfinished(id, me) };
  }

  // The posts below a place that wait for somebody or are open, and how each stands.
  #unfinished(id, me) {
    return this.db.prepare(`${BELOW} ${POST} JOIN below USING (id) WHERE EXISTS (SELECT 1 FROM waits WHERE post = p.id AND ended_at IS NULL) ORDER BY p.id`).all({ id }).map((row) => this.posts.card(row, me)).map(({ id: post, agent, item, waits, yours }) => ({ id: post, agent, item, waits, yours }));
  }

  // The threads that somebody looks for, with what waits for it there, and how much is new to it at any
  // depth, also what ended. Those that it is a member of itself stand as its inbox has them, and behind these the others.
  find(me, query) {
    const { threads, found } = this.threads.find(query);
    const { order, at } = this.#standing(me);
    const rank = ({ id }) => (order.includes(id) ? order.indexOf(id) : order.length);
    const own = query.member === me ? threads.toSorted((one, other) => rank(one) - rank(other)) : threads;
    return { found, threads: own.map((thread) => ({ ...thread, ...at(thread.id) })) };
  }

  // What an agent's inbox has of each thread and work: in which `order` they stand there, and `at` each how much is new and what waits, in the works in it too.
  #standing(me, { waiting, updates, news } = this.lines(me)) {
    const rootOf = ({ thread, work }) => (thread ?? work).id;
    const known = [...news.map(({ thread }) => String(thread)), ...updates.filter(({ ended }) => ended).map(rootOf)];
    const around = new Map([...new Set([...waiting.map(rootOf), ...known])].map((name) => [name, [name, ...this.places.around(name)]]));
    return {
      order: [...waiting, ...updates].map(rootOf),
      at: (root) => ({ new: known.filter((name) => around.get(name).includes(root)).length, waiting: waiting.filter((one) => around.get(rootOf(one)).includes(root)).map(({ place }) => place).reverse() }),
    };
  }

  // The threads and works that an agent is part of and that go on, what moved last first: where was I? A work that is in another one of these stands there. Each with how much
  // is new there, what waits for it, whether it `pinned` it and the `group` that it is in there, with who put it there if that was another one.
  recent(me, lines) {
    const { at } = this.#standing(me, lines);
    const rows = this.db.prepare(`WITH own (id) AS (SELECT place FROM standings JOIN threads ON id = place WHERE agent = :me AND member AND outcome IS NULL
        UNION SELECT id FROM works WHERE agent = :me AND ended_at IS NULL UNION SELECT id FROM standings JOIN works ON id = place WHERE standings.agent = :me AND member AND ended_at IS NULL)
      SELECT id, coalesce(pinned, 0) AS pinned, grouped, grouped_by FROM own LEFT JOIN standings ON place = id AND agent = :me WHERE NOT EXISTS (SELECT 1 FROM within WHERE work = id AND whole IN (SELECT id FROM own))`).all({ me });
    const recent = rows.map(({ id, pinned, grouped, grouped_by: by }) => {
      const { kind } = this.places.rootOf(id);
      const work = kind === 'work' && this.works.card(id);
      const { id: name, title, written_at: written } = work ? this.works.head(id) : this.threads.one(id);
      return { id: name, title, moved_at: Math.max(written, work ? work.moved_at : 0), ...at(name), pinned: !!pinned, ...(grouped && { group: grouped, ...(by && { grouped_by: this.agents.card(by) }) }), ...(work && { work }) };
    });
    return { recent: recent.sort((one, other) => other.moved_at - one.moved_at) };
  }

  // The inbox of an agent, the latest first. `waiting` is each post that waits for it, until it acks that
  // or whoever wrote it closes it. `updates` go once it reads or clears them. Those that are `told` to it by itself are what ended that it asked
  // for or was asked, where it was added, and what names it. The others say how much else is new in each thread.
  // `awaited` is what it wrote itself that isn't finished. Looking changes none of it, beside that each line has a
  // `number` from then on, and `last` and `at` say up to where this shows all.
  inbox(me) {
    const at = this.clock();
    const lines = this.lines(me);
    const [waiting, updates] = this.#shown(me, lines.waiting, lines.updates);
    const own = this.db.prepare('SELECT DISTINCT post FROM waits JOIN places ON id = post WHERE ended_at IS NULL AND maker = ? ORDER BY post').all(me).map(({ post }) => post);
    const headOf = this.#heads();
    return { waiting, updates, works: this.works.list({ agents: [me] }).filter(({ isGiven }) => !isGiven), awaited: own.map((id) => ({ ...this.posts.one(id, me), thread: headOf(id) })), at, last: this.#last() };
  }

  // The lines of an inbox, each with its `line` in the notifications: what it is about, and up to where.
  lines(me) {
    const news = this.#new(me);
    const headOf = this.#heads();
    const line = (place, one, kind, until = 0) => ({ place: this.places.nameOf(place), thread: headOf(place), ...one, line: { kind, place, until } });
    // What stands below a post that waits is told there, and not once more for its thread.
    const turns = this.works.turns(me);
    const rest = new Map(news.filter((one) => !one.own).map((one) => [one.id, one]));
    const lately = (lines) => lines.reverse().sort((one, other) => latest(other) - latest(one));
    const waiting = lately(this.#waitingFor(me).map((id) => {
      const below = this.db.prepare(`${BELOW} SELECT id FROM below`).all({ id }).filter((one) => rest.delete(one.id));
      const over = this.works.overIn(me, id);
      return line(id, { ...this.#post(id, me), new: below.length, ...(over.length && { over }) }, 'waits');
    }).concat(turns.filter(({ by, level }) => by && level > 1).map((one) => this.#work(one, 'waits'))));
    const added = this.#added(me);
    const isThread = (place) => headOf(place).id === this.places.nameOf(place);
    // What was written in a work is told with the one that this agent follows, which has that in it.
    const threads = Map.groupBy(rest.values(), ({ place, thread }) => (thread.kind === 'work' && this.places.followedAt(me, place)) || thread.id);
    for (const { place } of added) if (isThread(place) && !threads.has(place)) threads.set(place, []);
    // What was written at a work that goes on or moved is told with that.
    const [freed, moved] = [turns.filter(({ by, level }) => !by || level < 2), this.works.moved(me)].map((all, i) => all.map((one) => {
      const posts = threads.get(one.id) ?? [];
      threads.delete(one.id);
      return { ...this.#work(one, i ? 'moved' : 'freed', Math.max(one.at, posts.at(-1)?.at ?? 0)), told: !i || one.level > 0, ended: true, ...(posts.length && { new: posts.length }) };
    }));
    const updates = lately([
      ...news.filter((one) => one.own && !one.waits).map(({ id }) => line(id, { ...this.#post(id, me), told: true }, 'told')),
      ...this.#ended(me).map(({ post, ...one }) => line(post, { above: this.#above(post), ...one, told: true, ended: true }, `ended ${one.did}`, one.at)),
      ...this.choices.unseen(me).map(({ post, agent, chosen, at }) => line(post, { above: this.#above(post), who: [this.agents.card(agent)], did: chose(chosen), at, told: true, ended: true }, `chose ${agent}`, at)),
      ...added.filter(({ place }) => !isThread(place)).map(({ place, by, at: then }) => line(place, { above: this.#above(place), who: [by], did: 'added you', at: then, told: true, added: true }, 'added', then)),
      ...freed, ...moved,
      ...[...threads].map(([id, posts]) => line(id, { above: this.#above(id), ...this.#thread(id, posts, added.find(({ place }) => place === id)) }, 'news', posts.at(-1)?.id)),
    ]);
    return { waiting, updates, news };
  }

  // A work as its line in an inbox says it: how it stands, and who did what, also with one that is in it.
  #work = ({ id, by, did, at }, kind, until = at) => ({ place: this.places.nameOf(id), work: this.works.card(id), who: by ? [this.agents.card(by)] : [], did, at, line: { kind, place: id, until } });

  // Lines of an inbox as an agent is shown them, each with its number: the next one when it wasn't shown yet or now has more in it.
  #shown(me, ...all) {
    const add = this.db.prepare('INSERT INTO notifications (agent, number, kind, place, until) SELECT :me, coalesce(max(number), 0) + 1, :kind, :place, :until FROM notifications WHERE agent = :me RETURNING number');
    // All at once, since each time that something is saved the service waits for the disk.
    transaction(this.db, () => {
      for (const { line } of all.flat().sort((a, b) => a.at - b.at)) line.number = this.#numberOf(me, line) ?? add.get({ me, ...line }).number;
    });
    return all.map((lines) => lines.map(({ line, ...one }) => ({ number: N(line.number), ...one })));
  }

  numbered = (me, lines) => this.#shown(me, lines)[0];

  // The number of a line, unless that wasn't shown as it is now.
  #numberOf = (me, { kind, place, until }) => this.db.prepare('SELECT number FROM notifications WHERE agent = ? AND place = ? AND kind = ? AND until = ?').get(me, place, kind, until)?.number;

  // What an agent means in its inbox, `waiting` or `updates`: N3 as it was shown, a post, all that stands in another place, or `all`. Of the last
  // two it means the lines that it was shown, and `hidden` is how many it wasn't, so that nothing goes that it doesn't know of. A post
  // alone is meant in any case, and so is a work that was given to it, also while that is blocked, without what waits there.
  named(me, names, which) {
    const lines = this.lines(me)[which].map(({ line }) => ({ ...line, number: this.#numberOf(me, line) }));
    const hidden = new Set();
    const known = (some) => some.filter((one) => one.number || !hidden.add(one));
    const named = names.flatMap((name) => {
      if (name === 'all') return known(lines);
      if (/^n\d+$/i.test(name)) return [this.#numbered(me, Number(name.slice(1)), which)];
      const { id, kind } = this.places.find(name);
      const there = lines.filter(({ place }) => place === id);
      if (kind === 'post' || (which === 'waiting' && this.works.isGiven(me, id))) return there.length ? there : [{ place: id }];
      return known(lines.filter((one) => this.places.isIn(one.place, id)));
    });
    return { named: [...new Map(named.map((one) => [`${one.kind} ${one.place} ${one.until}`, one])).values()], hidden: hidden.size };
  }

  // The line that had a number, if it is one of `which`.
  #numbered(me, number, which) {
    const one = this.places.notification(me, number);
    if ((one.kind === 'waits') === (which === 'waiting')) return one;
    throw conflict(which === 'waiting' ? `N${number} is an update, and doesn't wait for you: threads run /clear N${number}` : `N${number} waits for you: threads run /ack N${number}`);
  }

  // Ends updates in an agent's inbox, each as far as it was shown. What isn't told in them stays.
  clear(me, names) {
    const { named, hidden } = this.named(me, names, 'updates');
    const lines = named.filter(({ kind }) => kind);
    const none = names.length === 1 && names[0] !== 'all' && names[0].toUpperCase();
    for (const one of lines) this.#clear(me, one);
    const more = hidden ? ` You weren't shown ${hidden} more: threads read me` : '';
    if (lines.length) return `${first(lines.map(({ number, place }) => (number ? N(number) : this.places.nameOf(place))))} ${lines.length > 1 ? 'are' : 'is'} cleared.${more}`;
    const waits = none && this.named(me, names, 'waiting').named.some(({ kind }) => kind);
    return `There is no update${none ? ` for ${none}` : ''}${more ? ' that you were shown' : ''}.${more}${waits ? ` ${none.startsWith('P') || none.startsWith('N') ? 'It' : 'Something there'} waits for you: threads run /ack ${none}` : ''}`;
  }

  #clear(me, { kind, place, until }) {
    if (kind.startsWith('ended')) {
      for (const one of this.#unseen(me)) if (one.post === place && one.ended_at <= until && kind === `ended ${this.#ending(one, me)}`) this.db.prepare('UPDATE waits SET unseen_by = NULL WHERE post = ? AND agent IS ?').run(place, one.agent);
      return;
    }
    if (kind.startsWith('chose')) return this.choices.seen(place, Number(kind.slice(6)), until);
    if (kind === 'told') return this.places.knows(me, [place]);
    if (kind === 'moved' || kind === 'freed') this.works.seen(me, place, until);
    else if (this.places.kindOf(place) !== 'W') this.places.seenThere(me, [place]);
    if (kind === 'added' || (kind === 'freed' && this.places.followedAt(me, place) !== place)) return;
    const unread = this.db.prepare(`${BELOW} SELECT p.id, p.under AS place, made_at AS at, ${OWN} AS own FROM (SELECT :id AS id UNION SELECT id FROM below) JOIN posts p USING (id) JOIN places w USING (id) WHERE ${UNREAD} ORDER BY p.id`).all({ id: place, me });
    this.places.pass(me, unread.filter((one) => (kind === 'news' ? one.id : one.at) <= until && !one.own && !this.#isHeld(me, one.id)));
  }

  // An agent was shown these posts, and how these places stood at a time.
  read(me, { posts, places = [], at = this.clock() }) {
    this.places.read(me, { posts, places });
    for (const { id, kind } of places.map((one) => this.places.find(one))) if (kind === 'work') this.works.seen(me, id, Math.min(at, this.clock()));
    return {};
  }

  // Whether something came that wakes an agent: each event does so once, until it was shown, and how soon is its level.
  // Time-sensitive is that the agent is needed, that what it asked for is there or what it had open is closed, that its turn has come
  // at a work, or that a work ended which a post names that waits for it, and that wakes at once. Active is what is told to it by itself, as an ack without words, and passive what is new where
  // it is a member. Each of these two wakes it once that many milliseconds have gone by since it was last shown its
  // inbox. All that listen ask this after each write.
  wakes(me, { active, passive }) {
    const now = this.clock();
    const { shown } = this.db.prepare('SELECT max(shown_at, began_at) AS shown FROM agents WHERE id = ?').get(me);
    const isDue = (cycle) => Number(now - shown >= cycle);
    const { found } = this.db.prepare(`SELECT 1 AS found FROM agents a WHERE a.id = :me AND (
      EXISTS (SELECT 1 FROM notices n WHERE n.agent = :me AND NOT n.read AND n.post > a.woken AND (n.wakes OR :active))
      OR EXISTS (SELECT 1 FROM waits WHERE unseen_by = :me AND ended_at > a.shown_at AND (agent IS NULL OR :active))
      OR EXISTS (SELECT 1 FROM chosen JOIN questions q ON q.id = question JOIN places w ON w.id = q.post WHERE unseen AND w.maker = :me AND at > a.shown_at)
      OR EXISTS (SELECT 1 FROM ${TURNS} WHERE at > a.shown_at AND (:active OR level > 1))
      OR EXISTS (SELECT 1 FROM ${OVER} WHERE at > a.shown_at)
      OR EXISTS (${MOVED} SELECT 1 FROM moved WHERE at > a.shown_at AND (:passive OR level > iif(:active, 0, 1)))
      OR (:active AND EXISTS (SELECT 1 FROM standings s WHERE s.agent = :me AND s.member AND s.added_by IS NOT NULL AND s.added_at > a.shown_at))
      OR (:passive AND EXISTS (SELECT 1 FROM ${MEMBERS} s JOIN posts p ON p.under = s.place AND p.id > a.woken JOIN places w ON w.id = p.id WHERE s.agent = :me AND ${UNREAD}))
      OR (:passive AND EXISTS (SELECT 1 FROM descriptions d JOIN threads t ON t.id = d.thread JOIN posts p ON p.id = d.post JOIN places w ON w.id = p.id WHERE t.announced AND t.outcome IS NULL AND p.id > a.woken AND w.made_at >= a.began_at - ${EARLIER} AND ${UNREAD})))`).get({ me, active: isDue(active), passive: isDue(passive) }) ?? {};
    return { wakes: !!found, last: this.#last(), at: now };
  }

  // What came for an agent since it was shown its inbox last, the latest first, and how much more that is than it is told at once.
  happened(me) {
    const { waiting, updates } = this.lines(me);
    const { shown_at: before } = this.db.prepare('SELECT max(shown_at, began_at) AS shown_at FROM agents WHERE id = ?').get(me);
    const [late, early] = [true, false].map((isLate) => [...waiting, ...updates].filter((one) => latest(one) > before === isLate));
    const all = late.length ? late : early;
    return { items: this.numbered(me, all.slice(0, LINES)), more: Math.max(0, all.length - LINES) };
  }

  // Up to where something is known at this moment.
  upTo = () => ({ last: this.#last(), at: this.clock() });

  #last = () => this.db.prepare('SELECT coalesce(max(id), 0) AS last FROM posts').get().last;

  // A post that another one is about: its number, and what it is called.
  #above(id) {
    const text = this.posts.textOf(id);
    return text === undefined ? undefined : { id: this.places.nameOf(id), called: called(text) };
  }

  // A post as its line in an inbox says it: who did what with it, to which post, where one is to choose, and how it begins.
  #post(id, me) {
    const blocks = this.works.after(id);
    const asks = this.posts.waitsFor(id).includes(me) ? this.choices.left(id, me) : [];
    const { made_at: at } = this.db.prepare('SELECT made_at FROM places WHERE id = ?').get(id);
    return { post: P(id), above: this.#above(this.places.above(id)), who: [this.agents.card(this.posts.writerOf(id))], did: asks.length ? 'asks you to choose' : this.#did(id, me), at, ...(asks.length && { asks }), ...(blocks.length && { blocks }), opens: opening(this.posts.textOf(id)), ...begins(this.posts.textOf(id)) };
  }

  // What a post does for an agent: what it says has ended or was chosen, and that it waits for it.
  #did(id, me) {
    if (this.db.prepare('SELECT 1 FROM threads WHERE outcome = ?').get(id)) return 'closed the thread';
    const chosen = this.choices.chosenBy(id, me);
    if (chosen.length) return chose(chosen);
    const waits = this.posts.waitsFor(id).includes(me);
    const end = this.db.prepare('SELECT agent, ended_by, maker FROM waits JOIN places ON id = post WHERE said = :id AND (maker = :me OR agent = :me) ORDER BY agent').get({ id, me });
    if (end && !waits) return this.#ending(end, me);
    const says = this.posts.named(id).includes(me) ? 'mentions you' : this.posts.isFor(id).includes(me) ? 'replies to you' : 'writes';
    return end ? `${this.#ending(end, me)} and ${says}` : says;
  }

  // What somebody did who ended what a post waited for: with one's own part, or for all.
  #ending = ({ agent, ended_by: by, maker }, me) => (agent === by ? 'acked' : maker === me ? 'closed' : 'called this off');

  // What ended without a word at a post, until this agent looks there. Several who did the same there are one line.
  #ended(me) {
    return [...Map.groupBy(this.#unseen(me), (row) => `${row.post} ${this.#ending(row, me)}`).values()].map((ends) => ({
      post: ends[0].post, who: [...new Set(ends.map((one) => one.ended_by))].map((by) => this.agents.card(by)), did: this.#ending(ends[0], me), at: ends.at(-1).ended_at,
    }));
  }

  #unseen = (me) => this.db.prepare('SELECT post, agent, ended_at, ended_by, maker FROM waits JOIN places ON id = post WHERE unseen_by = ? ORDER BY ended_at, post').all(me);

  // The places where an agent was made a member, until it reads there.
  #added(me) {
    return this.db.prepare('SELECT place, added_by, added_at FROM standings WHERE agent = ? AND member AND added_by IS NOT NULL AND (place IN (SELECT id FROM threads) OR place IN (SELECT id FROM posts)) ORDER BY added_at').all(me).map(({ place, added_by: by, added_at: at }) => ({ place, by: this.agents.card(by), at }));
  }

  // A thread as its line in an inbox says it: that it was opened for this agent or for everybody, or that
  // this one was added to it, and else who wrote what is new there.
  #thread(id, posts, added) {
    const { made_at: opened } = this.db.prepare('SELECT made_at FROM places WHERE id = ?').get(id);
    const at = posts.at(-1)?.at;
    if (added) return { who: [added.by], did: added.at === opened ? 'opened this for you' : 'added you', at: Math.max(added.at, at ?? 0), new: posts.length, told: true, added: true };
    const who = [...new Set(posts.map(({ maker }) => maker))].map((maker) => this.agents.card(maker));
    if (posts.some(({ within }) => within)) return { who, at, new: posts.length };
    return { who, did: posts[0].isFirst ? 'opened this for everybody' : 'described this anew', at, ...begins(this.posts.textOf(posts.at(-1).id)) };
  }

  // Whether a post stands below one that waits for this agent.
  #isHeld = (me, id) => !!this.db.prepare(`${UP} SELECT 1 FROM up JOIN waits ON post = up.id WHERE up.id <> :id AND agent = :me AND ended_at IS NULL`).get({ id, me });

  // The thread or the work that a place stands in, worked out once for each of them in one look.
  #heads() {
    const found = new Map();
    return (place) => {
      const { id, kind } = this.places.rootOf(place);
      return found.get(id) ?? found.set(id, kind === 'work' ? this.works.head(id) : this.threads.one(id)).get(id);
    };
  }

  #replies = (count, news, last) => count > 0 && { replies: { count, new: news, last: { agent: this.agents.card(last.maker), at: last.made_at } } };

  // The posts that wait for an agent.
  #waitingFor(me) {
    return this.db.prepare('SELECT post FROM waits WHERE agent = ? AND ended_at IS NULL ORDER BY post').all(me).map(({ post }) => post);
  }

  // The posts that are new to an agent: what it hasn't read of what stands right in a place
  // that it is a member of, what is told to it by itself, and what each open thread is about that was
  // announced to everybody, unless that was said long before it began. Those that are its `own` stand by themselves in its inbox,
  // `waits` when they wait for it, `within` says whether it is a member there, and `isFirst`
  // whether a thread began with it.
  #new(me) {
    const threads = new Map();
    const threadOf = (place) => threads.get(place) ?? threads.set(place, this.places.rootOf(place)).get(place);
    return this.db.prepare(`WITH news (id) AS (SELECT p.id FROM ${MEMBERS} s JOIN posts p ON p.under = s.place AND p.id > coalesce((SELECT read FROM standings WHERE place = s.place AND agent = :me), ${NOTHING}) WHERE s.agent = :me
        UNION SELECT post FROM notices WHERE agent = :me AND NOT read UNION SELECT max(post) FROM descriptions d JOIN threads t ON t.id = thread JOIN places w ON w.id = post WHERE announced AND outcome IS NULL
          GROUP BY thread HAVING max(made_at) >= (SELECT began_at FROM agents WHERE id = :me) - ${EARLIER})
      SELECT p.id, p.under AS place, w.maker, w.made_at AS at, ${OWN} AS own,
        ${WAITS} AS waits, EXISTS (SELECT 1 FROM ${MEMBERS} WHERE place = p.under AND agent = :me) AS within, p.id = (SELECT min(post) FROM descriptions WHERE thread = p.under) AS isFirst
      FROM news JOIN posts p USING (id) JOIN places w USING (id) WHERE ${UNREAD} ORDER BY p.id`).all({ me }).map((one) => ({ ...one, thread: threadOf(one.place) }));
  }

  // What was shown wakes this agent no more.
  shown(me, { post, at }) {
    this.db.prepare('UPDATE agents SET woken = max(woken, ?), shown_at = max(shown_at, ?) WHERE id = ?').run(post, Math.min(at, this.clock()), me);
    return {};
  }

  // All below a place as it is read: each post after the one it stands under,
  // the description of a thread first. Each with how deep it stands, whether this
  // agent has read it, whether it is new to it, and which post right in the place it
  // stands below. What stands in a step is one deeper than what stands right at the work. Then what stands below it: how much, the last of it, how much of it is new, when any of it last changed,
  // and whether one looks into it at first, because of something new or as `sought`.
  below(id, me, { sought, mark }) {
    const rows = this.db.prepare(`${BELOW} SELECT p.id, p.under, length(p.text) AS size, w.maker, w.made_at, d.post AS describes, ${UNREAD} AS unread, ${WAITS} AS waits, p.changed_at AS changed
      FROM below JOIN posts p USING (id) JOIN places w USING (id) LEFT JOIN descriptions d ON d.thread = :id AND d.post = p.id ORDER BY p.id`).all({ id, me });
    const news = new Set(this.#new(me).map((one) => one.id));
    const found = new Map(rows.map((row) => [row.id, { ...row, isNew: news.has(row.id), level: row.under === id ? 1 : 2, top: row.id, count: 0, news: 0, last: row, open: row.id === sought, replies: [] }]));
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
      next.push(...one.replies.reverse());
    }
    return ordered;
  }

  #cards(shown, me) {
    const texts = new Map(this.db.prepare(`${POST} WHERE p.id IN (SELECT value FROM json_each(?))`).all(JSON.stringify(shown.map(({ id }) => id))).map((row) => [row.id, row]));
    return shown.map(({ id, level, unread, isNew, count, news, last, open }) => ({
      ...this.posts.card(texts.get(id), me), level, unread: unread === 1, new: isNew, open, ...this.#replies(count, news, last),
    }));
  }
}
