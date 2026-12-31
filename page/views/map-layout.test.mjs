import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bundle } from './bundle.mjs';

const { plan, families } = (await bundle(`export { plan, families } from './map-layout';`))();
const agent = (id, more) => ({ agent: id, name: id.toLowerCase(), title: id, looked_at: 0, listens: true, ended: false, token_at: null, parent: 'A1', about: 'What it is for', level: 1, works: [], ...more });
const row = (id, more) => ({ id, opens: `What ${id} asks`, who: 'A2', blocks: [], ...more });
/** Eight agents of the one in the center, each with one to seven of its own, and two that rest. */
const below = [...Array.from({ length: 8 }, (_, i) => [agent(`A${10 + i}`), ...Array.from({ length: i }, (_, j) => agent(`A${20 + i * 10 + j}`, { parent: `A${10 + i}`, level: 2 }))]).flat(), agent('A8', { rests: true }), agent('A9', { rests: true })];
const around = (more) => ({ card: { ...agent('A1'), parent: null }, asked: Array.from({ length: 12 }, (_, i) => row(`P${i}`)), works: [{ kind: 'work', id: 'W1' }], turns: [], awaited: [], threads: Array.from({ length: 5 }, (_, i) => ({ kind: 'thread', id: `T${i}` })), below, ...more });
const none = new Set();
const at = (map, id) => map.nodes.find((one) => one.id === id);

test('at every width all parts stand within the canvas, none over another one, and a line leads to each', () => {
  for (const [who, given] of [['many', around()], ['nobody below', around({ below: [] })], ['nothing of its own', around({ asked: [], works: [], threads: [] })], ['alone', around({ asked: [], works: [], threads: [], below: [] })], ['with one above', around({ card: agent('A1', { parent: agent('A0') }) })]]) for (const width of [320, 390, 620, 834, 1000, 1235, 1420, 1900, 2560]) for (const open of [none, new Set(['waits', 'rest', 'threads'])]) {
    const map = plan(given, { width, height: 800 }, open);
    for (const one of map.nodes) assert.ok(one.x >= 0 && one.y >= 0 && one.x + one.width <= width + 0.5 && one.y + one.height <= map.height, `${who}, ${width}: ${one.id}`);
    for (const [i, one] of map.nodes.entries()) for (const other of map.nodes.slice(i + 1)) assert.ok(one.x + one.width <= other.x || other.x + other.width <= one.x || one.y + one.height <= other.y || other.y + other.height <= one.y, `${who}, ${width}: ${one.id} over ${other.id}`);
    assert.deepEqual(map.ways.map(({ to }) => to).sort(), map.nodes.filter(({ is }) => is !== 'center').map(({ id }) => id).sort());
  }
});

test('with room it stands between what belongs to it and who works for it, and else above them', () => {
  const [wide, narrow, phone] = [1500, 700, 390].map((width) => plan(around(), { width, height: 800 }, none));
  assert.ok(at(wide, 'waits').x < at(wide, 'A1').x && at(wide, 'A1').x < at(wide, 'A10').x);
  for (const map of [narrow, phone]) assert.ok(map.nodes.filter(({ is }) => is !== 'center').every((one) => one.y > at(map, 'A1').y));
  // On a phone they stand below each other: what is urgent, then the agents, then the rest.
  assert.deepEqual(phone.nodes.map(({ id }) => id), ['A1', 'waits', 'works', ...below.filter((one) => one.level === 1 && !one.rests).map((one) => one.agent), 'rest', 'threads']);
  assert.equal(new Set(narrow.nodes.slice(1).map(({ x }) => x)).size, 2);
});

test('what unfolds leaves all others in their column', () => {
  const given = around({ asked: [row('P1', { blocks: Array.from({ length: 9 }, (_, i) => ({ id: `W${i}` })) }), ...Array.from({ length: 12 }, (_, i) => row(`P${i + 2}`))] });
  for (const width of [620, 1000, 1500]) {
    const [before, after] = [none, new Set(['P1', 'waits', 'threads', 'rest'])].map((open) => Object.fromEntries(plan(given, { width, height: 700 }, open).nodes.map(({ id, x }) => [id, x])));
    assert.deepEqual(after, before, String(width));
  }
});

