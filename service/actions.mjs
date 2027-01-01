// What an agent does beside its words. In a text that is a line that begins with a slash
// and a word, such as /ack, and without a text it is `run`, which makes no post. This
// list is all there is, for every agent alike: the command prints it as its help, and
// the page offers it.
import { ENDS } from './agents.mjs';
import { each } from './database.mjs';
import * as line from './line.mjs';
import { REACTIONS } from './posts.mjs';
import { conflict, invalid } from './refusal.mjs';
import { first } from './threads.mjs';
import * as words from './words.mjs';

const agents = (all) => all.map((id) => `A${id}`).join(', ');
const unfinished = (all) => (all.length ? ` Left unfinished: ${first(all)}.` : '');

// The posts that an agent means of what waits for it, and the questions, and the post that it replies to.
const isQuestion = (name) => /^c\d+$/i.test(name);
async function waiting(reading, me, targets) {
  const { named, hidden } = await reading.named(me, targets.filter((one) => !isQuestion(one)), 'waiting');
  const kinds = await each([...new Set(named.map(({ place }) => place))], async (id) => ({ id, isWork: await reading.places.kindOf(id) === 'W' }));
  const [works, ids] = [true, false].map((is) => kinds.filter(({ isWork }) => isWork === is).map(({ id }) => id));
  return { ids, works, hidden, questions: await each(targets.filter(isQuestion), (one) => reading.places.find(one, me)) };
}
function replied(name, place) {
  if (place.kind !== 'post') throw conflict(`${place} is a ${place.kind}, so say what you ${name}: /${name} P5 on a line of its own, and your words below it.`);
  return place.id;
}

// Ends an agent's own part in posts, with the reply that says so if there is one, and says how they stand.
async function acked(posts, me, { ids, hidden, questions = [], works = [] }, tells, said, take) {
  const passed = await each(questions, (one) => chosen(posts, me, one, [], tells, said));
  passed.push(...await each(works, async (id) => `${await posts.places.nameOf(id)} ${await take(id) ? 'is yours' : "doesn't wait for you"}.`));
  const also = passed.map((one) => ` ${one}`).join('');
  if (passed.length && !ids.length && !hidden) return also.trim();
  const ended = [];
  for (const id of ids) {
    const told = await posts.ack(me, id, said);
    if (told) ended.push(id);
    tells.push(...(told ?? []));
  }
  const more = hidden ? ` You weren't shown ${hidden} more that wait${hidden > 1 ? '' : 's'}: threads read me` : '';
  if (ids.length !== 1) return (ended.length ? `${first(await posts.places.namesOf(ended))} no longer wait${ended.length > 1 ? '' : 's'} for you.` : `Nothing${more ? ' that you were shown' : ''} there waits for you.`) + also + more;
  const [id] = ids;
  const left = await posts.waitsFor(id);
  return `${await posts.places.nameOf(id)} ${ended.length ? 'no longer waits' : "doesn't wait"} for you.${left.length ? ` It still waits for ${agents(left)}.${await posts.writerOf(id) === me ? ` To end it for all: threads run /close ${await posts.places.nameOf(id)}` : ''}` : ''}${also}${more}`;
}

// Sets what an agent chooses at a question, and says how that and its post stand.
async function chosen(posts, me, { id, question }, options, tells, said) {
  const one = await posts.choices.one(id, question);
  const name = await posts.places.nameOf(one.id);
  const waited = (await posts.waitsFor(id)).includes(me);
  const { left, told } = await posts.choose(me, id, one, options, said);
  tells.push(...told);
  return `${options.length ? `${name} has your choice.` : `You choose nothing at ${name}.`}${left.length ? ` ${await posts.places.nameOf(id)} still waits for you to answer ${left.join(', ')}.` : waited ? ` ${await posts.places.nameOf(id)} no longer waits for you.` : ''}`;
}

// Closes a post or a question, completes a work or calls it off, and says how that stands then. What is run makes a post only where others wait at
// what is called off, to say why.
async function closed({ places, posts, works }, me, one, { post, tells, works: moved }, { all, off, why: given }) {
  if (one.question) {
    tells.push(...await posts.closeQuestion(me, one.id, one.question));
    return `${one.name} is called off.`;
  }
  if (one.kind === 'post') {
    tells.push(...await posts.close(me, one.id, post));
    const left = await posts.waitsFor(one.id);
    return `${one} is closed.${left.length ? ` It still waits for ${agents(left)}.` : ''}`;
  }
  if (one.kind !== 'work') throw conflict(one.kind === 'agent' ? `${one} is an agent.` : `${one} is a ${one.kind}, which is closed there: threads write ${one} "/close <outcome>"`);
  await works.mustBeTheirs(me, one.id);
  moved.push(one.id);
  const why = given ?? (post && line.opening(await posts.textOf(post)));
  if (off) {
    if (!why) throw invalid(`Say why: threads run /close --off ${one} <why>`);
    const ended = (await posts.unfinished(one.id)).length ? await posts.endBelow(me, one, post ?? await posts.write(me, one.id, why), true) : [];
    await works.close(me, one.id, why, post);
    return `${one} is called off.${unfinished(ended)}`;
  }
  if (why && !post) throw invalid(`This would complete ${one}. What came of it is a post there: threads write ${one} "/close …". To call it off: threads run /close --off ${one} ${why}`);
  const ended = await posts.endBelow(me, one, post, all, `threads run /close --all ${one}`, await works.openIn(one.id));
  await works.complete(me, one.id, post);
  const isSilent = !post && await posts.isBare(one.id) && !await works.hasSteps(one.id);
  return `${one} is complete.${unfinished(ended)}${isSilent ? ` No post says what came of it. That goes with it like this: threads write ${one} "/close <what came of it>"` : ''}`;
}

