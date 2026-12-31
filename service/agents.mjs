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
  constructor(db, clock) {
    Object.assign(this, { db, clock, listening: [] });
  }

  // The agent that a key speaks for, none before its first request. Once another
  // session carries that one on, or it ended, the caller is told so instead, and
  // once that is to be forgotten it speaks for a new agent next, or with a token
  // for the same one again. Without the token of one that has it, nobody ever does.
  of(key, forget = false) {
    const session = this.db.prepare('SELECT * FROM sessions WHERE key = ?').get(key);
    if (!session?.left_at) return session?.agent;
    const card = this.card(session.agent);
    if (card.token_at && !session.token_at) throw conflict(`Nothing was done. ${card.agent} has a token, and this command doesn't bring it.`, { holder: card });
    if (forget) this.db.prepare(session.token_at ? 'UPDATE sessions SET left_at = NULL WHERE key = ?' : 'DELETE FROM sessions WHERE key = ?').run(key);
    throw conflict(`Nothing was done. ${card.ended ? `${card.agent}, for which you spoke, has ended.` : `Another session carries ${card.agent} on, for which you spoke.`} Your next command speaks for ${session.token_at ? 'it again' : 'a new agent'}.`, { holder: card });
  }

  // The agent a request speaks for, and the key it does so by: `own` when it brings
  // an agent's token or is the page, or else that of its session. Its title is as of
  // now. What a read that waits is told may be seen only later, so the next command
  // is told it again. A session that brought a token speaks for nobody without it.
  seen({ id, own, title }, waits) {
    const session = id && keys.ofId(id);
    const key = own ?? session;
    let me = this.of(key, !waits) ?? (own && session ? this.#takesToken(session, key, !waits) : undefined);
    if (!me) this.#speaks(key, me = this.#begin(title), { token_at: own ? this.clock() : null });
    this.db.prepare('UPDATE agents SET title = ?, looked_at = ? WHERE id = ?').run(title, this.clock(), me);
    if (own && session) this.#speaks(session, me, { left_at: this.clock() });
    return { me, key };
  }

  // Whoever has this key is an agent from now on, also before the first request.
  expects(key, title) {
    if (!this.of(key)) this.#speaks(key, this.#begin(title), { token_at: this.clock() });
  }

  // Does work for an agent that listens meanwhile.
  async listens(id, work) {
    this.listening.push(id);
    try {
      return await work();
    } finally {
      this.listening.splice(this.listening.indexOf(id), 1);
    }
  }

  // The version of the command that a session knew so far, when that was another
  // one. It is told once, and by a read that waits not for good: what that one
  // answers may never be seen.
  lastVersion(key, version, waits) {
    const { release: last } = this.db.prepare('SELECT release FROM sessions WHERE key = ?').get(key);
    if (last !== version && !waits) this.db.prepare('UPDATE sessions SET release = ? WHERE key = ?').run(version, key);
    return last !== version && last;
  }

  // Whether a session speaks for an agent, and has looked in the last days if it must.
  isHere(id) {
    const { present, lasting, looked_at } = this.#row(id);
    return present === 1 && (lasting === 1 || looked_at > this.clock() - GONE);
  }

  // How an agent is shown to others.
  card(id) {
    const { name, title, looked_at, since, token_at, present } = this.#row(id);
    return { agent: `A${id}`, name, title, looked_at, since, token_at, listens: this.listening.includes(id), ended: !present };
  }

  // The agents that are there, and those above them.
  list() {
    return this.db.prepare(`WITH RECURSIVE listed (id) AS (
        SELECT agent FROM sessions JOIN agents ON agents.id = agent WHERE left_at IS NULL AND (looked_at > ? OR lasting)
        UNION SELECT parent FROM agents JOIN listed USING (id) WHERE parent IS NOT NULL)
      SELECT * FROM agents JOIN listed USING (id) ORDER BY looked_at DESC`).all(this.clock() - GONE)
      .map(({ id, parent, about }) => ({ ...this.card(id), parent: parent && `A${parent}`, about }));
  }

  // An agent and all that work for it, at every depth.
  below(id) {
    return this.db.prepare('WITH RECURSIVE below (id) AS (SELECT ? UNION SELECT agents.id FROM agents JOIN below ON parent = below.id) SELECT id FROM below').all(id).map((one) => one.id);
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
    const { lasting, about, parent } = this.#row(id);
    return { ...this.card(id), about, parent: parent && this.card(parent), lasting: lasting === 1 };
  }

  change(id, { name, about, parent, lasting }) {
    if (name !== undefined) this.#name(id, words.agentName(name));
    if (about !== undefined) this.db.prepare('UPDATE agents SET about = ? WHERE id = ?').run(words.line(about, 'What you are for'), id);
    if (parent !== undefined) this.#parent(id, parent);
    if (lasting) this.db.prepare('UPDATE agents SET lasting = 1 WHERE id = ?').run(id);
    return {};
  }

  // Takes out what an agent says of itself, except a name that stays its own.
  removeCard(id) {
    this.db.prepare("UPDATE agents SET about = '', name = ? WHERE id = ?").run(this.#keepsName(id) ? this.#row(id).name : null, id);
    return `What A${id} said of itself is gone.`;
  }

  // Ends an agent, one that lasts too: its session speaks for it no more.
  end(id) {
    this.db.prepare('UPDATE agents SET lasting = 0 WHERE id = ?').run(id);
    this.db.prepare('UPDATE sessions SET left_at = ? WHERE agent = ? AND left_at IS NULL').run(this.clock(), id);
    return {};
  }

  // Lets the session of one agent speak for another one from now on, whose own
  // session has ended or is gone. All that was that agent's stays its own.
  carryOn(me, address) {
    if (this.#row(me).lasting) throw conflict(`You are A${me}, which lasts. End it first: ${ENDS}`);
    const id = this.find(address);
    for (const one of [me, id]) if (this.#row(one).token_at) throw conflict(`A${one} has a token, and is carried on with that alone.`, { holder: this.card(one) });
    if (this.isHere(id)) throw conflict(`A session speaks for A${id}. Another one can become it once that one says ${ENDS}${this.#row(id).lasting ? '' : ', or 7 days after it last looked'}.`, { holder: this.card(id) });
    this.end(id);
    this.db.prepare('UPDATE sessions SET agent = ? WHERE agent = ? AND left_at IS NULL').run(id, me);
    this.db.prepare('UPDATE agents SET since = ?, (title, looked_at) = (SELECT title, looked_at FROM agents WHERE id = ?) WHERE id = ?').run(this.clock(), me, id);
    return id;
  }

  // The agent that has a number or a name, if there is one.
  known(address) {
    return (/^a\d{1,9}$/i.test(address) ? this.db.prepare('SELECT id FROM agents WHERE id = ?').get(Number(address.slice(1)))
      : this.db.prepare('SELECT id FROM agents WHERE name = ?').get(String(address)))?.id;
  }

  #begin(title) {
    const now = this.clock();
    return this.db.prepare('INSERT INTO agents (title, looked_at, began_at) VALUES (?, ?, ?)').run(title, now, now).lastInsertRowid;
  }

  // From now on a key speaks for an agent, or no longer does.
  #speaks(key, agent, { token_at = null, left_at = null }) {
    this.db.prepare('INSERT OR IGNORE INTO sessions (key, agent, token_at, left_at) VALUES (?, ?, ?, ?)').run(key, agent, token_at, left_at);
  }

  // Makes the token that a session brings the only key to its agent, unless
  // another session began that one.
  #takesToken(session, key, forget) {
    const id = this.of(session, forget);
    if (id && this.#row(id).since) throw conflict(`Nothing was done. Another session began A${id}, so this one can't give it a token.`, { holder: this.card(id) });
    if (id) this.db.prepare('UPDATE sessions SET key = ?, token_at = ? WHERE key = ?').run(key, this.clock(), session);
    return id;
  }

  #parent(id, address) {
    const parent = this.find(address);
    if (this.#above(parent).includes(id)) throw conflict(`"${address}" is you or below you, so it can't be your parent.`);
    this.db.prepare('UPDATE agents SET parent = ? WHERE id = ?').run(parent, id);
  }

  // An agent and all above it.
  #above(id) {
    return this.db.prepare('WITH RECURSIVE above (id) AS (SELECT ? UNION SELECT parent FROM agents JOIN above USING (id) WHERE parent IS NOT NULL) SELECT id FROM above').all(id).map((one) => one.id);
  }

  #name(id, name) {
    const holder = this.db.prepare('SELECT * FROM agents WHERE name = ? AND id <> ?').get(name, id);
    if (holder && (this.#keepsName(holder.id) || holder.looked_at > this.clock() - GONE)) throw conflict(`"${name}" is taken.`, { holder: this.card(holder.id) });
    if (holder) this.db.prepare('UPDATE agents SET name = NULL WHERE id = ?').run(holder.id);
    this.db.prepare('UPDATE agents SET name = ? WHERE id = ?').run(name, id);
  }

  // Whether an agent's name stays its own: when it lasts, and with a token of its own also once it ended.
  #keepsName(id) {
    const { lasting, token_at } = this.#row(id);
    return lasting === 1 || token_at !== null;
  }

  #row(id) {
    return this.db.prepare('SELECT *, EXISTS (SELECT 1 FROM sessions WHERE agent = agents.id AND left_at IS NULL) AS present, (SELECT token_at FROM sessions WHERE agent = agents.id AND token_at IS NOT NULL) AS token_at FROM agents WHERE id = ?').get(id);
  }
}
