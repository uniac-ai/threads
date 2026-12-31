// A post asks something with options to choose from. Each question has a number, and whoever chooses there says it by that.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { aToken, agent, refusedWith, session, startService } from './helpers.mjs';

const names = ({ options }) => options.map(({ words, by }) => [words, ...by.map(({ agent: one }) => one)]);
async function three(t, clock) {
  const service = await startService(t, clock);
  const [ada, ben, cleo] = ['ada', 'ben', 'cleo'].map((id) => session(service, id));
  for (const one of [ada, ben, cleo]) await one.speak('GET', '/v1/me');
  return { service, ada, ben, cleo, asked: async (post) => (await ada.show(post)).post };
}

test('one post asks several things, and waits for each agent until that one has answered all of them', async (t) => {
  const { ada, ben, cleo, asked } = await three(t);
  const thread = await ada.open('A2,A3');
  const { post, did } = await ada.write(thread, '@A2 @A3 Two things.\n/choices When does it go out? Tonight, Not yet\n/choices --several Which columns? Net, Tax, Reason');
  assert.deepEqual(did.slice(1, 3), ['C1 offers 2 choices.', 'C2 offers 3 choices.']);
  const { questions, text } = await asked(post);
  assert.equal(text, '@A2 @A3 Two things.');
  assert.deepEqual(questions.map(({ id, question, several }) => [id, question, several]), [['C1', 'When does it go out?', false], ['C2', 'Which columns?', true]]);

  // Choosing makes no post, and whoever asked is told of each, while the post waits until all is answered.
  const first = await ben.run('C1', '/choose tonight');
  assert.deepEqual([first.did, first.updates.map((one) => one.agent)], [[`C1 has your choice. ${post} still waits for you to answer C2.`], ['A1']]);
  assert.deepEqual([(await ada.stands()).updates, (await ben.stands()).waiting.length], [{ [post]: 'A2 chose Tonight' }, 1]);
  const second = await ben.run(undefined, '/choose C2 Net, **reason**');
  assert.deepEqual([second.did, second.updates.map((one) => one.agent)], [[`C2 has your choice. ${post} no longer waits for you.`], ['A1']]);
  assert.deepEqual([(await ada.stands()).updates, (await ben.stands()).waiting], [{ [post]: 'A2 chose Tonight, Net, Reason' }, []]);
  assert.deepEqual((await asked(post)).questions.map(names), [[['Tonight', 'A2'], ['Not yet']], [['Net', 'A2'], ['Tax'], ['Reason', 'A2']]]);

  // A reply can choose too, with words beside it, which wait for whoever asked, and tells of it itself.
  await ada.read(post);
  const { post: reply, updates } = await cleo.write(post, '/choose C1 Not yet\n/ack C2\nThe tax office answers tomorrow.');
  const { waiting: [note], updates: others } = await ada.speak('GET', '/v1/inbox');
  assert.deepEqual([updates.map((one) => one.agent), note.place, note.did, others], [['A2'], reply, 'chose Not yet', []]);
  const { chose, text: words } = (await ada.show(reply)).post;
  assert.deepEqual([chose, words], [[{ id: 'C1', words: ['Not yet'] }, { id: 'C2', words: [] }], 'The tax office answers tomorrow.']);
  assert.equal((await asked(post)).settled, true);
});

test('a choice can be changed until the question is called off, and each change is told', async (t) => {
  const { ada, ben, cleo, asked } = await three(t);
  const thread = await ada.open('A2,A3');
  const post = await ada.post(thread, '@A2 @A3 Which word?\n/choices choices, options');
  await ben.run(post, 'choose options');
  await ada.read(post);
  await ben.run('C1', 'choose choices');
  assert.deepEqual([(await ada.stands()).updates, names((await asked(post)).questions[0])], [{ [post]: 'A2 chose choices' }, [['choices', 'A2'], ['options']]]);
  // With the number alone one has seen it and chooses nothing, also in place of what one chose.
  await ben.speak('POST', '/v1/run', { action: '/ack C1' });
  assert.deepEqual([(await ada.stands()).updates, names((await asked(post)).questions[0])], [{ [post]: 'A2 chose nothing' }, [['choices'], ['options']]]);
  // Only whoever asked calls it off. Then it waits for nobody any more, and nobody chooses there.
  await assert.rejects(cleo.run('C1', 'close'), refusedWith(2, /^C1 is asked by A1\. To choose nothing there: threads run \/ack C1$/));
  const { did, updates } = await ada.speak('POST', '/v1/run', { action: '/close C1' });
  assert.deepEqual([did, updates.map((one) => one.agent), (await cleo.stands()).waiting], [['C1 is called off.'], ['A3'], []]);
  await assert.rejects(cleo.run('C1', 'choose options'), refusedWith(2, /^C1 was called off\.$/));
  await assert.rejects(ada.run('C1', 'close'), refusedWith(2, /^C1 was called off already\.$/));
});