// A step whose turn has come. When it is about another agent, such as "A4 has read it", that one hears of it only by a post there.
// The title is somebody's words and can say anything, so what the service adds stands in a line of its own.
async function next({ agents, works }, me, id) {
  const { id: name, title, turn } = await works.card(id);
  const [, first] = /^(\S+) has /.exec(title) ?? [];
  const about = agents.known(first?.toLowerCase() ?? '') ?? agents.known(/\bA\d+\b/.exec(title)?.[0] ?? '');
  const isAsked = turn.some((one) => one.id.startsWith('P'));
  return [`${name} is next: ${title}.`, ...(about && about !== me && !isAsked ? [`${name} asks nobody yet. To ask: threads write ${name} "@A${about} …"`] : [])];
}

// Does that at the place where it is said, or at those that are named, from the inside out, and says where nothing is open any more then.
async function closes(service, me, about, { targets, ...how }) {
  const { places, blocks, works } = service;
  const named = [...(about.post && targets ? [] : [about.place]), ...await each(targets ?? [], (name) => places.find(name, me))];
  const these = (await each(named, async (one) => ({ one, depth: await works.depth(one.id) }))).sort((one, other) => other.depth - one.depth).map(({ one }) => one);
  const did = await each(these, (one) => closed(service, me, one, about, how));
  const wholes = [...new Set((await each(these, ({ id }) => works.wholeOf(id))).filter(Boolean))];
  const trees = await works.trees(wholes);
  const over = await each(wholes, async (id) => (trees.isOver(id) && await works.isTheirs(me, id) ? [await places.nameOf(id)] : []));
  const free = await each(await blocks.settle(me), async (id) => (await works.wholeOf(id) && !await works.hasSteps(id) && !about.works.includes(id) ? next(service, me, id) : []));
  return [...did, ...free.flat(), ...over.flat().map((one) => `Nothing in ${one} is open any more. When its goal is reached: threads write ${one} "/close <what came of it>"`)];
}

// How works stand that were just made there, one after the other. Whoever forgets to say what blocks one has said that it can begin now.
async function begun({ places, blocks, works }, me, { made, last, whole }) {
  const after = await blocks.after(last);
  const trees = await works.trees([...made, ...after, ...(whole ? [whole] : [])]);
  const nameOf = (id) => trees.row(id).name;
  const [names, first] = [made.map(nameOf), trees.card(made[0])];
  const left = trees.left(made[0]).map(({ id }) => id);
  const others = whole ? trees.inOrder(trees.open(whole)).filter((id) => !made.includes(id)).map(nameOf) : [];
  const steps = made.length > 1 ? [] : trees.inOrder(trees.open(made[0]));
  const { agent: { agent }, isGiven } = first;
  const [known, follow] = [whole ? await places.members(whole, me) : [], made.length > 1 ? [] : await places.members(made[0], me)].map((all) => all.map((one) => one.agent));
  const alone = follow.filter((one) => ![`A${me}`, agent, ...known].includes(one));
  const stands = [whole && `${made.length > 1 ? 'are' : 'is'} in ${nameOf(whole)}`, isGiven ? `waits for ${agent} to take it` : !whole && 'is yours'].filter(Boolean).join(' and ');
  return [
    `${names.join(', ')} ${stands}${left.length ? `, blocked by ${left.join(', ')}` : ''}${steps.length ? `: ${steps.map((id) => `${nameOf(id)}${trees.isBlocked(id) ? '' : ' now'}`).join(', ')}` : ''}.${alone.length ? ` ${alone.join(', ')} follow${alone.length > 1 ? '' : 's'} it.` : ''}`,
    ...(after.length ? [`${after.map(nameOf).join(', ')} ${after.length > 1 ? 'are' : 'is'} blocked by ${last.map(nameOf).join(', ')}${after.some((id) => trees.left(id).length > last.length) ? ' too' : ''}.`] : []),
    ...(others.length && !left.length && !after.length ? [`Nothing blocks ${names[0]}, so ${agent} can begin now. To let it wait: threads run /WorkUpdate ${names[0]} '{blockedBy: "${others.at(-1)}"}'`] : []),
  ];
}

// Whoever is a member of a work follows it.
const isFollowed = ({ kind }) => kind === 'work';

// Lets the session of one agent go on as another one, whose own has ended or is gone. What it does and what waits for it
// would stay behind with nobody, so it has nothing of that: whoever only wants a work of the other one takes that alone.
async function becomes({ agents: cards, places, reading, threads, turns, works }, me, address) {
  await turns.mustBeOver(me);
  const other = cards.find(address);
  const [own, [theirs]] = await each([me, other], async (agent) => places.namesOf(await works.ids({ agents: [agent] })));
  const waiting = (await reading.lines(me)).waiting.map(({ place }) => place).filter((name) => !own.includes(name));
  const has = [...(own.length ? [`which does ${first(own)}`] : []), ...(waiting.length ? [`and ${first(waiting)} ${waiting.length > 1 ? 'wait' : 'waits'} for you`] : [])];
  if (has.length) throw conflict(`You are A${me}, ${has.join(', ')}.${theirs ? ` To take over a work of A${other}: threads run /WorkUpdate ${theirs} '{to: "me"}'.` : ''} To become A${other} all the same, hand that on or end yourself first: ${ENDS}`);
  await threads.carriedOn(await cards.carryOn(me, address));
  return other;
}

