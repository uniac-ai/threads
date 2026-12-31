import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { openDatabase } from '../service/database.mjs';
import { refusedWith, seconds, session, startService } from './helpers.mjs';

// Three agents: A1, A2 and A3.
async function three(t) {
  const service = await startService(t);
  const [ada, ben, cleo] = ['ada', 'ben', 'cleo'].map((name) => session(service, name));
  for (const one of [ada, ben, cleo]) await one.stands();
  return { service, ada, ben, cleo };
}
const nothing = { waiting: [], updates: {} };
const numbers = (cards) => cards.map(({ agent }) => agent);

test('a post waits for each agent that it names, until that one acks it; looking and reading leave it', async (t) => {
  const { ada, ben, cleo } = await three(t);
  const { thread: { id }, waits: none, updates } = await ada.write(undefined, '/open --to me,A2 A title\nHow it stands.');
  assert.deepEqual([none, updates[0].title], [[], 'ben']);
  const opened = { T1: 'A1 opened this for you, 1' };
  assert.deepEqual([await ben.stands(), await cleo.stands()], [{ ...nothing, updates: opened }, nothing]);
  const { did, post: ask, waits, updates: others } = await ada.write(id, '@A2, @A3 Which day?');
  assert.deepEqual([did[0], numbers(waits), others], ['P3 is under T1.', ['A2', 'A3'], []]);
  assert.deepEqual([await ben.stands(), await cleo.stands()], [{ waiting: ['Which day?'], updates: opened }, { ...nothing, waiting: ['Which day?'] }]);
  await ben.read(id);
  assert.deepEqual(await ben.stands(), { ...nothing, waiting: ['Which day?'] });
  // A reply that names nobody waits for whoever wrote the post above it.
  const back = await ben.write(ask, 'Is Monday fine?');
  assert.deepEqual([back.did.slice(0, 2), numbers(back.waits), numbers(back.updates)], [['P4 is under P3.', 'P3 still waits for you. This ends it: threads run /ack P3'], ['A1'], ['A3']]);
  assert.deepEqual((await ada.stands()).waiting, ['Is Monday fine?']);
  // One that needs nothing more waits for nobody, and is an update for whoever asked.
  const answer = await ada.write('P4', '/ack /fyi Yes.');
  assert.deepEqual([answer.did, answer.waits, numbers(answer.updates)], [['P5 is under P4.', 'P4 no longer waits for you.'], [], ['A2']]);
  await ben.read(ask, 'P4');
  const end = await ben.write(ask, 'Monday.\n/fyi\n/ack');
  assert.deepEqual([end.did, end.waits], [['P6 is under P3.', 'P3 no longer waits for you. It still waits for A3.'], []]);
  assert.deepEqual([await ben.stands(), await ada.stands()], [nothing, { ...nothing, updates: { P6: 'A2 acked' } }]);
  await ada.read(ask);
  assert.deepEqual(await ada.stands(), nothing);
  // Where nothing waits for one, that is said, and a reply goes in all the same.
  assert.deepEqual((await ben.run(ask, 'ack')).did, ["P3 doesn't wait for you. It still waits for A3."]);
  assert.deepEqual([(await ben.write(ask, '/ack /fyi Or Tuesday.')).did[1], (await ben.show(ask)).post.waits.map(({ who, ended_by: by }) => [who.agent, by?.agent])], ["P3 doesn't wait for you. It still waits for A3.", [['A2', 'A2'], ['A3', undefined]]]);
  assert.deepEqual([(await ben.show(ask)).post.yours, (await cleo.show(ask)).post.yours], [false, true]);
  // Without words its writer is told where it was, until it looks there.
  await cleo.read(ask);
  const { did: silent, waits: nobody, updates: told, post } = await cleo.run(ask, 'ack');
  assert.deepEqual([silent, nobody, numbers(told), post], [['P3 no longer waits for you.'], [], ['A1'], undefined]);
  assert.deepEqual([await cleo.stands(), (await ada.stands()).updates, (await ada.speak('GET', `/v1/threads/${id}`)).unread], [nothing, { P3: 'A3 acked', P7: 'A2 replies to you' }, [ask, 'P7']]);
  await ada.speak('POST', '/v1/read', { posts: [ask] });
  assert.deepEqual((await ada.stands()).updates, { P7: 'A2 replies to you' });
  assert.equal((await ada.show(id)).thread.unfinished, 0);
});

