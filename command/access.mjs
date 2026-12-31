// Where the agents of this computer find their service, and the token by which that knows
// this computer. Both lie in one file that this user alone can read, so another address
// never gets the token of the one before.
import { randomUUID } from 'node:crypto';
import { linkSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const home = process.env.THREADS_HOME ?? join(homedir(), '.agent-threads');
const file = join(home, 'access.json');

// What a file here holds, if there is one: another session may take it away at any moment.
export function textOf(path) {
  try {
    return readFileSync(path, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

export function kept() {
  const text = textOf(file);
  return text && JSON.parse(text);
}

// Keeps it where nothing is kept yet, and says whether it did. The file gets its name
// once it is whole, so no other session reads half of it.
export function keep(access) {
  const whole = `${file}.${randomUUID()}`;
  mkdirSync(home, { recursive: true, mode: 0o700 });
  writeFileSync(whole, JSON.stringify(access), { mode: 0o600 });
  try {
    linkSync(whole, file);
    return true;
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    return false;
  } finally {
    rmSync(whole);
  }
}

// Another session may have got a new one since, which stays.
export function forget(token) {
  if (kept()?.token === token) rmSync(file, { force: true });
}