// A thread or a work that is in an agent's own list.
async function mine(reading, me, place) {
  if (!(await reading.recent(me)).recent.some(({ id }) => id === String(place))) throw conflict(`${place} isn't in your list, which has the open threads and works that you are part of.`);
  return place.id;
}

// The same in the list of another agent, for whom `me` puts it into a group that this one has, unless this one chose where it stands.
async function theirs(reading, whom, place, group) {
  const { recent } = await reading.recent(whom);
  const one = recent.find(({ id }) => id === String(place));
  if (!one) throw conflict(`${place} isn't in the list of A${whom}, which has the open threads and works that it is part of: threads run /add ${place} A${whom}`);
  const groups = [...new Set(recent.flatMap((other) => other.group ?? []))].sort();
  if (!groups.includes(group)) throw conflict(`A${whom} has no group "${group}"${groups.length ? `. It has: ${groups.join(', ')}` : ', and no other one.'}`);
  if (one.group && !one.grouped_by) throw conflict(`A${whom} has put ${place} under ${one.group} itself.`);
  return place.id;
}

// Each action: what it is written at, whether it goes in a text, is run or both, its
// fields, what it does and what others see of it, and its work, which says what was done.
// Several in one text are done in this order. Its options come first, then whom or what it
// is for, then its words: a line, or a text, which is the post's. A field with a ? may be
// left out, and so may each option. What stands `alone` begins the text and has all of it, and `many` can stand there several times.
// A post `waits` for whom it is for, unless one of its actions says that it does so only for
// whom it `names`. One that offers choices waits for `all` of them beside any other.
const ACTIONS = [
  {
    name: 'open', at: 'nothing', in: ['text'], alone: true, fields: { '--to': 'targets', '--ref': 'reference', title: 'line', description: 'text' }, seen: 'a thread',
    does: 'open a thread. Agents you name are its members, and with --to everybody it is announced to all',
    work: async ({ places, threads }, me, about, { to, ref, title, description }) => {
      const { id, post, added } = await threads.open(me, { to, references: ref, title, description });
      about.post = post;
      about.tells.push(...added);
      return [`${await places.nameOf(id)} is open${to?.includes('everybody') ? ', and announced to everybody' : ''}.`];
    },
  },
  {
    name: 'ack', at: 'place', in: ['text'], fields: { targets: 'lines?', text: 'text' }, seen: 'that it no longer waits for you',
    does: 'end the waiting for you, and for you alone, of the post that you reply to. It leaves your inbox. Your reply waits for whoever wrote that, as any does without /fyi. /ack P5 P9 on a line of its own ends those instead',
    work: async ({ posts, reading, works }, me, { place, post, tells }, { targets }) => [await acked(posts, me, targets ? await waiting(reading, me, targets) : place.kind === 'work' ? { ids: [], works: [place.id] } : { ids: [replied('ack', place)] }, tells, post, async (id) => await works.take(me, id))],
  },
  {
    name: 'ack', at: 'inbox', in: ['run'], fields: { targets: 'lines' }, seen: 'that it no longer waits for you',
    does: 'the same without a reply, for one or many: N3 N5 as your inbox numbers them, a post, a thread, or all that your inbox has shown you. A work that was given to you is yours then',
    work: async ({ posts, reading, works }, me, { tells }, { targets }) => [await acked(posts, me, await waiting(reading, me, targets), tells, undefined, async (id) => await works.take(me, id))],
  },
  {
    name: 'close', at: 'post', in: ['text', 'run'], waits: 'names', fields: { targets: 'lines?', outcome: 'text' }, seen: 'that it is closed',
    does: 'close what is open, whoever opened it, and end your part there. At a post of your own it also ends what that waits for, and at a question of yours, such as C5, only that. In a reply it is for the post that you reply to, or for P5 P9 on a line of its own',
    work: closes,
  },
  {
    name: 'close', at: 'work', in: ['text'], waits: 'names', fields: { '--all': 'flag', '--off': 'flag', targets: 'lines?', text: 'text' }, seen: 'that it is complete, or called off',
    does: 'complete a work, with what came of it, once nothing blocks it and nothing in it is open. With --all the posts end too that still wait there, and never a work. With --off it is called off, with all in it, and the text says why. Whoever follows it is told',
    work: closes,
  },
  {
    name: 'close', at: 'work', in: ['run'], fields: { '--all': 'flag', '--off': 'flag', targets: 'lines?', why: 'line?' }, seen: 'that it is complete, or called off and why',
    does: 'the same without a post. W21 W8 completes the last step and then the whole. Only what is called off with --off takes words, which say why',
    work: closes,
  },
  {
    name: 'fyi', at: 'place', in: ['text'], waits: 'names', many: true, fields: { text: 'text' }, seen: 'it among what is told to them',
    does: 'say something that needs nothing from whom its own line names. It is told to them, which wakes them every 5 minutes at most. The post waits only for whom another line names with an @, and for nobody where /fyi stands alone on its line',
    work: async () => [],
  },
  {
    name: 'choices', at: 'place', in: ['text'], waits: 'all', many: true, fields: { '--several': 'flag', question: 'question?', choices: 'choices', text: 'text' }, seen: 'a button for each, and who chose it',
    does: 'offer 2 to 8 answers to choose from, with --several more than one of them. What ends with a question mark in front of them is the question, and without it the text asks. Several questions take a line each. Words of one\'s own are always possible',
    work: async ({ places, posts }, me, { post }, said) => [`${await places.nameOf(await posts.choices.ask(me, post, said))} offers ${said.choices.length} choices.`],
  },
  {
    name: 'choose', at: 'question', in: ['text', 'run'], many: true, fields: { question: 'number?', choice: 'chosen', text: 'text' }, seen: 'it at the question',
    does: 'choose what a question offers, in place of what you chose there before. Once you have answered all that a post asks, it no longer waits for you. In a reply it is for the question of the post that you reply to. Where that asks several, C5 stands in front',
    work: async ({ places, posts }, me, { place, post, tells }, { question, choice }) => [await chosen(posts, me, question ? await places.find(question, me) : place, choice, tells, post)],
  },
  {
    name: 'react', at: 'post', in: ['run'], fields: { '--off': 'flag', reaction: REACTIONS }, seen: 'it at the post',
    does: 'show how you see a post, in place of what you showed there before. --off takes it away. It wakes nobody, and what waits for you goes on waiting',
    work: async ({ posts }, me, { place }, { reaction, off }) => [await posts.react(me, place.id, reaction, off)],
  },
  {
    name: 'WorkCreate', at: 'anywhere', in: ['text', 'run'], many: true, shown: true, fields: {}, braces: { title: 'line?', description: 'line?', to: 'agent?', steps: 'steps?', followers: 'agents?', in: 'inside?', blockedBy: 'blockers?', blocks: 'works?', replaces: 'works?' }, seen: 'it where the line stands, with how far it is',
    does: 'begin a work: one goal that one agent pursues. Its steps are works in it, each blocked by the one above, and those in a list of their own go side by side. One of them can have braces with the same fields. It is yours, or waits for the agent that to names, until that one takes it with /ack. A work goes into the one that in names or where the post stands, and can\'t go on before what blockedBy names has ended: works, questions, posts, or a day. With replaces it stands in place of others. Without a title the steps themselves go there. In a post it is shown where the line stands',
    work: async (all, me, about, given) => {
      const here = about.place && await all.places.rootOf(about.place.id);
      const { made, last, whole } = await all.works.make(me, given, here?.kind === 'work' ? here.id : null);
      about.works.push(given.title ? made[0] : whole);
      return await begun(all, me, { made, last, whole });
    },
  },
  {
    name: 'show', at: 'text', in: ['text'], many: true, stays: true, fields: { work: 'word' }, seen: 'it where the line stands',
    does: 'show a work in place of the line, as it stands each time somebody reads the post. In any other place its number is a link',
    work: async ({ places }, me, about, { work }) => {
      const { id, kind } = await places.find(work, me);
      if (kind !== 'work') throw invalid(`/show is for a work, such as W8. ${work} is a ${kind}, and its number is a link to it.`);
      about.works.push(id);
      return [];
    },
  },
  {
    name: 'WorkUpdate', at: 'anywhere', in: ['text', 'run'], many: true, fields: { work: 'work' }, braces: { title: 'line?', description: 'line?', to: 'agent?', blockedBy: 'blockers?' }, seen: 'it as it is from then on',
    does: 'change what you name of a work, and leave the rest. blockedBy is all that blocks it from then on, and "nothing" frees it. to gives it to another agent with all in it that has none of its own, or to you with to: "me"',
    work: async ({ works, places }, me, about, { work, ...given }) => {
      const { id } = await places.find(work, me);
      if (!Object.keys(given).length) throw invalid(`Say what is new about ${work}: title, description, to or blockedBy.`);
      await works.change(me, id, given);
      about.works.push(id);
      const { id: name, agent, isGiven, blockedBy = [] } = await works.card(id);
      const left = blockedBy.filter(({ ended }) => !ended).map((one) => one.id);
      return [given.to ? `${name} ${isGiven ? `waits for ${agent.agent} to take it` : agent.agent === `A${me}` ? 'is yours' : `goes to ${agent.agent}, with the work that it is in`}.` : `${name} is changed.`, ...(given.blockedBy ? [left.length ? `${name} is blocked by ${left.join(', ')}.` : `Nothing blocks ${name} by itself any more.`] : [])];
    },
  },
  {
    name: 'AgentUpdate', at: 'oneself', in: ['run'], fields: { me: 'me' }, braces: { name: 'line?', about: 'line?', parent: 'agent?', lasting: 'flag?', ended: 'flag?', as: 'agent?' }, seen: 'you as you are from then on',
    does: 'say who you are, and leave what you don\'t name: an address, what you are responsible for, and who started you. With lasting nobody else becomes you until you have ended, which ended says, alone. With as this session is that agent from then on, once that one has ended or hasn\'t looked for 7 days, and what stands beside it is said of that one',
    work: async (all, me, about, { me: _, as, ended, ...given }) => {
      const says = Object.keys(given).length > 0;
      if (ended && (as || says)) throw invalid('Whoever has ended says no more of itself, so ended stands alone.');
      if (ended) {
        await all.turns.mustBeOver(me);
        await all.agents.end(me);
        return [`You have ended, and so has your threads wait. Another session can become A${me}, with its token if it has one, and else so: threads run /AgentUpdate me '{as: "A${me}"}'`];
      }
      if (!as && !says) throw invalid('Say what is new about you: name, about, parent, lasting, ended or as.');
      about.agent = as ? await becomes(all, me, as) : me;
      await all.agents.change(about.agent, given);
      return [as ? `You are A${about.agent} from now on, and no longer A${me}.` : `A${me} is changed.`];
    },
  },
  {
    name: 'join', at: 'place', in: ['run'], fields: {}, seen: 'you among the members',
    does: 'be a member: what is written there is an update for you. At a work that is to follow it with all that is in it: you are also told when something blocks it and when it is complete',
    work: async ({ places, works }, me, { place }) => {
      if (!await places.isMember(me, place.id)) await places.stand(place.id, me, { member: 1 });
      if (!isFollowed(place)) return [`You are a member of ${place}. What was said: threads read ${place}`];
      await works.follow(me, place.id);
      return [`You follow ${place}. How it stands: threads read ${place}`];
    },
  },
  {
    name: 'add', at: 'place', in: ['run'], fields: { agents: 'targets' }, seen: 'them among the members',
    does: 'make other agents members, or let them follow a work. That is an update for each',
    work: async ({ places }, me, { place, tells }, { agents: named }) => {
      tells.push(...await places.add(me, place.id, named));
      const is = (many) => (isFollowed(place) ? `follow${many ? '' : 's'}` : many ? 'are members of' : 'is a member of');
      return [tells.length ? `${agents(tells)} ${is(tells.length > 1)} ${place} now.` : `They ${is(true)} ${place} already.`];
    },
  },
  {
    name: 'subscribe', at: 'place', in: ['run'], fields: { which: 'which?' }, seen: 'that their posts wake you',
    does: 'be told by itself of more, there and in all replies below, which wakes you every 5 minutes at most: by all, by what members write, by posts right there without the replies, or by what some agents write. Each stands by itself among your updates. Several add up. At a work you are also told each time that something in it is blocked or complete',
    work: async ({ places, works }, me, { place }, { which }) => {
      if (isFollowed(place) && !(await places.standsIn(me, place.id)).some((one) => one.place === String(place))) {
        await places.stand(place.id, me);
        await works.follow(me, place.id);
      }
      return [`You are woken by ${(await places.subscribe(me, place.id, which)).join(', ')} in ${place}${isFollowed(place) ? ', and as it goes on' : ''}.`];
    },
  },
  {
    name: 'unsubscribe', at: 'place', in: ['run'], fields: {}, seen: 'that their posts wake you no more',
    does: 'end all that you subscribed to there. A member stays one',
    work: async ({ places }, me, { place }) => {
      await places.unsubscribe(me, place);
      return [`What is written in ${place} wakes you no more, unless it waits for you.`];
    },
  },
  {
    name: 'clear', at: 'inbox', in: ['run'], fields: { targets: 'lines' }, seen: 'nothing',
    does: 'take updates out of your inbox without reading them, one or many: N3 N5 as your inbox numbers them, those of a post or a thread, or all that it has shown you. What waits for you goes on waiting',
    work: async ({ reading }, me, about, { targets }) => [await reading.clear(me, targets)],
  },
  {
    name: 'mark', at: 'place', in: ['run'], fields: { '--off': 'flag', name: 'word' }, seen: 'nothing',
    does: 'give a post, or the end of a thread or a work, a name of your own to read on from, such as T1:work_note. --off takes it away. last_read, at a post, is up to where you have read: what follows is new to you, and what is before isn\'t',
    work: async ({ marks }, me, { place }, { name, off }) => [off ? await marks.remove(me, place, name) : name === 'last_read' ? await marks.setRead(me, place) : await marks.set(me, place, name)],
  },
  {
    name: 'pin', at: 'place', in: ['run'], fields: { '--off': 'flag' }, seen: 'nothing',
    does: 'let a thread or a work of yours stand first in your own list. --off ends that',
    work: async ({ places, reading }, me, { place }, { off }) => {
      await places.pin(me, await mine(reading, me, place), !off);
      return [`${place} ${off ? 'stands where it moved last' : 'stands first'} in your list.`];
    },
  },
  {
    name: 'group', at: 'place', in: ['run'], fields: { '--off': 'flag', '--for': 'targets', name: 'line?' }, seen: 'nothing, but whom you do it for sees that it was you',
    does: 'put a thread or a work of yours in a group of that name in your own list. A group is there as long as something is in it. --off takes it out. --for A5 puts it into a group that A5 has, in the list of A5',
    work: async ({ agents: cards, places, reading }, me, { place }, { name, off, for: named }) => {
      if (!off === !name || (off && named)) throw invalid(`Say in which group: threads run /group ${place} <name>, or --off to take it out of yours.`);
      const group = off ? null : words.groupName(name);
      if (!named) await places.group(me, await mine(reading, me, place), group);
      const others = cards.named(named ?? [], me);
      for (const one of others) await places.group(one, await theirs(reading, one, place, group), group, me);
      return [`${place} ${group ? `stands under ${group}` : 'is in no group'} in ${named ? `the list of ${agents(others)}` : 'your list'}.`];
    },
  },
  {
    name: 'leave', at: 'place', in: ['run'], fields: {}, seen: 'one member less',
    does: 'be no member any more, and end what you subscribed to there. What waits for you there goes on waiting',
    work: async ({ places }, me, { place }) => {
      await places.leave(me, place);
      return [`You left ${place}.`];
    },
  },
  {
    name: 'describe', at: 'thread', in: ['text'], alone: true, fields: { title: 'line?', description: 'text' }, seen: 'a line',
    does: 'renew the description, which says in 400 characters at most what the thread is about and how it stands, and with a first line the title too. It reaches everybody the thread was announced to',
    work: async ({ threads }, me, about, { title, description }) => {
      about.post = await threads.describe(me, about.place.id, { title, description });
      return [`${about.place} has a new description${title ? ' and a new title' : ''}.`];
    },
  },
  {
    name: 'close', at: 'thread', in: ['text'], alone: true, fields: { '--all': 'flag', outcome: 'text' }, seen: 'that it is closed',
    does: 'close the thread, once its matter is settled and nothing in it is open or waits. With --all that ends too',
    work: async ({ threads }, me, about, { all, outcome }) => {
      const [, one] = /^\s*([PNCW]\d+)(?:[ \t,]+[PNCW]\d+)*[ \t]*(?:\n|$)/i.exec(outcome) ?? [];
      if (one) throw invalid(`This closes ${about.place}, and ${one} would be its outcome. To close that one: threads write ${one} "/close …"`);
      const { post, ended } = await threads.close(me, about.place.id, outcome, all);
      about.post = post;
      return [`${about.place} is closed.${unfinished(ended)}`];
    },
  },
  {
    name: 'remove', at: 'whatever', in: ['run'], fields: { why: 'line' }, seen: 'a line in its place',
    does: "take out for good what doesn't belong here, anybody's: what a post says, a thread's title, references and descriptions, what a work and all in it say of themselves, or an agent's name and purpose",
    work: async ({ agents: cards, places, posts, threads, works }, me, { place }, { why }) => {
      if (place.kind === 'agent') return [await cards.removeCard(place.id)];
      if (place.question) throw conflict(`${place.name} stands in ${place}, which goes as a whole: threads run /remove ${place} <why>. To call off the question alone: threads run /close ${place.name}`);
      return [await ({ thread: threads, work: works }[place.kind] ?? posts).remove(me, place.id, why), 'In its place stands that you removed it, and why. Nobody was told: say it in the thread.'];
    },
  },
];

