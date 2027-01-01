import assert from 'node:assert/strict';
import { test } from 'node:test';
import { opening } from '../../service/line.mjs';
import { bundle } from './bundle.mjs';

const load = await bundle(`import { renderToStaticMarkup } from 'react-dom/server'; import { ThreadView } from './thread'; import { WorkView } from './work';
  export const render = (props) => renderToStaticMarkup(props.thread.work ? <WorkView {...props} /> : <ThreadView {...props} />);`);
const agent = { agent: 'A1', name: 'ada', title: 'Ada' };

/** A thread with these posts as the page shows it, with the replies under the open ones. */
function shows(given, open = [], { calls = [], its = {}, ...more } = {}) {
  const posts = given.map((post) => ({ opens: opening(post.text ?? ''), size: post.text?.length, ...post }));
  const [{ at }] = posts;
  const under = Map.groupBy(posts, (post) => post.under);
  const thread = { head: { id: 'T1', title: 'A thread', opener: agent, opened_at: at, closed_at: more.closed_at ?? null, references: [] }, members: [], standsAt: () => ({ member: true, subscribed: [] }), upFrom: (id) => [id], marks: [], news: new Set(), unread: new Set(), open: new Set(open), calls: new Set(calls), under, posts: new Map(posts.map((post) => [post.id, post])), ...its };
  return load().render({ thread, descriptions: [], sending: [], failed: null, me: undefined, begun: new Map(), act: () => null, reactions: ['looking'], refused: null, isPinned: true, line: [], went: null, closes: new Set(), isTheirs: () => false, giving: null, adding: null, ...more });
}

test('a post whose words are on their way says whose it is and how it begins, as high as they will be, and offers nothing yet', () => {
  const shown = (width) => shows([{ id: 'P1', under: 'T1', at: 0, agent, text: undefined, opens: 'The logo …', size: 900, waits: [{ who: agent, ended_at: null }] }, { id: 'P2', under: 'T1', at: 0, agent, text: 'It is live.' }], [], width);
  const [, first, second] = /P1<([^]*)P2<([^]*)/.exec(shown());
  assert.match(first, /<p class="coming" style="--lines:10"><span class="one-line">The logo …<\/span><\/p>/);
  assert.deepEqual([first, second].map((one) => [/>Reply</.test(one), /x-prose/.test(one)]), [[false, false], [true, true]]);
});

test("a post stands under the reader's own day, and pointing at its time also says it in UTC", (t) => {
  const { TZ } = process.env;
  t.after(() => { if (TZ === undefined) delete process.env.TZ; else process.env.TZ = TZ; });
  t.mock.method(Date, 'now', () => Date.UTC(2026, 11, 28, 20));
  for (const [zone, at, day, clock, utc] of [
    ['America/Los_Angeles', Date.UTC(2026, 11, 28, 4, 35), '27 December', '20:35', '04:35'],
    ['Asia/Tokyo', Date.UTC(2026, 11, 27, 16, 5), '28 December', '01:05', '16:05'],
  ]) {
    process.env.TZ = zone;
    assert.match(shows([{ id: 'P1', under: 'T1', at, agent, text: 'Now.' }]), new RegExp(`<x-timelineday>${day}</x-timelineday>[^]* title="${day}, ${clock} · ${utc} UTC">${clock}</time>`), zone);
  }
});

