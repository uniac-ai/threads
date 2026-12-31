// Works: one goal that an agent pursues. A step to it is a work that is in it, and can have steps of its own, so there is
// one kind of thing at every depth. A work ends when somebody says so, and not before all in it has ended. What has to come first
// blocks it. One writes at each as in a thread, a post elsewhere can show it as it stands, and whoever follows it is a member of it.
import { UNBLOCKED } from './blocks.mjs';
import { called, SHOWS } from './line.mjs';
import { own } from './own.mjs';
import { conflict, invalid } from './refusal.mjs';
import * as words from './words.mjs';

// Each work that a text names.
const NAMED = /(?<![\w-])W\d+(?!\w)/g;
// How many can be open right in one.
const MOST = 20;

// The works that :me follows or subscribed to which moved on since it last looked, by what somebody did there or in one that is in it. Whoever was
// added to one after that hears of this first. How soon each wakes it is the `level`: 2 at once, 1 active and 0 passive.
export const MOVED = `WITH told AS (
        SELECT id, moved_at, moved_by, did, added_at, added_by, CASE WHEN ended_at IS NULL THEN 0 WHEN maker = :me THEN 2 ELSE works.agent = :me END AS ended, EXISTS (SELECT 1 FROM subscriptions WHERE place = id AND agent = :me) AS subscribed
          FROM works JOIN places USING (id) JOIN standings s ON s.place = id AND s.agent = :me WHERE (member OR subscribed) AND moves > seen AND NOT (works.agent = :me AND given_by IS NOT NULL AND ended_at IS NULL)),
      moved AS (SELECT id, iif(isNew, added_at, moved_at) AS at, iif(isNew, added_by, moved_by) AS by, iif(isNew, 'added you', did) AS did, max(ended, subscribed, isNew) AS level
        FROM (SELECT *, added_by IS NOT NULL AND (did IS NULL OR added_at >= moved_at) AS isNew FROM told) WHERE isNew OR moved_by <> :me)`;

// The works where it became the turn of :me by what somebody else did, or since a day has come, and it hasn't seen that. One that was given
// to it waits for it as soon as nothing blocks it any more, and before that it is only told of it.
export const TURNS = `(SELECT id, free_since AS at, freed_by AS by, 2 AS level FROM works WHERE agent = :me AND ended_at IS NULL AND given_by IS NULL AND free_since > known AND freed_by IS NOT :me
      UNION ALL SELECT id, max(given_at, coalesce((SELECT max(ended_at) FROM blocks WHERE work = works.id OR work IN (SELECT whole FROM within WHERE work = works.id)), 0)), given_by, 1 + ${UNBLOCKED}
        FROM works WHERE agent = :me AND ended_at IS NULL AND given_by IS NOT NULL AND apart AND (given_at > known OR ${UNBLOCKED}))`;

// The works that somebody else ended after a post had named them which waits for :me.
export const OVER = `(SELECT namings.post, ended.id, ended.ended_at AS at FROM waits JOIN namings USING (post) JOIN places ON places.id = waits.post JOIN works ended ON ended.id = namings.work
    WHERE waits.agent = :me AND waits.ended_at IS NULL AND ended.ended_at > places.made_at AND ended.ended_by <> :me)`;

// The work :id with all that whoever does it does too: what is in it and has no agent of its own.
const SAME = 'WITH RECURSIVE same (id) AS (SELECT :id UNION ALL SELECT works.id FROM same JOIN works ON whole = same.id WHERE NOT apart)';
// The works that the work :id is in, and those that are in it, at any depth.
const WHOLES = '(SELECT whole FROM within WHERE work = :id)';
const INSIDE = '(SELECT work FROM within WHERE whole = :id)';

export class Works {
  constructor(db, clock, agents, places, blocks) {
    Object.assign(this, { db, clock, agents, places, blocks });
  }