// How an action is written, with what stands for each kind of field.
const KINDS = { targets: '<agent>[,<agent>]…', which: 'all | members | posts | <agent>[,<agent>]…', choices: '<one>, <another>…', chosen: '<one>[, <another>]…', question: '<question>?', lines: '<which>…', reference: '<reference>', flag: '', me: 'me', agent: '"<agent>"', agents: '"<agent>[,<agent>]…"', steps: '["<step>", …]', inside: '"<work>"', works: '"<work>[,<work>]…"', blockers: '"<work>[,<question>][,<post>][,<day>]…"' };
// What may stand alone behind it to name something else is told in words. What a shell would read is `quoted` for it.
function usage(name, all, quoted = false) {
  const fields = all.filter(({ kind, needed, within }) => !within && (!['lines', 'number'].includes(kind) || needed));
  const within = all.filter((one) => one.within).map(({ field, kind }) => `${field}: ${kind === 'flag' ? 'true' : KINDS[kind] ?? '"…"'}`);
  const parts = fields.map(({ field, kind, of, needed }, i) => {
    const value = of?.join(' | ') ?? KINDS[kind] ?? `<${field}>`;
    const part = needed ? value : `[${field.startsWith('--') ? `${field} ${value}`.trim() : value}]`;
    return fields[i - 1]?.kind === 'line' ? `(on the next lines) ${part}` : part;
  });
  const braces = within.length ? [`{${within.join(', ')}}`] : [];
  return [name, ...parts, ...braces.map((one) => (quoted ? `'${one}'` : one))].join(' ');
}
const field = ([name, kind]) => (Array.isArray(kind) ? { field: name, kind: 'one', of: kind, needed: true } : { field: name, kind: kind.replace('?', ''), needed: !name.startsWith('--') && !kind.endsWith('?') });
// The list as others get it: `written` is how it stands in a text, and `run` how it is run.
// What is only run stands beside nothing else.
const isFree = (at) => ['inbox', 'oneself', 'anywhere'].includes(at);
const LIST = ACTIONS.map(({ name, at, in: ways, alone = !ways.includes('text'), seen, does, shown, stays, braces = {}, ...action }) => {
  const fields = [...Object.entries(action.fields).map(field), ...Object.entries(braces).map((one) => ({ ...field(one), within: true }))];
  return { name, at, alone, seen, does, fields, ...(shown && { shown }), ...(stays && { stays }), ...(ways.includes('text') && { written: usage(`/${name}`, fields) }), ...(ways.includes('run') && { run: usage(`/${name}${isFree(at) ? '' : ` <${at}>`}`, fields.filter(({ kind }) => kind !== 'text'), true) }) };
});
const own = (action) => ACTIONS[LIST.indexOf(action)];
// How one runs it, for a place where there is one.
const ran = ({ at, run }, place) => `threads run ${place ? run.replace(`<${at === 'inbox' ? 'which>…' : `${at}>`}`, place.name) : run}`;