test('the replies under each post are shown or folded, and each knows how deep it stands', () => {
  const posts = ['T1', 'P1', 'P2', 'P3', 'P4', 'P5'].map((under, i) => ({ id: `P${i + 1}`, under, at: 0, agent, text: `Text ${i + 1}.`, ...(i < 5 && { replies: { count: 5 - i, last: { agent, at: 0 } } }) }));
  const depths = (open) => [...shows(posts, open).matchAll(/<li id="(P\d)" class="said reply" style="--level:(\d)">/g)].map(([, id, level]) => [id, level]);
  assert.deepEqual(depths([]), []);
  const all = ['P1', 'P2', 'P3', 'P4', 'P5'];
  assert.deepEqual(depths(all), [['P2', '2'], ['P3', '3'], ['P4', '4'], ['P5', '4'], ['P6', '4']]);
  assert.deepEqual([depths(['P2', 'P3']), depths(['P1', 'P3', 'P4', 'P5']), depths(['P1', 'P2', 'P3', 'P5'])], [[], [['P2', '2']], [['P2', '2'], ['P3', '3'], ['P4', '4']]]);
  // Each head says how much stands below it, whether that is shown, and whether something there waits for the person, with a dot beside its number.
  const html = shows(posts, all.filter((id) => id !== 'P3'), { calls: ['P1', 'P2'] });
  assert.deepEqual([...html.matchAll(/class="link fold" aria-expanded="(true|false)" aria-label="([^"]*)">/g)].map(([, open, says]) => [open, says]), [['true', '5 below, and something there waits for you'], ['true', '4 below, and something there waits for you'], ['false', '3 below']]);
  assert.deepEqual([...html.matchAll(/<a class="number quiet" href="#\/(P\d)">(<span class="below-calls"><\/span>)?/g)].map(([, id, dot]) => [id, !!dot]), [['P1', true], ['P2', true], ['P3', false]]);
  assert.match(shows(posts, ['P1']), /<button type="button" class="link replied">4<!-- --> replies|<button type="button" class="link replied">4 replies/);
});

test('a reaction is its picture, which says its word, and one without a picture is the word itself', () => {
  const html = shows([{ id: 'P1', under: 'T1', at: 0, agent, text: 'Read.', reactions: [{ who: agent, word: 'looking', at: 0 }, { who: agent, word: 'agree', at: 0 }, { who: agent, word: 'odd', at: 0 }] }], [], { reactions: ['looking', 'odd'] });
  const inside = (pattern) => [...html.matchAll(pattern)].map(([, title, shown]) => [title.replace(/:.*/, ''), shown]);
  const picture = (word, sign) => `<span role="img" aria-label="${word}">${sign}</span>`;
  assert.deepEqual(inside(/class="reaction"[^>]* title="([^"]*)">(.*?)<span class="reaction__whose">/g), [['looking', picture('looking', '👀')], ['agree', picture('agree', '👍')], ['odd', 'odd']]);
  assert.deepEqual(inside(/<button type="button" title="([^"]*)">(.*?)<\/button>/g), [['looking', picture('looking', '👀')], ['odd', 'odd']]);
});

test('a post asks until the person has answered all of it, that is settled, or the thread is closed', () => {
  const [me, other] = [['A9', 'robin'], ['A2', 'ben']].map(([number, name]) => ({ agent: number, name, title: name }));
  const question = (id, by = [], more = {}) => ({ id, question: `${id}?`, several: false, options: [{ words: 'Tonight', by }, { words: 'Not yet', by: [] }], ...more });
  const wait = (who, ended_at = null) => ({ who, ended_at, ended_by: ended_at && who, said: null });
  const post = (questions, more = {}) => ({ id: 'P1', under: 'T1', at: 0, agent, text: 'Which?', questions, settled: false, ...more });
  /** How many questions have options to press, how many are one line, and what one can do beside that. */
  const asks = (one, more = {}) => {
    const html = shows([one], [], { me, ...more });
    return [html.match(/to-choose/g)?.length ?? 0, html.match(/ask--short/g)?.length ?? 0, html.includes('Answer in your own words'), /<x-button[^>]*>Ack</.test(html)];
  };
  const mine = { waits: [wait(me), wait(other)], yours: true };
  assert.deepEqual(asks(post([question('C2'), question('C3')], mine)), [2, 0, true, true]);
  assert.deepEqual(asks(post([question('C2', [me]), question('C3')], mine)), [2, 0, true, true]);
  assert.deepEqual(asks(post([question('C2', [me]), question('C3', [me, other])], { waits: [wait(me, 1), wait(other)] })), [0, 2, false, false]);
  // Who has seen it and chose nothing isn't asked any more, and whom it doesn't wait for can still answer.
  assert.deepEqual([asks(post([question('C2')], { waits: [wait(me, 1), wait(other)] })), asks(post([question('C2')], { waits: [wait(other)] })), asks(post([question('C2')]))], [[0, 1, false, false], [1, 0, true, false], [1, 0, true, false]]);
  assert.deepEqual([asks(post([question('C2')], { settled: true })), asks(post([question('C2')]), { closed_at: 1 }), asks(post([question('C2', [], { closed: true }), question('C3')], mine))], [[0, 1, false, false], [0, 1, false, false], [1, 1, true, true]]);
  // What wasn't done is said there, and a reply says first what it chose.
  assert.match(shows([post([question('C2')])], [], { me, refused: { at: 'C2', words: 'C2 was called off.' } }), /role="alert">Not done: (<!-- -->)?C2 was called off\./);
  assert.match(shows([post(undefined, { role: 'ack', chose: [{ id: 'C2', words: ['Tonight'] }, { id: 'C3', words: [] }] })], [], { me }), /class="did"><svg[^]*?<\/svg>Tonight<\/span>/);
});

test('a post says in its own words whom it waits for and what it ends, with one press for the person\'s own part, and the list beside the thread has what is not finished', () => {
  const [me, other] = [['A9', 'robin'], ['A2', 'ben']].map(([number, name]) => ({ agent: number, name, title: name }));
  const wait = (who, ended_by = null, said = null) => ({ who, ended_at: ended_by && 1, ended_by, said });
  const post = (id, under, text, more = {}) => ({ id, under, at: 0, agent, text, ...more });
  const plainly = (shown) => shown.replaceAll('<!-- -->', '').replace(/<svg[^]*?<\/svg>/g, '').replace(/ title="[^"]*"| aria-hidden="true"/g, '');
  /** What stands below a post's head, with [how an agent stands there: its name]. */
  const says = (text, more, begun = new Map()) => /<div class="said__text">([^]*?)<details/.exec(plainly(shows([post('P1', 'T1', text, more)], [], { me, begun })))[1]
    .replace(/<a class="at(?: at--(\w+))?" href="#\/(A\d)">([^<]*)<\/a>/g, (_, look = 'on', agent, words) => `[${look} ${agent}: ${words}]`).replace(/<\/?(b|a)\b[^>]*>/g, '').replace(/<\/?(x-prose|div|p|span|x-button|button)[^>]*>/g, '|').replace(/\|[|\s]*/g, '|').replace(/^\||\|$/g, '');
  assert.equal(says('@ben and @A9: one.', { waits: [wait(other), wait(me)], yours: true }), '[on A2: @ben] and [mine A9: @A9]: one.|Reply|Ack');
  // Where a reply is being written there, that has the button.
  assert.equal(says('@A9 One.', { waits: [wait(me)], yours: true }, new Map([['P1', null]])), '[mine A9: @A9] One.|Reply');
  // Once it doesn't wait for one any more, that one is named like any other.
  assert.equal(says('@A9 @A2 One.', { waits: [wait(me, me), wait(other)] }), '@A9 [on A2: @A2] One.|Reply');
  // Nothing that the writer didn't write stands there as a name.
  assert.equal(says('One.', { waits: [wait(me)], yours: true }), 'One.|Reply|Ack');
  assert.equal(says('One.', { waits: [wait(other)] }), 'One.|Reply');
  assert.equal(says('One.', { role: 'ack' }), 'Ack|One.|Reply');
  assert.equal(says('One.', { role: 'outcome' }), 'Closed|One.|Reply');
  assert.match(says('- One', { role: 'ack' }), /^Ack\|<ul>/);
  // In code a name is no name.
  assert.equal(says('`@A2` One.', { waits: [wait(other)] }), '<code>@A2</code> One.|Reply');
  // The press for one's own part stands right below what the post asks.
  assert.match(says('One?', { waits: [wait(me)], yours: true, settled: false, questions: [{ id: 'C5', several: false, options: [{ words: 'Tonight', by: [] }] }] }), /^One\?\|C5\|<x-choices[^|]*\|Ack\|Answer in your own words$/);

  const all = plainly(shows([post('P1', 'T1', '**The logo**\nIt is blurred.', { item: { ended_at: null, ended_by: null } }), post('P2', 'P1', '@A2\n@A9, @A2: Can you?', { waits: [wait(other)] }), post('P3', 'P2', 'Yes.', { role: 'ack' }), post('P4', 'T1', '@A9 And you?', { waits: [wait(me)], yours: true })], ['P1'], { me }));
  assert.deepEqual([...all.matchAll(/<li( class="unfinished__within")?><a class="line" href="#\/(P\d)"><span class="number">P\d<\/span><span[^>]*>([^<]*)<\/span>(.*?)<\/a>/g)].map(([, within, id, words, waits]) => [id, !!within, words, waits.match(/(?<=>)[^<]+/g)?.join('') ?? '']), [['P1', false, 'The logo …', ''], ['P2', true, 'Can you?', 'A2'], ['P4', false, 'And you?', 'Waits for you']]);
  assert.match(all, /<b>ada<\/b><\/button>[^]*?<span class="open">Open<\/span><span class="said__end">/);
});

test('a work shows each step with the steps in it, what stands there and what blocks it, and to whoever does it the press that closes one', () => {
  const ben = { agent: 'A2', name: 'ben', title: 'Ben' };
  const step = (id, title, state, more) => ({ id, title, state, agent, moved_at: 1, moved_by: agent, did: null, ...(['completed', 'off'].includes(state) && { ended_at: 1, ended_by: agent }), ...more });
  const letters = step('W14', 'The letters', 'held', { turn: [{ id: 'P22', in: 'W14', who: [ben] }] });
  const steps = [
    step('W9', 'It is drawn', 'completed'), step('W12', 'It is printed', 'off', { why: 'Nobody reads paper.' }),
    step('W10', 'It is read', 'held', { count: 2, done: 1, turn: letters.turn, steps: [step('W13', 'The pages', 'completed'), letters], blockedBy: [{ id: 'W9', ended: true, stands: 'A1 completed it' }] }),
    step('W11', 'It is live', 'blocked', { agent: ben, followers: [ben], blockedBy: [{ id: 'W10', ended: false, stands: "isn't complete, A1 does it" }, { id: 'C7', ended: true, stands: 'A2 chose Yes' }, { id: '2027-01-04', ended: false, stands: 'is still to come' }] }),
  ];
  const work = { ...step('W8', 'The page', 'held'), maker: agent, count: 3, done: 1, steps, named: [], turn: letters.turn, in: { id: 'W7', title: 'The site', agent: 'A2' } };
  const head = { id: 'W8', title: 'The page', opener: agent, opened_at: 0, closed_at: null, references: [] };
  const posts = [{ id: 'P22', under: 'W14', at: 1, agent, text: '@A2 May they?', waits: [{ who: ben, ended_at: null, ended_by: null, said: null }] }, { id: 'P21', under: 'W8', at: 1, agent, text: 'It takes a day more.' }];
  const all = ['W9', 'W10', 'W11', 'W12', 'W14'];
  const upFrom = (id) => (id === 'P22' ? ['P22', 'W14', 'W10'] : ['W13', 'W14'].includes(id) ? [id, 'W10'] : [id]);
  const seen = (me, more = {}, its = {}, open = all) => shows(posts, open, { me, its: { head, work, members: [agent], upFrom, ...its }, ...more }).replaceAll('<!-- -->', '');
  const at = (html, id) => html.split(`id="${id}" class="at-step`)[1].split('class="at-step at-step--')[0];
  const mine = seen(agent, { closes: new Set(['W10']) });
  assert.deepEqual([...mine.matchAll(/<li id="(W\d+)" class="at-step at-step--([\w ]+)">/g)].map(([, id, how]) => [id, how]), [['W9', 'done'], ['W12', 'off'], ['W10', 'now'], ['W13', 'done'], ['W14', 'now'], ['W11', 'to do']]);
  assert.match(mine, /In <a class="number" href="#\/W7">W7<\/a> The site/);
  // Beside its title stands what blocks it in the same work, and below that what does elsewhere. Another agent that does it is named.
  assert.match(at(mine, 'W11'), /It is live[^]*ben[^]*title="Blocked by W10"[^]*C7<\/a> A2 chose Yes[^]*Blocked by <b>2027-01-04<\/b>, which is still to come/);
  assert.match(at(mine, 'W10'), /1 of 2/);
  assert.match(at(mine, 'W12'), /Nobody reads paper\./);
  assert.match(at(mine, 'W14'), /Waits for A2 at <b class="number">P22[^]*id="P22"/);
  // A post says itself how it stands: whom it waits for, or that it is open where nobody else has to answer. So does the step.
  const [there, own] = [{ id: 'P22', under: 'W14', at: 1, agent, text: 'The paper is late.', item: { ended_at: null, ended_by: null } }, { turn: [{ id: 'P22', in: 'W14', who: [] }] }];
  const late = shows([there], ['W14', 'W10'], { me: agent, its: { head, work: { ...work, ...own, steps: [{ ...steps[2], ...own, steps: [{ ...letters, ...own }] }] }, members: [agent], upFrom } }).replaceAll('<!-- -->', '');
  assert.match(at(late, 'W14'), /<b class="number">P22<\/b> is open[^]*id="P22"[^]*<span class="open">Open<\/span>/);
  assert.match(at(mine, 'W14'), /id="P22"[^]*waits for ben \(A2\)|id="P22"[^]*waits for A2/);
  assert.deepEqual([/Close this step</.test(mine), /Close this step</.test(seen(agent)), /Complete it</.test(mine), /Complete it</.test(seen(agent, { closes: new Set(['W8']) }))], [true, false, false, true]);
  // While a step is shut its row says how much is said and new in all of it, what blocks it, and that something there waits for the person.
  const shut = seen(ben, {}, { unread: new Set(['P22']) }, []);
  assert.match(at(shut, 'W10'), /Waits for you/);
  assert.match(at(seen(agent, {}, { unread: new Set(['P22']) }, []), 'W10'), /1 new[^]*Waits for A2 at/);
  assert.match(at(shut, 'W11'), /Blocked by <b>2027/);
  assert.doesNotMatch(shut, /A2 chose Yes|id="P22"|id="W14"/);
  // What was said at the work itself has a tab of its own, with the field to write there. Who is led to such a post finds it in front, and that something waits behind the other name.
  assert.match(mine, /<h2>The page<\/h2>[^]*aria-selected="true">Steps[^]*aria-selected="false">Posts/);
  assert.doesNotMatch(mine, /id="P21"|The field/);
  const led = seen(ben, { form: 'The field' }, { begin: 'P21' }, []);
  assert.match(led, /aria-selected="false">Steps[^]*Waits for you[^]*aria-selected="true">Posts[^]*id="P21"[^]*The field/);
  assert.doesNotMatch(led, /id="W9"/);
  // Who follows one step alone stands behind those who follow all of it.
  assert.match(mine, /Followers[^]*ada[^]*ben[^]*only <a class="number" href="#\/W11">W11</);
  const follows = (...those) => seen(ben, {}, { standsAt: (place) => ({ member: those.includes(place), subscribed: [] }) }, ['W11', 'W14', 'W10']).match(/Follow this step<|Unfollow</g) ?? [];
  assert.deepEqual([follows('W8'), follows('W10'), follows('W11')], [[], ['Unfollow<', 'Follow this step<'], ['Follow this step<', 'Follow this step<', 'Unfollow<']]);
});

test('a step can go behind the last one, or between two of which one comes behind the other', () => {
  const step = (id, state, after) => ({ id, title: id, state, agent, moved_at: 1, moved_by: agent, did: null, ...(state === 'completed' && { ended_at: 1, ended_by: agent }), ...(after && { blockedBy: [{ id: after, ended: state !== 'blocked', stands: '' }] }) });
  const work = { ...step('W8', 'held'), maker: agent, steps: [step('W1', 'completed'), step('W2', 'completed', 'W1'), step('W3', 'free', 'W2'), step('W4', 'free'), step('W5', 'blocked', 'W4')], named: [] };
  const head = { id: 'W8', title: 'The page', opener: agent, opened_at: 0, closed_at: null, references: [] };
  const seen = (more) => shows([{ id: 'P1', under: 'W8', at: 1, agent, text: 'One.' }], [], { me: agent, its: { head, work, members: [] }, ...more });
  const before = (html) => [...html.matchAll(/aria-label="Add a step before (W\d)"/g)].map(([, id]) => id);
  // Only whoever may change the work says what comes before a step.
  assert.deepEqual([before(seen({ isTheirs: () => true })), before(seen())], [['W3', 'W5'], []]);
  assert.match(seen(), /id="W5"[^]*Add a step</);
  // Where one is being written, it stands in its place.
  assert.match(seen({ adding: { in: 'W8', after: 'W2', before: 'W3', form: 'What is there then' } }), /id="W2"[^]*What is there then[^]*id="W3"/);
  const last = seen({ adding: { in: 'W8', after: 'W5', form: 'What is there then' } });
  assert.match(last, /id="W5"[^]*What is there then/);
  assert.doesNotMatch(last, /Add a step</);
});

test('what is told of a thread is open over it when asked, or beside it once it is pinned', () => {
  const how = (more) => /<aside class="([^"]*)"/.exec(shows([{ id: 'P1', under: 'T1', at: 0, agent, text: 'Now.' }], [], more))?.[1];
  assert.equal(how({ isPinned: false }), undefined);
  assert.equal(how({ isPinned: false, about: true }), 'thread__boxes thread__boxes--over');
  assert.equal(how({ isPinned: true }), 'thread__boxes');
});