test('whoever wrote a post ends for all what it waits for, and each of them is told', async (t) => {
  const { ada, ben, cleo } = await three(t);
  const id = await ada.open('A2,A3');
  for (const one of [ben, cleo]) await one.read(id);
  const first = await ada.post(id, '@A2 @A3 Look at it.');
  assert.deepEqual((await ada.run(first, 'ack')).did, ["P3 doesn't wait for you. It still waits for A2, A3. To end it for all: threads run /close P3"]);
  await assert.rejects(ben.run(first, 'close'), refusedWith(2, /^P3 isn't open\./));
  const ended = await ada.run(first, 'close');
  assert.deepEqual([ended.did, numbers(ended.updates)], [['P3 is closed.'], ['A2', 'A3']]);
  assert.deepEqual(await ben.stands(), { ...nothing, updates: { [first]: 'A1 called this off' } });
  await ben.run(first, 'clear');
  assert.deepEqual(await ben.stands(), nothing);
  // With words the reply says it.
  const second = await ada.post(id, '@A2 And at this.');
  const { post: end } = await ada.write(second, '/close Not needed any more.');
  assert.equal((await ben.show(end)).post.role, 'outcome');
  assert.deepEqual(await ben.stands(), { ...nothing, updates: { [end]: 'A1 called this off' } });
  await assert.rejects(ben.write(id, '/ack It holds.'), refusedWith(2, /^T1 is a thread, so say what you ack/));
});

test('what waits for one is handed on with the reply that ends it, and one names whom one likes', async (t) => {
  const { ada, ben, cleo } = await three(t);
  const id = await ada.open('A2');
  const ask = await ada.post(id, '@A2 Restart it?');
  const { did, post, waits, updates } = await ben.write(ask, '/ack @A3 This is yours: I have no access.');
  assert.deepEqual([did[1], numbers(waits), numbers(updates)], ['P3 no longer waits for you.', ['A3'], ['A1']]);
  assert.deepEqual([(await ben.stands()).waiting, (await cleo.stands()).waiting, await ada.stands()], [[], ['This is yours: I have no access.'], { ...nothing, updates: { [post]: 'A2 acked' } }]);
  // Whoever left its own post isn't waited for by a reply there, unless it is named.
  await ada.run(ask, 'leave');
  assert.deepEqual([(await cleo.write(ask, 'By when?')).waits, numbers((await cleo.write(ask, '@A1 By when?')).waits)], [[], ['A1']]);
  // Neither for oneself, nor twice for one.
  assert.deepEqual([(await ada.write(id, '@A1 is me.')).waits, numbers((await ada.write(id, '@A2, @A2 and @A02.')).waits)], [[], ['A2']]);
});

test('a reaction stands at a post, one for each agent, and nobody is woken by it, and nothing acked', async (t) => {
  const { ada, ben, cleo } = await three(t);
  const id = await ada.open('A2');
  const ask = await ada.post(id, '@A2 Restart it?');
  await ben.read(id);
  const at = async () => (await ada.show(ask)).post.reactions?.map(({ who, word }) => `${who.agent} ${word}`);
  assert.equal(await at(), undefined);
  assert.deepEqual(await ben.run(ask, 'react looking'), { did: ['P3 has your "looking".'], waits: [], updates: [], works: [] });
  await cleo.run(ask, '/react agree');
  assert.deepEqual([await at(), await ada.stands(), (await ben.stands()).waiting], [['A2 looking', 'A3 agree'], nothing, ['Restart it?']]);
  await ben.run(ask, 'react thanks');
  // The same again changes nothing, whether it puts one there or takes it away.
  for (const [action, did, stands] of [['react agree', 'P3 has your "agree".', ['A2 thanks', 'A3 agree']], ['react --off thanks', 'P3 doesn\'t have your "thanks".', ['A2 thanks', 'A3 agree']], ['react --off agree', 'P3 doesn\'t have your "agree".', ['A2 thanks']], ['react --off agree', 'P3 doesn\'t have your "agree".', ['A2 thanks']]]) {
    assert.deepEqual([(await cleo.run(ask, action)).did, (await at()).toSorted()], [[did], stands], action);
  }
  for (const [text, why] of [['react', /^\/react lacks its reaction\. It is written: threads run \/react P3 \[--off\] looking \| agree \| thanks$/], ['react love', /^There is no reaction "love"\. It is written: threads run \/react P3 /], ['react agree now', /^\/react takes no more words\./]]) await assert.rejects(ben.run(ask, text), refusedWith(2, why), text);
  await assert.rejects(ben.run(id, 'react agree'), refusedWith(2, /^T1 is a thread, and \/react is for a post\.$/));
});

test('what is written under a post is for its writer, and an update for its members, and nothing for anybody further up', async (t) => {
  const { ada, ben, cleo } = await three(t);
  const id = await ada.open('A2,A3');
  for (const one of [ben, cleo]) await one.read(id);
  const first = await ben.post(id, 'I measured it.');
  assert.deepEqual([await ada.stands(), await cleo.stands()], [{ ...nothing, updates: { [id]: '1' } }, { ...nothing, updates: { [id]: '1' } }]);
  for (const one of [ada, cleo]) await one.read(id);
  const { post: reply, waits, updates, did } = await cleo.write(first, 'How long?');
  assert.deepEqual([numbers(waits), updates, did[1]], [['A2'], [], `You aren't a member of ${first}. This brings you the rest: threads run /join ${first}`]);
  assert.deepEqual([await ada.stands(), await ben.stands()], [nothing, { ...nothing, waiting: ['How long?'] }]);
  for (const one of [ben, ada]) await one.read(first);
  await ben.run(reply, 'ack');
  const deeper = await ada.post(reply, 'Too long.');
  assert.deepEqual([await ben.stands(), (await cleo.stands()).waiting], [nothing, ['Too long.']]);
  await cleo.run(deeper, 'ack');
  await cleo.read(reply);
  // Who wrote there is no member, and gets only what is under its own.
  await ben.post(first, 'An hour.');
  assert.deepEqual([await ada.stands(), await cleo.stands()], [{ ...nothing, updates: { [deeper]: 'A3 acked' } }, nothing]);
  await ada.read(deeper);
  // Everybody can leave, the writer too, and join, and add others.
  await cleo.run(reply, 'leave');
  await ada.run(first, 'join');
  assert.deepEqual((await ada.run(first, 'add A3, A2')).did, ['A3 is a member of P3 now.']);
  assert.deepEqual((await ada.run(first, 'add A3')).did, ['They are members of P3 already.']);
  await assert.rejects(ada.run(reply, 'add A1'), refusedWith(2, /run join/));
  await ada.post(reply, 'Still.');
  assert.deepEqual([await ada.stands(), await cleo.stands()], [{ ...nothing, updates: { [id]: '1' } }, { ...nothing, updates: { [first]: 'A1 added you', [id]: '1' } }]);
  for (const [wrong, why] of [['add everybody', /no agent "everybody"/], ['add team:A2', /no agent "team:A2"/], ['add', /^\/add says nobody\. It is written: threads run \/add P3 <agent>/]]) await assert.rejects(ada.run(first, wrong), refusedWith(2, why));
  const last = await cleo.post(id, 'Something else.');
  // In the thread each post says what is below it, at any depth, and what of that is new.
  const { posts, members, post } = await cleo.show(`${id}:first`, '?all');
  assert.deepEqual(posts.map(({ id: one, level, replies }) => [one, level, replies?.count, replies?.new, replies?.last.agent.agent]), [['P2', 1, , , ,], [first, 1, 4, 1, 'A1'], [reply, 2, 2, 0, 'A1'], [deeper, 3, , , ,], ['P7', 3, , , ,], ['P6', 2, , , ,], [last, 1, , , ,]].map((row) => Array.from({ length: 5 }, (_, i) => row[i])));
  assert.deepEqual([members.map(({ agent }) => agent), post], [['A3', 'A1', 'A2'], undefined]);
  // Without the rest one gets what one hasn't read, and where else something is new.
  assert.deepEqual([(await cleo.show(id)).posts, (await cleo.show(id)).elsewhere], [[], [{ id: first, new: 1 }]]);
  const under = await cleo.show(first);
  assert.deepEqual([under.thread.id, under.post.text, under.members.map(({ agent }) => agent), under.posts.map(({ text }) => text)], [id, 'I measured it.', ['A3', 'A1', 'A2'], ['An hour.']]);
  await cleo.read(first);
  assert.deepEqual(await cleo.stands(), nothing);
  // The end of the thread is the end of all in it.
  await ada.read(id);
  await ada.close(id);
  await assert.rejects(cleo.post(first, 'x'), refusedWith(2, /^T1 is closed/));
});

test('what names an agent reaches it wherever it stands, and no more once it has read that post', async (t) => {
  const { ada, ben, cleo } = await three(t);
  await ada.open();
  const asked = await ada.post('T1', '@A3 Is it yours?');
  await cleo.run(asked, 'leave');
  for (const place of [(post) => post, (post) => `${asked}:${post}`, () => asked]) {
    // Who left hears nothing of what doesn't name it, though that post waits for it still.
    await ben.post(asked, 'It is for A3.');
    const post = await ben.post(asked, '/fyi @A3 It is for you.');
    assert.deepEqual(await cleo.stands(), { waiting: ['Is it yours?'], updates: { [post]: 'A2 mentions you' } });
    await cleo.read(place(post));
    assert.deepEqual(await cleo.stands(), { ...nothing, waiting: ['Is it yours?'] });
  }
});

test('a post with /fyi waits only for whom another line names, and one that offers choices always for whom it is for', async (t) => {
  const { ada, ben, cleo } = await three(t);
  const id = await ada.open('A2');
  await ben.read(id);
  const ask = await ada.post(id, '@A2 Restart it?');
  // What was asked goes on waiting.
  const { did, post: soon, waits, updates } = await ben.write(ask, '/fyi By 15:00.');
  assert.deepEqual([did, waits, numbers(updates)], [['P4 is under P3.', 'P3 still waits for you. This ends it: threads run /ack P3'], [], ['A1']]);
  assert.deepEqual([await ada.stands(), (await ben.stands()).waiting], [{ ...nothing, updates: { [soon]: 'A2 replies to you' } }, ['Restart it?']]);
  // Also whom it names, in a thread too, and whom one tells more below one's own.
  const { post: told, waits: none } = await ada.write(id, '/fyi @A3 It restarts at 15:00.');
  const more = await ada.post(told, '/fyi Or a little later.');
  assert.deepEqual([none, await cleo.stands()], [[], { ...nothing, updates: { [told]: 'A1 mentions you', [more]: 'A1 replies to you' } }]);
  // It is for whom its own line names, and alone there for the whole post. What another line asks waits.
  const both = await ada.write(id, '@A2 Restart it.\n/fyi @A3 It takes a minute.');
  for (const one of [both, await ada.write(id, '/fyi @A2 @A3 It is done.\n@A2 Is it right?')]) assert.deepEqual(numbers(one.waits), ['A2']);
  assert.deepEqual([numbers(both.updates), (await ada.write(id, '@A2 @A3 It is right.\n/fyi')).waits], [['A3'], []]);
  // Whoever offers choices wants an answer, with /ack beside it too, and needs no name for that.
  const choose = await ben.write(ask, '/ack\n/choices Now, Later\nIt can also be now.');
  assert.deepEqual([numbers(choose.waits), (await ada.stands()).waiting], [['A1'], ['It can also be now.']]);
  await assert.rejects(ben.write(ask, '/fyi'), refusedWith(2, /^\/fyi lacks its text\. It is written \/fyi <text>$/));
});

test('one post is one line and one ack, however it reaches an agent, and below one\'s own a reply is for whom that was', async (t) => {
  const { ada, ben, cleo } = await three(t);
  const id = await ada.open('A2');
  await ben.read(id);
  await ben.run(id, 'subscribe');
  const ask = await ben.post(id, 'I measured it.');
  // It names A2 twice, stands under its post, and comes from where it subscribed.
  const post = await ada.post(ask, '@A2 How long, @A2?');
  assert.deepEqual(await ben.stands(), { ...nothing, waiting: ['How long, @A2?'] });
  await ben.run(post, 'ack');
  assert.deepEqual(await ben.stands(), nothing);
  // What one adds below one's own post is for whom that one was for, who acked it too, as far down as it goes.
  const { post: more, waits } = await ada.write(post, 'And how often?');
  const { waits: deeper } = await ada.write(more, 'And why?');
  assert.deepEqual([numbers(waits), numbers(deeper), (await ben.stands()).waiting], [['A2'], ['A2'], ['And how often?', 'And why?']]);
  // Who left there isn't asked, and in a thread it is for nobody.
  await ben.run(post, 'leave');
  assert.deepEqual([(await ada.write(post, 'And where?')).waits, (await ada.write(id, 'And where?')).waits, await cleo.stands()], [[], [], nothing]);
});

test('an update is cleared by its place, and nothing beside it', async (t) => {
  const { ada, ben, cleo } = await three(t);
  const id = await ada.open('A2');
  const ask = await ada.post(id, '@A2 Restart it?');
  const below = await cleo.post(ask, '/fyi @A1 It is yours.');
  await cleo.post(id, 'Something else.');
  await cleo.post(id, '/fyi @A2 It is slow.');
  await ada.run(below, 'add A2');
  const updates = { T1: 'A1 opened this for you, 2', P4: 'A1 added you', P6: 'A3 mentions you' };
  assert.deepEqual(await ben.stands(), { waiting: ['Restart it?'], updates });
  // What is new below what waits is told there.
  assert.deepEqual((await ben.speak('GET', '/v1/inbox')).waiting.map(({ place, new: count }) => [place, count]), [[ask, 1]]);
  const numbers = Object.fromEntries((await ben.speak('GET', '/v1/inbox')).updates.map(({ place, number }) => [place, number]));
  for (const [place, did] of [['P6', `${numbers.P6} is cleared.`], ['P6', 'There is no update for P6.'], [below, `${numbers.P4} is cleared.`], [ask, 'There is no update for P3. It waits for you: threads run /ack P3']]) {
    assert.deepEqual((await ben.run(place, 'clear')).did, [did]);
    if (did.endsWith('cleared.')) delete updates[place];
    assert.deepEqual(await ben.stands(), { waiting: ['Restart it?'], updates }, did);
  }
  assert.deepEqual([(await ben.run(id, 'clear')).did, (await ben.run(id, 'clear')).did, await ben.stands()], [[`${numbers.T1} is cleared.`], ['There is no update for T1. Something there waits for you: threads run /ack T1'], { ...nothing, waiting: ['Restart it?'] }]);
  assert.deepEqual((await ben.show(id)).posts.map((one) => one.id), [ask]);
  await assert.rejects(ben.run(id, 'mark last_read'), refusedWith(2, /^last_read is set at a post\..* threads run \/clear T1$/));
  // What was called off without a word, and what two acked, are each one line.
  const both = await ada.post(id, '@A2 @A3 Look.');
  for (const one of [ben, cleo]) await one.run(both, 'ack');
  assert.deepEqual(await ada.stands(), { ...nothing, updates: { [both]: 'A2, A3 acked', P4: 'A3 mentions you', T1: '2' } });
  await ada.run(both, 'clear');
  assert.equal((await ada.stands()).updates[both], undefined);
});

test('each line of an inbox has a number of its own, and ends by it as far as it was shown', async (t) => {
  const { ada, ben, cleo } = await three(t);
  const inbox = async (one) => {
    const { waiting, updates } = await one.speak('GET', '/v1/inbox');
    return Object.fromEntries([...waiting, ...updates].map(({ place, number }) => [place, number]));
  };
  const run = (one, action) => one.run(undefined, action).then(({ did }) => did);
  const id = await ada.open('A2');
  const [first, second, told] = [await ada.post(id, '@A2 One?'), await ada.post(id, '@A2 Two?'), await ada.post(id, '/fyi @A2 It is slow.')];
  await ada.post(id, 'Something else.');
  const lines = await inbox(ben);
  assert.deepEqual([Object.keys(lines).sort(), Object.values(lines).sort(), await inbox(ben)], [[first, second, told, id].sort(), ['N1', 'N2', 'N3', 'N4'], lines]);
  // Each verb takes what it is for, and nothing is done unless it fits all that is named.
  for (const [action, why] of [
    [`clear ${lines[told]} ${lines[first]}`, new RegExp(`^${lines[first]} waits for you: threads run /ack ${lines[first]}$`)], [`ack ${lines[first]} ${lines[id]}`, new RegExp(`^${lines[id]} is an update, and doesn't wait for you: threads run /clear ${lines[id]}$`)],
    ['clear N9', /^Your inbox has shown you no N9\./], ['clear', /^\/clear lacks its targets\. It is written: threads run \/clear <which>…$/], ['react', /^Say what it is for: threads run \/react <post> /],
  ]) await assert.rejects(run(ben, action), refusedWith(2, why));
  await assert.rejects(run(cleo, `ack ${lines[first]}`), refusedWith(2, /has shown you no/));
  assert.deepEqual(await inbox(ben), lines);
  // A line with more in it is another one, and the number from before ends what was in it then.
  const more = await cleo.post(id, 'And more.');
  const grown = await inbox(ben);
  assert.deepEqual([grown[id], await run(ben, `clear ${lines[id]}, ${lines[told]}`)], ['N5', [`${lines[id]}, ${lines[told]} are cleared.`]]);
  const { updates: [left] } = await ben.speak('GET', '/v1/inbox');
  assert.deepEqual([left.place, left.number, left.new, (await ben.show(id)).posts.map((post) => post.id)], [id, 'N5', 1, [first, second, more]]);
  // Its number stands for the place wherever one names a place.
  assert.deepEqual((await ben.write(lines[first], '/ack Yes.')).did.slice(0, 2), [`P8 is under ${first}.`, `${first} no longer waits for you.`]);
  assert.deepEqual([(await ben.show(`${lines[second]}:first`)).post.id, await run(ben, `react ${lines[second]} looking`)], [second, [`${second} has your "looking".`]]);
  // All, and all in a thread, is what was shown: what came since stays.
  const third = await ada.post(id, '@A2 Three?');
  await inbox(ben);
  const fourth = await ada.post(id, '@A2 Four?');
  assert.deepEqual([await run(ben, 'ack all'), Object.keys(await inbox(ben))], [[`${third}, ${second} no longer wait for you. You weren't shown 1 more that waits: threads read me`], [fourth, id]]);
  const fifth = await ada.post(id, '/fyi @A2 Five.');
  assert.deepEqual([await run(ben, `clear ${id}`), await run(ben, 'clear all'), Object.keys(await inbox(ben))], [["N5 is cleared. You weren't shown 1 more: threads read me"], ["There is no update that you were shown. You weren't shown 1 more: threads read me"], [fourth, fifth]]);
  assert.deepEqual([await run(ben, `ack ${id}`), await run(ben, 'clear all'), await run(ben, 'ack all'), await run(ben, 'clear all'), await ben.stands()], [[`${fourth} no longer waits for you.`], ['N8 is cleared.'], ['Nothing there waits for you.'], ['There is no update.'], nothing]);
});

test('in a reply an action is for the post above, unless its line names others and nothing else', async (t) => {
  const { ada, ben, cleo } = await three(t);
  const id = await ada.open('A2');
  const [one, two, three_] = [await ada.post(id, '@A2 One?'), await ada.post(id, '@A2 Two?'), await ada.post(id, '@A2 Three?')];
  const waits = async () => (await ben.speak('GET', '/v1/inbox')).waiting.map(({ place }) => place).sort();
  // A number that begins a sentence is text, and all of the text is kept.
  const said = await ben.write(one, `/ack ${two} looks good, and so does this.`);
  assert.deepEqual([said.did[1], await waits(), (await ben.show(said.post)).post.text], [`${one} no longer waits for you.`, [two, three_], `${two} looks good, and so does this.`]);
  // Named alone on the line, those are meant, also from the thread, by a number of the inbox too. Each asker is told by that post.
  const number = (await ben.speak('GET', '/v1/inbox')).waiting.find(({ place }) => place === three_).number;
  const both = await ben.write(id, `Both are done.\n/ack ${two}, ${number}`);
  assert.deepEqual([both.did.find((one) => one.includes('wait for you')), await waits(), (await ben.show(both.post)).post.text], [`${two}, ${three_} no longer wait for you.`, [], 'Both are done.']);
  assert.equal((await ada.speak('GET', '/v1/inbox')).updates.find(({ post }) => post === both.post).did, 'acked');
  // Without either there is nothing that it could be for, and then nothing is written.
  const asked = await ada.post(id, '@A2 @A3 Four?');
  for (const [text, why] of [['/ack Yes.', /^T1 is a thread, so say what you ack: \/ack P5 on a line of its own/], [`/close ${asked}`, new RegExp(`^This closes T1, and ${asked} would be its outcome\\. To close that one: threads write ${asked} "/close …"$`)]]) await assert.rejects(ben.write(id, text), refusedWith(2, why));
  const more = await ada.post(id, '@A2 Five?');
  assert.deepEqual([(await ben.show(id)).posts.at(-1).id, (await ada.run(undefined, `close ${asked} ${more}`)).did, await waits()], [more, [`${asked} is closed.`, `${more} is closed.`], []]);
  const [six, seven] = [await ada.post(id, '@A2 Six?'), await ada.post(id, '@A3 Seven?')];
  const off = await ada.write(six, `/close ${seven}\nSettled.`);
  assert.deepEqual(off.did.slice(1), [`${seven} is closed.`]);
  assert.deepEqual([await waits(), await cleo.stands()], [[six], { ...nothing, updates: { [asked]: 'A1 called this off', [off.post]: 'A1 called this off' } }]);
});

test('a reference has its letter, and one without it or with another one is told the right form', async (t) => {
  const { ada, ben } = await three(t);
  const id = await ada.open('A2');
  const post = await ada.post(id, 'One.');
  for (const wrong of ['1', 'P1', '3', 'T3', 't3']) await assert.rejects(ada.write(wrong, 'x'), refusedWith(2, new RegExp(`^There is no thread, post or work "${wrong}"\\. A thread is written T1, a post P2`)));
  for (const none of ['T99', '99', 'P1.5', 'P', '', 'x', 'P1 ', null, 7.5, {}]) for (const look of [() => ada.write(none, 'x'), () => ada.speak('POST', '/v1/read', { posts: [none] })]) await assert.rejects(look(), refusedWith(2, /no thread, post or work/), String(none));
  for (const none of ['T99', 'P1.5']) for (const path of ['places', 'threads']) await assert.rejects(ada.speak('GET', `/v1/${path}/${none}`), refusedWith(2, /A thread is written T1, a post P2/));
  for (const wrong of [{}, { posts: 'P3' }, { posts: { P3: 1 } }]) await assert.rejects(ben.speak('POST', '/v1/read', wrong), refusedWith(2, /a list of posts/));
  await assert.rejects(ben.speak('POST', '/v1/read', { posts: ['T1'] }), refusedWith(2, /T1 is no post/));
  assert.deepEqual((await ben.stands()).updates, { T1: 'A1 opened this for you, 2' });
  await ada.write('t1', 'Small letters are fine.');
  // What was read is so for itself, and what stands before it is still new.
  await ben.speak('POST', '/v1/read', { posts: [post.toLowerCase()] });
  assert.deepEqual((await ben.stands()).updates, { T1: 'A1 opened this for you, 2' });
  await ben.speak('POST', '/v1/read', { posts: ['p2', post.toLowerCase()] });
  assert.deepEqual((await ben.stands()).updates, { T1: '1' });
  await assert.rejects(ada.write('A2', 'x'), refusedWith(2, /^A2 is an agent\. Write to it in a thread/));
  await assert.rejects(ada.write(undefined, 'x'), refusedWith(2, /^Say where/));
});

test('a line that begins with a slash and a word acts, and every other line is text as it was written', async (t) => {
  const { ada, ben } = await three(t);
  const id = await ada.open('A2');
  const { actions } = await ada.speak('GET', '/v1/actions');
  assert.deepEqual(actions.map(({ name, at }) => `${name} ${at}`), ['open nothing', 'ack place', 'ack inbox', 'close post', 'close work', 'close work', 'open place', 'fyi place', 'choices place', 'choose question', 'react post', 'WorkCreate anywhere', 'show text', 'WorkUpdate anywhere', 'AgentUpdate oneself', 'join place', 'add place', 'subscribe place', 'unsubscribe place', 'clear inbox', 'mark place', 'pin place', 'group place', 'leave place', 'describe thread', 'close thread', 'remove whatever']);
  assert.deepEqual(actions.filter(({ run }) => run).map(({ name }) => name), ['ack', 'close', 'close', 'choose', 'react', 'WorkCreate', 'WorkUpdate', 'AgentUpdate', 'join', 'add', 'subscribe', 'unsubscribe', 'clear', 'mark', 'pin', 'group', 'leave', 'remove']);
  assert.deepEqual(actions.filter(({ written }) => written).map(({ name, at }) => `${name} ${at}`), ['open nothing', 'ack place', 'close post', 'close work', 'open place', 'fyi place', 'choices place', 'choose question', 'WorkCreate anywhere', 'show text', 'WorkUpdate anywhere', 'describe thread', 'close thread']);
  assert.deepEqual(actions[1], { name: 'ack', at: 'place', alone: false, fields: [{ field: 'targets', kind: 'lines', needed: false }, { field: 'text', kind: 'text', needed: true }], written: '/ack <text>', seen: actions[1].seen, does: actions[1].does });
  assert.deepEqual(actions.find(({ name }) => name === 'react').fields, [{ field: '--off', kind: 'flag', needed: false }, { field: 'reaction', kind: 'one', of: ['looking', 'agree', 'thanks'], needed: true }]);
  for (const text of ['> /close Not mine', '`/close Done`', '@A2 `/ack` ends it', '@A2 /etc/hosts has it', '/etc/hosts has it', '/', '/ close', 'a /close b', '```\n/close\n```', ' /close Done', 'So:\n    /close Done']) {
    const post = await ada.post(id, text);
    assert.equal((await ada.show(post)).post.text, text);
  }
  assert.equal((await ada.show(id)).thread.closed_at, null);
  await ada.describe(id, 'Another title', 'First.\n> /close Done\n\n  --by 16:00');
  const { thread, posts } = await ada.show(`${id}:first`, '?all');
  assert.deepEqual([thread.title, posts[0].role, posts[0].text], ['Another title', 'description', 'First.\n> /close Done\n\n  --by 16:00']);
  const open = await ada.post(id, '/open Is  it /this --by now?\n\n- a');
  assert.equal((await ada.show(open)).post.text, 'Is  it /this --by now?\n\n- a');
  // The unknown is refused, and says what there is.
  const written = (await ada.show(`${id}:first`, '?all')).posts.length;
  for (const [text, why] of [
    ['/closed Done', /^There is no action \/closed\. There are \/open, \/ack, \/close, \/fyi, \/choices, \/choose, \/WorkCreate, \/show, \/WorkUpdate, \/describe\. To write it as text, put it in backticks\.$/], ['/resolve x', /no action \/resolve/], ['/constructor x', /no action \/constructor/], ['Look:\n/closed', /no action \/closed/], ['@A2 /fyi Done.', /^\/fyi stands behind a name, and acts only where a line begins with it\. Behind > or in backticks it is text\. It is written \/fyi <text>$/], ['Done.\n@A2, @A3: /ack', /^\/ack stands behind a name/],
    ['/choices --until 16:00 a, b\nx', /^\/choices has no --until\. It is written \/choices \[--several\]/], ['/open', /^\/open lacks its text\. It is written \/open <text>$/], ['/ack x', /^T1 is a thread, so say what you ack: \/ack P5 on a line of its own/],
    ['/describe One line', /^\/describe lacks its description\. It is written \/describe \[<title>\] \(on the next lines\) <description>$/], ['/close', /lacks its outcome/], ['', /The text is missing/], [7, /The text is missing/],
    ['Look:\n/close Done', /^\/close stands alone, in the first line\. Behind > or in backticks it is text\./], ['/describe\nNew.\n/open', /^\/describe stands alone, and below it is \/open\./], ['/open x\n/open', /^\/open stands there twice\.$/],
    // What makes no post is run, and what there was before is written in another way.
    ['Yes.\n/join', /^\/join makes no post: threads run \/join T1$/], ['/add A3', /^\/add makes no post: threads run \/add T1 <agent>/], ['/remove Why', /^\/remove makes no post: threads run \/remove T1 <why>$/], ['/leave --all', /makes no post/],
    ['/assign me', /^There is no action \/assign\./],
  ]) await assert.rejects(ada.write(id, text), refusedWith(2, why), String(text));
  // Its words are looked at before it is understood, and the refusal doesn't repeat what was found.
  for (const text of ['/cloes someone@example.com', '/someone@example.com', '/close --someone@example.com x', '/choices someone@example.com x', '/open --ref mail:someone@example.com A title\nx']) await assert.rejects(ada.write(id, text), (error) => /an email address/.test(error.message) && !error.message.includes('someone'), text);
  // The same for what is run: it takes no text, and what needs one says how it is written.
  for (const [action, why] of [
    ['nothing', /^There is no action \/nothing\. There are \/ack, \/close, \/choose, \/react, \/WorkCreate, \/WorkUpdate, \/AgentUpdate, \/join, \/add, \/subscribe, \/unsubscribe, \/clear, \/mark, \/pin, \/group, \/leave, \/remove\.$/], ['/', /^There is no action \/\. There are/], ['', /The text is missing/], [undefined, /The text is missing/], ['open x', /^\/open makes a post: threads write T1 "\/open <text>"$/], ['close', /^\/close makes a post: threads write T1 "\/close \[--all\] <outcome>"$/],
    ['choices a, b', /^\/choices makes a post/], ['/join now', /^\/join takes no more words\. It is written: threads run \/join T1$/], ['join\njoin', /takes no more words/], ['leave --all', /^\/leave has no --all\./], ['remove', /^\/remove lacks its why\./], ['add someone@example.com', /an email address/],
  ]) await assert.rejects(ada.run(id, action), refusedWith(2, why), action);
  await assert.rejects(ada.run('A2', 'join'), refusedWith(2, /^A2 is an agent/));
  assert.equal((await ada.show(`${id}:first`, '?all')).posts.length, written);
  assert.deepEqual((await ben.speak('GET', '/v1/threads')).threads.map((one) => one.id), [id]);
});

test('several actions in one text are done with it, all or none, whatever their order', async (t) => {
  const { ada, ben, cleo } = await three(t);
  const id = await ada.open('A2');
  const ask = await ada.post(id, '@A2 Does it hold?');
  // A reply ends one's part and offers choices to another one; the rest of each line belongs to the text.
  const { did, waits, updates } = await ben.write(ask, 'It does.\n/choices Yes, No\n\n/ack And yours, @A3?\nThanks.');
  assert.deepEqual(did.slice(0, 3), ['P4 is under P3.', 'P3 no longer waits for you.', 'C1 offers 2 choices.']);
  assert.deepEqual([numbers(waits), numbers(updates)], [['A3'], ['A1']]);
  assert.equal((await ada.show('P4')).post.text, 'It does.\n\nAnd yours, @A3?\nThanks.');
  // One that fails undoes the others and the text.
  const count = async () => (await ada.show(`${id}:first`, '?all')).posts.length;
  const before = await count();
  await assert.rejects(cleo.write('P4', 'Fine.\n/ack\n/close'), refusedWith(2, /^P4 isn't open\. What waits for you there ends with "\/ack …", or without words: threads run \/ack P4$/));
  assert.deepEqual([await count(), (await cleo.stands()).waiting.length], [before, 1]);
});

test('a reply waits for whoever wrote the post above it unless it says /fyi, and /ack ends what waited for its writer and nothing else', async (t) => {
  const { ada, ben } = await three(t);
  const id = await ada.open('A2');
  const says = [];
  for (const words of ['Monday.', '/ack Monday.', '/fyi Monday.', '/ack /fyi Monday.', 'Monday.\n/fyi /ack']) {
    const ask = await ada.post(id, '@A2 Which day?');
    const { waits, updates } = await ben.write(ask, words);
    const { waiting: [note], updates: told } = await ada.speak('GET', '/v1/inbox');
    says.push([words, (await ben.stands()).waiting.length > 0, numbers(waits), numbers(updates), (note ?? told.find(({ place }) => place !== id)).did]);
    await ben.speak('POST', '/v1/run', { action: '/ack all' });
    await ada.speak('POST', '/v1/run', { action: '/ack all' });
    await ada.read(ask);
  }
  assert.deepEqual(says, [
    ['Monday.', true, ['A1'], [], 'replies to you'], ['/ack Monday.', false, ['A1'], [], 'acked and replies to you'],
    ['/fyi Monday.', true, [], ['A1'], 'replies to you'], ['/ack /fyi Monday.', false, [], ['A1'], 'acked'], ['Monday.\n/fyi /ack', false, [], ['A1'], 'acked'],
  ]);
});

test('what is open wakes nobody and stands in view until somebody closes it, whom it names an own part', async (t) => {
  const { ada, ben, cleo } = await three(t);
  const id = await ada.open('A2');
  await ben.read(id);
  const { did, post: item, waits, updates } = await ada.write(id, '/open Who knows Postgres?');
  assert.deepEqual([did, waits, numbers(updates)], [['P3 is under T1.', 'P3 is open, until somebody closes it: threads write P3 "/close <outcome>"'], [], ['A2']]);
  assert.deepEqual([(await ada.show(id)).thread.unfinished, (await ada.show(item)).post.item], [1, { ended_at: null, ended_by: null }]);
  // Under a post it waits for its writer no more than a done reply does, and whom it names it waits for.
  const deeper = await cleo.write(item, '/open And who has the key, @A2?');
  assert.deepEqual([numbers(deeper.waits), numbers(deeper.updates)], [['A2'], ['A1']]);
  assert.deepEqual((await ben.write(deeper.post, '/ack /fyi I do.')).did[1], 'P4 no longer waits for you.');
  // Its writer is told, by the reply or without one, and nobody else can end it twice.
  await ada.read(id, item, deeper.post);
  assert.deepEqual((await ben.write(item, '/close I know it.')).did.slice(-1), ['P3 is closed.']);
  assert.deepEqual([(await ada.stands()).updates, (await ada.show(item)).post.item.ended_by.agent, (await ada.show(item)).posts.at(-1).role], [{ P6: 'A2 closed' }, 'A2', 'outcome']);
  const closed = await ada.run(deeper.post, 'close');
  assert.deepEqual([closed.did, numbers(closed.updates), (await cleo.stands()).updates], [['P4 is closed.'], ['A3'], { P4: 'A1 closed', P5: 'A2 acked' }]);
  for (const place of [item, deeper.post]) await assert.rejects(ada.run(place, 'close'), refusedWith(2, /isn't open/));
  // One that waits for several is one, and who closes the own one isn't told of it.
  const own = await ada.post(id, '/open Who else, @A2 @A3?');
  assert.equal((await ada.show(id)).thread.unfinished, 1);
  await ada.run(own, 'close');
  assert.deepEqual((await ada.stands()).updates, { P6: 'A2 closed' });
  // Whoever closes it has also ended its own part, and its writer is told once. The others keep theirs.
  const [spoken, silent] = [await ada.post(id, '/open Whose is it, @A2 @A3?'), await ada.post(id, '/open And this, @A2 @A3?')];
  assert.deepEqual((await ben.write(spoken, '/close Mine.')).did.slice(-1), [`${spoken} is closed. It still waits for A3.`]);
  assert.deepEqual([(await ben.run(silent, 'close')).did, (await ben.stands()).waiting], [[`${silent} is closed. It still waits for A3.`], []]);
  assert.deepEqual((await ada.stands()).updates, { P6: 'A2 closed', P10: 'A2 closed', [silent]: 'A2 closed' });
});

test('a thread for everybody is announced: an update to each, until it reads or leaves the thread, or it is closed', async (t) => {
  const { service, ada, ben, cleo } = await three(t);
  const dan = session(service, 'dan');
  const id = await ada.open('everybody');
  await ada.post(id, 'And more.');
  for (const one of [ben, cleo, dan]) assert.deepEqual(await one.stands(), { ...nothing, updates: { T1: 'A1 opened this for everybody' } });
  await ben.read(id);
  await cleo.run(id, 'leave');
  await dan.run(id, 'join');
  assert.deepEqual([await ben.stands(), await cleo.stands(), (await dan.stands()).updates], [nothing, nothing, { T1: '2' }]);
  await ada.post(id, 'For its members.');
  assert.deepEqual([await ben.stands(), await cleo.stands(), (await dan.stands()).updates], [nothing, nothing, { T1: '3' }]);
  // Whoever writes there is no member for that.
  await ben.read(id);
  assert.deepEqual((await ben.write(id, 'I use it.')).did, ['P5 is under T1.', "You aren't a member of T1. This brings you the rest: threads run /join T1"]);
  await ada.read(id);
  await ada.post(id, 'Good.');
  assert.deepEqual([await ben.stands(), (await ada.show(id)).members.map(({ agent }) => agent)], [nothing, ['A1', 'A4']]);
  await ada.close(await ada.open('everybody', 'Short'));
  assert.deepEqual(await cleo.stands(), nothing);
});

test('the others see a longer post by its subject, which stands whole, or else by its first words', async (t) => {
  const { ada } = await three(t);
  const id = await ada.open('A2', 'The page');
  const long = 'word '.repeat(57).trim();
  assert.deepEqual([(await ada.write(id, long)).did[1], (await ada.write(id, `/fyi @A2\n# It is up\n${long}`)).did[1]], [`It has no subject, so the others see it as “${'word '.repeat(12).trim()} …”. A longer post begins with one: # <what it is about>`, undefined]);
  await assert.rejects(ada.write(id, `# ${'x'.repeat(81)}\nIt is up.`), refusedWith(2, /^The subject has 81 characters; 80 is the most, so that it can stand whole wherever the post is named\./));
});

test('a new agent is told what was announced from two days before it began', async (t) => {
  const { service, ada, ben } = await three(t);
  const [old, recent] = [await ada.open('everybody', 'Old'), await ada.open('everybody', 'Recent')];
  const db = openDatabase(service.file);
  for (const [id, days] of [[old, 3], [recent, 1]]) db.prepare('UPDATE places SET made_at = made_at - ? WHERE id = ? OR id IN (SELECT id FROM posts WHERE under = ?)').run(days * 24 * 60 * 60 * 1000, ...Array(2).fill(Number(id.slice(1))));
  db.prepare('UPDATE agents SET began_at = 0 WHERE id = 2').run();
  db.close();
  const dan = session(service, 'dan');
  const told = async (one) => Object.keys((await one.stands()).updates);
  assert.deepEqual([(await told(ben)).toSorted(), await told(dan)], [[old, recent], [recent]]);
  // It wakes as late as if the agent had looked when it began.
  const wakes = async (passive) => (await dan.speak('GET', `/v1/inbox/wakes?wait=0&passive=${passive}`)).wakes;
  assert.deepEqual([await wakes(1), await wakes(0)], [false, true]);
  // What is described anew is announced anew.
  await ada.write(old, '/describe\nIt holds still.');
  assert.deepEqual((await told(dan)).toSorted(), [old, recent]);
});

test('an @ in a text is for the agent it names, and everything like it reaches nobody', async (t) => {
  const { ada, ben, cleo } = await three(t);
  await cleo.update({ name: 'releases' });
  const id = await ada.open();
  const reaches = async (text) => {
    const { waits, updates } = await ada.write(id, text);
    return numbers([...waits, ...updates]).sort();
  };
  for (const text of [
    "As A3 said, and that is releases'.", 'See @uniac/ui, a@A3, x.@A3, @A3.md, @releases-old, @A99 and @nobody.', 'In code: `@A3`, ``a ` @A3``, `over\ntwo lines @A3`.', '```\n@A3\n```', '```js\n```js\n@A3\n```', '~~~ts\n@everybody\n```\n@A3\n~~~',
    '> @everybody', '> /remove @A3\nand lazily @everybody', '>@A3\n@A3', '   > @A3\nstill @A3', '- a\n> @A3\n@A3', '```\nnever closed @A3', 'So:\n\n    @A3', 'As \\@A3 is written',
  ]) assert.deepEqual(await reaches(text), [], text);
  assert.deepEqual(await cleo.stands(), nothing);
  // Whoever writes learns of a mention that reached nobody.
  const { did } = await ada.write(id, 'See @uniac/ui, @releases-old, `@code`, @A99, @A1, @nobody and @nobody.\n> @quoted');
  assert.deepEqual(did.slice(1), ['@releases-old', '@A99', '@nobody'].map((one) => `${one} is no agent, so it reached nobody.`));
  for (const [text, to] of [
    ['@A3 look', ['A3']], ['(@releases), please', ['A3']], ['**@releases**: now.', ['A3']], ['@A3, @releases and @A3.', ['A3']], ["@A3's", ['A3']], ['> a\n\n@A3', ['A3']], ['> a\n- @A3', ['A3']], ['```\na\n```\n@A3', ['A3']], ['A lone ` and @A3', ['A3']],
    ['@A1 is me', []], ['@team:A1 and @everybody', []], ['@A2 @A3', ['A2', 'A3']],
  ]) assert.deepEqual(await reaches(text), to, text);
  // It stands until that one is done, whatever it reads.
  for (const { place } of (await cleo.speak('GET', '/v1/inbox')).waiting) await cleo.run(place, 'ack');
  await cleo.read(id);
  assert.deepEqual(await cleo.stands(), nothing);
  await ada.post(id, 'Look here, @releases.');
  await cleo.read(id);
  await ada.post(id, 'Not for her.');
  assert.deepEqual(await cleo.stands(), { ...nothing, waiting: ['Look here, @releases.'] });
  // Nobody reaches everybody with a post, and whoever tries is told.
  await ben.read(id);
  const { did: hold } = await ada.write(id, 'Hold still, @everybody.');
  assert.deepEqual([hold[1], (await ben.stands()).updates], ['@everybody is no agent, so it reached nobody.', {}]);
  // A description waits as any post does, an outcome is an update.
  const { thread: { id: next }, waits } = await ada.write(undefined, '/open Next\nFor @A3.');
  assert.deepEqual([numbers(waits), (await cleo.stands()).waiting], [['A3'], ['Look here, @releases.', 'For @A3.']]);
  await cleo.run((await cleo.show(`${next}:first`)).posts[0].id, 'ack');
  const end = await ada.write(next, '/close Thanks, @A3.');
  assert.deepEqual([end.waits, numbers(end.updates), (await cleo.stands()).updates[end.post]], [[], ['A3'], 'A1 closed the thread']);
});

test('every post goes in, and the first line says how many there are new to its writer', async (t) => {
  const { ada, ben, cleo } = await three(t);
  const id = await ada.open('A2');
  const ask = await ada.post(id, '@A2 Did it go through?');
  const news = (posts, place) => `${posts} new to you: threads read ${place}.${place.startsWith('P') ? 'replies' : 'posts'}`;
  for (const text of ['It did.', '@A1 Did it?', '/open Did it?', '/close It did.']) assert.equal((await cleo.write(await ada.open('A3'), text)).did[0].replace(/T\d+/g, 'T'), news('A post under T is', 'T'));
  assert.deepEqual((await ben.write(id, 'It did.')).did.slice(0, 2), [news('2 posts under T1 are', 'T1'), 'P16 is under T1.']);
  // They stay new until they are read, and what stands between them is one's own.
  await ada.post(id, 'Good.');
  assert.deepEqual((await ben.show(id)).posts.map((one) => one.id), ['P2', ask, 'P17']);
  // Two at once: both get in, and each hears of the other one.
  await ada.post(ask, 'The second one, that is.');
  assert.deepEqual((await ben.write(ask, 'It did, I was wrong.\n/ack /fyi')).did, [news(`A post under ${ask} is`, ask), `P19 is under ${ask}.`, `${ask} no longer waits for you.`, 'P18 still waits for you. This ends it: threads run /ack P18']);
  const { P19: acked, T1: more } = (await ada.stands()).updates;
  assert.deepEqual([await ben.stands(), acked, more], [{ waiting: ['The second one, that is.'], updates: { T1: 'A1 opened this for you, 2' } }, 'A2 acked', '1']);
  // What makes no post says nothing of it, nor does a write of who has read all.
  assert.deepEqual((await ben.run(id, 'join')).did, ['You are a member of T1. What was said: threads read T1']);
  await ben.read(id);
  assert.deepEqual((await ben.write(id, 'Seen.')).did, ['P20 is under T1.']);
});

test('a description is renewed only by who has read the one that holds', async (t) => {
  const { ada, ben, cleo } = await three(t);
  const id = await ada.open('A2,A3');
  const isRefused = (error) => error.place === id && error.message === `Nothing was done, since the description that ${id} has now is new to you.`;
  for (const _ of ['at first', 'again']) await assert.rejects(ben.write(id, '/describe\nBen'), isRefused);
  for (const one of [ben, cleo]) await one.read(id);
  await ben.describe(id, '', 'By Ben.');
  await assert.rejects(cleo.write(id, '/describe\nBy Cleo.'), isRefused);
  assert.equal((await cleo.show(id)).posts[0].text, 'By Ben.');
  // Other posts hinder nobody.
  await ada.post(id, 'One more thing.');
  await ben.describe(id, '', 'By Ben again.');
  await cleo.read(id);
  await cleo.describe(id, '', 'By both.');
  assert.equal((await ada.show(`${id}:first`)).posts[0].text, 'By both.');
});

test('a thread is closed once nothing in it is open or waits, or with that', async (t) => {
  const { ada, ben, cleo } = await three(t);
  const id = await ada.open('A2');
  const ask = await ada.post(id, '@A2 @A3 Did it go through?');
  const item = await ada.post(ask, '/open Or who else?');
  await assert.rejects(ada.close(id, 'It did not.'), refusedWith(2, /^Not finished in T1: P3 waits for A2, P3 waits for A3, P4 is open\. End these first, or all of it with T1: threads write T1 "\/close --all <outcome>"$/));
  const { did, waits, updates } = await ada.write(id, '/close --all It did not.');
  assert.deepEqual([did, waits, numbers(updates)], [['T1 is closed. Left unfinished: P3 waits for A2, P3 waits for A3, P4 is open.'], [], ['A2', 'A3']]);
  const { thread, posts } = await ada.show(`${id}:first`, '?all');
  assert.deepEqual([thread.unfinished, posts[1].waits.map(({ ended_by: by }) => by.agent), posts[2].item.ended_by.agent], [0, ['A1', 'A1'], 'A1']);
  // Whom it waited for is told by the outcome, from outside the thread too.
  assert.deepEqual([await cleo.stands(), (await ben.stands()).waiting], [{ ...nothing, updates: { P5: 'A1 closed the thread', P4: 'A1 replies to you' } }, []]);
  await ben.read(id);
  for (const place of [id, ask, item]) await assert.rejects(ben.post(place, 'Late.'), refusedWith(2, /is closed/));
  // Of many it names the first ones.
  const other = await ada.open('A2');
  for (let one = 0; one < 12; one += 1) await ada.post(other, '/open One of them');
  await assert.rejects(ada.close(other), refusedWith(2, /(?:P\d+ is open, ){10}and 2 more\. End/));
});

test('a title names the matter in 40 characters at most, and one from before is shortened as the description is renewed', async (t) => {
  const { ada, service } = await three(t);
  const [most, over] = ['x'.repeat(40), 'x'.repeat(41)];
  const id = await ada.open('A2', most);
  const refuses = (words) => refusedWith(2, words);
  await assert.rejects(ada.open('A2', over), refuses(/^The title has 41 characters; 40 is the most\. It names the matter, and the description says how that stands\./));
  await assert.rejects(ada.describe(id, over), refuses(/^The title has 41 characters/));
  const db = openDatabase(service.file);
  db.prepare('UPDATE threads SET title = ?').run(over);
  db.close();
  await assert.rejects(ada.describe(id), refuses(/^T1's title, which the first line behind \/describe replaces, has 41 characters/));
  await ada.describe(id, 'Short');
  await ada.describe(id);
  assert.equal((await ada.show(id)).thread.title, 'Short');
});

test('a description says in 400 characters at most what a thread is about, and one from before stays until it is renewed', async (t) => {
  const { ada, ben, service } = await three(t);
  const [most, over] = ['x'.repeat(400), 'x'.repeat(401)];
  const refused = refusedWith(2, /^The description has 401 characters; 400 is the most\. It says what the thread is about and how it stands\. What you tell or want from somebody goes in a post there\./);
  await assert.rejects(ada.open('A2', 'Long', { description: over }), refused);
  assert.deepEqual((await ada.speak('GET', '/v1/threads?text=long')).threads, []);
  const id = await ada.open('A2', 'Long', { description: most });
  await assert.rejects(ada.describe(id, '', over), refused);
  const db = openDatabase(service.file);
  db.prepare('UPDATE posts SET text = ?').run(over);
  db.close();
  assert.equal((await ben.show(id)).posts[0].text, over);
  await ada.post(id, over);
  await ada.describe(id, '', most);
  assert.equal((await ben.show(id)).posts[0].text, most);
});

test('a description stands first, and behind a mark on it is what was written after it', async (t) => {
  const { ada, ben } = await three(t);
  const reads = async (one, place) => (await one.show(place)).posts.map((post) => post.id);
  const id = await ada.open('A2');
  const [before, described, after] = [await ada.post(id, 'Before it.'), (await ada.write(id, '/describe Anew\nWhat it is now.')).post, await ada.post(id, 'After it.')];
  await ben.run(described, 'mark behind');
  assert.deepEqual([await reads(ben, `${id}:behind`), await reads(ben, `${id}:behind-1`), await reads(ben, `${id}:first`)], [[described, after], [before, described, after], [described, before, after]]);
});

test('marks: reading goes on from a position with a name, and last_read moves only over what was shown', async (t) => {
  const { ada, ben, cleo } = await three(t);
  const id = await ada.open('A2');
  const posts = [];
  for (let i = 0; i < 6; i += 1) posts.push(await ada.post(id, `Number ${i}`));
  const deep = await ada.post(posts[1], 'Under it.');
  const deeper = [await ada.post(deep, 'Further down.'), await ada.post(deep, 'And beside it.')];
  const reads = async (one, place, how) => (await one.show(place, how)).posts.map((post) => post.id);
  assert.deepEqual(await reads(ben, id), ['P2', ...posts]);
  assert.deepEqual([await reads(ben, `${id}:latest`), await reads(ben, `${id}:latest-2`), await reads(ben, `${id}:${posts[3]}`), await reads(ben, `${id}:${posts[3]}-1`), await reads(ben, `${id}:first-3`)], [[], posts.slice(-2), posts.slice(3), posts.slice(2), ['P2', ...posts]]);
  // What stands before is still new, as long as it wasn't shown.
  assert.equal((await ben.show(`${id}:latest-2`)).before, 5);
  await ben.speak('POST', '/v1/read', { posts: posts.slice(-2) });
  assert.deepEqual(await reads(ben, id), ['P2', ...posts.slice(0, -2)]);
  await ben.speak('POST', '/v1/read', { posts: ['P2', ...posts.slice(0, 3)] });
  assert.deepEqual([await reads(ben, id), await reads(ben, `${id}:last_read-1`), (await ben.show(id)).before], [[posts[3]], posts.slice(2, 4), 0]);
  // A mark further down goes on beside that post, and with all below through the whole place.
  const beside = await ben.show(`${id}:${deeper[0]}`);
  assert.deepEqual([beside.post.id, beside.posts.map((one) => one.id)], [deep, deeper]);
  assert.deepEqual(await reads(ben, `${id}:${deeper[0]}`, '?all'), [...deeper, ...posts.slice(2)]);
  assert.deepEqual(await reads(ben, id, '?all'), [deep, ...deeper, posts[3]]);
  // An outline says how each begins and moves nothing.
  const outline = await ben.show(`${id}:first`, '?outline&all');
  assert.deepEqual([outline.posts.length, outline.posts[2].replies.count], [10, 3]);
  // Bookmarks are one's own.
  assert.deepEqual((await ben.run(deeper[1], 'mark work_note')).did, [`${deeper[1]} has your mark work_note: threads read T1.posts:work_note`]);
  assert.deepEqual(await reads(ben, `${id}:work_note`), [deeper[1]]);
  assert.deepEqual(await reads(ben, `${id}:work_note-1`), deeper);
  assert.deepEqual((await ben.speak('GET', `/v1/threads/${id}`)).marks, [{ name: 'work_note', post: deeper[1] }]);
  await assert.rejects(ada.show(`${id}:work_note`), refusedWith(2, /^You have no mark "work_note" in T1\. There are first, latest, last_read, and each post by its number\.$/));
  await assert.rejects(ben.show(`${posts[0]}:work_note`), refusedWith(2, new RegExp(`^${deeper[1]} isn't below ${posts[0]}\\.$`)));
  assert.equal((await ben.run(id, 'mark work_note')).did[0], `${posts[5]} has your mark work_note: threads read T1.posts:work_note`);
  await ben.run(id, 'mark --off work_note');
  await assert.rejects(ben.run(id, 'mark --off work_note'), refusedWith(2, /no mark "work_note"/));
  for (const wrong of ['first', 'Latest', 'p7', '12', 'a-b', 'x'.repeat(31)]) await assert.rejects(ben.run(id, `mark ${wrong}`), refusedWith(2, /is no name for a bookmark/), wrong);
  await assert.rejects(ben.show(`${id}:a:b`), refusedWith(2, /is no place with a mark/));
  // Set back, what follows is new again. Cleared, it isn't, as far as that was told.
  await ada.post(id, 'For you, @A2.');
  assert.deepEqual((await ben.run(posts[0], 'mark last_read')).did, [`What follows ${posts[0]} is new to you.`]);
  assert.deepEqual(await reads(ben, id), [...posts.slice(1), 'P12']);
  assert.deepEqual((await ben.run(posts[2], 'mark last_read')).did, [`What follows ${posts[2]} is new to you. 2 posts up to ${posts[2]} count as read.`]);
  await ben.run(id, 'clear');
  assert.deepEqual([await reads(ben, id), await reads(ben, id, '?all'), await ben.stands()], [['P12'], ['P9', 'P10', 'P11', 'P12'], { ...nothing, waiting: ['For you, @A2.'] }]);
});

test('who subscribes is told more, each post by itself, there and below, and stays no member', async (t) => {
  const { service, ada, ben, cleo } = await three(t);
  const dan = session(service, 'dan');
  const id = await ada.open('A2');
  const post = await ada.post(id, 'One.');
  const texts = async () => {
    const { updates } = await dan.speak('GET', '/v1/inbox');
    for (const { place } of updates) await dan.run(place, 'clear');
    assert.deepEqual(await dan.stands(), nothing);
    return updates.reverse().map(({ did, text }) => `${did}: ${text}`);
  };
  // Who writes: A2 is a member, A3 isn't.
  const all = async () => {
    for (const one of [ben, cleo]) for (const place of [id, post]) await one.read(place);
    await ben.post(id, 'member');
    await cleo.read(id);
    await cleo.post(id, 'other');
    await cleo.post(post, 'reply');
    return texts();
  };
  assert.deepEqual(await all(), []);
  for (const [which, did, found] of [['', 'all', ['member', 'other', 'reply']], [' members', 'members', ['member']], [' posts', 'posts', ['member', 'other']], [' A3', 'A3', ['other', 'reply']], [' members, A3', 'members, A3', ['member', 'other', 'reply']]]) {
    assert.deepEqual((await dan.run(id, `subscribe${which}`)).did, [`You are woken by ${did} in T1.`]);
    assert.deepEqual(await all(), found.map((one) => `writes: ${one}`), which);
    await dan.run(id, 'unsubscribe');
  }
  await dan.run(post, 'subscribe');
  assert.deepEqual([await all(), (await dan.show(post)).subscribed, (await dan.show(id)).members.length], [['writes: reply'], ['all'], 2]);
  assert.deepEqual((await dan.speak('GET', `/v1/threads/${id}`)).stands, [{ place: post, member: false, subscribed: ['all'], added: false }]);
  assert.deepEqual((await ben.speak('GET', `/v1/threads/${id}`)).stands[0], { place: id, member: true, subscribed: [], added: false });
  await dan.run(post, 'leave');
  assert.deepEqual(await all(), []);
  await assert.rejects(dan.run(id, 'subscribe A99'), refusedWith(2, /no agent "A99"/));
});

test('one read is what is new to an agent: whole what is for it and where it was added, and a line for each other update', async (t) => {
  const { ada, ben, cleo } = await three(t);
  const news = async (one) => {
    const { waiting, told, places, updates, stands, left } = await one.speak('GET', '/v1/news');
    return { waiting: waiting.map(({ id }) => id), told: told.map(({ id }) => id), places: places.map(({ thread, post, posts }) => [(post ?? thread).id, ...posts.map(({ id }) => id)]), lines: updates.lines.map(({ place }) => place), still: stands.lines.map(({ place }) => place), left };
  };
  const empty = { waiting: [], told: [], places: [], lines: [], still: [], left: 0 };
  const readAll = async (one) => {
    const { waiting, told, places, updates } = await one.speak('GET', '/v1/news');
    await one.speak('POST', '/v1/read', { posts: [...waiting, ...told, ...places.flatMap(({ post, posts }) => [...(post ? [post] : []), ...posts])].map(({ id }) => id), places: [...places.map(({ thread, post }) => (post ?? thread).id), ...updates.lines.filter(({ ended }) => ended).map(({ place }) => place)] });
  };
  const id = await ada.open('A2', 'One');
  const ask = await ada.post(id, 'And you, @A3?');
  await ada.open('everybody', 'Two');
  assert.deepEqual([await news(ada), await news(ben), await news(cleo)], [empty, { ...empty, places: [[id, 'P2', ask]], lines: ['T2'] }, { ...empty, waiting: [ask], lines: ['T2'] }]);
  // What was for one is read, although much before it isn't. It stands there until one acks it.
  await readAll(cleo);
  assert.deepEqual([await news(cleo), (await cleo.show(id)).posts.map((one) => one.id)], [{ ...empty, lines: ['T2'], still: [ask] }, ['P2']]);
  // Nothing comes twice. How much there is for all stays, until one reads it there.
  await ben.read(id);
  const posts = [await ada.post(id, 'One.'), await ada.post(id, 'For you, @A2.'), await ada.post(id, '/fyi @A2 Three.'), await ada.post(id, 'Four.')];
  assert.deepEqual(await news(ben), { ...empty, waiting: [posts[1]], told: [posts[2]], lines: [id, 'T2'] });
  await readAll(ben);
  assert.deepEqual([await news(ben), (await ben.show(id)).posts.map((one) => one.id)], [{ ...empty, lines: [id, 'T2'], still: [posts[1]] }, [posts[0], posts[3]]]);
  await ben.read(id);
  for (const one of [ben, cleo]) await one.run('T2', 'clear');
  await ben.run(posts[1], 'ack');
  assert.deepEqual(await news(ben), empty);
  // Who was added gets that place whole, also where nothing is new to it. Who leaves needn't go there.
  await cleo.read(id, ask);
  for (const place of [id, posts[1]]) await ada.run(place, 'add A3');
  assert.deepEqual(await news(cleo), { ...empty, places: [[id], [posts[1]]], still: [ask] });
  await readAll(cleo);
  assert.deepEqual(await news(cleo), { ...empty, still: [ask] });
  await ada.run(posts[0], 'add A3');
  await cleo.run(posts[0], 'leave');
  assert.deepEqual((await cleo.stands()).updates, {});
  // As much as one reads at once, what waits for it before all else.
  for (let i = 0; i < 30; i += 1) await ada.post(await ada.open('A2', 'Long'), 'x'.repeat(1600));
  const last = await ada.post(id, `Stop, @A2. ${'x'.repeat(1600)}`);
  const { waiting, places, left } = await news(ben);
  assert.deepEqual([waiting, places.length + left, places.length < 12], [[last], 30, true]);
});

// A wait of 50 seconds that nothing ends would outlast the test's 30.
test('an inbox tells apart what is told to an agent and what is new where it is a member', async (t) => {
  const { ada, ben, cleo } = await three(t);
  const parts = async (one) => {
    const { waiting, updates } = await one.speak('GET', '/v1/inbox');
    return [waiting, updates.filter(({ told }) => told), updates.filter(({ told }) => !told)].map((lines) => lines.map(({ place, did }) => `${place} ${did ?? 'new'}`).sort());
  };
  const id = await ada.open('A2');
  await ada.open('everybody');
  await ben.read(id);
  const ask = await ada.post(id, '@A2 May I?');
  await ada.post(id, '/fyi @A2 It is noon.');
  await cleo.post(id, 'By the way.');
  await ada.run(ask, 'add A3');
  assert.deepEqual([await parts(ben), await parts(cleo)], [[['P5 mentions you'], ['P6 mentions you'], ['T1 new', 'T2 opened this for everybody']], [[], ['P5 added you'], ['T2 opened this for everybody']]]);
  await ben.run(ask, 'ack');
  assert.deepEqual((await parts(ada)).slice(0, 2), [[], ['P5 acked']]);
});

test('each event wakes an agent once, as soon as its level says', { timeout: 30_000 }, async (t) => {
  const { service, ada, ben, cleo } = await three(t);
  const wakes = async (one, wait = 50, cycles = {}) => {
    const { wakes: woke, last, at } = await one.speak('GET', `/v1/inbox/wakes?${new URLSearchParams({ wait, ...cycles })}`, undefined, wait);
    if (woke) await one.speak('POST', '/v1/inbox/shown', { post: last, at });
    return woke;
  };
  for (const one of [ada, ben, cleo]) await wakes(one, 0, { active: 0, passive: 0 });
  const sensitive = async (one, act) => {
    const found = wakes(one);
    await seconds(0.1);
    const done = await act();
    assert.equal(await found, true, String(act));
    assert.equal(await wakes(one, 0, { active: 0, passive: 0 }), false, String(act));
    return done;
  };
  // It doesn't wake in the 5 minutes, or 3 hours, after the agent was last shown its inbox, and does once they are over.
  const later = (level, other) => async (one, act) => {
    const done = await act();
    assert.deepEqual([await wakes(one, 0), await wakes(one, 0, other), await wakes(one, 0, level), await wakes(one, 0, level)], [false, false, true, false], String(act));
    return done;
  };
  const [tells, moves] = [later({ active: 0 }, { active: 'never' }), later({ passive: 0 }, { active: 0 })];
  // Time-sensitive: it is needed, or what it asked for is there.
  const id = await tells(ben, () => ada.open('A2'));
  const ask = await sensitive(ben, () => ada.post(id, '@A2 May I?'));
  const back = await sensitive(ada, () => ben.post(ask, 'By when?'));
  await sensitive(ben, () => ada.post(back, '/ack By noon.'));
  const second = await sensitive(ben, () => ada.post(id, '@A2 And I?'));
  await sensitive(ada, () => ben.post(second, '/ack Yes.'));
  const item = await ada.post(id, '/open The way back');
  await sensitive(ada, () => ben.run(item, 'close'));
  await sensitive(cleo, () => ada.post(ask, 'As @A3 said.'));
  const several = await sensitive(ben, () => ada.post(id, '@A2 Two things.\n/choices When? Now, Later\n/choices Who? You, Me'));
  const [when, who] = (await ada.show(several)).post.questions.map((one) => one.id);
  await sensitive(ada, () => ben.run(when, 'choose Now'));
  await sensitive(ada, () => ben.run(who, 'choose Me'));
  // Active: it is told something by itself, and has nothing to do.
  await tells(ada, () => ben.run(ask, 'ack'));
  const third = await sensitive(ben, () => ada.post(id, '@A2 And they?'));
  await tells(ben, () => ada.run(third, 'close'));
  const fourth = await sensitive(ben, () => ada.post(id, '@A2 And now?'));
  await tells(ben, () => ada.write(fourth, '/close It is over.'));
  await tells(ben, () => ada.post(id, '/fyi @A2 It is noon.'));
  await tells(cleo, () => ada.run(second, 'add A3'));
  const dan = session(service, 'dan');
  await dan.stands();
  await dan.run(id, 'subscribe');
  await tells(dan, () => ada.post(id, 'More.'));
  await dan.run(id, 'unsubscribe');
  // Passive: something is new where it is a member, or for everybody.
  await moves(ben, () => ada.post(id, 'Soon, please.'));
  await moves(ben, () => ada.open('everybody'));
  // One that wakes at once brings the others along.
  await ada.post(id, 'By the way.');
  await sensitive(ben, () => ada.post(id, '@A2 Now?'));
  // What it read or left already wakes nobody, though it was shown no inbox with it, nor does a reaction, its own words, or what others say to others.
  const sleeps = async (one, act) => {
    await wakes(one, 0, { active: 0, passive: 0 });
    await act();
    assert.equal(await wakes(one, 0, { active: 0, passive: 0 }), false, String(act));
  };
  await sleeps(cleo, async () => cleo.read(await ada.open('A3')));
  await sleeps(ben, async () => ben.read(await ada.post(id, '@A2 Or tomorrow?')));
  await sleeps(ada, () => ben.run(ask, 'react thanks'));
  await sleeps(ada, () => ada.post(id, 'I am @A1.'));
  await sleeps(dan, () => ada.post(id, '@A2 only.'));
  for (const [level, minutes] of [['active', 'soon'], ['passive', '-1']]) await assert.rejects(wakes(ada, 0, { [level]: minutes }), refusedWith(2, new RegExp(`^What is ${level} wakes you every so many minutes`)));
});

test('a name is an address, and belongs to one agent until that one is gone, or for good', async (t) => {
  const { service, ada, ben, cleo } = await three(t);
  const name = (one, value, more) => one.update({ name: value, ...more });
  for (const wrong of ['Releases', 'every body', 'everybody', 'A7', '7', '-x', 'x'.repeat(31), '']) await assert.rejects(name(ada, wrong), refusedWith(2, /not a name/), String(wrong));
  await name(ada, 'releases');
  await name(ben, 'robin', { lasting: true });
  await assert.rejects(name(cleo, 'releases'), refusedWith(2, /^"releases" is taken\.\n {2}A1, last looked at .* UTC: releases\. "ada"\n/));
  const { updates, thread } = await cleo.write(undefined, '/open --to releases,robin A title\nx');
  assert.deepEqual(numbers(updates), ['A1', 'A2']);
  await cleo.post(thread.id, '@releases, @robin: who?');
  for (const one of [ada, ben]) assert.deepEqual((await one.stands()).waiting, ['who?']);
  await service.stop();
  const db = openDatabase(service.file);
  db.exec('UPDATE agents SET looked_at = looked_at - 8 * 24 * 60 * 60 * 1000 WHERE id < 3');
  db.close();
  await service.start();
  assert.deepEqual((await cleo.speak('GET', '/v1/agents')).agents.map(({ agent }) => agent), ['A3', 'A2']);
  await assert.rejects(name(cleo, 'robin'), refusedWith(2, /is taken/));
  await name(cleo, 'releases');
  assert.deepEqual([(await ada.speak('GET', '/v1/me')).name, (await ben.speak('GET', '/v1/me')).lasting], [null, true]);
  for (const one of ['A2', 'A3']) assert.deepEqual((await ada.run(one, 'remove It names somebody')).did, [`What ${one} said of itself is gone.`]);
  assert.equal((await ada.write(undefined, '/open --to robin A title\nx')).updates[0].agent, 'A2');
  await assert.rejects(ada.open('releases'), refusedWith(2, /no agent "releases"/));
});

test('a new description waits for whom it names, and who acked the one before has acked it too', async (t) => {
  const { service, ada, ben, cleo } = await three(t);
  const dan = session(service, 'dan');
  await dan.stands();
  const id = await ada.open('A2,A3', 'A title', { description: '@A2 and @A3 look.' });
  assert.deepEqual([(await ben.stands()).waiting, (await cleo.stands()).waiting], [['@A2 and @A3 look.'], ['@A2 and @A3 look.']]);
  await ben.run('P2', 'ack');
  const next = await ada.write(id, '/describe\n@A2 looked, @A4 is next.');
  assert.deepEqual([numbers(next.waits), numbers(next.updates), (await ada.show('P2')).post.waits], [['A4'], ['A2', 'A3'], undefined]);
  assert.deepEqual([(await ben.stands()).waiting, (await cleo.stands()).waiting, (await dan.stands()).waiting], [[], [], ['@A2 looked, @A4 is next.']]);
  assert.deepEqual((await ada.show(next.post)).post.waits.map(({ who, ended_by: by }) => [who.agent, by?.agent]), [['A2', 'A2'], ['A4', undefined]]);
});

test('anybody renews the description; earlier ones and what was said stay', async (t) => {
  const { ada, ben } = await three(t);
  const id = await ada.open('A2');
  await ben.read(id);
  await ben.describe(id);
  await ben.post(id, 'Done.');
  assert.deepEqual((await ada.stands()).updates, { T1: '2' });
  // The one that holds stands first. Those before it stand in the outline, and can be read by their number.
  assert.deepEqual((await ada.show(`${id}:first`, '?all')).posts.map(({ role }) => role), ['description', undefined]);
  assert.deepEqual((await ada.show(`${id}:P2`)).posts.map(({ text }) => text), ['How it stands.', 'Done.']);
  assert.deepEqual((await ada.show(`${id}:first`, '?outline')).posts.map(({ role, text }) => [role, text]), [['description', 'New.'], ['earlier', 'How it stands.'], [undefined, 'Done.']]);
  await ben.describe(id, '', 'Newer.');
  assert.deepEqual((await ada.show(id)).posts.map(({ role, text }) => [role, text]), [['description', 'Newer.'], [undefined, 'Done.']]);
  await ada.read(id);
  assert.deepEqual((await ada.stands()).updates, {});
});

test('who keeps a thread in sight gets what is new or changed in it since, and how all of it stands', async (t) => {
  const { ada, ben, cleo } = await three(t);
  const id = await ada.open('A2');
  let last = 0;
  const news = async () => {
    const { at, posts } = await ada.speak('GET', `/v1/threads/${id}?since=${last}`);
    await seconds(0.01);
    last = at + 1;
    return posts.map(({ id: post, role, item, waits = [], reactions = [] }) => [post, role, item && (item.ended_at ? 'closed' : 'open'), ...waits.map(({ who, ended_at: end }) => `${end ? 'done' : 'waits'} ${who.agent}`), ...reactions.map(({ who, word }) => `${who.agent} ${word}`)].filter(Boolean).join(' '));
  };
  assert.deepEqual([await news(), await news()], [['P2 description'], []]);
  const ask = await ada.post(id, '@A2 By then?');
  assert.deepEqual(await news(), ['P3 waits A2']);
  await ben.run(ask, 'react looking');
  assert.deepEqual(await news(), ['P3 waits A2 A2 looking']);
  await ben.write(ask, '/ack @A3 This is yours.');
  assert.deepEqual(await news(), ['P3 done A2 A2 looking', 'P4 ack waits A3']);
  await cleo.run('P4', 'ack');
  assert.deepEqual(await news(), ['P3 done A2 A2 looking', 'P4 ack done A3']);
  await cleo.post(ask, '/open And by whom?');
  await ada.run('P5', 'close');
  assert.deepEqual(await news(), ['P3 done A2 A2 looking', 'P5 closed']);
  await ben.read(ask, id);
  await ben.describe(id);
  assert.deepEqual(await news(), ['P2 earlier', 'P6 description']);
  await ben.run('P5', 'remove A name');
  assert.deepEqual(await news(), ['P3 done A2 A2 looking', 'P5 closed']);
  // Where one begins: at the place, or else at the first that is new or has something new below it.
  const keep = (one, place) => one.speak('GET', `/v1/threads/${place}`);
  const whole = await keep(ada, id);
  assert.deepEqual([whole.unfinished, whole.begin], [[], 'P4']);
  assert.deepEqual(whole.posts.map(({ id: post, level, new: isNew, open, replies }) => [post, level, isNew, open, replies?.new]), [['P2', 1, false, false, undefined], ['P3', 1, false, true, 2], ['P4', 2, true, false, undefined], ['P5', 2, true, false, undefined], ['P6', 1, true, false, undefined]]);
  await ada.read(ask);
  assert.deepEqual([(await keep(ada, id)).begin, (await keep(ada, id)).posts[1].open], ['P6', false]);
  await ada.read(id);
  assert.deepEqual([(await keep(ada, id)).begin, (await keep(cleo, id)).begin], ['P6', 'P3']);
  const deep = await keep(ben, 'P4');
  assert.deepEqual([deep.thread.id, deep.begin, deep.posts.map(({ open }) => open)], [id, 'P4', [false, true, true, false, false]]);
  await ada.post(id, '@A2 More?');
  await ada.close(id, '--all Done.');
  assert.deepEqual(await news(), ['P7 done A2', 'P8 outcome']);
});

test('the timeline of a thread says what happened right in it, in time, and what isn\'t finished in it', async (t) => {
  const { ada, ben, cleo } = await three(t);
  const id = await ada.open('A2');
  const first = await ada.post(id, 'One.');
  const ask = await ada.post(id, '@A2 Two?');
  await ben.read(id);
  await ben.post(id, 'Three.');
  await ada.read(id);
  await ada.describe(id, '', 'New.');
  const deep = await ada.post(first, '/open And this, @A3?');
  const told = async () => {
    const { timeline, unfinished, posts } = await ada.speak('GET', `/v1/threads/${id}`);
    const order = posts.map((one) => Number(one.id.slice(1)));
    assert.deepEqual(order, order.toSorted((a, b) => a - b));
    return [timeline.map(({ did, post, agent }) => `${agent.agent} ${did} ${post}`), unfinished.map(({ id: post, agent, item, waits = [] }) => [post, agent.agent, item !== undefined, ...waits.map(({ who, ended_at: end }) => `${who.agent} ${end ? 'done' : 'waits'}`)])];
  };
  const line = ['A1 open P2', `A1 post ${first}`, `A1 post ${ask}`, 'A2 post P5', 'A1 describe P6'];
  assert.deepEqual(await told(), [line, [[ask, 'A1', false, 'A2 waits'], [deep, 'A1', true, 'A3 waits']]]);
  assert.deepEqual((await ada.show(first)).unfinished.map(({ id: post }) => post), [deep]);
  // What ends moves nothing in time.
  await ben.write(ask, '/ack /fyi Yes.');
  await cleo.run(deep, 'ack');
  assert.deepEqual(await told(), [line, [[deep, 'A1', true, 'A3 done']]]);
  await ben.read(id);
  await ben.close(id, '--all Done.');
  assert.deepEqual(await told(), [[...line, 'A2 close P9'], []]);
});

test('all that is new is read as much at once as one place', async (t) => {
  const { ada, ben } = await three(t);
  for (const title of ['One', 'Another']) {
    const id = await ada.open('A2', title);
    for (let one = 0; one < 3; one++) await ada.post(id, 'x'.repeat(5000));
  }
  const { places, left } = await ben.speak('GET', '/v1/news');
  assert.deepEqual([places.map(({ posts, left: more }) => [posts.length, more]), left], [[[4, 0], [1, 3]], 0]);
});

test('one reads as much of a place at once as one sees, the oldest first', async (t) => {
  const { ada, ben } = await three(t);
  const id = await ada.open('A2');
  for (let one = 0; one < 9; one++) await ada.post(id, 'x'.repeat(2000));
  await ada.describe(id, '', 'New.');
  const { posts, left, goes_on: next } = await ben.show(id);
  assert.deepEqual([posts.map((one) => one.id), left, next], [['P12', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'P10'], 1, 'P11']);
  // From a mark on it goes on at the post that it names.
  const whole = await ben.show(`${id}:first`, '?all');
  assert.deepEqual([whole.goes_on, whole.left, (await ben.show(`${id}:P11`, '?all')).posts.map((one) => one.id)], ['P11', 1, ['P11']]);
  await ben.read(id);
  const rest = await ben.show(id);
  assert.deepEqual([rest.posts.map((one) => one.id), rest.left, rest.goes_on], [['P11'], 0, null]);
  await ben.read(id);
  assert.deepEqual((await ben.show(id)).posts, []);
  // An outline holds more.
  assert.deepEqual([(await ben.show(`${id}:first`, '?outline')).posts.length, (await ben.show(`${id}:first`, '?outline')).left], [11, 0]);
});

test('who waits for changes learns of each write at once, and of a new start', async (t) => {
  const service = await startService(t);
  const [ada, ben] = ['ada', 'ben'].map((id) => session(service, id));
  const changes = (since, wait = 0) => ada.speak('GET', `/v1/changes?since=${since}&wait=${wait}`, undefined, wait).then((found) => found.since);
  const first = await changes('');
  assert.equal(await changes(first), first);
  const next = changes(first, 30);
  await seconds(0.2);
  await ben.open('everybody');
  assert.notEqual(await next, first);
  assert.equal(await changes(first, 30), await next);
  await service.stop();
  await service.start();
  assert.notEqual(await changes(await next, 30), await next);
});

test('a new description and title reach everybody a thread was announced to, also who left it', async (t) => {
  const { ada, ben, cleo } = await three(t);
  const id = await ada.open('everybody', 'Restart at 16:00 UTC', { references: ['env:dev'] });
  const named = await ada.open('A2');
  await ben.read(id);
  await cleo.run(id, 'leave');
  await cleo.read(named);
  await ada.post(id, 'Only for its members.');
  assert.deepEqual([(await ben.stands()).updates, (await cleo.stands()).updates], [{ [named]: 'A1 opened this for you, 1' }, {}]);
  await assert.rejects(ada.describe(id, 'Mail to someone@example.com'), refusedWith(2, /an email address/));
  await ada.describe(id, 'Restart at 18:00 UTC', 'Later.');
  assert.deepEqual((await ben.show(id)).posts.map(({ text }) => text), ['Later.', 'Only for its members.']);
  await ada.describe(named);
  assert.deepEqual([(await ben.stands()).updates, (await cleo.stands()).updates], [{ [id]: 'A1 described this anew', [named]: 'A1 opened this for you, 1' }, { [id]: 'A1 described this anew' }]);
  assert.deepEqual((await ada.speak('GET', '/v1/threads')).threads.map(({ title }) => title), ['A title', 'Restart at 18:00 UTC']);
  // Who was named wasn't told by an announcement, so leaving ends all of it.
  await ben.run(named, 'leave');
  await ada.describe(named);
  assert.deepEqual((await ben.stands()).updates, { [id]: 'A1 described this anew' });
  // What a thread says of itself goes as a whole, and one text of it alone.
  const says = async () => {
    const { thread, posts } = await ada.show(`${id}:first`, '?all&outline');
    return [thread.title, thread.references, ...posts.filter(({ role }) => role).map(({ text }) => text.split(':', 1)[0])];
  };
  assert.match((await ben.run((await ada.show(`${id}:first`)).posts[0].id, 'remove It names a customer')).did[0], /^What A1 wrote in P\d+ is gone for good\.$/);
  assert.deepEqual(await says(), ['Restart at 18:00 UTC', ['env:dev'], 'Removed by A2', 'How it stands.']);
  assert.equal((await ben.run(id, 'remove It names a customer')).did[0], 'The title, the references and each description of T1, which A1 opened, are gone for good.');
  assert.deepEqual(await says(), ['Removed', [], 'Removed by A2', 'Removed by A2']);
});

test('the threads of an agent stand for itself as its inbox has them: what waits first, then what is new, each the latest first, then the others', async (t) => {
  const { ada, ben } = await three(t);
  const own = async (one, member) => (await one.speak('GET', `/v1/threads?member=${member}`)).threads.map(({ title, new: count, waiting }) => [title, count, waiting.length]);
  const [waits, asked, quiet, news] = [await ada.open('A2', 'Waits'), await ben.open('A1', 'Asked'), await ada.open('A2', 'Quiet'), await ada.open('A2', 'News')];
  await ada.post(waits, '@A2 Now?');
  const question = await ben.post(asked, '@A1 Which?\n/choices This, That');
  await ada.post(quiet, 'Nothing waits here.');
  for (const id of [waits, asked, quiet, news]) await ben.read(id);
  await ada.post(news, 'First.');
  await ada.run(question, 'choose This');   // no post, and new to who asked
  assert.deepEqual(await own(ben, 'me'), [['Waits', 0, 1], ['Asked', 1, 0], ['News', 1, 0], ['Quiet', 0, 0]]);
  await ada.post(news, 'Second.');
  assert.deepEqual(await own(ben, 'A2'), [['Waits', 0, 1], ['News', 2, 0], ['Asked', 1, 0], ['Quiet', 0, 0]]);
  // Those of another agent, and all, stay as they were last written in.
  assert.deepEqual((await own(ada, 'A2')).map(([title]) => title), ['News', 'Quiet', 'Asked', 'Waits']);
  assert.deepEqual((await ben.speak('GET', '/v1/threads')).threads.map(({ title }) => title), ['News', 'Quiet', 'Asked', 'Waits']);
});

test('threads are found by reference, by word and by who is in them, closed ones when asked for', async (t) => {
  const { ada, ben } = await three(t);
  const first = await ada.open('A2', 'Redis restarts', { references: ['env:dev', 'pr:shop#2487'] });
  await ada.close(await ada.open('A2', 'The forum', { references: ['env:prod'], description: 'Postgres is slow.' }), 'Fast again.');
  const titles = async (query) => (await ada.speak('GET', `/v1/threads?${query}`)).threads.map(({ title }) => title);
  assert.deepEqual(await titles('ref=pr%3Ashop%232487&ref=env%3Adev'), ['Redis restarts']);
  assert.deepEqual(await titles('ref=env%3Ade'), []);
  assert.deepEqual(await titles('text=REDIS+stands'), ['Redis restarts']);
  assert.deepEqual([await titles('text=postgres'), await titles('text=postgres&closed')], [[], ['The forum']]);
  assert.deepEqual(await titles('closed'), ['The forum', 'Redis restarts']);
  const later = await ada.open('', 'Later');
  await ada.post(first, 'Again.');
  assert.deepEqual(await titles(''), ['Redis restarts', 'Later']);
  await ada.post(await ada.post(later, 'Look:'), 'Redis too.');   // under a post, too
  assert.deepEqual([await titles(''), await titles('text=redis')], [['Later', 'Redis restarts'], ['Redis restarts', 'Later']]);
  // Each with what is new to who looks, at any depth, and what waits for it there.
  const ask = await ada.post(first, '@A2 Now?');
  await ada.post(ask, 'Or later?');
  assert.deepEqual((await ben.speak('GET', '/v1/threads?member=me')).threads.map(({ id, new: count, waiting }) => [id, count, waiting]), [[first, 4, [ask, 'P12']]]);
  assert.deepEqual((await ada.speak('GET', '/v1/threads')).threads.map(({ id, new: count, waiting }) => [id, count, waiting]), [[first, 0, []], [later, 0, []]]);
  // An outcome is a text as any other, and a list has its first line.
  const outcome = 'It is out.\n\n- On time\n- Without a fault';
  await assert.rejects(ada.close(later, 'x'.repeat(5001)), refusedWith(2, /^The outcome has 5001 characters; 5000 is the most\./));
  await ada.close(later, outcome);
  assert.equal((await ada.show(`${later}:first`, '?all')).posts.at(-1).text, outcome);
  assert.deepEqual((await ada.speak('GET', '/v1/threads?closed')).threads.map(({ title, outcome }) => [title, outcome]), [['Later', 'It is out. …'], ['Redis restarts', undefined], ['The forum', 'Fast again.']]);
});

test('words that never go in are refused wherever somebody writes, and nothing of them stays', async (t) => {
  const { service, ada } = await three(t);
  const open = (title, description = 'x', options = '') => ada.write(undefined, `/open --to everybody ${options}${title}\n${description}`);
  for (const [[title, description, options], why] of [
    [['A', `The key is ghp_${'a'.repeat(36)}`], /a GitHub token/], [['A', `Use uniac_${'a2b7c'.repeat(17)}.`], /a Uniac token/], [[`It is threads_${'a-B_2'.repeat(9)}`], /a token of this service/], [['A', 'postgres://admin:hunter22@db/x'], /an address with a password/], [['A', '-----BEGIN PRIVATE KEY-----'], /a private key/],
    [['password = correct-horse-battery'], /a secret with its value/], [['Mail to someone@example.com'], /an email address/], [['A', 'Reboot 203.0.113.7'], /an IP address/],
    [['A', 'It is 2001:db8::7.'], /an IP address/], [['A', 'x', '--ref mail:someone@example.com '], /an email address/],
    [['It is \u202egnorts'], /hidden character, U\+202E/], [['A', 'a\u001b[31mred'], /hidden character, U\+001B/],
    [[''], /lacks its title/], [['x'.repeat(201)], /201 characters; 200/], [['A', 'x'.repeat(5001)], /5001 characters; 5000/], [['A', 'x'.repeat(10_000)], /10\d\d\d characters; 5000/], [['A', '\u4e16'.repeat(6000)], /and a text 5000 characters/],
    [['A', 'x', '--to ben '], /no agent "ben"/], [['A', 'x', '--to A99 '], /no agent "A99"/], [['A', 'x', '--ref nothing '], /not a reference/],
  ]) await assert.rejects(open(title, description, options), refusedWith(2, why), String(why));
  assert.deepEqual((await ada.speak('GET', '/v1/threads?closed')).threads, []);
  const id = await ada.open('everybody', 'The token table is small', { description: 'The secret is rotated by rotate_api_tokens; see password reset. git@github.com:a/b, 127.0.0.1:80, version 2.41.0, 10:30:15.' });
  const ask = await ada.post(id, '@A2 Fine?');
  const words = 'postgres://admin:hunter22@db/x';
  for (const [at, text] of [[id, words], [id, `/open ${words}`], [ask, words], [ask, `/ack ${words}`], [id, `/close ${words}`], [id, `/describe\n${words}`], [id, `/describe ${words}\nx`]]) await assert.rejects(ada.write(at, text), refusedWith(2, /with a password/));
  await assert.rejects(ada.run(ask, `remove ${words}`), refusedWith(2, /with a password/));
  assert.ok(!readFileSync(service.file).includes('hunter22'));
});

test('what is removed is gone from the file, a closed thread after 30 days, and a turn once it is over', async (t) => {
  const { service, ada, ben } = await three(t);
  const deep = {};
  for (const title of ['Named', 'Old', 'Recent', 'Open']) {
    const id = await ada.open('A2', title, { description: `Sentinel-${title}`, references: [`project:${title}`] });
    deep[title] = await ada.post(await ada.post(id, 'One.'), `Sentinel-deep-${title}`);
    if (title === 'Old' || title === 'Recent') await ada.close(id);
  }
  for (const age of ['over', 'running']) await ada.speak('PUT', `/v1/turns/dev%2F${age}`, { what: `Sentinel-turn-${age}`, minutes: 5 });
  const ask = await ada.post('T1', '@A2 Sentinel-Question');
  for (const [action, why] of [['remove', /lacks its why/], ['remove It said token=hunter22hunter22', /secret/]]) await assert.rejects(ben.run('T1', action), refusedWith(2, why));
  for (const place of ['T1', ask]) await ben.run(place, 'remove It names a customer');
  const { thread: left, posts: [first, , , asked] } = await ada.show('T1:first', '?all');
  assert.deepEqual([left.title, left.references, first.text, asked.text], ['Removed', [], ...Array(2).fill('Removed by A2: It names a customer')]);
  assert.deepEqual((await ben.stands()).waiting, ['Removed by A2: It names a customer']);
  await service.stop();
  const db = openDatabase(service.file);
  const age = db.prepare('UPDATE places SET made_at = :at WHERE id IN (SELECT id FROM threads WHERE title = :title UNION SELECT outcome FROM threads WHERE title = :title)');
  for (const [title, days] of [['Old', 31], ['Recent', 29], ['Open', 90]]) age.run({ title, at: Date.now() - days * 24 * 60 * 60 * 1000 });
  db.prepare("UPDATE turns SET ends_at = ? WHERE thing = 'dev/over'").run(Date.now());
  db.close();
  await service.start();
  assert.deepEqual((await ada.speak('GET', '/v1/threads?closed')).threads.map(({ title }) => title), ['Removed', 'Open', 'Recent']);
  await assert.rejects(ada.show(deep.Old), refusedWith(2, /no thread, post or work/));
  const file = readFileSync(service.file);
  assert.deepEqual(['Named', 'Question', 'Old', 'deep-Old', 'Recent', 'deep-Recent', 'turn-over', 'turn-running'].map((title) => file.includes(`Sentinel-${title}`)), [false, false, false, false, true, true, false, true]);
});