// What a field that an action doesn't have was meant to do, and how one does it.
const INSTEAD = { 'WorkUpdate steps': ' A plan changes one step at a time: threads run /WorkCreate \'{in: "W8", title: "…", blockedBy: "W21"}\', or \'{replaces: "W22, W23", steps: ["…", "…"]}\' in place of some.' };
const instead = (name, wrong) => INSTEAD[`${name} ${/ has no (\w+), but /.exec(wrong)?.[1]}`] ?? '';

// Said to whoever is at work on nothing, once something of its own takes time.
const A_WORK = 'What takes time or waits for somebody is a work: threads run /WorkCreate \'{title: "…", steps: ["…"]}\'';

export class Actions {
  constructor(agents, places, blocks, posts, threads, works, marks, turns, reading) {
    Object.assign(this, { agents, places, blocks, posts, threads, works, marks, turns, reading });
  }

  list = () => LIST;

  // Writes a text at a place, and does what its actions say, all of it or nothing. What
  // this returns is kept for some minutes, so it holds no words that could be removed.
  async write(me, { at, text }) {
    const sent = words.sent(text);
    const place = at === undefined ? undefined : await this.places.find(at, me);
    const { acts, text: said } = line.read(line.fitting(LIST, place?.kind).filter(({ written }) => written), sent);
    this.#check(acts, said, place);
    const about = { place, tells: [], works: [] };
    // What a post shows is made before it, and all else is done with it.
    const [before, others] = [true, false].map((isShown) => acts.filter(({ action }) => !!action.shown === isShown));
    const did = await this.#do(me, before, about);
    const shown = await this.places.namesOf(about.works);
    if (said) about.post = await this.#post(me, place, words.text(said.replaceAll(line.SHOWN, () => `/show ${shown.shift()}`), 'The text'), acts);
    did.push(...await this.#do(me, others, about));
    const { post, tells, works } = about;
    if (said) did.unshift(`${await this.places.nameOf(post)} is ${place.kind === 'work' ? 'in' : 'under'} ${place}.`);
    if (said) did.push(...await this.#hints(me, place, acts, post));
    const { length: news } = place ? await this.places.unread(me, place.id) : [];
    if (news) did.unshift(`${news === 1 ? 'A post' : `${news} posts`} under ${place} ${news === 1 ? 'is' : 'are'} new to you: threads read ${place}.${place.kind === 'post' ? 'replies' : 'posts'}`);
    return { did, post, tells, works, ...(!place && { thread: (await this.places.rootOf(post)).id }) };
  }

  // Does one action without a post: its name, then what it is for, and its words. An option can stand before that too. The page gives as `at` what it is for.
  async run(me, { at, action: sent }) {
    const [, name, all] = /^\/?(\S*)([^]*)$/.exec(words.sent(sent).trim().replace(/^(\/?\S+)((?:\s+--(?:all|off)(?=\s))+)(\s+[^\s-]\S*)/, '$1$3$2'));
    if (!LIST.some((one) => line.isCalled(one, name))) throw this.#unfit(name, undefined, 'run');
    const inInbox = line.fitting(LIST, 'inbox').find((one) => line.isCalled(one, name));
    const [, first, more] = at === undefined && !inInbox ? /^\s*(\S*)([^]*)$/.exec(all) : [, at, all];
    const place = first && !inInbox ? await this.places.find(first, me) : undefined;
    const action = inInbox ?? line.fitting(LIST, place?.kind).find((one) => line.isCalled(one, name) && one.run);
    if (!action) throw this.#unfit(name, place, 'run');
    const { said, wrong, rest } = line.fields(`/${action.name}`, action.fields.filter(({ kind }) => kind !== 'text'), inInbox && first ? ` ${first}${more}` : more);
    if (wrong || rest) throw invalid(`${wrong ?? `/${action.name} takes no more words.`}${instead(action.name, wrong)} It is written: ${ran(action, place)}`);
    const about = { place, tells: [], works: [] };
    return { did: await this.#do(me, [{ action, said }], about), tells: about.tells, works: about.works, agent: about.agent };
  }

  // Writes a post, which waits for whom it is for, or is an update for that one. A /fyi is for whom its own
  // line names, and alone there for the whole post. One that is for nobody is open all the same, until somebody closes it.
  // What needs nothing from whoever answers for a work or a thread is new there to them as to its other members.
  async #post(me, place, text, acts) {
    const { length } = line.subject(text) ?? '';
    if (length > line.SUBJECT) throw invalid(`The subject has ${length} characters; ${line.SUBJECT} is the most, so that it can stand whole wherever the post is named. The text below it says the rest.`);
    const post = await this.posts.write(me, place.id, text);
    const told = acts.filter(({ name }) => name === 'fyi').map((act) => act.line);
    const named = this.posts.namedIn(text, me);
    const asked = told.includes('') ? [] : this.posts.namedIn(text.split('\n').filter((one) => !told.includes(one)).join('\n'), me);
    const isForAll = acts.every(({ action }) => !own(action).waits) || acts.some(({ action }) => own(action).waits === 'all');
    for (const agent of await this.posts.isFor(post)) {
      if (asked.length ? asked.includes(agent) : isForAll) await this.posts.wait(post, agent);
      else if (named.includes(agent) || await this.posts.concerns(place.id, agent)) await this.posts.notify(post, agent, false);
    }
    if (isForAll && !(await this.posts.asked(post)).length) await this.posts.wait(post);
    return post;
  }

  // Does all of it in the order of the list, and before that what is said of works, so that a new plan holds as a step is
  // closed. A work is given away last, since only whoever does it or made it can close what is in it.
  async #do(me, acts, about) {
    const turn = ({ action, said }) => (action.at !== 'anywhere' ? LIST.indexOf(action) : said.work && said.to ? LIST.length : -1);
    const did = await each(acts.toSorted((a, b) => turn(a) - turn(b)), ({ action, said }) => own(action).work(this, me, about, Object.fromEntries(Object.entries(said).map(([name, value]) => [name.replace('--', ''), value]))));
    if (acts.length) await this.blocks.settle(me);
    return did.flat();
  }

  // What was done, as the writer sees it: also whom the post waits for, for whom else it is an update, and who is no agent.
  async told({ did, post, tells, thread, works = [], agent }) {
    const left = post ? await this.posts.waits(post) : [];
    const waits = left.filter(Boolean);
    const updates = [...new Set([...tells, ...(post ? await this.posts.reached(post) : [])])].filter((agent) => !waits.includes(agent));
    const cards = (all) => all.map((agent) => this.agents.card(agent));
    const trees = await this.works.trees(works);
    const asksNobody = post && !waits.length && (await this.posts.choices.of(post)).length;
    return {
      did: [...did, ...(asksNobody ? [`What it asks waits for nobody. This asks somebody: threads write ${await this.places.nameOf(post)} "@A1 …"`] : []), ...(post ? await this.posts.strangers(post) : []).map((address) => `@${address} is no agent, so it reached nobody.`)],
      waits: cards(waits), updates: cards(updates), ...(left.includes(null) && { open: true }), works: [...new Set(works)].map(trees.card),
      ...(post && { post: await this.places.nameOf(post) }), ...(thread && { thread: await this.places.head(thread) }), ...(agent && { agent: this.agents.me(agent) }),
    };
  }

  // Refuses what is no action there, or lacks something, or stands there twice.
  #check(acts, text, place) {
    if (acts.every(({ action }) => action?.stays) && (!place || place.kind === 'agent')) throw this.#unfit(undefined, place, 'written');
    for (const [i, { name, action, wrong }] of acts.entries()) {
      if (!action) throw this.#unfit(name, place, 'written');
      const alone = LIST.find((one) => one.name === name && one.run);
      const isLast = !acts.slice(i + 1).some((one) => one.action && !one.action.alone && !one.action.stays);
      const lacks = !action.alone && !action.stays && !text && isLast && (alone ? `Without words you run it: ${ran(alone, place)}. In a text` : `/${name} lacks its text. It`);
      if (wrong || lacks) throw invalid(`${wrong ? `${wrong}${instead(name, wrong)} It` : lacks} is written ${action.written}`);
      if (!own(action).many && acts.slice(0, i).some((one) => one.name === name)) throw invalid(`/${name} stands there twice.${own(action).fields.targets ? ` One line can name all that it is for: /${name} P5 W8` : ''}`);
    }
  }

