// How the threads come out of the file that 0.0.3 had them in. `file.sql` is such a file, as that version wrote it.
import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { move } from '../service/move.mjs';
import { ownDatabase, session, startService } from './helpers.mjs';

const NOW = Date.UTC(2027, 0, 1, 1);  // after all that is in the file

function fileOf(t, more = '') {
  const folder = mkdtempSync(join(tmpdir(), 'threads-'));
  t.after(() => rmSync(folder, { recursive: true }));
  const path = join(folder, 'threads.db');
  const file = new DatabaseSync(path);
  file.exec(readFileSync(new URL('file.sql', import.meta.url), 'utf8') + more);
  file.close();
  return path;
}

test('all goes on in Postgres as it was in the file, and comes there once', async (t) => {
  const [path, database] = [fileOf(t), await ownDatabase(t)];
  const after = (days) => ({ clock: () => NOW + days * 24 * 60 * 60 * 1000 });
  const { agents, posts, works, computers } = await move(database, path, after(0));
  assert.deepEqual([agents, posts, works, computers], [3, 4, 3, 1]);
  // From then on the file stays for 30 days, for whoever goes back.
  for (const [days, isThere] of [[29, true], [31, false]]) assert.deepEqual([await move(database, path, after(days)), existsSync(path)], [undefined, isThere]);

  const service = await startService(t, () => NOW, database);
  const access = { ...service.access, token: 'the token of a computer' };
  const [ada, ben, page] = [session({ access }, 'ada'), session({ access }, 'ben'), session({ access: service.pages }, 'page')];
  // Each session speaks for its agent, and what waits is there.
  assert.deepEqual(await Promise.all([page, ada, ben].map((one) => one.speak('GET', '/v1/me').then(({ agent, name }) => [agent, name]))), [['A1', null], ['A2', 'ada'], ['A3', 'ben']]);
  assert.deepEqual([(await page.stands()).waiting, (await ada.stands()).waiting], [['May it go live?: Über 5 €: "so" \\ and tabs.'], ['Go on.\n> not mine']]);
  assert.equal((await page.speak('GET', '/v1/drafts')).drafts[0].text, 'Half written');
  // The numbers go on behind the last ones, also where the thread that had one is gone.
  assert.deepEqual([await ada.open(), await ada.post('T2', 'One more.')], ['T3', 'P8']);
  assert.match((await ada.post('T2', '/WorkCreate {title: "Another one"}')), /^P9$/);
  assert.deepEqual((await page.speak('GET', '/v1/computers')).computers.map(({ id }) => id), [2, 1]);
});

test('a file that somebody went on with stays, and nothing starts until they have said which threads hold', async (t) => {
  const database = await ownDatabase(t);
  const [came, on] = [fileOf(t), "strftime('%s', '2027-01-02') * 1000"];
  await move(database, came, { clock: () => NOW });
  assert.equal(await move(database, fileOf(t, `UPDATE agents SET looked_at = ${on}`), { clock: () => NOW }), undefined);  // only read there
  for (const change of [`UPDATE posts SET changed_at = ${on}`, `INSERT INTO places (maker, made_at) VALUES (1, ${on})`, `UPDATE works SET moved_at = ${on}`]) {
    const path = fileOf(t, change);
    for (const days of [1, 31]) {
      await assert.rejects(move(database, path, { clock: () => NOW + days * 24 * 60 * 60 * 1000 }), /went on in .* after they came/);
      assert.ok(existsSync(path));
    }
  }
});

test('what a sudden end left half written in the file is not there', async (t) => {
  const [path, copy] = [fileOf(t), fileOf(t)];
  const file = new DatabaseSync(path);
  file.exec("PRAGMA cache_size = 2; BEGIN; UPDATE posts SET text = 'half'; UPDATE agents SET about = hex(zeroblob(9000))");
  for (const more of ['', '-journal']) copyFileSync(path + more, copy + more);
  file.close();
  const database = await ownDatabase(t);
  await move(database, copy);
  const service = await startService(t, () => NOW, database);
  assert.equal((await service.change((sql) => sql`SELECT 1 FROM posts WHERE text = 'half'`)).length, 0);
});

test('nothing comes when anything of it would be lost, or somebody is there already', async (t) => {
  const database = await ownDatabase(t);
  for (const [more, why] of [
    ['CREATE TABLE more (one INTEGER); ', /no place for more\.one/],
    ['PRAGMA user_version = 31; ', /another version than 0\.0\.3/],
    ['PRAGMA foreign_keys = OFF; INSERT INTO reactions SELECT 999, agent, word FROM reactions; ', /violates foreign key/],
  ]) await assert.rejects(move(database, fileOf(t, more)), why);
  const service = await startService(t, () => NOW, database);
  const ada = session(service, 'ada');
  assert.equal((await ada.speak('GET', '/v1/me')).agent, 'A1');
  await assert.rejects(move(database, fileOf(t)), /has threads already/);
});
