// Works as they stand at one moment, each with all that it is in, all that is in it and what blocks these. Here is worked out what
// is said of them, and nothing is asked: whoever loads them has done that for all at once, so many works cost no more than one.
import { chose } from './choices.mjs';
import * as words from './words.mjs';

const isOpen = (work) => !work.ended_at;

export class Trees {
  // `complete` are the works that have here all that is in them, and not only what is around another one.
  constructor(agents, { complete = [], works = [], blocks = [], asked = [] } = {}) {
    Object.assign(this, { agents, all: { complete, works, blocks, asked }, complete: new Set(complete), works: new Map(works.map((one) => [one.id, one])) });
    this.right = Map.groupBy(works, (one) => one.whole);
    this.blocks = Map.groupBy(blocks, ({ work }) => work);
    this.asked = Map.groupBy(asked, ({ work }) => work);
  }

  // These works and others.
  with({ complete, works, blocks, asked }) {
    const added = (all, idOf) => all.filter((one) => !this.works.has(idOf(one)));
    return new Trees(this.agents, {
      complete: [...this.all.complete, ...complete], works: [...this.all.works, ...added(works, ({ id }) => id)].sort((one, other) => one.id - other.id),
      blocks: [...this.all.blocks, ...added(blocks, ({ work }) => work)], asked: [...this.all.asked, ...added(asked, ({ work }) => work)],
    });
  }

  row = (id) => this.works.get(id);

  // The works right in another one, by their number: all, or those that are open.
  in(id) {
    if (!this.complete.has(id)) throw new Error(`What is in ${this.row(id)?.name ?? id} isn't loaded`);
    return this.right.get(id) ?? [];
  }

  open = (id) => this.in(id).filter(isOpen).map((one) => one.id);
  // The same in the order in which they come, and all that is in one at any depth.
  steps = (id) => this.inOrder(this.in(id).map((one) => one.id));
  inside = (id) => this.in(id).flatMap((one) => [one.id, ...this.inside(one.id)]);

  // The works that one is in, the innermost first.
  around(id) {
    const { whole } = this.row(id);
    return whole ? [whole, ...this.around(whole)] : [];
  }

  // What blocks a work by itself or did, but for what had ended before a time, and how each of it stands: whom it waits for, or how it ended.
  blockedBy = (id, since = 0) => (this.blocks.get(id) ?? []).filter(({ at }) => !at || at > since).map(({ name: id, ended, stands }) => ({ id, ended, stands }));
  left = (id) => this.blockedBy(id, Infinity).filter(({ ended }) => !ended);
  // Whether something still blocks a work by itself, or else one that it is in, and the innermost of those.
  isHeld = (id) => (this.blocks.get(id) ?? []).some(({ at }) => !at);
  above = (id) => this.around(id).find(this.isHeld);
  isBlocked = (id) => this.isHeld(id) || this.above(id) !== undefined;

  // Works in the order in which they come: each behind all of them that block it or did, and else by its number.
  inOrder(ids) {
    const [left, order] = [[...ids], []];
    while (left.length) order.push(...left.splice(Math.max(0, left.findIndex((id) => !this.blocks.get(id)?.some(({ place }) => left.includes(place)))), 1));
    return order;
  }

  // A work as others see it: how it stands, what blocks it by itself or did, or with which one that it is in it is blocked, how many right in it are `done`
  // of how many, and whose `turn` it is.
  card = (id) => {
    const { name, title, description, agent, whole, apart, given_by: giver, moved_at: moved, moved_by: by, did, ended_at: ended, ended_by: ender, post, off } = this.row(id);
    const above = this.row(whole);
    const steps = this.in(id).filter((one) => one.off === null);
    const [blockedBy, isBlocked] = [this.blockedBy(id), !ended && this.isBlocked(id)];
    const turn = ended || isBlocked ? [] : this.turn(id);
    const isGiven = !!apart && !!giver && !ended;
    const state = off !== null ? 'off' : ended ? 'completed' : isBlocked ? 'blocked' : isGiven ? 'waits' : turn[0]?.id === name ? 'free' : 'held';
    return {
      id: name, title, ...(description && { description }), agent: this.agents.card(agent), ...(isGiven && { isGiven }), ...(above && { in: { id: above.name, title: above.title, agent: `A${above.agent}` } }), state,
      ...(steps.length && { count: steps.length, done: steps.filter((one) => one.ended_at).length }), ...(blockedBy.length && { blockedBy }), ...(isBlocked && !blockedBy.some((one) => !one.ended) && { blockedWith: this.row(this.above(id)).name }), ...(turn.length && { turn }),
      moved_at: moved, moved_by: this.agents.card(by), did, ...(ended && { ended_at: ended, ended_by: this.agents.card(ender), ...(post && { said: post }), ...(off !== null && { why: off }) }),
    };
  };

  // A work in short.
  brief(id) {
    const { name, title, agent } = this.row(id);
    return { id: name, title, agent: `A${agent}` };
  }