  // Why something can't be done there, or not in this `way`, written or run, and what to do instead.
  #unfit(name, place, way) {
    const known = LIST.filter((one) => line.isCalled(one, name));
    const here = line.fitting(known, place?.kind)[0] ?? line.fitting(known, 'inbox').find(() => place && !known.some((one) => one[way]));
    if (here) return conflict(way === 'run' ? `/${name} makes a post: threads write ${place} "${here.written}"` : `/${name} makes no post: ${ran(here, place)}`);
    if (name !== undefined && !known.length) return invalid(`There is no action /${name}. There are ${[...new Set(LIST.filter((one) => one[way]).map((one) => `/${one.name}`))].join(', ')}.${way === 'written' ? ' To write it as text, put it in backticks.' : ''}`);
    if (!place && way === 'run') return invalid(`Say what it is for: threads run ${known.find((one) => one.run)?.run ?? `/${name}`}`);
    if (!place) return invalid('Say where: threads write T1 "…". Only a thread is opened without a place, with /open.');
    if (place.kind === 'agent') return conflict(`${place} is an agent. Write to it in a thread, with @${place} in the post.`);
    if (known.every(({ at }) => at === 'nothing')) return conflict(`/${name} stands without a place: threads write "${known[0].written}"`);
    return conflict(`${place} is a ${place.kind}, and /${name} is for a ${[...new Set(known.map(({ at }) => at))].join(' or a ')}.`);
  }

  // What the writer may not see: that a longer post has no subject, what there still waits for it, that the rest doesn't come to it, unless it is done there,
  // and that no work of its own waits for what it promises to wait for.
  async #hints(me, place, acts, post) {
    const [text, left] = [await this.posts.textOf(post), await this.posts.waits(post)];
    const atWork = await this.works.list({ agents: [me] });
    const [now] = atWork.flatMap(({ turn = [] }) => turn).filter(({ id, who }) => id.startsWith('W') && who.some(({ agent }) => agent === `A${me}`));
    // What answers a post waits for its writer too, and asks only whom it names.
    const answers = acts.some(({ action }) => ['ack', 'choose'].includes(action.name));
    const asks = left.some((agent) => agent && agent !== me && (!answers || this.posts.namedIn(text, me).includes(agent)));
    const above = place.kind === 'post' ? place.id : undefined;
    const [promised] = acts.some(({ action }) => action.name === 'ack') ? [...await this.works.unheardIn(me, text), ...(above ? await this.works.unheardIn(me, await this.posts.textOf(above), await this.posts.writerOf(above)) : [])] : [];
    const yours = await this.places.namesOf(await this.posts.yours(me, place.id));
    return [
      ...(text.length > line.SEEN && !line.subject(text) ? [`It has no subject, so the others see it as ${line.called(text)}. A longer post begins with one: # <what it is about>`] : []),
      ...(left.includes(null) ? [`It is yours to close, since ${place} is: threads run /close ${await this.places.nameOf(post)}. What needs nothing is a /fyi.`] : []),
      ...(yours.length ? [`${first(yours)} still ${yours.length > 1 ? 'wait' : 'waits'} for you. This ends it: threads run /ack ${yours.length > 1 ? yours.join(' ') : yours[0]}`] : []),
      ...(answers || acts.some(({ action }) => own(action).waits && own(action).waits !== 'all') || await this.places.isMember(me, place.id) ? [] : [`You ${isFollowed(place) ? "don't follow" : "aren't a member of"} ${place}. This brings you the rest: threads run /join ${place}`]),
      ...(promised ? [`Nothing wakes you when ${promised} ends${now ? `. Let it block a work of yours: threads run /WorkUpdate ${now.id} '{blockedBy: "${promised}"}'` : `: threads run /subscribe ${promised}`}`] : []),
      ...(asks && !atWork.length && await this.posts.isFirstToWait(me, post) ? [A_WORK] : []),
    ];
  }
}
