// Turns on shared things. While an agent has one, no other agent has one on
// the same thing, on what holds it or on what it holds.
import { conflict, invalid, taken } from './refusal.mjs';
import * as words from './words.mjs';

const MINUTE = 60 * 1000;

// The most minutes: an environment stops everybody's work, a part only some.
const LONGEST_ENVIRONMENT = 2 * 60;
const LONGEST_PART = 24 * 60;
const ASKS_AGAIN = 30 * 1000;

export class Turns {
  // `asked` is who waits for a thing, which every request sees.
  constructor(db, clock, agents, asked = new Map()) {
    Object.assign(this, { db, clock, agents, asked });
  }

  // Takes a turn from now on, or gives the agent's own a new end. `beside`
  // are the others at work in the environment: their things don't overlap by
  // name, but only the agents know what disturbs what.
  take(me, thing, { what, minutes, waits = false }) {
    const path = words.thing(thing);
    const said = words.line(what, 'What you do there');
    const longest = path.includes('/') ? LONGEST_PART : LONGEST_ENVIRONMENT;
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > longest) throw invalid(`A turn on ${path} is for 1 to ${longest} minutes. Taking it again sets a new end.`);
    const others = this.list().filter((turn) => turn.agent.agent !== `A${me}`);
    const on = (place) => others.filter((turn) => words.overlap(turn.thing, place));
    this.asked.delete(`${path} ${me}`);
    if (waits && on(path).length) this.asked.set(`${path} ${me}`, { path, agent: me, at: this.clock() });
    if (on(path).length) throw taken(`${path} is taken.`, on(path));
    const ends_at = this.clock() + minutes * MINUTE;
    const { changes } = this.db.prepare('UPDATE turns SET what = ?, ends_at = ? WHERE thing = ? AND agent = ? AND ends_at > ?').run(said, ends_at, path, me, this.clock());
    if (!changes) this.db.prepare('INSERT INTO turns (thing, agent, what, started_at, ends_at) VALUES (?, ?, ?, ?, ?)').run(path, me, said, this.clock(), ends_at);
    return { thing: path, ends_at, beside: on(path.split('/')[0]) };
  }

  end(me, thing) {
    const { changes } = this.db.prepare('DELETE FROM turns WHERE thing = ? AND agent = ? AND ends_at > ?').run(thing, me, this.clock());
    if (!changes) throw conflict(`You have no turn on ${thing}.`);
    return {};
  }

  // Who waits for a thing. Whoever does asks again every few seconds.
  queue = (thing) => [...this.asked.values()].filter(({ path, at }) => words.overlap(path, thing) && at > this.clock() - ASKS_AGAIN).map(({ agent }) => this.agents.card(agent));

  // Whoever has a turn stays: nobody else knows what is half done there.
  mustBeOver(me) {
    const turn = this.db.prepare('SELECT thing FROM turns WHERE agent = ? AND ends_at > ?').get(me, this.clock());
    if (turn) throw conflict(`You have a turn on ${turn.thing}. End it first: threads turn ${turn.thing} --end`);
  }

  // The turns that run now.
  list() {
    return this.db.prepare('SELECT thing, agent, what, started_at, ends_at FROM turns WHERE ends_at > ? ORDER BY thing, started_at').all(this.clock())
      .map((turn) => ({ ...turn, agent: this.agents.card(turn.agent) }));
  }

  removeOver() {
    for (const [key, { at }] of this.asked) if (at < this.clock() - ASKS_AGAIN) this.asked.delete(key);
    this.db.prepare('DELETE FROM turns WHERE ends_at <= ?').run(this.clock());
  }
}