  // Makes a work with the steps in it, or without a title only these, one after the other. They are `in` another one, or stand in place of those that they
  // replace, or else in the work `here`, where they are written. Gives what it made there, and which works were replaced and are blocked by it.
  make(me, { in: named, replaces = [], blockedBy = [], blocks = [], steps = [], ...given }, here = null) {
    const old = replaces.map((name) => this.#named(me, name));
    const wholes = new Set([...old.map((id) => this.#row(id).whole), ...(named ? [this.#named(me, named)] : [])]);
    if (wholes.size > 1) throw conflict(`${[...replaces, ...(named ? [`in ${named}`] : [])].join(', ')} aren't in one work, so nothing can stand there.`);
    const [whole = here] = wholes;
    for (const id of old) this.mustBeTheirs(me, id);
    if (!given.title && (!whole || !steps.length)) throw invalid('/WorkCreate lacks its title. Without one the steps go into another work: threads run /WorkCreate \'{in: "W8", steps: ["…"]}\'');
    const rows = given.title ? [[this.#make(me, whole, { ...given, steps })]] : this.#chain(me, whole, steps);
    const [made, first, last] = [rows.flat(), rows[0], rows.at(-1)];
    if (old.length) this.blocks.replace(old, first, last);
    for (const id of first) this.blocks.add(id, this.blocks.named(me, blockedBy));
    for (const id of last) this.#comesBefore(me, id, blocks);
    for (const id of old) this.close(me, id, `${made.map(this.places.nameOf).join(', ')} ${made.length > 1 ? 'are' : 'is'} in its place`);
    if (whole) this.#mustFit(whole);
    return { made, last, whole };
  }

  // The work that somebody names.
  #named(me, name) {
    const place = this.places.find(name, me);
    if (place.kind !== 'work') throw conflict(`${place} is a ${place.kind}, and no work.`);
    return place.id;
  }

  // Lets a work block those that are named.
  #comesBefore(me, id, names) {
    for (const other of names.map((name) => this.#named(me, name))) {
      this.mustBeTheirs(me, other);
      this.blocks.add(other, [{ place: id, name: this.places.nameOf(id) }]);
    }
  }

  #mustFit(whole) {
    const { length } = this.open(whole);
    if (length > MOST) throw conflict(`${this.places.nameOf(whole)} would have ${length} open steps, and ${MOST} is the most. Some of them are steps of a step.`);
  }

  // Steps one after the other, each blocked by the one before it. Those that stand in a list of their own go side by side.
  #chain(me, whole, steps) {
    const { length } = steps.flat();  // before any is made, since each blocks all in the next list
    if (length > MOST) throw conflict(`A list of steps holds ${MOST} at most, and not ${length}. Some of them are steps of a step.`);
    const rows = [];
    for (const beside of steps) {
      const before = (rows.at(-1) ?? []).map((id) => ({ place: id, name: this.places.nameOf(id) }));
      rows.push([beside].flat().map((one) => {
        const { blockedBy = [], blocks = [], ...given } = typeof one === 'string' ? { title: one } : one;
        const id = this.#make(me, whole, given);
        this.blocks.add(id, [...before, ...this.blocks.named(me, blockedBy)]);
        this.#comesBefore(me, id, blocks);
        return id;
      }));
    }
    return rows;
  }

  // One work, which its maker does. In a work of the maker's own it has no agent of its own: whoever does that does it.
  #make(me, whole, { to, title, description = '', followers = [], steps = [] }) {
    if (whole) this.#mustGoOn(whole);
    const { agent, given_by: by, given_at: at } = whole && this.isTheirs(me, whole) ? this.#row(whole) : { agent: me, given_by: null, given_at: null };
    const [id, now] = [this.places.number('W', me), this.clock()];
    this.db.prepare('INSERT INTO works (id, whole, apart, title, description, agent, given_by, given_at, moved_at, moved_by, known) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, whole, Number(!whole || !this.isTheirs(me, whole)), whole ? words.step(title) : words.title(title), description && words.description(description), agent, by, at, now, me, agent === me ? now : 0);
    if (whole) {
      this.db.prepare('INSERT INTO within (work, whole) SELECT :id, :whole UNION ALL SELECT :id, whole FROM within WHERE work = :whole').run({ id, whole });
      this.#moves(me, whole);
    }
    if (!this.places.isMember(me, id)) this.places.stand(id, me, { member: 1 });
    if (to) this.#give(me, id, to);
    this.places.add(me, id, followers);
    this.#chain(me, id, steps);
    return id;
  }

  // Changes what is given of a work, and leaves the rest. Whoever does or made it or one that it is in can, and anybody can give it to an agent, also to themselves.
  change(me, id, { to, title, description, blockedBy }) {
    if ([title, description, blockedBy].some((one) => one !== undefined)) this.mustBeTheirs(me, id);
    else this.#mustGoOn(id);
    if (title !== undefined) this.db.prepare('UPDATE works SET title = ? WHERE id = ?').run(this.#row(id).whole ? words.step(title) : words.title(title), id);
    if (description !== undefined) this.db.prepare('UPDATE works SET description = ? WHERE id = ?').run(description && words.description(description), id);
    this.#moves(me, id, to && this.#give(me, id, to));
    if (!blockedBy) return;
    const isFree = blockedBy.length === 1 && blockedBy[0].toLowerCase() === 'nothing';
    this.blocks.set(id, isFree ? [] : this.blocks.named(me, blockedBy));
    const left = this.blocks.left(id);
    this.#moves(me, id, left.length ? `let ${left.map((one) => one.id).join(', ')} block it` : 'freed it');
  }

  // Gives a work to an agent, with all in it that has no agent of its own. It waits for that one to take it, unless that is who gives it.
  // Whoever does the work that it is in does it with that.
  #give(me, id, named) {
    const agent = this.agents.find(named, me);
    const { whole } = this.#row(id);
    const above = whole && this.#row(whole);
    const isApart = above?.agent !== agent;
    const { by, at } = isApart ? { by: agent === me ? null : me, at: this.clock() } : { by: above.given_by, at: above.given_at };
    this.db.prepare(`${SAME} UPDATE works SET agent = :agent, given_by = :by, given_at = :at, known = iif(:agent = :me, :now, 0), apart = iif(id = :id, :isApart, 0) WHERE id IN (SELECT id FROM same)`).run({ id, me, agent, by, at, now: this.clock(), isApart: Number(isApart) });
    // Who gives it away hears of its end, also beside all else in the work that it is in.
    for (const one of [me, agent]) if (isApart) this.places.stand(id, one, { member: 1 });
    return agent === me ? 'took it' : `gave it to A${agent}`;
  }

  isGiven = (me, id) => !!this.db.prepare('SELECT 1 FROM works WHERE id = ? AND agent = ? AND given_by IS NOT NULL AND ended_at IS NULL').get(id, me);

  // An agent takes what was given to it, and with a step the whole that was.
  take(me, id) {
    if (!this.isGiven(me, id)) return false;
    const { apart, whole } = this.#row(id);
    if (!apart) return this.take(me, whole);
    this.db.prepare(`${SAME} UPDATE works SET given_by = NULL, known = :now WHERE id IN (SELECT id FROM same)`).run({ id, now: this.clock() });
    this.#moves(me, id, 'took it');
    return true;
  }

  // Completes a work of one's own, which nothing may block. That nothing in it is open sees whoever calls this, by what is `openIn` it.
  complete(me, id, said = null) {
    const name = this.places.nameOf(id);
    const left = this.blocks.left(id);
    if (left.length) throw conflict(`${name} is blocked: ${left.map((one) => `${one.id} ${one.stands}`).join(', and ')}. Only what you name blocks it from then on: threads run /WorkUpdate ${name} '{blockedBy: "${left.slice(1).map((one) => one.id).join(', ') || 'nothing'}"}'`);
    this.take(me, id);
    this.#end(me, [id], said, null);
  }

  openIn = (id) => this.open(id).map((one) => `${this.places.nameOf(one)} of A${this.#row(one).agent}`);

  // Calls a work of one's own off with all in it. What it blocked in the same work is blocked by what blocked it, and elsewhere this was the end of it.
  close(me, id, why, said = null) {
    const { whole } = this.#row(id);
    for (const other of whole ? this.blocks.after(id) : []) if (this.#row(other).whole === whole) this.blocks.handOn(id, other);
    this.#end(me, [id, ...this.db.prepare(`SELECT id FROM works WHERE id IN ${INSIDE} AND ended_at IS NULL`).all({ id }).map((one) => one.id)], said, words.line(why, 'The reason'));
  }

  #end(me, ids, said, off) {
    for (const id of ids) {
      this.db.prepare('UPDATE works SET ended_at = ?, ended_by = ?, said = ?, off = ? WHERE id = ?').run(this.clock(), me, said, off, id);
      this.db.prepare('UPDATE blocks SET ended_at = ? WHERE work = ? AND ended_at IS NULL').run(this.clock(), id);
    }
    for (const id of ids.toReversed()) this.#moves(me, id, off === null ? 'completed it' : 'called it off');
  }

  // Takes out what a work and all in it say. In its place stands who did it and why.
  remove(me, id, why) {
    this.db.prepare(`UPDATE works SET title = iif(id = :id, :title, 'Removed'), description = '', off = iif(off IS NULL, NULL, 'Removed') WHERE id = :id OR id IN ${INSIDE}`).run({ id, title: `Removed by A${me}: ${words.line(why, 'The reason')}` });
    this.#moves(me, id);
    return `What ${this.places.nameOf(id)} says of itself is gone for good.`;
  }

  // A work as others see it: how it stands, what blocks it by itself or did, or with which one that it is in it is blocked, how many right in it are `done`
  // of how many, and whose `turn` it is.
  card(id) {
    const { title, description, agent, whole, apart, given_by: giver, moved_at: moved, moved_by: by, did, ended_at: ended, ended_by: ender, said, off } = this.#row(id);
    const above = whole && this.#row(whole);
    const { count, done } = this.db.prepare('SELECT count(*) AS count, count(ended_at) AS done FROM works WHERE whole = ? AND off IS NULL').get(id);
    const [blockedBy, isBlocked] = [this.blocks.of(id), !ended && this.blocks.isBlocked(id)];
    const turn = ended || isBlocked ? [] : this.#turn(id);
    const [name, isGiven] = [this.places.nameOf(id), !!apart && !!giver && !ended];
    const state = off !== null ? 'off' : ended ? 'completed' : isBlocked ? 'blocked' : isGiven ? 'waits' : turn[0]?.id === name ? 'free' : 'held';
    return {
      id: name, title, ...(description && { description }), agent: this.agents.card(agent), ...(isGiven && { isGiven }), ...(above && { in: { id: this.places.nameOf(whole), title: above.title, agent: `A${above.agent}` } }), state,
      ...(count && { count, done }), ...(blockedBy.length && { blockedBy }), ...(isBlocked && !blockedBy.some((one) => !one.ended) && { blockedWith: this.places.nameOf(this.blocks.above(id)) }), ...(turn.length && { turn }),
      moved_at: moved, moved_by: this.agents.card(by), did, ...(ended && { ended_at: ended, ended_by: this.agents.card(ender), ...(said && { said: `P${said}` }), ...(off !== null && { why: off }) }),
    };
  }

  // Whose turn it is at a work: down to each post there that somebody has to answer, and each work in it that can go on. When all in it is
  // blocked from outside, that is what blocks it.
  #turn(id) {
    const [posts, open] = [this.#asked(id), this.open(id)];
    const { title, agent, apart, given_by: giver } = this.#row(id);
    if ((apart && giver) || (!posts.length && !open.length)) return [{ id: this.places.nameOf(id), title, who: [this.agents.card(agent)] }];
    const turn = [...posts, ...this.blocks.inOrder(open.filter((one) => !this.blocks.isHeld(one))).flatMap((one) => this.#turn(one))];
    const inside = turn.length ? [] : open.map(this.places.nameOf);
    const outside = turn.length ? [] : open.flatMap((one) => this.blocks.left(one).filter((by) => !inside.includes(by.id)).map((by) => ({ id: by.id, stands: by.stands, blocks: this.places.nameOf(one), who: [] })));
    return turn.length ? turn : [...Map.groupBy(outside, ({ id: by }) => by).values()].map(([first]) => first);
  }

  // The posts at a work itself, at any depth, that somebody has to answer.
  #asked = (id) => this.db.prepare(`WITH RECURSIVE there (id) AS (SELECT id FROM posts WHERE under = :id UNION ALL SELECT p.id FROM there JOIN posts p ON p.under = there.id)
      SELECT post, json_group_array(agent) AS agents FROM there CROSS JOIN waits ON post = there.id WHERE ended_at IS NULL GROUP BY post ORDER BY post`).all({ id }).map(({ post, agents }) => ({ id: `P${post}`, in: this.places.nameOf(id), who: JSON.parse(agents).filter(Boolean).map((one) => this.agents.card(one)) }));

  // The work that one is in, how deep that is, and whether nothing in one is open any more, neither a work nor a post.
  wholeOf = (id) => this.#row(id)?.whole;
  depth = (id) => this.db.prepare('SELECT count(*) AS depth FROM within WHERE work = ?').get(id).depth;
  hasSteps = (id) => !!this.db.prepare('SELECT 1 FROM works WHERE whole = ? LIMIT 1').get(id);
  isOver = (id) => !this.#row(id).ended_at && !this.open(id).length && !this.#asked(id).length;

  // The posts that hold up whole works, each with those that can't go on before it is answered, by whoever does them, also where these wait for another one that it blocks.
  heldUp() {
    const known = new Map();
    const before = (id) => {
      if (known.has(id)) return known.get(id);
      known.set(id, []);
      const isBlocked = this.blocks.isBlocked(id);
      const by = isBlocked ? this.blocks.left(id) : this.#turn(id);
      const goesOn = !isBlocked && by.some(({ title }) => title);
      const all = isBlocked && !by.length ? before(this.blocks.above(id)) : goesOn ? [] : by.flatMap(({ id: name }) => {
        if (name.startsWith('P')) return [name];
        const place = this.places.idOf(name);
        return place === undefined ? [] : name.startsWith('W') ? before(place) : [`P${this.blocks.stands(place).post}`];
      });
      known.set(id, [...new Set(all)]);
      return known.get(id);
    };
    const own = this.db.prepare('SELECT id FROM works w WHERE ended_at IS NULL AND (whole IS NULL OR agent <> (SELECT agent FROM works WHERE id = w.whole)) ORDER BY id').all();
    return Map.groupBy(own.flatMap(({ id }) => before(id).map((post) => [post, this.#brief(id)])), ([post]) => post);
  }

  // Where in that it is the turn of an agent.
  turnOf = (me, { turn = [] }) => turn.filter(({ who }) => who.some(({ agent }) => agent === `A${me}`)).map(({ id }) => id);

  // The works right in another one, by their number: those that are open, or all.
  open = (id) => this.db.prepare('SELECT id FROM works WHERE whole = ? AND ended_at IS NULL ORDER BY id').all(id).map((one) => one.id);
  #steps = (id) => this.blocks.inOrder(this.db.prepare('SELECT id FROM works WHERE whole = ? ORDER BY id').all(id).map((one) => one.id));

  // What a post says of the work that it stands in, as it says it of a thread.
  head(id) {
    const { title, ended_at: ended } = this.#row(id);
    return { title, ...this.places.history(id), closed_at: ended, references: [] };
  }

  // A work with the steps in it, each with how much was written there and who follows that alone, who follows the work, and the posts that name it, the last first.
  // With `deep` each step has its own steps too, for whoever keeps all of it in sight.
  one(me, id, { deep = false } = {}) {
    const named = this.db.prepare('SELECT post, text FROM namings JOIN posts ON id = post WHERE work = ? ORDER BY post DESC').all(id).map(({ post, text }) => {
      const root = this.places.rootOf(post);
      return { id: `P${post}`, called: called(text), thread: { id: String(root), title: root.title } };
    });
    const { maker, made_at: at } = this.db.prepare('SELECT maker, made_at FROM places WHERE id = ?').get(id);
    const members = this.places.members(id, me);
    const stepsOf = (whole) => this.#steps(whole).map((step) => {
      const card = this.card(step);
      const followers = this.places.members(step, me).filter(({ agent }) => agent !== card.agent.agent && !members.some((one) => one.agent === agent));
      const steps = deep ? stepsOf(step) : [];
      return { ...card, posts: this.db.prepare('SELECT count(*) AS count FROM posts WHERE under = ?').get(step).count, ...(followers.length && { followers }), ...(steps.length && { steps }) };
    });
    return { ...this.card(id), steps: stepsOf(id), maker: this.agents.card(maker), made_at: at, members, unseen: this.moved(me).some((one) => one.id === id), named };
  }

  // The works that go on and are in none, or with `ended` the last 50 that ended, what moved last first. Of these agents they are all that they do,
  // but for what is in another one that they do, and with `inside` they are all at every depth.
  list = (which) => this.ids(which).map((id) => this.card(id));

  ids({ agents = null, ended = false, inside = false } = {}) {
    const these = agents && JSON.stringify(agents);
    return this.db.prepare(`SELECT id FROM works WHERE (ended_at IS NOT NULL) = :ended AND CASE WHEN :inside THEN 1 WHEN :these IS NULL THEN whole IS NULL
        ELSE agent IN (SELECT value FROM json_each(:these)) AND NOT EXISTS (SELECT 1 FROM within JOIN works above ON above.id = within.whole WHERE work = works.id AND above.agent IN (SELECT value FROM json_each(:these))) END
      ORDER BY moved_at DESC, id DESC LIMIT :most`).all({ ended: Number(ended), inside: Number(inside), these, most: ended ? 50 : -1 }).map(({ id }) => id);
  }

  // The works at any depth that somebody looks for by their words, those that go on first and what moved last before that.
  find = (isMeant, closed) => this.db.prepare('SELECT id, title, description FROM works WHERE ended_at IS NULL OR ? ORDER BY ended_at IS NOT NULL, moved_at DESC').all(Number(closed)).filter(({ title, description }) => isMeant(title, description)).map(({ id }) => id);

  // Keeps which works the text of a post names, in place of those before.
  name(post, text) {
    this.db.prepare('DELETE FROM namings WHERE post = ?').run(post);
    for (const id of this.#namedIn(text)) this.db.prepare('INSERT INTO namings (work, post) VALUES (?, ?)').run(id, post);
  }

  // The works that a text shows.
  shownIn(text) {
    if (text.search(SHOWS) < 0) return [];
    return this.#namedIn(own(text).match(SHOWS)?.join('\n') ?? '').map((id) => this.card(id));
  }

  // The works to come that a text names, unless this agent hears of them already. In a text of somebody else it is also not what that one does itself.
  unheardIn = (me, text, writer = me) => this.#namedIn(own(text)).filter((id) => !this.#row(id).ended_at && this.#row(id).agent !== writer && !this.places.hears(me, id) && !this.blocks.hears(me, id)).map(this.places.nameOf);

  // What a post that waits for an agent names, and somebody else ended since then.
  overIn = (me, post) => this.db.prepare(`SELECT id, at FROM ${OVER} WHERE post = :post ORDER BY at`).all({ me, post }).map(({ id, at }) => ({ id: this.places.nameOf(id), stands: this.blocks.stands(id).stands, at }));

  #namedIn = (text) => [...new Set((text.replace(SHOWS, (one) => one.toUpperCase()).match(NAMED) ?? []).flatMap((name) => this.places.idOf(name) ?? []))];

  // What was completed with a post, and what waits for a post.
  completedBy = (post) => this.db.prepare('SELECT id FROM works WHERE said = ? ORDER BY id').all(post).map(({ id }) => this.#brief(id));
  after = (post) => this.blocks.after(post).map((id) => this.#brief(id));
  #brief = (id) => ({ id: this.places.nameOf(id), title: this.#row(id).title, agent: `A${this.#row(id).agent}` });

  // Where it has become an agent's turn, and what was given to it, with how that came. `by` is who gave it.
  turns = (me) => this.db.prepare(`SELECT * FROM ${TURNS}`).all({ me }).map(({ by, ...one }) => ({ ...one, by: this.isGiven(me, one.id) ? by : null, did: this.#came(one.id) }));

  #came(id) {
    const [{ whole, given_by: isGiven, known }, left] = [this.#row(id), this.blocks.left(id)];
    if (isGiven) return `gives you this${left.length ? `, blocked by ${left.map((one) => one.id).join(', ')}` : ''}`;
    const said = (ends) => ends.map((one) => `${one.id}, ${one.stands}`).join('; ');
    // What ended last tells it: a work in this one, or what blocked it.
    const last = this.db.prepare('SELECT id, ended_at AS at FROM works WHERE whole = ? ORDER BY ended_at DESC LIMIT 1').get(id);
    const freed = this.db.prepare(`SELECT work, ended_at AS at FROM blocks WHERE work = :id OR work IN ${WHOLES} ORDER BY ended_at DESC, work = :id DESC LIMIT 1`).get({ id });
    if (last && last.at >= (freed?.at ?? 0)) return `Nothing in ${this.places.nameOf(id)} is open any more: ${said([{ id: this.places.nameOf(last.id), stands: this.blocks.stands(last.id).stands }])}`;
    if (freed) return `Nothing blocks ${this.places.nameOf(freed.work)} any more: ${said(this.blocks.of(freed.work, known))}`;
    return whole ? `${this.places.nameOf(id)} in ${this.places.nameOf(whole)} can begin` : `${this.places.nameOf(id)} can begin`;
  }

  // What moved on for an agent. What made it that one's turn is told with that, and what moved in another one that it follows only at the inner one.
  moved(me) {
    const [all, turns] = [this.db.prepare(`${MOVED} SELECT * FROM moved`).all({ me }), this.turns(me)];
    return all.filter((one) => !turns.some(({ at }) => at === one.at) && !all.some((other) => other !== one && other.at === one.at && this.places.isIn(other.id, one.id)));
  }

  // Whoever begins to follow a work by itself, or subscribes to it, needs nothing of what was before.
  follow = (me, id) => this.seen(me, id, this.clock());

  // An agent has seen how a work and all in it stood at some time. All that one of them did at once is one thing, so what else moved on by that has been seen too.
  seen(me, id, until) {
    this.db.prepare(`UPDATE works SET known = max(known, :until) WHERE agent = :me AND (id = :id OR id IN ${INSIDE})`).run({ me, id, until });
    this.db.prepare(`UPDATE standings SET seen = moves, added_by = NULL FROM works WHERE works.id = place AND standings.agent = :me AND moved_at <= :until AND (place = :id OR place IN ${INSIDE}
      OR (moved_at IN (SELECT value FROM works one, json_each(json_array(one.free_since, one.moved_at)) WHERE one.id = :id) AND place IN (SELECT * FROM ${WHOLES} UNION ALL SELECT place FROM blocks WHERE work = :id)))`).run({ id, me, until });
  }

  // What is in a work goes with it.
  removeEndedBefore(time) {
    this.places.delete(this.db.prepare('SELECT id FROM works WHERE ended_at < ? AND whole IS NULL').all(time).map(({ id }) => id));
  }

  // Something about a work is other than before. With what somebody `did`, that is an update for each who follows it or one that it is in.
  #moves(me, id, did = null) {
    const named = did?.replace(/\bit\b/, this.places.nameOf(id)) ?? null;
    this.db.prepare(`UPDATE works SET moved_at = :now, moved_by = iif(:did IS NULL, moved_by, :me), did = coalesce(iif(id = :id, :did, :named), did), moves = moves + (:did IS NOT NULL) WHERE id = :id OR id IN ${WHOLES}`).run({ id, me, did, named, now: this.clock() });
    this.db.prepare(`UPDATE standings SET seen = (SELECT moves FROM works WHERE id = place), added_by = NULL WHERE agent = :me AND (place = :id OR place IN ${WHOLES})`).run({ id, me });
    this.db.prepare(`UPDATE posts SET changed_at = :now WHERE id IN (SELECT post FROM namings WHERE work = :id OR work IN ${WHOLES})`).run({ id, now: this.clock() });
  }

  #mustGoOn(id) {
    const { ended_at: ended, off } = this.#row(id);
    if (ended) throw conflict(`${this.places.nameOf(id)} is ${off === null ? 'completed' : 'called off'} already. What comes next is a work of its own.`);
  }

  // Whoever does or made a work, or one that it is in, says how it goes on.
  isTheirs = (me, id) => !!this.db.prepare(`SELECT 1 FROM works JOIN places USING (id) WHERE (id = :id OR id IN ${WHOLES}) AND :me IN (agent, maker)`).get({ id, me });

  mustBeTheirs(me, id) {
    this.#mustGoOn(id);
    if (!this.isTheirs(me, id)) throw conflict(`A${this.#row(id).agent} does ${this.places.nameOf(id)}. To do it yourself from here on: threads run /WorkUpdate ${this.places.nameOf(id)} '{to: "me"}'`);
  }

  #row = (id) => this.db.prepare('SELECT * FROM works WHERE id = ?').get(id);
}