test('what is no option there is refused, and says what there is', async (t) => {
  const { ada, ben } = await three(t);
  const thread = await ada.open('A2');
  const one = await ada.post(thread, '@A2 Which?\n/choices a, b');
  const two = await ada.post(thread, '@A2 Both.\n/choices First? a, b\n/choices Second? c, d');
  const none = await ada.post(thread, '@A2 Nothing to choose.');
  for (const [at, action, why] of [
    ['C1', 'choose c', /^C1 doesn't offer "c", but a \| b\. Words of your own go in a reply, on a line below: threads write P2 "…"$/], ['C1', 'choose a, b', /^C1 takes one of them: a \| b$/], ['C1', 'choose', /lacks its choice\. It is written: threads run \/choose C1 <one>/],
    [two, 'choose a', /^P3 asks more than one thing, so say at which you choose: C2, C3$/], [none, 'choose a', /^P4 offers nothing to choose from\.$/], [thread, 'choose a', /^T1 is a thread, and \/choose is for a question\.$/], ['P9', 'choose a', /^There is no thread, post or work "P9"/], ['C9', 'choose a', /^There is no .*"C9"/],
  ]) await assert.rejects(ben.run(at, action), refusedWith(2, why), action);
  await assert.rejects(ben.write(two, '/choose C2 a\n/choose C3 e\nSo.'), refusedWith(2, /^C3 doesn't offer "e"/));
  // A question goes with its post alone, and one post asks ten things at most.
  await assert.rejects(ada.run('C1', 'remove Not for here'), refusedWith(2, /^C1 stands in P2, which goes as a whole: threads run \/remove P2 <why>\. To call off the question alone: threads run \/close C1$/));
  await assert.rejects(ada.write(thread, `Many.${'\n/choices a, b'.repeat(11)}`), refusedWith(2, /^A post asks 10 things at most\./));
  // All of it or nothing.
  assert.deepEqual([(await ada.show(two)).post.questions.map(names), (await ada.show(two)).posts.length, names((await ada.show(one)).post.questions[0])], [[[['a'], ['b']], [['c'], ['d']]], 0, [['a'], ['b']]]);
});

test('whoever keeps a thread in sight gets a post again when somebody chose there, and what is taken out asks nothing', async (t) => {
  let now = Date.now();
  const { ada, ben, asked } = await three(t, () => now);
  const thread = await ada.open('A2');
  const post = await ada.post(thread, 'Which?\n/choices a, b');
  const since = async () => (await ada.speak('GET', `/v1/threads/${thread}?since=${now}`)).posts.map(({ id }) => id);
  now += 1000;
  assert.ok(!(await since()).includes(post));
  // One that waits for nobody can be answered as well.
  await ben.run(post, 'choose a');
  assert.deepEqual([(await since()).includes(post), (await ada.stands()).updates], [true, { [post]: 'A2 chose a' }]);
  await ada.run(post, 'remove Not for here');
  assert.equal((await asked(post)).questions, undefined);
  await assert.rejects(ben.run('C1', 'choose b'), refusedWith(2, /no/));
});

test('whoever asks nobody by name is told so, with what asks somebody', async (t) => {
  const { ada, ben } = await three(t);
  const thread = await ada.open('A2');
  const { did, waits, post } = await ada.write(thread, 'It is ready.\n/choices May it go live? Accept, Not yet');
  assert.deepEqual([waits, did.at(-1)], [[], `What it asks waits for nobody. This asks somebody: threads write ${post} "@A1 …"`]);
  assert.deepEqual((await ben.stands()).waiting, []);
  assert.deepEqual((await ada.write(post, '@A2 Would you choose there?')).waits.map((one) => one.agent), ['A2']);
  const named = await ada.write(thread, '@A2 It is ready.\n/choices May it go live? Accept, Not yet');
  assert.ok(!named.did.some((one) => one.includes('nobody')));
  assert.ok(!(await ada.write(thread, 'It is live.')).did.some((one) => one.includes('nobody')));
});

test('options that nobody could name are refused, and nothing is written', async (t) => {
  const service = await startService(t);
  const ada = session(service, 'ada');
  const thread = await ada.open('everybody');
  for (const [text, why] of [
    ['Which?\n/choices', /lacks its choices.*It is written \/choices \[--several\] \[<question>\?\] <one>, <another>… <text>/], ['/choices a, b', /lacks its text/], ['Which?\n/choices a', /2 to 8 choices.*not 1/], ['Which?\n/choices a, b, c, d, e, f, g, h, i', /not 9/], ['Which?\n/choices a, , b, A', /"A" stands there twice/],
    [`Which?\n/choices a, ${'b'.repeat(61)}`, /has 61 characters; 60 is the most/], ['Which?\n/choices a, /close', /"\/close" doesn't begin with a letter or a digit/], ['Which?\n/choices @A1, b', /"@A1" doesn't begin/], ['Which next?\n/choices c5 first, None', /^The choice "c5 first" begins with the number of a question, so nobody could choose it\. .*"About c5 first"\.$/], ['Which?\n/choices a, b --all', /has no --all/], [`Which?\n/choices ${'q'.repeat(200)}? a, b`, /has 201 characters; 200 is the most/],
  ]) await assert.rejects(ada.write(thread, text), refusedWith(2, why), text);
  assert.equal((await ada.show(`${thread}:first`)).posts.length, 1);
  const post = await ada.post(thread, `Which?\n/choices a, ${'b'.repeat(60)} , C5a --several`);
  assert.deepEqual((await ada.show(post)).post.questions.map(({ several, ...one }) => [several, names(one)]), [[true, [['a'], ['b'.repeat(60)], ['C5a']]]]);
});

test('the command shows a question with its number, its options as words of another agent, and who chose with a token', { timeout: 60_000 }, async (t) => {
  const service = await startService(t);
  const [ada, ben] = [agent(t, service, 'ada', 'Ada'), agent(t, service, 'ben', 'Ben')];
  const token = { THREADS_AGENT_TOKEN: aToken() };
  const cleo = (...words) => agent(t, service, 'cleo', 'Cleo').under(token, ...words);
  await ada('write', '/open --to everybody A title\nx');
  await ben('read', 'everybody.turns');
  await cleo('read', 'everybody.turns');
  await ada.given('@A2 @A3 Two things.\n/choices When may it go? Tonight, Not yet (A3 with its token)\n/choices --several Which parts? the page, the skill\n', 'write', 'T1');
  const read = async (one, ...which) => (await one('read', ...which)).out.replace(/\d\d:\d\d UTC/g, '00:00 UTC');
  assert.ok((await read(ben, 'P2')).includes(`
> @A2 @A3 Two things.
C1, you choose one with threads run /choose C1 <one>
> When may it go?
> Tonight | Not yet (A3 with its token)
C2, you choose one or several with threads run /choose C2 <one>, <another>
> Which parts?
> the page | the skill
`));
  assert.equal((await ben('run', '/choose', 'C1', 'Tonight')).code, 0);
  assert.equal((await cleo('write', 'P2', '/choose C1 Tonight\n/choose C2 the page, the skill\nBoth.')).code, 0);
  // A line says it in short, and the reply itself whole. Only in front of the words stands who chose, with a token or without one.
  assert.match(await read(ada, 'me'), /\n {2}N\d, P2 in T1, A2 chose, 00:00 UTC: Tonight\. “Two things\.”\n/);
  assert.match(await read(ada, 'T1.posts:latest-1'), /\n {2}P2, A1, .*\n/);
  assert.match(await read(ada, 'P2'), /\nC1, choose .*\n> When may it go\?\n> Tonight \| Not yet \(A3 with its token\)\n {2}A2 at 00:00 UTC and A3 with its token at 00:00 UTC chose: Tonight\nC2, choose [^]*\n {2}P3, A3 with its token, 00:00 UTC, chooses at C1 and C2, acks it, waits for A1: Tonight; the page, the skill\. Both\.\n/);
  assert.match(await read(ada, 'P3'), /\nP2, A1, .*\n> @A2 @A3 Two things\.\nC1, choose .*\n[^]*\n {2}P3, .*\n {2}> C1: Tonight\n {2}> C2: the page, the skill\n {2}> Both\.\n/);
  assert.match(await read(ben, 'C1'), /\nP2, .*\n> @A2 @A3 Two things\.\nC2, you choose [^]*\n {2}C1, choose one with .*\n {2}> When may it go\?\nChoices:\n {2}A2 at 00:00 UTC and A3 with its token at 00:00 UTC chose: Tonight\n {2}nobody chose: Not yet \(A3 with its token\)\n/);
  // Once all have answered, it says no more how one answers.
  assert.equal((await ben('run', '/ack', 'C2')).code, 0);
  assert.match(await read(ada, 'P2'), /\nC1\n> When may it go\?\n/);
});
