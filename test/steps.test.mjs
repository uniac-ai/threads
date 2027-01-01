// A step is a work in its work. What blocks one comes before it, and what is open in one ends before it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { refusedWith, session, startService } from './helpers.mjs';

const DAY = 24 * 60 * 60 * 1000;
const agents = (all) => all.map((one) => one.agent);
// What stands behind a step that was closed without a word.
const SILENT = (one) => ` No post says what came of it. That goes with it like this: threads write ${one} "/close <what came of it>"`;
const ids = (all = []) => all.map(({ id }) => id);

// Four agents, and W1 of the first with W2, W3 and W4 in it, one after the other, which the second follows. No two things happen at the same time there.
async function four(t) {
  const time = { now: Date.now() };
  const service = await startService(t, () => (time.now += 1));
  const all = ['ada', 'ben', 'cleo', 'dan'].map((name) => session(service, name));
  for (const one of all) await one.stands();
  const [ada, ben, cleo, dan] = all;
  const run = async (one, action) => (await one.run(undefined, action)).did;
  assert.deepEqual(await run(ada, '/WorkCreate {title: "The tax", steps: ["It is in each line", "A2 has read it", "It is live"], followers: "A2"}'), ['W1 is yours: W2 now, W3, W4. A2 follows it.']);
  const card = (id = 'W1') => ada.speak('GET', `/v1/objects/${id}`).then(({ card }) => card);
  return {
    time, service, ada, ben, cleo, dan, run, card,
    // How the steps of a work stand, in their order: what blocks each that is blocked, and else its state.
    plan: async (id) => (await card(id)).steps.map(({ id: step, state, blockedBy = [] }) => [step, state === 'blocked' ? ids(blockedBy.filter(({ ended }) => !ended)).join() : state].join(': ')),
    turn: async (id) => (await card(id)).turn?.map(({ id: at, who }) => [at, ...agents(who)].join(' ')),
    refused: async (one, action, why) => assert.rejects(run(one, action), refusedWith(2, why), action),
    // What wakes an agent at once, and the lines of its inbox, which it has seen then.
    async box(one) {
      const { wakes, last, at } = await one.speak('GET', '/v1/inbox/wakes?active=never&passive=never');
      const { waiting, updates } = await one.speak('GET', '/v1/inbox');
      await one.speak('POST', '/v1/inbox/shown', { post: last, at });
      return { wakes, waiting: waiting.map(({ place, did, blocks }) => [place, did, ...ids(blocks)]), updates: updates.map(({ place, who, did, new: count }) => [place, [...agents(who), did].join(' '), count ?? 0]) };
    },
  };
}

test('a post at a work waits for whoever does that work, and a step closed without a word says so', async (t) => {
  const { ada, ben, run, turn, refused, box } = await four(t);
  const waits = async (one, place, text) => agents((await one.write(place, text)).waits);
  await box(ada);
  const { post: asks, waits: [first] } = await ben.write('W1', 'Working?');
  assert.deepEqual([first.agent, await turn('W1'), (await box(ada)).waiting], ['A1', [`${asks} A1`, 'W2 A1'], [[asks, 'writes at your work']]]);
  // Whom it names it waits for instead, and with /fyi for nobody. One's own is news.
  assert.deepEqual([await waits(ben, 'W2', '@A3 Is it so?'), await waits(ben, 'W2', '/fyi It is so.'), await waits(ada, 'W2', 'It takes a day longer.')], [['A3'], [], []]);
  // What one adds below one's own question is for whom that is.
  assert.deepEqual(await waits(ben, asks, 'It is for the letters.'), ['A1']);
  // It goes by who does the work, and what came of one asks nobody, whoever closes it.
  await run(ada, '/WorkCreate {in: "W1", title: "In the letters", to: "A4"}');
  assert.deepEqual([await waits(ben, 'W5', 'Which font?'), await waits(ada, 'W5', '/close --all It is there already.')], [['A4'], []]);
  await refused(ada, '/close W2', /^Not finished in W2: P\d+ waits for A3/);
  await run(ada, '/close --all W2');
  assert.equal((await run(ada, '/close W3'))[0], `W3 is complete.${SILENT('W3')}`);
  assert.equal((await ada.write('W4', '/close It is live since 14:10 UTC.')).did[1], 'W4 is complete.');
});

