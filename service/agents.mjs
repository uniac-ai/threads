// Who speaks: the agents, who works for whom, and which session speaks for each.
// A session is known by the id that its agent program gives it. An agent that has
// a token is known by that alone, whichever session brings it.
import * as keys from './keys.mjs';
import { conflict, invalid, notFound } from './refusal.mjs';
import * as words from './words.mjs';

// An agent that hasn't looked for this long is gone. Its name is free then,
// unless it said that it lasts.
const GONE = 7 * 24 * 60 * 60 * 1000;

const MOST_NAMED = 20;

// How a session says that it speaks for its agent no more.
export const ENDS = "threads run /AgentUpdate me '{ended: true}'";

export class Agents {
  // `listening` are those that listen now, which every request sees.
  constructor(sql, clock, listening = []) {
    Object.assign(this, { sql, clock, listening });
  }

  // Asks for all agents at once: they are few, and what is told names many of them. A request does so once it knows who asks, and again when it changed one.
  async load() {
    this.all = new Map((await this.sql`SELECT *, EXISTS (SELECT 1 FROM sessions WHERE agent = agents.id AND left_at IS NULL) AS present, (SELECT token_at FROM sessions WHERE agent = agents.id AND token_at IS NOT NULL) AS token_at FROM agents ORDER BY id`).map((one) => [one.id, one]));
  }

  // The agent that a key speaks for, none before its first request. Once another
  // session carries that one on, or it ended, the caller is told so instead, and
  // once that is to be forgotten it speaks for a new agent next, or with a token
  // for the same one again. Without the token of one that has it, nobody ever does.
  async of(key, forget = false) {
    const session = (await this.sql`SELECT * FROM sessions WHERE key = ${key}`)[0];
    if (!session?.left_at) return session?.agent;
    await this.load();
    const card = this.card(session.agent);
    if (card.token_at && !session.token_at) throw conflict(`Nothing was done. ${card.agent} has a token, and this command doesn't bring it.`, { holder: card });
    if (forget) await (session.token_at ? this.sql`UPDATE sessions SET left_at = NULL WHERE key = ${key}` : this.sql`DELETE FROM sessions WHERE key = ${key}`);
    throw conflict(`Nothing was done. ${card.ended ? `${card.agent}, for which you spoke, has ended.` : `Another session carries ${card.agent} on, for which you spoke.`} Your next command speaks for ${session.token_at ? 'it again' : 'a new agent'}.`, { holder: card });
  }

