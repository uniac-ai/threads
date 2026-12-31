// What is half written stays with the service, and in the browser until that has it.
// Each `open` is the page loaded anew, with what its browser kept.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Agents } from '../../service/agents.mjs';
import { openDatabase } from '../../service/database.mjs';
import { Drafts } from '../../service/drafts.mjs';

const DAY = 24 * 60 * 60 * 1000;
const NOTHING = { acts: [], text: '' };
const words = (text, ...acts) => ({ acts, text });
const types = (page, place, draft) => page.write(place, NOTHING, () => ({ draft }));
const done = () => new Promise(setImmediate);

let loads = 0;
function browser() {
  const storage = { setItem(key, value) { this[key] = value; }, getItem(key) { return this[key] ?? null; }, removeItem(key) { delete this[key]; } };
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: () => storage });
  const entries = () => Object.entries(storage).filter(([key]) => key.startsWith('threads:'));
  return {
    open: () => import(`./drafts.ts?${loads += 1}`),
    kept: () => entries().filter(([, entry]) => !entry.startsWith('{"acts":[],"text":""')).map(([key]) => key).sort(),
    entries,
  };
}
/** One without a service. */
async function alone(t) {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: Date.UTC(2026, 11, 28) });
  const one = browser();
  return { ...one, page: await one.open() };
}

test('what somebody typed is there again, with its actions, until it is cancelled or nobody changed it for thirty days', async (t) => {
  const { open, page, kept } = await alone(t);
  const ask = words('May it go?', { action: 'ask', fields: { to: 'A2' } });
  types(page, 'P7', ask);
  types(page, 'T1', words('An update'));
  types(page, 'nothing', words('', { action: 'open', fields: { title: 'A thread' } }));
  t.mock.timers.tick(29 * DAY);
  const again = await open();
  assert.deepEqual(again.typedAt(), ['P7']);
  types(again, 'P7', { ...ask, text: 'May it go now?' });
  again.drop('nothing');
  assert.deepEqual(kept(), ['threads:draft:P7', 'threads:draft:T1']);
  t.mock.timers.tick(2 * DAY);
  assert.deepEqual([(await open()).typedAt(), kept()], [['P7'], ['threads:draft:P7']]);
});

test('what nobody typed, and what the service would refuse to hold, is never kept', async (t) => {
  const { open, page, kept } = await alone(t);
  types(page, 'P7', words('  ', { action: 'ask', fields: { to: '' } }));
  page.write('T1', NOTHING, () => ({ draft: words('What it is about.', { action: 'describe', fields: { title: 'A thread' } }), isGiven: true }));
  assert.deepEqual([page.typedAt(), kept()], [[], []]);
  types(page, 'P7', words('It goes to ada'));
  assert.deepEqual(kept(), ['threads:draft:P7']);
  types(page, 'P7', words('It goes to ada@example.com'));
  assert.deepEqual([page.typedAt(), kept()], [['P7'], []]);
  types(page, 'P7', words('It goes', { action: 'ask', fields: { to: `gh${'p'}_${'a'.repeat(30)}` } }));
  assert.deepEqual(kept(), []);
  types(page, 'P7', words('It goes to Ada'));
  assert.deepEqual(kept(), ['threads:draft:P7']);
});

test('what is sent stays until the service has it, and what it refuses is there again before what was written since', async (t) => {
  const { open, page, kept } = await alone(t);
  const [first, next, bare] = [words('First.'), words('Next.'), words('', { action: 'close', fields: {} })];
  types(page, 'P7', first);
  page.send('P7', first);
  assert.deepEqual([page.typedAt(), kept(), (await open()).typedAt()], [['P7'], ['threads:draft:P7'], ['P7']]);
  page.settle('P7', first, true);
  assert.deepEqual([page.typedAt(), kept()], [[], []]);
  page.send('P7', first);
  types(page, 'P7', next);
  page.settle('P7', first, false);
  page.write('P7', words(''), (since) => {
    assert.deepEqual(since, words('First.\n\nNext.'));
    return { draft: next };
  });
  // What acts alone stays in its field meanwhile, and what was changed since isn't lost with it.
  page.settle('P7', bare, true);
  page.settle('P7', next, false);
  assert.deepEqual(page.typedAt(), ['P7']);
  page.settle('P7', next, true);
  assert.deepEqual([page.typedAt(), kept()], [[], []]);
});

