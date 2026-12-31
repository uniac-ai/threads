// The computers whose agents may come in, each by a token of its own. A person lets one
// in with a code, on the page. The service keeps only hashes of both, and those of the
// codes only in memory: a code lasts for minutes, and none outlasts a restart.
import { randomBytes } from 'node:crypto';
import { ofToken } from './keys.mjs';
import { invalid } from './refusal.mjs';
import { isVersion } from '../version.mjs';
import { called } from './words.mjs';

const CODE_LASTS = 10 * 60 * 1000;
const MINUTE = 60 * 1000;

export class Computers {
  #codes = new Map();

  constructor(db, clock) {
    Object.assign(this, { db, clock });
  }

  // A code that lets one computer in, once. It is a word of a command, so it has no hyphen.
  invite() {
    for (const [key, ends] of this.#codes) if (ends <= this.clock()) this.#codes.delete(key);
    const code = randomBytes(16).toString('hex');
    const ends = this.clock() + CODE_LASTS;
    this.#codes.set(ofToken(code), ends);
    return { code, ends_at: ends };
  }

  useCode(code) {
    const key = ofToken(String(code));
    const ends = this.#codes.get(key);
    this.#codes.delete(key);
    if (!(ends > this.clock())) throw invalid('This code connects no computer. Each works once, and for ten minutes: "Connect a computer" on the page shows a new one.');
  }

  // Lets a computer in, and gives it its token. Nobody ever gets that again.
  // `host` is where it came, so the next one can be sent there too.
  connect(name, host) {
    const token = `threads_${randomBytes(32).toString('base64url')}`;
    const { lastInsertRowid: id } = this.db.prepare('INSERT INTO computers (key, name, host, connected_at) VALUES (?, ?, ?, ?)').run(ofToken(token), called(name, 'A computer'), host, this.clock());
    return { id, token };
  }

  // The number of the computer that a token belongs to, if one does. When it last came
  // in is right to the minute.
  comesIn(token, given) {
    const { id, looked_at: last, version: known } = this.db.prepare('SELECT id, looked_at, version FROM computers WHERE key = ?').get(ofToken(token)) ?? {};
    const version = isVersion(given) ? given : null;
    if (id && (version !== known || last + MINUTE <= this.clock())) this.db.prepare('UPDATE computers SET looked_at = ?, version = ? WHERE id = ?').run(this.clock(), version, id);
    return id;
  }

  // All, the last connected first, and the address where that one came in.
  list() {
    const all = this.db.prepare('SELECT id, name, version, connected_at, looked_at, seen, host FROM computers ORDER BY id DESC').all();
    const host = all[0]?.host;
    return {
      address: host ? `${/^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? 'http' : 'https'}://${host}` : null,
      computers: all.map(({ host: _, seen, ...one }) => ({ ...one, seen: seen === 1 })),
    };
  }

  // The person has seen those up to one of them.
  seen(last) {
    this.db.prepare('UPDATE computers SET seen = 1 WHERE id <= ?').run(Number(last) || 0);
    return {};
  }

  remove(id) {
    this.db.prepare('DELETE FROM computers WHERE id = ?').run(id);
    return {};
  }
}