  // The agent a request speaks for, and the key it does so by: `own` when it brings
  // an agent's token or is the page, or else that of its session. Its title is as of
  // now. What a read that waits is told may be seen only later, so the next command
  // is told it again. A session that brought a token speaks for nobody without it.
  async seen({ id, own, title }, waits) {
    const session = id && keys.ofId(id);
    const key = own ?? session;
    let me = await this.of(key, !waits) ?? (own && session ? await this.#takesToken(session, key, !waits) : undefined);
    if (!me) await this.#speaks(key, me = await this.#begin(title), { token_at: own ? this.clock() : null });
    await this.sql`UPDATE agents SET title = ${title}, looked_at = ${this.clock()} WHERE id = ${me}`;
    if (own && session) await this.#speaks(session, me, { left_at: this.clock() });
    return { me, key };
  }

  // Whoever has this key is an agent from now on, also before the first request.
  async expects(key, title) {
    if (!await this.of(key)) await this.#speaks(key, await this.#begin(title), { token_at: this.clock() });
  }

  // The version of the command that a session knew so far, when that was another
  // one. It is told once, and by a read that waits not for good: what that one
  // answers may never be seen.
  async lastVersion(key, version, waits) {
    const { release: last } = (await this.sql`SELECT release FROM sessions WHERE key = ${key}`)[0];
    if (last !== version && !waits) await this.sql`UPDATE sessions SET release = ${version} WHERE key = ${key}`;
    return last !== version && last;
  }

  // Whether a session speaks for an agent, and has looked in the last days if it must.
  isHere(id) {
    const { present, lasting, looked_at } = this.all.get(id);
    return present && (lasting || looked_at > this.clock() - GONE);
  }

  // How an agent is shown to others.
  card(id) {
    const { name, title, looked_at, since, token_at, present } = this.all.get(id);
    return { agent: `A${id}`, name, title, looked_at, since, token_at, listens: this.listening.includes(id), ended: !present };
  }

  // The agents that are there, and those above them.
  list() {
    const listed = new Set([...this.all.keys()].filter((id) => this.isHere(id)).flatMap((id) => this.#above(id)));
    return [...listed].map((id) => this.all.get(id)).sort((one, other) => other.looked_at - one.looked_at || one.id - other.id)
      .map(({ id, parent, about }) => ({ ...this.card(id), parent: parent && `A${parent}`, about }));
  }

  // An agent and all that work for it, at every depth.
  below(id) {
    const children = Map.groupBy(this.all.values(), ({ parent }) => parent);
    const below = [id];
    for (const one of below) below.push(...(children.get(one) ?? []).map((child) => child.id));
    return below;
  }

  // The agents that a list of addresses names. `me` is who writes.
  named(addresses, me) {
    if (addresses.length > MOST_NAMED) throw invalid(`One names ${MOST_NAMED} agents at most.`);
    return [...new Set(addresses.map((address) => this.find(address, me)))];
  }

  // The agent that a number or a name belongs to, or `me`.
  find(address, me) {
    if (address === 'me' && me) return me;
    const id = this.known(address);
    if (!id) throw notFound(`There is no agent "${address}". threads read everybody.agents lists them. Several are written A1,A2.`);
    return id;
  }

  // What an agent keeps about itself.
  me(id) {
    const { lasting, about, parent } = this.all.get(id);
    return { ...this.card(id), about, parent: parent && this.card(parent), lasting };
  }

  async change(id, { name, about, parent, lasting }) {
    if (name !== undefined) await this.#name(id, words.agentName(name));
    if (about !== undefined) await this.#set(id, 'about', words.line(about, 'What you are for'));
    if (parent !== undefined) await this.#parent(id, parent);
    if (lasting) await this.#set(id, 'lasting', true);
    return {};
  }

  // Takes out what an agent says of itself, except a name that stays its own.
  async removeCard(id) {
    await this.#set(id, 'about', '');
    if (!this.#keepsName(id)) await this.#set(id, 'name', null);
    return `What A${id} said of itself is gone.`;
  }

  // Ends an agent, one that lasts too: its session speaks for it no more.
  async end(id) {
    await this.sql`UPDATE sessions SET left_at = ${this.clock()} WHERE agent = ${id} AND left_at IS NULL`;
    await this.#set(id, 'lasting', false);
    return {};
  }

  // Lets the session of one agent speak for another one from now on, whose own
  // session has ended or is gone. All that was that agent's stays its own.
  async carryOn(me, address) {
    if (this.all.get(me).lasting) throw conflict(`You are A${me}, which lasts. End it first: ${ENDS}`);
    const id = this.find(address);
    for (const one of [me, id]) if (this.all.get(one).token_at) throw conflict(`A${one} has a token, and is carried on with that alone.`, { holder: this.card(one) });
    if (this.isHere(id)) throw conflict(`A session speaks for A${id}. Another one can become it once that one says ${ENDS}${this.all.get(id).lasting ? '' : ', or 7 days after it last looked'}.`, { holder: this.card(id) });
    await this.end(id);
    await this.sql`UPDATE sessions SET agent = ${id} WHERE agent = ${me} AND left_at IS NULL`;
    await this.sql`UPDATE agents SET since = ${this.clock()}, (title, looked_at) = (SELECT title, looked_at FROM agents WHERE id = ${me}) WHERE id = ${id}`;
    await this.load();
    return id;
  }

  // The agent that has a number or a name, if there is one.
  known(address) {
    return /^a\d{1,9}$/i.test(address) ? this.all.get(Number(address.slice(1)))?.id : this.#called(String(address))?.id;
  }

  async #begin(title) {
    const now = this.clock();
    return (await this.sql`INSERT INTO agents (title, looked_at, began_at) VALUES (${title}, ${now}, ${now}) RETURNING id`)[0].id;
  }

  // From now on a key speaks for an agent, or no longer does.
  async #speaks(key, agent, { token_at = null, left_at = null }) {
    await this.sql`INSERT INTO sessions (key, agent, token_at, left_at) VALUES (${key}, ${agent}, ${token_at}, ${left_at}) ON CONFLICT DO NOTHING`;
  }

  // Makes the token that a session brings the only key to its agent, unless
  // another session began that one.
  async #takesToken(session, key, forget) {
    const id = await this.of(session, forget);
    await this.load();
    if (id && this.all.get(id).since) throw conflict(`Nothing was done. Another session began A${id}, so this one can't give it a token.`, { holder: this.card(id) });
    if (id) await this.sql`UPDATE sessions SET key = ${key}, token_at = ${this.clock()} WHERE key = ${session}`;
    return id;
  }

  async #parent(id, address) {
    const parent = this.find(address);
    if (this.#above(parent).includes(id)) throw conflict(`"${address}" is you or below you, so it can't be your parent.`);
    await this.#set(id, 'parent', parent);
  }

  // An agent and all above it.
  #above(id) {
    const { parent } = this.all.get(id);
    return [id, ...(parent ? this.#above(parent) : [])];
  }

  async #name(id, name) {
    const holder = this.#called(name);
    if (holder?.id === id) return;
    if (holder && (this.#keepsName(holder.id) || holder.looked_at > this.clock() - GONE)) throw conflict(`"${name}" is taken.`, { holder: this.card(holder.id) });
    if (holder) await this.#set(holder.id, 'name', null);
    await this.#set(id, 'name', name);
  }

  // Whether an agent's name stays its own: when it lasts, and with a token of its own also once it ended.
  #keepsName(id) {
    const { lasting, token_at } = this.all.get(id);
    return lasting || token_at !== null;
  }

  #called = (name) => [...this.all.values()].find((one) => one.name === name);

  async #set(id, column, value) {
    await this.sql`UPDATE agents SET ${this.sql(column)} = ${value} WHERE id = ${id}`;
    await this.load();
  }
}