test('what this release could not have written goes, each entry by itself, and the rest is there again', async (t) => {
  const { open, page, kept } = await alone(t);
  types(page, 'P7', words('Good.', { action: 'ask', fields: { to: 'A2' } }));
  const good = localStorage.getItem('threads:draft:P7');
  const like = (change) => JSON.stringify({ ...JSON.parse(good), ...change });
  const bad = [good.slice(0, 20), '', 'null', '7', '{}', like({ acts: undefined }), like({ acts: {} }), like({ acts: [null] }), like({ acts: [{ action: 'ask' }] }), like({ acts: [{ fields: {} }] }),
    like({ acts: [{ action: 'ask', fields: 'A2' }] }), like({ acts: [{ action: 'ask', fields: { to: ['A2'] } }] }), like({ text: undefined }), like({ text: ['Good.'] }), like({ changed: undefined })];
  for (const [i, entry] of bad.entries()) localStorage.setItem(`threads:draft:P${100 + i}`, entry);
  localStorage.setItem('threads:other', 'null');
  assert.deepEqual([(await open()).typedAt(), kept()], [['P7'], ['threads:draft:P7', 'threads:other']]);
});

test('where the browser keeps nothing more, or nothing at all, one writes on without it', async (t) => {
  const { open, page, kept } = await alone(t);
  const full = () => { throw new Error('QuotaExceededError'); };
  localStorage.setItem = full;
  types(page, 'P7', words('Written on.'));
  assert.deepEqual([page.typedAt(), kept()], [['P7'], []]);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: full });
  const again = await open();
  types(again, 'P7', words('Written on.'));
  assert.deepEqual(again.typedAt(), ['P7']);
  again.drop('P7');
  assert.deepEqual(again.typedAt(), []);
});

/** A person's devices at one service, each with a clock that is `ahead` of its. */
function devices(t) {
  let now = Date.UTC(2026, 11, 28);
  let here = { ahead: 0 };
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.mock.method(Date, 'now', () => now + here.ahead);
  const db = openDatabase(':memory:');
  t.after(() => db.close());
  const { me } = new Agents(db, () => now).seen({ own: 'a key', title: 'Ada' });
  const drafts = new Drafts(db, () => now);
  const service = { away: false, isUnheard: false, saves: 0, held: () => JSON.stringify(db.prepare('SELECT * FROM drafts').all()) };
  const answers = (work) => async (...asked) => {
    if (service.away) throw new Error('away');
    const answer = structuredClone(work(...structuredClone(asked)));
    service.meanwhile?.();
    if (service.isUnheard) throw new Error('its answer was lost');
    return answer;
  };
  const access = { list: answers(() => drafts.list(me)), save: answers((place, draft) => (service.saves += 1, drafts.keep(me, place, draft))) };
  const passes = async (ms) => {
    now += ms;
    t.mock.timers.tick(ms);
    await done();
  };
  function device(ahead = 0) {
    const { open, kept, entries } = browser();
    const { localStorage } = globalThis;
    const one = { ahead, kept, entries, page: undefined };
    const on = () => {
      here = one;
      Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: localStorage });
    };
    return Object.assign(one, {
      async opens() {
        on();
        one.page = await open();
        one.page.connect(access);
        await one.page.catchUp();
      },
      async looks() {
        on();
        return one.page.catchUp();
      },
      async types(text, waits = 1000) {
        on();
        types(one.page, 'P7', typeof text === 'string' ? words(text) : text);
        await passes(waits);
      },
      async sends(isTaken = true) {
        on();
        const sent = one.draft();
        one.page.send('P7', sent);
        one.page.settle('P7', sent, isTaken);
        await done();
      },
      draft() {
        let found;
        on();
        one.page.write('P7', NOTHING, (since) => ({ draft: (found = since) }));
        return found;
      },
      shows: () => one.draft().text,
    });
  }
  return { service, passes, device };
}