test('whoever completes a step reads which one is next, and that a title about another agent asks nobody', async (t) => {
  const { ada, ben, cleo, run, card } = await four(t);
  const asks = ['W3 is next: A2 has read it.', 'W3 asks nobody yet. To ask: threads write W3 "@A2 …"'];
  assert.deepEqual([await run(ada, '/close W2'), await run(ada, '/close W3')], [[`W2 is complete.${SILENT('W2')}`, ...asks], [`W3 is complete.${SILENT('W3')}`, 'W4 is next: It is live.']]);
  // It says so of a name as well, and no more once a post there asks, nor of oneself.
  await cleo.run(undefined, 'AgentUpdate me {name: "cleo"}');
  await run(ada, '/WorkCreate {title: "The letters", steps: ["Written", "Cleo has said yes", "A1 has sent them", "Production has A2\'s word"]}');
  assert.deepEqual((await run(ada, '/close W6')).slice(1), ['W7 is next: Cleo has said yes.', 'W7 asks nobody yet. To ask: threads write W7 "@A3 …"']);
  assert.deepEqual([await run(ada, '/close W7'), await run(ada, '/close W8')], [[`W7 is complete.${SILENT('W7')}`, 'W8 is next: A1 has sent them.'], [`W8 is complete.${SILENT('W8')}`, 'W9 is next: Production has A2\'s word.', 'W9 asks nobody yet. To ask: threads write W9 "@A2 …"']]);
  await run(ben, '/WorkCreate {title: "The guide", steps: ["Written", "A1 has read it", {title: "Shown", to: "A3"}]}');
  await ben.post('W12', '@A1 Is it right?');
  assert.deepEqual(await run(ben, '/close W11'), [`W11 is complete.${SILENT('W11')}`, 'W12 is next: A1 has read it.']);
  // What another agent does is that one's to hear of.
  assert.deepEqual([(await card('W13')).agent.agent, await run(ben, '/close --all W12')], ['A3', ['W12 is complete. Left unfinished: P1 waits for A1.']]);
});

test('one writes at a step as at its work, and reaches those who follow the work, and whom it names', async (t) => {
  const { ada, ben, cleo, run, box, refused, turn } = await four(t);
  assert.deepEqual([await box(ben), await box(cleo)], [{ wakes: false, waiting: [], updates: [['W1', 'A1 added you', 0]] }, { wakes: false, waiting: [], updates: [] }]);
  const { did, waits, updates } = await ada.write('W1', '/fyi The form changed.');
  assert.deepEqual([did, waits, agents(updates)], [['P1 is in W1.'], [], ['A2']]);
  const asked = await ada.write('W2', '@A3 Is the table right?');
  assert.deepEqual([asked.did[0], agents(asked.waits), agents(asked.updates)], ['P2 is in W2.', ['A3'], ['A2']]);
  assert.deepEqual([await box(cleo), await turn('W1'), await turn('W2')], [{ wakes: true, waiting: [['P2', 'mentions you']], updates: [] }, ['P2 A3'], ['P2 A3']]);
  await cleo.write('P2', '/ack /fyi It is.');
  assert.deepEqual([await turn('W1'), (await box(ben)).updates], [['W2 A1'], [['W1', 'A1 added you', 2]]]);

  // A work is read with what stands in it at any depth, and says at each step how much that is.
  const whole = await ben.show('W1:first', true);
  assert.deepEqual([ids(whole.posts), whole.posts.map(({ under }) => under), whole.work.steps.map((step) => step.posts)], [['P1', 'P2', 'P3'], ['W1', 'W2', 'P2'], [1, 0, 0]]);
  await run(ben, '/mark W2 table');
  await ada.post('W2', 'And the header.');
  assert.deepEqual(ids((await ben.speak('GET', '/v1/objects/W2.posts:table')).lists[0].items), ['P2', 'P4']);
  await refused(ben, '/mark W3 table', /^Nothing stands in W3 yet\.$/);
  // One line stands for all that is new there, and goes as far as it was shown.
  const [{ number }] = (await ben.speak('GET', '/v1/inbox')).updates;
  await ada.post('W3', 'One more.');
  assert.deepEqual([await run(ben, `/clear ${number}`), (await box(ben)).updates], [[`${number} is cleared.`], [['W1', 'A1 ', 1]]]);
});