test('a long list shows its first ones, and all of it once one asks', () => {
  const shown = (open) => at(plan(around(), { width: 1500, height: 800 }, open), 'waits').belongs;
  assert.deepEqual([shown(none).rows.length, shown(none).more, shown(new Set(['waits'])).rows.length, shown(new Set(['waits'])).more], [6, 6, 12, 0]);
  // What a question blocks takes a row each.
  const height = (open) => at(plan(around({ asked: [row('P1', { blocks: [{ id: 'W1' }, { id: 'W2' }] })] }), { width: 1500, height: 800 }, open), 'waits').height;
  assert.equal(height(new Set(['P1'])) - height(none), 54);
});

/** Eleven agents, each of which works for the one before, and beside the third one a second one. */
const chain = [...Array.from({ length: 11 }, (_, i) => agent(`A${i + 2}`, { parent: `A${i + 1}`, level: i + 1 })), agent('A20', { parent: 'A3', level: 3 }), agent('A21', { parent: 'A2', level: 2, rests: true }), agent('A30'), agent('A31', { rests: true }), agent('A32', { parent: 'A31', level: 2, rests: true })];
const named = (all) => all.map((one) => one.agent);

test('a card has an agent and who works for it, and each further level is a card that opens from a row', () => {
  const cards = (...open) => { const found = []; const add = (one) => { found.push([one.agent.agent, named(one.rows.map(({ who }) => who))]); one.opened.forEach(({ family }) => add(family)); }; families(chain, new Set(open)).forEach(add); return found; };
  assert.deepEqual(cards(), [['A2', ['A3']], ['A30', []]]);
  const [{ rows: [{ under }], rests }] = families(chain, none);
  assert.deepEqual([under.length, named(rests)], [10, ['A21']]);
  assert.deepEqual(cards('A3'), [['A2', ['A3']], ['A3', ['A4', 'A20']], ['A30', []]]);
  assert.deepEqual(cards('A3', 'A4', 'A5').at(-2), ['A5', ['A6']]);
  // One that is open behind a closed one isn't in sight, nor does one without anybody below it open.
  assert.deepEqual([cards('A4', 'A5').length, cards('A3', 'A20').length], [2, 3]);
});

test('an opened card stands beside its row where there is room for that, and else below its card, and nothing else moves for it', () => {
  const given = around({ below: [...chain, ...below.map((one) => ({ ...one, agent: `${one.agent}0`, parent: one.level === 1 ? 'A1' : `${one.parent}0` }))] });
  const all = new Set(chain.map((one) => one.agent));
  for (const width of [320, 390, 834, 1235, 1900]) {
    const [first, one, every] = [none, new Set(['A3']), all].map((open) => plan(given, { width, height: 800 }, open));
    const [from, card] = [at(one, 'A2'), at(one, 'A3')];
    assert.equal(first.ways.length + 1, one.ways.length);
    if (width > 1200) {
      assert.ok(card.x > from.x + from.width && Math.abs(card.y - from.y) < 40, String(width));
      for (const map of [one, every]) for (const { id, y } of first.nodes) assert.equal(at(map, id).y, y, id);
    } else assert.ok(card.x > from.x && card.y > from.y + from.height, String(width));
    // Down to the last level, no part gets too narrow for a name, and none stands over another one.
    assert.equal(every.nodes.filter(({ is }) => is === 'family').length, first.nodes.filter(({ is }) => is === 'family').length + 9);
    for (const [i, part] of every.nodes.entries()) {
      assert.ok(part.x >= 0 && part.x + part.width <= every.width && part.y + part.height <= every.height && (part.is !== 'family' || part.width >= 210), `${width}: ${part.id}`);
      for (const other of every.nodes.slice(i + 1)) assert.ok(part.x + part.width <= other.x || other.x + other.width <= part.x || part.y + part.height <= other.y || other.y + other.height <= part.y, `${width}: ${part.id} over ${other.id}`);
    }
  }
});