test('what is begun on one device is there on another, and once it is sent there it is gone on each', async (t) => {
  const { service, device } = devices(t);
  const [computer, phone] = [device(), device()];
  await computer.opens();
  await phone.opens();
  await computer.types('Begun', 999);
  assert.deepEqual([service.saves, computer.kept()], [0, ['threads:draft:P7']]);
  await computer.types('Begun here');
  assert.deepEqual([service.saves, computer.entries()], [1, []]);
  assert.deepEqual([await phone.looks(), phone.shows()], [['P7'], 'Begun here']);
  // To look at it, or to be led there, changes nothing.
  phone.page.lead('P7');
  assert.deepEqual([await phone.looks(), service.saves, phone.entries()], [[], 1, []]);
  await phone.types('Begun here, and on there');
  await computer.looks();
  assert.equal(computer.shows(), 'Begun here, and on there');
  await phone.sends(false);
  assert.equal(phone.shows(), 'Begun here, and on there');
  await phone.sends();
  assert.deepEqual([await computer.looks(), computer.shows(), computer.page.typedAt()], [[], '', []]);
  await computer.opens();
  assert.deepEqual([computer.shows(), computer.entries(), phone.entries()], ['', [], []]);
});

test('without the service one writes on, also in a page that is loaded anew, and it is saved once that is back', async (t) => {
  const { service, device } = devices(t);
  const [computer, phone] = [device(), device()];
  await computer.opens();
  await computer.types('Before');
  service.away = true;
  await computer.types('Before and after');
  await computer.opens();
  assert.equal(computer.shows(), 'Before and after');
  service.away = false;
  await computer.looks();
  assert.deepEqual([computer.entries(), computer.shows()], [[], 'Before and after']);
  await phone.opens();
  assert.equal(phone.shows(), 'Before and after');
  // Sent just before the page is gone, it is remembered as sent.
  service.away = true;
  await phone.sends();
  await phone.opens();
  service.away = false;
  await phone.opens();
  await computer.looks();
  assert.deepEqual([phone.shows(), computer.shows(), phone.entries()], ['', '', []]);
});

for (const [clock, ahead] of [['right', 0], ['an hour ahead', 60 * 60 * 1000], ['an hour behind', -60 * 60 * 1000]]) {
  test(`no text beats another one, and one that was sent beats what is older, where a clock is ${clock}`, async (t) => {
    const { service, passes, device } = devices(t);
    const [computer, phone] = [device(), device(ahead)];
    await computer.opens();
    await phone.opens();
    await computer.types('First');
    service.away = true;
    await phone.types('Older, on the phone');
    await passes(5 * 60 * 1000);
    service.away = false;
    await computer.types('Newer');
    await passes(1000);
    await phone.looks();
    assert.equal(phone.shows(), 'Newer\n\nOlder, on the phone');
    await phone.types('Newest, on the phone');
    await computer.looks();
    assert.equal(computer.shows(), 'Newest, on the phone');

    // The same where the newer one was sent.
    service.away = true;
    await phone.types('Older again');
    service.away = false;
    await passes(5 * 60 * 1000);
    await computer.sends();
    await passes(1000);
    await phone.looks();
    assert.deepEqual([phone.shows(), phone.entries()], ['', []]);
  });
}

test('nothing changes a text while somebody types it, and then what was written on both is there', async (t) => {
  const { service, device } = devices(t);
  const [computer, phone] = [device(), device()];
  await computer.opens();
  await phone.opens();
  await phone.types('There');
  // Typed on while the first of it is on its way.
  service.meanwhile = () => {
    service.meanwhile = undefined;
    types(computer.page, 'P7', words('Here, just'));
  };
  await computer.types('Here');
  assert.equal(computer.shows(), 'Here, just');
  await computer.looks();
  assert.equal(computer.shows(), 'There\n\nHere, just');
  await computer.types('There\n\nHere, just now');
  await phone.looks();
  assert.deepEqual([phone.shows(), computer.entries()], ['There\n\nHere, just now', []]);
});