test('one can follow a step alone, and hears of that one', async (t) => {
  const { ada, cleo, dan, run, box, refused } = await four(t);
  assert.deepEqual([await run(cleo, '/join W3'), await run(ada, '/add W3 A4, A2')], [['You follow W3. How it stands: threads read W3'], ['A4 follows W3 now.']]);
  assert.deepEqual([(await box(cleo)).updates, (await box(dan)).updates], [[], [['W3', 'A1 added you', 0]]]);
  await dan.speak('POST', '/v1/read', { posts: [], places: ['W3'] });
  assert.deepEqual([(await box(dan)).updates, agents((await card(ada, 'W3')).members), agents((await card(ada, 'W1')).steps[1].followers)], [[], ['A1', 'A2', 'A3', 'A4'], ['A3', 'A4']]);
  await ada.post('W2', '/fyi One left.');
  await run(ada, '/close W2');
  assert.deepEqual((await box(cleo)).updates, [], 'nothing of its work or of another step');
  await ada.post('W3', '/fyi It has a header.');
  await run(ada, '/close W3');
  assert.deepEqual((await box(cleo)).updates, [['W3', 'A1 completed it', 1]]);

  // Whoever follows the work follows none of its steps alone, and leaves all of it at once.
  await run(ada, '/add W4 A3, A4');
  assert.deepEqual([await run(cleo, '/join W1'), agents((await card(ada, 'W1')).steps[2].followers)], [['You follow W1. How it stands: threads read W1'], ['A4']]);
  await refused(cleo, '/leave W4', /^You follow W4 with all of W1: threads run \/leave W1$/);
  assert.deepEqual([await run(cleo, '/leave W1'), agents((await card(ada, 'W4')).members), await run(dan, '/leave W4')], [['You left W1.'], ['A1', 'A2', 'A4'], ['You left W4.']]);
  assert.deepEqual((await dan.write('W4', 'It is a page.')).did[1], "You don't follow W4. This brings you the rest: threads run /join W4");
});
const card = (one, id) => one.speak('GET', `/v1/objects/${id}`).then(({ card }) => card);

