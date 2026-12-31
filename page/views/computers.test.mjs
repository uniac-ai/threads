// How a computer is let in on the page, and that the person hears of each one that came.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bundle } from './bundle.mjs';

const { box, inbox, addressOf } = (await bundle(`import { renderToStaticMarkup } from 'react-dom/server'; import { ComputersView } from './computers'; import { InboxView } from './inbox'; export { addressOf } from '../../address.mjs';
  export const box = (given) => renderToStaticMarkup(<ComputersView computers={[]} isAlone={false} version="1.0.0" newest={null} inviting={null} leaving={null} refused={null} {...given} />);
  export const inbox = (computers, more) => renderToStaticMarkup(<InboxView tab="waits" counts={{ waits: Number(computers.length > 0) }} notes={[]} kinds={{}} computers={computers} {...more} />);`))();

const at = Date.parse('2026-12-30T03:00:00Z');
const studio = { id: 2, name: 'studio', version: '0.1.0', connected_at: at, looked_at: null, seen: false };
const inviting = (given) => box({ inviting: { address: null, lines: 'npm install -g @uniac/threads@1\nthreads connect https://a.uniac.app code', ends_at: at, ...given } });

test('what lets a computer in is shown once its address is known', () => {
  assert.match(inviting(), /<code>npm install -g @uniac\/threads@1\nthreads connect https:\/\/a\.uniac\.app code<\/code>/);
  assert.doesNotMatch(inviting(), /The address of/);
  const asked = inviting({ address: '', lines: null });
  assert.match(asked, /The address of[^]*It looks like https:\/\/threads-k3x9\.uniac\.app\./);
  assert.doesNotMatch(asked, /threads connect|Run this/);
  assert.match(inviting({ address: 'a.uniac.app' }), /The address of[^]*threads connect/);
});

test('until an agent is there it says what comes next, on a phone below the inbox', () => {
  const next = /Begin a session on that computer/;
  assert.deepEqual([box({ isAlone: true }), box({ isAlone: true, computers: [studio] }), box({ computers: [studio] })].map((html) => next.test(html)), [false, true, false]);
  assert.match(inbox([], { begin: 'What comes next' }), /Nothing waits for you\.[^]*What comes next/);
  assert.doesNotMatch(inbox([], { tab: 'told', begin: 'What comes next' }), /What comes next/);
});

test('an address is taken as people copy it, and nothing else is', () => {
  for (const [typed, taken] of [
    ['threads-k3x9.uniac.app', 'https://threads-k3x9.uniac.app'], [' https://threads-k3x9.uniac.app/ ', 'https://threads-k3x9.uniac.app'], ['https://threads-k3x9.uniac.app/a?b', 'https://threads-k3x9.uniac.app'], ['http://localhost:8080', 'http://localhost:8080'],
    ...['', 'threads', 'https://', 'http://a.uniac.app', 'https://a.uniac.app;x', 'https://$(x).uniac.app', 'a.uniac.app; rm x', 'ftp://localhost'].map((wrong) => [wrong, undefined]),
  ]) assert.equal(addressOf(typed), taken, typed);
});

test('a computer that came in stands in the inbox until the person knows it, and is taken out only by a second press, and a newer version is told', () => {
  assert.match(inbox([studio]), /A computer was connected[^]*<b>studio<\/b>[^]*I know it/);
  assert.match(inbox([studio, { ...studio, id: 1, name: 'laptop' }]), /Computers were connected[^]*<b>studio, laptop<\/b>[^]*I know them/);
  assert.deepEqual([inbox([studio]), inbox([])].map((html) => html.includes('Nothing waits for you.')), [false, true]);
  assert.match(box({ computers: [studio] }), /<b>studio<\/b>[^]*Take out/);
  assert.doesNotMatch(box({ computers: [studio] }), /Take it out/);
  assert.match(box({ computers: [studio], leaving: 2 }), /out at once[^]*Take it out/);
  assert.deepEqual([null, '1.1.0'].map((newest) => /Version <b>1\.1\.0<\/b> is out, and this is 1\.0\.0\./.test(box({ computers: [studio], newest }))), [false, true]);
});