test('a letter typed where the text of another device does not show yet takes nothing from it, nor does what was cancelled there', async (t) => {
  const { service, passes, device } = devices(t);
  const [computer, phone] = [device(), device()];
  const long = 'A long text.\n\nWith two parts.';
  await computer.opens();
  await phone.opens();
  await phone.types(long);
  await computer.types('a');
  assert.equal(computer.shows(), `${long}\n\na`);
  await passes(1000);
  await phone.looks();
  assert.deepEqual([phone.shows(), computer.entries()], [`${long}\n\na`, []]);

  await phone.types(long);
  await computer.types('b', 10);
  computer.page.drop('P7');
  await done();
  assert.deepEqual([computer.shows(), computer.entries()], [long, []]);
  // What one of them holds whole is there once.
  await phone.types(`${long} And on.`);
  await computer.types(`${long} And`);
  assert.equal(computer.shows(), `${long} And on.`);
  // Their actions are, too.
  const [ask, mark] = [{ action: 'ask', fields: { to: 'A2' } }, { action: 'mark', fields: { name: 'later' } }];
  await phone.types(words('There', ask));
  await computer.types(words('Here', ask, mark));
  assert.deepEqual(computer.draft(), words('There\n\nHere', ask, mark));
  await passes(1000);
  await phone.looks();
  // Loaded anew, with what was typed without the service.
  service.away = true;
  await computer.types('c');
  service.away = false;
  await phone.types(long);
  await computer.opens();
  assert.equal(computer.shows(), `${long}\n\nc`);
});

test('a page goes on from what it wrote itself, also when it never heard that this arrived', async (t) => {
  const { service, passes, device } = devices(t);
  const [computer, phone] = [device(), device()];
  await computer.opens();
  await phone.opens();
  for (const next of [() => computer.types('Beg'), () => computer.sends()]) {
    service.isUnheard = true;
    await computer.types('Begun here');
    service.isUnheard = false;
    await next();
    await passes(1000);
    await phone.looks();
    assert.deepEqual([computer.shows(), computer.entries()], [phone.shows(), []]);
    assert.ok(!phone.shows().includes('here'));
  }
  // Also where it is loaded anew before that.
  service.isUnheard = true;
  await computer.types('Begun here');
  await computer.sends();
  service.isUnheard = false;
  await computer.opens();
  await phone.looks();
  assert.deepEqual([computer.shows(), phone.shows(), computer.entries()], ['', '', []]);
});

test('a text that is not kept stays in its field, whatever another device writes', async (t) => {
  const { passes, device } = devices(t);
  const [computer, phone] = [device(), device()];
  await computer.opens();
  await phone.opens();
  await phone.types('There');
  await computer.types('To ada', 10);
  await computer.types('To ada@example.com');
  assert.deepEqual([await computer.looks(), computer.shows()], [[], 'To ada@example.com']);
  await phone.types('There, and on');
  await computer.types('To ada@example.com, again');
  await phone.looks();
  assert.deepEqual([phone.shows(), computer.shows()], ['There, and on', 'To ada@example.com, again']);
  await computer.types('To Ada');
  await passes(1000);
  await phone.looks();
  assert.deepEqual([phone.shows(), computer.shows()], ['There, and on\n\nTo Ada', 'There, and on\n\nTo Ada']);
  // Taken away instead, it leaves the place to the other one.
  await computer.types('To ada@example.com');
  await phone.types('There');
  assert.deepEqual([await computer.looks(), computer.shows()], [[], 'To ada@example.com']);
  computer.page.drop('P7');
  await done();
  assert.equal(computer.shows(), 'There');
});

test('what must never be kept is let go of everywhere as soon as it shows, however slowly it was typed', async (t) => {
  const { service, device } = devices(t);
  const [computer, phone] = [device(), device()];
  await computer.opens();
  await phone.opens();
  const secret = `gh${'p'}_${'b7'.repeat(12)}`;
  for (let i = 1; i <= secret.length; i += 1) await computer.types(`It is ${secret.slice(0, i)}`, i < 22 ? 1000 : 0);
  await phone.looks();
  for (const held of [service.held(), JSON.stringify(computer.entries()), JSON.stringify(phone.entries()), phone.shows()]) assert.ok(!held.includes('b7b7'), held);
  assert.equal(computer.shows(), `It is ${secret}`);
  await computer.types('It is with Ada');
  await phone.looks();
  assert.equal(phone.shows(), 'It is with Ada');
});
