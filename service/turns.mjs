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
  constructor(sql, clock, agents, asked = new Map()) {
    Object.assign(this, { sql, clock, agents, asked });
  }

  // Takes a turn from now on, or gives the agent's own a new end. `beside`
  // are the others at work in the environment: their things don't overlap by
  // name, but only the agents know what disturbs what.
  async take(me, thing, { what, minutes, waits = false }) {
    const path = words.thing(thing);
    const said = words.line(what, 'What you do there');
    const longest = path.includes('/') ? LONGEST_PART : LONGEST_ENVIRONMENT;
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > longest) throw invalid(`A turn on ${path} is for 1 to ${longest} minutes. Taking it again sets a new end.`);
    const others = (await this.list()).filter((turn) => turn.agent.agent !== `A${me}`);
    const on = (place) => others.filter((turn) => words.overlap(turn.thing, place));
    this.asked.delete(`${path} ${me}`);
    if (waits && on(path).length) this.asked.set(`${path} ${me}`, { path, agent: me, at: this.clock() });
    if (on(path).length) throw taken(`${path} is taken.`, on(path));
    const ends_at = this.clock() + minutes * MINUTE;
    const { count } = await this.sql`UPDATE turns SET what = ${said}, ends_at = ${ends_at} WHERE thing = ${path} AND agent = ${me} AND ends_at > ${this.clock()}`;
    if (!count) await this.sql`INSERT INTO turns (thing, agent, what, started_at, ends_at) VALUES (${path}, ${me}, ${said}, ${this.clock()}, ${ends_at})`;
    return { thing: path, ends_at, beside: on(path.split('/')[0]) };
  }

  async end(me, thing) {
    const { count } = await this.sql`DELETE FROM turns WHERE thing = ${thing} AND agent = ${me} AND ends_at > ${this.clock()}`;
    if (!count) throw conflict(`You have no turn on ${thing}.`);
    return {};
  }

  // Who waits for a thing. Whoever does asks again every few seconds.
  queue = (thing) => [...this.asked.values()].filter(({ path, at }) => words.overlap(path, thing) && at > this.clock() - ASKS_AGAIN).map(({ agent }) => this.agents.card(agent));

  // Whoever has a turn stays: nobody else knows what is half done there.
  async mustBeOver(me) {
    const turn = (await this.sql`SELECT thing FROM turns WHERE agent = ${me} AND ends_at > ${this.clock()}`)[0];
    if (turn) throw conflict(`You have a turn on ${turn.thing}. End it first: threads turn ${turn.thing} --end`);
  }

  // The turns that run now.
  async list() {
    return (await this.sql`SELECT thing, agent, what, started_at, ends_at FROM turns WHERE ends_at > ${this.clock()} ORDER BY thing COLLATE "C", started_at`)
      .map((turn) => ({ ...turn, agent: this.agents.card(turn.agent) }));
  }

  async removeOver() {
    for (const [key, { at }] of this.asked) if (at < this.clock() - ASKS_AGAIN) this.asked.delete(key);
    await this.sql`DELETE FROM turns WHERE ends_at <= ${this.clock()}`;
  }
}