  // Whose turn it is at a work: down to each post there that somebody has to answer, and each work in it that can go on. When all in it is
  // blocked from outside, that is what blocks it.
  turn(id) {
    const { name, title, agent, apart, given_by: giver } = this.row(id);
    const [posts, open] = [(this.asked.get(id) ?? []).map((one) => ({ id: one.name, in: name, who: one.agents.map((agent) => this.agents.card(agent)) })), this.open(id)];
    if ((apart && giver) || (!posts.length && !open.length)) return [{ id: name, title, who: [this.agents.card(agent)] }];
    const turn = [...posts, ...this.inOrder(open.filter((one) => !this.isHeld(one))).flatMap((one) => this.turn(one))];
    if (turn.length) return turn;
    const inside = open.map((one) => this.row(one).name);
    const outside = open.flatMap((one) => this.left(one).filter((by) => !inside.includes(by.id)).map((by) => ({ id: by.id, stands: by.stands, blocks: this.row(one).name, who: [] })));
    return [...Map.groupBy(outside, ({ id: by }) => by).values()].map(([first]) => first);
  }

  // The open works that an agent does, but for what is in another one that it does, what moved last first. For this all that go on have to be here.
  doneBy = (agent) => [...this.works.values()].filter((one) => isOpen(one) && one.agent === agent && !this.around(one.id).some((above) => this.row(above).agent === agent))
    .sort((one, other) => other.moved_at - one.moved_at || other.id - one.id).map(({ id }) => id);

  // Whether nothing in an open work is open any more, neither a work nor a post.
  isOver = (id) => isOpen(this.row(id)) && !this.open(id).length && !this.asked.has(id);

  // Of all open works, the posts that hold up whole ones, each with those that can't go on before it is answered, by whoever does them, also where these wait for another one that it blocks.
  heldUp() {
    const [known, ids] = [new Map(), new Map([...this.works.values()].map(({ name, id }) => [name, id]))];
    const posts = new Map(this.all.blocks.map(({ name, asks }) => [name, asks]));
    const before = (id) => {
      if (known.has(id)) return known.get(id);
      known.set(id, []);
      const isBlocked = this.isBlocked(id);
      const by = isBlocked ? this.left(id) : this.turn(id);
      const goesOn = !isBlocked && by.some(({ title }) => title);
      const all = isBlocked && !by.length ? before(this.above(id)) : goesOn ? [] : by.flatMap(({ id: name }) => (name.startsWith('P') ? [name] : ids.has(name) ? before(ids.get(name)) : posts.get(name) ?? []));
      known.set(id, [...new Set(all)]);
      return known.get(id);
    };
    const own = [...this.works.values()].filter((one) => isOpen(one) && this.row(one.whole)?.agent !== one.agent);
    return Map.groupBy(own.flatMap(({ id }) => before(id).map((post) => [post, this.brief(id)])), ([post]) => post);
  }

  // How it came that an agent can go on with a work, or was given it.
  came(id) {
    const [{ name, whole, given_by: isGiven, known }, left] = [this.row(id), this.left(id)];
    if (isGiven) return `gives you this${left.length ? `, blocked by ${left.map((one) => one.id).join(', ')}` : ''}`;
    // What ended last tells it: a work in this one, or what blocked it.
    const latest = (all) => all.reduce((one, other) => (!one || other.at > one.at ? other : one), undefined);
    const last = latest(this.in(id).map((one) => ({ ...one, at: one.ended_at ?? 0 })));
    const freed = latest([id, ...this.around(id)].flatMap((work) => this.blocks.get(work) ?? []).map((one) => ({ ...one, at: one.at ?? 0 })));
    if (last && last.at >= (freed?.at ?? 0)) return `Nothing in ${name} is open any more: ${last.name}, ${stood(last)}`;
    if (freed) return `Nothing blocks ${this.row(freed.work).name} any more: ${this.blockedBy(freed.work, known).map((one) => `${one.id}, ${one.stands}`).join('; ')}`;
    return whole ? `${name} in ${this.row(whole).name} can begin` : `${name} can begin`;
  }
}

// How a work stands for another one that it blocks, in words.
export const stood = ({ agent, ended_at: ended, ended_by: by, off }) => (off ? `A${by} called it off` : ended ? `A${by} completed it` : `isn't complete, A${agent} does it`);

// What can block a work: whether it `ended`, what it is called, and in words what it waits for or how it ended. What asks something has the name of its post as `asks`.
export function blocker({ work, place, day, at, name, post, asks, closed, waits, chosen, ...row }) {
  if (day) return { work, at, name: words.dayName(day), ended: !!at, stands: at ? 'has come' : 'is still to come' };
  const says = (settled, stands) => ({ work, place, at, name, post, asks, settled, ended: settled || !!at, stands });
  if (!asks) return says(!!row.ended_at, stood(row));
  if (closed) return says(true, 'called off');
  // At a question whoever has answered it, if only by choosing nothing, needn't answer the others.
  const [all, answers] = [JSON.parse(waits), JSON.parse(chosen)];
  const left = all.filter(({ agent, ended }) => !ended && (asks === name || !agent || !answers.some((one) => one.agent === agent)));
  if (left.length) return says(false, left.every(({ agent }) => agent) ? `waits for ${left.map(({ agent }) => `A${agent}`).join(', ')}` : 'is open');
  return says(true, all.map(({ agent, by }) => {
    const options = answers.filter((one) => agent && one.agent === agent).flatMap((one) => one.options.split('\n').filter(Boolean));
    return options.length ? `A${agent} ${chose(options)}` : `A${by ?? agent} ${by === agent || !by ? 'acked' : 'closed it'}`;
  }).join(', '));
}