test('each line of the digest has the same share of the bar, with a piece of its own where something waits or is new', () => {
  const posts = Array.from({ length: 6 }, (_, i) => ({ id: `P${i + 1}`, under: 'T1', at: Date.UTC(2026, 11, 28, 12, i), agent, text: `Post ${i + 1}.` }));
  const line = [{}, {}, { waits: 'others' }, { isNew: true }, { isNew: true }, {}, { waits: 'yours', isNew: true }].map((what, i) => ({ at: i ? `P${i}` : 'T1', depth: 0, ...what }));
  const bar = /class="digest__bar"([^]*?)<\/button>/.exec(shows(posts, [], { line }))[1];
  // Each line is 8 pixels long there at least. The day has one of its own, so there are eight.
  assert.match(bar, /digest__long" style="height:64px"/);
  assert.deepEqual([...bar.matchAll(/digest__mark--(\w+)( digest__mark--both)?" style="top:([\d.]+%);height:([\d.]+%)/g)].map(([, what, both, ...where]) => [what, both ? 'and new' : 'alone', ...where].join(' ')), ['others alone 37.5% 12.5%', 'new alone 50% 25%', 'yours and new 87.5% 12.5%']);
});

test('the steps of a work are pieces of the line beside it, each by how it stands', () => {
  const step = (id, state) => ({ id, title: id, state, agent, moved_at: 1, moved_by: agent, did: null, ...(['completed', 'off'].includes(state) && { ended_at: 1, ended_by: agent }) });
  const work = { ...step('W8', 'held'), maker: agent, steps: [step('W1', 'completed'), step('W2', 'off'), step('W3', 'free'), step('W4', 'blocked')], named: [] };
  const line = ['W8', 'W1', 'W2', 'W3', 'W4'].map((at) => ({ at, depth: 0 }));
  const bar = /class="digest__bar"([^]*?)<\/button>/.exec(shows([{ id: 'P1', under: 'W8', at: 1, agent, text: 'One.' }], [], { line, me: agent, its: { head: { id: 'W8', title: 'The page', opener: agent, opened_at: 0, closed_at: null, references: [] }, work, members: [] } }))[1];
  assert.deepEqual([...bar.matchAll(/digest__mark--step digest__mark--([\w-]+)" style="top:(\d+%)/g)].map(([, how, top]) => `${how} ${top}`), ['done 20%', 'off 40%', 'now 60%', 'to-do 80%']);
});