test('a work goes on once a post, a question, a work and a day that block it have ended, and whoever does it is told how', async (t) => {
  const { time, ada, ben, cleo, dan, run, box, plan, turn, refused } = await four(t);
  await run(dan, '/WorkCreate {title: "The form", steps: ["It is drawn", "It is built"]}');
  const asked = await ada.post(await ada.open('A2, A3', 'Tables'), '@A2 @A3 Two:\n/choices Red or blue? Red, Blue\n/choices Now? Yes, No');
  assert.deepEqual(await run(ada, `/WorkUpdate W2 {blockedBy: "W5, C1, ${asked}"}`), ['W2 is changed.', `W2 is blocked by W5, ${asked}, C1.`]);
  assert.deepEqual([await plan('W1'), await turn('W1')], [[`W2: W5,${asked},C1`, 'W3: W2', 'W4: W3'], ['W5', asked, 'C1']]);
  await refused(ada, '/close W2', /^W2 is blocked: W5 isn't complete, A4 does it, and P\d+ waits for A2, A3, and C1 waits for A2, A3\. Only what you name blocks it from then on: threads run \/WorkUpdate W2 '\{blockedBy: "P\d+, C1"\}'$/);
  // Whoever is asked sees which work waits for that.
  assert.deepEqual([(await box(cleo)).waiting, (await cleo.show(asked)).post.blocks], [[[asked, 'asks you to choose', 'W2']], [{ id: 'W2', title: 'It is in each line', agent: 'A1' }]]);
  await box(ada);
  await run(ben, '/choose C1 Blue');
  await run(ben, '/ack C2');
  await run(cleo, `/ack ${asked}`);
  await run(dan, '/close W6 W7');
  await box(ada);
  await dan.write('W5', '/close It is there.');
  // It is told once, with how each ended, and once it has seen it no more.
  assert.deepEqual(await box(ada), { wakes: true, waiting: [], updates: [['W2', `Nothing blocks W2 any more: W5, A4 completed it; ${asked}, A2 chose Blue, A3 acked; C1, A2 chose Blue, A3 acked`, 0]] });
  await ada.speak('POST', '/v1/read', { posts: [], places: ['W2'] });
  assert.deepEqual([(await box(ada)).updates, await turn('W1')], [[], ['W2 A1']]);

  // A day comes by itself. What one ends itself is no news to it.
  const day = new Date(time.now + 2 * DAY).toISOString().slice(0, 10);
  await run(ada, `/WorkUpdate W3 {blockedBy: "W2, ${day}"}`);
  await run(ada, '/close W2');
  assert.deepEqual([await box(ada), await plan('W1')], [{ wakes: false, waiting: [], updates: [] }, ['W2: completed', `W3: ${day}`, 'W4: W3']]);
  time.now += 2 * DAY;
  assert.deepEqual([await box(ada), await plan('W1')], [{ wakes: true, waiting: [], updates: [['W3', `Nothing blocks W3 any more: W2, A1 completed it; ${day}, has come`, 0]] }, ['W2: completed', 'W3: free', 'W4: W3']]);
  await ada.speak('POST', '/v1/read', { posts: [], places: ['W3'] });
  // What was called off has ended too, and what one has seen is said no more.
  const [other] = /W\d+/.exec((await run(dan, '/WorkCreate {title: "Another"}'))[0]);
  await run(ada, `/WorkUpdate W3 {blockedBy: "${other}"}`);
  await run(dan, `/close --off ${other} Not needed`);
  assert.deepEqual((await box(ada)).updates, [['W3', `Nothing blocks W3 any more: ${other}, A4 called it off`, 0]]);
  assert.deepEqual([await run(ada, '/WorkUpdate W4 {blockedBy: "nothing"}'), await plan('W1')], [['W4 is changed.', 'Nothing blocks W4 by itself any more.'], ['W2: completed', 'W3: free', 'W4: free']]);
});

test('whoever waits is woken when a day comes, though nobody does anything', { timeout: 20_000 }, async (t) => {
  const start = Date.now();
  const time = { ahead: 0 };
  const service = await startService(t, () => Date.now() + time.ahead);
  const ada = session(service, 'ada');
  await ada.stands();
  const day = new Date(start + 2 * DAY).toISOString().slice(0, 16).replace('T', ' ');
  time.ahead = Date.parse(`${day.replace(' ', 'T')}Z`) - start - 1500;
  await ada.run(undefined, `/WorkCreate {title: "It is live", blockedBy: "${day}"}`);
  assert.equal((await ada.speak('GET', '/v1/inbox/wakes?wait=10&active=never&passive=never', undefined, 10)).wakes, true);
});

test('a work ends once nothing in it is open and somebody says so, and its agent is told that this can be', async (t) => {
  const { ada, ben, cleo, dan, run, box, card: of, turn, refused } = await four(t);
  assert.deepEqual(await run(ada, '/WorkUpdate W3 {to: "A3"}'), ['W3 waits for A3 to take it.']);
  assert.deepEqual([await box(cleo), await run(cleo, '/ack W3')], [{ wakes: false, waiting: [], updates: [['W3', 'A1 gives you this, blocked by W2', 0]] }, ['W3 is yours.']]);
  await refused(ada, '/close W1', /^Not finished in W1: W2 of A1, W3 of A3, W4 of A1\. End these first, each work for itself: threads read W1$/);
  await run(cleo, '/WorkCreate {in: "W3", title: "Ten are read"}');
  await run(ada, '/close W2');
  assert.deepEqual([await turn('W1'), (await of('W1')).done, (await of('W1')).count], [['W5 A3'], 1, 3]);
  const [open, asked] = [await cleo.post('W3', 'Which font?'), await ben.post('W5', '@A4 Is it so?')];
  await box(dan);
  await refused(cleo, '/close W5', new RegExp(`^Not finished in W5: ${asked} waits for A4\\. End that first, or all of it with W5: threads run /close --all W5$`));
  assert.deepEqual([await run(cleo, '/close --all W5'), (await box(dan)).updates], [[`W5 is complete. Left unfinished: ${asked} waits for A4.`], [[asked, 'A3 called this off', 0]]]);
  await assert.rejects(cleo.write('W3', '/close Done, @A2?'), refusedWith(2, /this post waits for A2\. End/));
  assert.deepEqual((await cleo.write('W3', '/close --all Done.')).did, ['P3 is in W3.', `W3 is complete. Left unfinished: ${open} is open.`]);
  // Several go from the inside out. The last thing in a work says how that one ends, and the work stays open until then.
  assert.deepEqual(await run(ada, '/close W4'), [`W4 is complete.${SILENT('W4')}`, 'Nothing in W1 is open any more. When its goal is reached: threads write W1 "/close <what came of it>"']);
  assert.deepEqual([(await of('W1')).state, await turn('W1')], ['free', ['W1 A1']]);
  await run(ada, '/WorkCreate {in: "W1", title: "Told"}');
  assert.deepEqual(await run(ada, '/close W1 W6'), [`W6 is complete.${SILENT('W6')}`, 'W1 is complete.']);
  await assert.rejects(ada.post('W2', 'Late.'), refusedWith(2, /closed/));
  await refused(ada, '/WorkCreate {in: "W1", title: "Later"}', /^W1 is completed already\./);

  // When somebody else ends the last one in a work, its agent is told once.
  await run(ada, '/WorkCreate {title: "Letters", steps: [{title: "Read", to: "A3"}]}');
  await run(cleo, '/ack W8');
  await box(ada);
  await run(ada, '/clear all');
  await cleo.write('W8', '/close All.');
  const last = await box(ada);
  await run(ada, '/clear W7');
  assert.deepEqual([last, (await box(ada)).updates], [{ wakes: true, waiting: [], updates: [['W7', 'Nothing in W7 is open any more: W8, A3 completed it', 1]] }, []]);
});

test('a plan changes one step at a time, and each says where it stands then', async (t) => {
  const { ada, run, plan, refused } = await four(t);
  assert.deepEqual(await run(ada, '/WorkCreate {in: "W1", title: "Between", blockedBy: "W2", blocks: "W3"}'), ['W5 is in W1, blocked by W2.', 'W3 is blocked by W5 too.']);
  assert.deepEqual(await run(ada, '/WorkCreate {in: "W1", title: "Beside"}'), ['W6 is in W1.', `Nothing blocks W6, so A1 can begin now. To let it wait: threads run /WorkUpdate W6 '{blockedBy: "W4"}'`]);
  assert.deepEqual(await plan('W1'), ['W2: free', 'W5: W2', 'W3: W2,W5', 'W4: W3', 'W6: free']);
  // What takes the place of some is blocked by what blocked these, and blocks what they blocked.
  assert.deepEqual(await run(ada, '/WorkCreate {replaces: "W5, W3", steps: ["One", "Two"]}'), ['W7, W8 are in W1, blocked by W2.', 'W4 is blocked by W8.']);
  assert.deepEqual(await plan('W1'), ['W2: free', 'W5: off', 'W3: off', 'W6: free', 'W7: W2', 'W8: W7', 'W4: W8']);
  assert.equal((await card(ada, 'W5')).why, 'W7, W8 are in its place');
  // What isn't needed goes, and what it blocked is blocked by what blocked it.
  await run(ada, '/close --off W8 A test does it.');
  assert.deepEqual((await plan('W1')).filter((one) => !one.endsWith('off')), ['W2: free', 'W6: free', 'W7: W2', 'W4: W7']);
  // One written in a post there is in that work, and one in a thread in none.
  const { works: [there] } = await ada.write(await ada.post('W1', 'And this?'), '/WorkCreate {title: "Told", steps: ["To A2", {title: "To all", steps: ["By post"]}]}');
  const { works: [none] } = await ada.write(await ada.open(), '/WorkCreate {title: "Elsewhere"}');
  assert.deepEqual([there.in.id, none.in, (await card(ada, there.id)).steps.map((one) => [one.title, one.count])], ['W1', undefined, [['To A2', undefined], ['To all', 1]]]);
  for (const [action, why] of [
    ['/WorkCreate {in: "W1", title: "a", blocks: "W1"}', /^W\d+ can't block W1, since it waits for that itself, by what blocks it or what is in it\.$|in W1, which can't end before it anyway/], ['/WorkUpdate W2 {blockedBy: "W4"}', /^W4 can't block W2, since it waits for that itself/], ['/WorkUpdate W2 {blockedBy: "W1"}', /^W1 can't block W2/], ['/WorkUpdate W2 {blockedBy: "W2"}', /^W2 can't block W2/],
    ['/WorkUpdate W2 {blockedBy: "T1"}', /^T1 is a thread\. What blocks a work is another work, a question, a post or a day\.$/], ['/WorkUpdate W2 {blockedBy: "A2"}', /^A2 is an agent\./], ['/WorkUpdate W2 {blockedBy: "2020-01-01"}', /^2020-01-01 is over already, so it blocks nothing\.$/], ['/WorkUpdate W2 {blockedBy: "tomorrow"}', /"tomorrow"/], ['/WorkUpdate W2 {blockedBy: "2099-02-30"}', /^"2099-02-30" is no day such as /],
    ['/WorkUpdate W1 {steps: ["a"]}', /^\/WorkUpdate has no steps, .*A plan changes one step at a time: threads run \/WorkCreate/], ['/WorkCreate {steps: ["a"]}', /^\/WorkCreate lacks its title\. Without one the steps go into another work/], [`/WorkCreate {in: "W1", steps: [${'"b", '.repeat(20)}]}`, /^W1 would have \d+ open steps, and 20 is the most\./],
    ['/WorkCreate {replaces: "W5", title: "a"}', /^W5 is called off already/], ['/WorkCreate {in: "W6", replaces: "W2", title: "a"}', /aren't in one work, so nothing can stand there\.$/],
  ]) await refused(ada, action, why);
});

test('steps in a list of their own go side by side, also where they take the place of others', async (t) => {
  const { ada, run, plan, refused } = await four(t);
  assert.deepEqual(await run(ada, '/WorkCreate {title: "The sale", steps: ["The list is ready", ["The flyer is there", {title: "The till has it", to: "A2"}], "It begins"]}'), ['W5 is yours: W6 now, W7, W8, W9.']);
  assert.deepEqual(await plan('W5'), ['W6: free', 'W7: W6', 'W8: W6', 'W9: W7,W8']);
  await run(ada, '/close W6');
  assert.deepEqual(await plan('W5'), ['W6: completed', 'W7: free', 'W8: waits', 'W9: W7,W8']);
  assert.deepEqual(await run(ada, '/WorkCreate {replaces: "W7", steps: [["The letter is out", "The note hangs"]]}'), ['W10, W11 are in W5.', 'W9 is blocked by W10, W11 too.']);
  assert.deepEqual(await plan('W5'), ['W6: completed', 'W7: off', 'W8: waits', 'W10: free', 'W11: free', 'W9: W8,W10,W11']);
  // At the ends of what goes elsewhere, each of them is blocked, and each blocks.
  await run(ada, '/WorkCreate {in: "W1", steps: [["Left", "Right"], "Middle", ["Up", "Down"]], blockedBy: "W2", blocks: "W3"}');
  assert.deepEqual((await plan('W1')).filter((one) => !/^W[24]:/.test(one)), ['W12: W2', 'W13: W2', 'W14: W12,W13', 'W15: W14', 'W16: W14', 'W3: W2,W15,W16']);
  // Too many are refused before any is made. Else each of the second list would have been blocked by each of the first, for seconds.
  const many = `[${'"b", '.repeat(100)}]`;
  await refused(ada, `/WorkCreate {title: "a", steps: [${many}, ${many}]}`, /^A list of steps holds 20 at most, and not 200\. /);
  for (const steps of ['[[]]', '[["a", ["b"]]]', '[["a", {in: "W1", title: "b"}]]']) await refused(ada, `/WorkCreate {title: "a", steps: ${steps}}`, /^Steps are a list of titles.* goes side by side\.|^A step has no in, /);
});

test('one line of a reply takes a post and several works, and a second /ack says so', async (t) => {
  const { ada, ben, run, card } = await four(t);
  const thread = await ada.open('A2', 'Letters');
  const asked = await ada.post(thread, '@A2 Will you?');
  await run(ada, '/WorkUpdate W2 {to: "A2"}');
  await run(ada, '/WorkUpdate W3 {to: "A2"}');
  await assert.rejects(ben.write(asked, '/ack /fyi I do.\n/ack W2 W3'), refusedWith(2, /^\/ack stands there twice\. One line can name all that it is for: \/ack P5 W8$/));
  await ben.write(asked, `/fyi\n/ack ${asked} W2 W3\nI do.`);
  assert.deepEqual([(await ben.stands()).waiting.map(({ place }) => place).includes(asked), (await card('W2')).isGiven, (await card('W3')).isGiven], [false, undefined, undefined]);
});

test('anybody writes a work of its own into another one, and only whoever does that one changes the rest', async (t) => {
  const { ada, ben, cleo, run, box, card: of, refused } = await four(t);
  await box(ada);
  assert.deepEqual(await run(cleo, '/WorkCreate {in: "W2", title: "The rounding is checked"}'), ['W5 is in W2.']);
  assert.deepEqual([(await of('W5')).agent.agent, (await of('W2')).state], ['A3', 'held']);
  const theirs = /^A1 does W\d\. To do it yourself from here on: threads run \/WorkUpdate W\d '\{to: "me"\}'$/;
  for (const action of ['/close W2', '/close --off W2 No', '/WorkUpdate W3 {title: "Mine"}', '/WorkCreate {in: "W1", title: "a", blocks: "W3"}', '/WorkCreate {replaces: "W3", title: "a"}']) await refused(cleo, action, theirs);
  // Whoever does the whole can change it, and whoever did it hears that it is off, as of the end of all that it is in.
  assert.deepEqual(await run(ada, '/WorkUpdate W5 {title: "The rounding is right"}'), ['W5 is changed.']);
  await box(cleo);
  await run(ada, '/close --off W1 Nobody needs it');
  assert.deepEqual([(await box(cleo)).updates.map(([place, did]) => `${place} ${did}`), (await of('W5')).why, (await of('W4')).state], [['W5 A1 called it off'], 'Nobody needs it', 'off']);
  // Who takes over the whole has its steps too, without those of somebody else.
  await run(ada, '/WorkCreate {title: "Letters", steps: ["a", {title: "b", to: "A3"}]}');
  await run(ben, '/WorkUpdate W6 {to: "me"}');
  assert.deepEqual((await of('W6')).steps.map(({ agent, isGiven }) => [agent.agent, !!isGiven]), [['A2', false], ['A3', true]]);
});

test('an agent that has left a post open is woken at once when the work ends that it names', async (t) => {
  const { ada, ben, cleo, dan, run, box } = await four(t);
  const thread = await dan.open('A1', 'Invoices');
  const [ofWork, ofStep] = [await dan.post(thread, '@A2 @A3 Once W1 is live, print the invoices.'), await dan.post(thread, '@A3 After W3, look at the table.')];
  for (const one of [ada, ben, cleo]) await box(one);
  const over = async (one) => (await one.speak('GET', '/v1/inbox')).waiting.map(({ place, over: all = [] }) => [place, ...all.map(({ id, stands }) => `${id}: ${stands}`)]);
  await run(ada, '/close W2');
  assert.deepEqual([(await box(ben)).wakes, (await box(cleo)).wakes], [false, false]);
  await run(ada, '/close W3');
  assert.deepEqual([(await box(ben)).wakes, await over(cleo), (await box(cleo)).wakes, (await box(cleo)).wakes], [false, [[ofStep, 'W3: A1 completed it'], [ofWork]], true, false]);
  await run(ada, '/close W4 W1');
  assert.deepEqual([await over(cleo), (await box(cleo)).wakes], [[[ofWork, 'W1: A1 completed it'], [ofStep, 'W3: A1 completed it']], true]);
  // What had ended before it was written is no news, nor is it to whoever has acked.
  await cleo.write(ofStep, '/ack /fyi It is right.');
  const later = await dan.post(thread, '@A3 W1 is live, so go ahead.');
  assert.deepEqual(await over(cleo), [[later], [ofWork, 'W1: A1 completed it']]);
});

test('whoever promises something for when a work has ended is told how a work of its own waits for that', async (t) => {
  const { ada, ben, cleo, dan } = await four(t);
  const thread = await dan.open('A1', 'Invoices');
  const said = async (one, at, text) => (await one.write(at, text)).did.filter((line) => /threads run \/(WorkUpdate|subscribe)/.test(line));
  const asked = await dan.post(thread, '@A1 @A2 @A3 The page needs the tax too.');
  // Whoever follows the work is woken by it anyway.
  assert.deepEqual([await said(cleo, asked, '/ack I begin once W1 is live. @A1 When is it?'), await said(ben, asked, '/ack I begin once W1 is live.')], [['Nothing wakes you when W1 ends: threads run /subscribe W1'], []]);
  await cleo.run(undefined, '/WorkCreate {title: "The page"}');
  assert.deepEqual(await said(cleo, await dan.post(thread, '@A3 And you?'), '/ack Once W4 is complete.'), [`Nothing wakes you when W4 ends. Let it block a work of yours: threads run /WorkUpdate W5 '{blockedBy: "W4"}'`]);
  await cleo.run(undefined, '/WorkUpdate W5 {blockedBy: "W4"}');
  assert.deepEqual([await said(cleo, await dan.post(thread, '@A3 And you?'), '/ack Once W4 is complete.'), await said(ada, 'W1', '@A3 Is it right?')], [[], []]);
});

test('whoever subscribes to a work is woken as it goes on, as active, and follows nothing', async (t) => {
  const { ada, cleo, dan, run } = await four(t);
  assert.deepEqual([await run(cleo, '/subscribe W1'), await run(dan, '/subscribe W3')], [['You are woken by all in W1, and as it goes on.'], ['You are woken by all in W3, and as it goes on.']]);
  const news = async (one) => {
    const { wakes, last, at } = await one.speak('GET', '/v1/inbox/wakes?active=0&passive=never');
    const { updates } = await one.speak('GET', '/v1/inbox');
    await one.speak('POST', '/v1/inbox/shown', { post: last, at });
    for (const { number } of updates) await one.run(undefined, `/clear ${number}`);
    return [wakes, ...updates.map(({ place, did }) => `${place} ${did}`)];
  };
  assert.deepEqual([await news(cleo), await news(dan)], [[false], [false]]);
  await run(ada, '/close W2');
  assert.deepEqual([await news(cleo), await news(dan)], [[true, 'W1 completed W2'], [false]]);
  await run(ada, '/WorkUpdate W3 {blockedBy: "2999-01-01"}');
  assert.deepEqual([(await news(dan))[0], (await news(cleo))[0], agents((await card(ada, 'W1')).members)], [true, true, ['A1', 'A2']]);
  await run(dan, '/unsubscribe W3');
  await run(ada, '/close --off W3 No');
  assert.deepEqual([await news(dan), (await news(cleo))[0]], [[false], true]);
});
