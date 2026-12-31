// The service over HTTP: who may call what, and the read that waits.
import { EventEmitter, once as event } from 'node:events';
import { createServer } from 'node:http';
import { setImmediate, setTimeout } from 'node:timers/promises';
import { fits, isBefore, isVersion } from '../version.mjs';
import { isAway, once, openDatabase, tell } from './database.mjs';
import { Actions } from './actions.mjs';
import { Agents } from './agents.mjs';
import { Blocks } from './blocks.mjs';
import { Choices } from './choices.mjs';
import { Computers } from './computers.mjs';
import { Drafts } from './drafts.mjs';
import { PAGE, ofToken } from './keys.mjs';
import { Marks } from './marks.mjs';
import { Places } from './places.mjs';
import { Objects } from './objects.mjs';
import { Posts } from './posts.mjs';
import { Reading } from './reading.mjs';
import { Refusal, conflict, invalid, locked, notFound, outdated } from './refusal.mjs';
import { Threads } from './threads.mjs';
import { Turns } from './turns.mjs';
import { Works } from './works.mjs';
import { TEXT_LIMIT, agentToken, called, line } from './words.mjs';

const BODY_LIMIT = 16 * 1024;

// The edge ends a request after 60 seconds.
const LONGEST_WAIT = 50;

// How many minutes lie at least between two times that something wakes an agent, by its level, unless that one says so itself.
const CYCLES = { active: 5, passive: 180 };

// How long closed threads and ended works stay.
const KEPT = 30 * 24 * 60 * 60 * 1000;

const HEADERS = { 'content-type': 'application/json', 'cache-control': 'no-store', 'strict-transport-security': 'max-age=31536000', 'x-content-type-options': 'nosniff' };

// What answers one request, as the database is at one moment. Each request has its own, since that keeps what it asked for. Who listens, who waits
// for a turn and which codes let a computer in is no request's alone.
export function parts(sql, clock, { listening, asked, codes } = {}) {
  const agents = new Agents(sql, clock, listening);
  const places = new Places(sql, clock, agents);
  const choices = new Choices(sql, clock, agents, places);
  const blocks = new Blocks(sql, clock, agents, places, choices);
  const works = new Works(sql, clock, agents, places, blocks);
  const posts = new Posts(sql, clock, agents, places, choices, works);
  const threads = new Threads(sql, clock, agents, places, posts);
  const marks = new Marks(sql, places);
  const reading = new Reading(sql, clock, agents, places, choices, posts, threads, works, marks);
  const turns = new Turns(sql, clock, agents, asked);
  const actions = new Actions(agents, places, blocks, posts, threads, works, marks, turns, reading);
  const objects = new Objects(sql, agents, places, choices, posts, threads, works, marks, turns, reading);
  return { sql, agents, blocks, posts, places, works, threads, reading, turns, actions, objects, computers: new Computers(sql, clock, codes), drafts: new Drafts(sql, clock) };
}

// What an agent listens with.
const LISTENS = ['GET /v1/inbox/wakes', 'POST /v1/inbox/shown'];

// These wait for something to change, and look by themselves then.
const WAITS = ['GET /v1/inbox/wakes', 'GET /v1/changes'];

// The writes that change something for the agent alone that sends them, by what that is. Nobody else has to look again.
const OWN = { 'POST /v1/inbox/shown': 'read', 'POST /v1/read': 'read', 'PUT /v1/drafts/([^/]+)': 'drafts' };

// `database` is its address. Each request brings the token of its computer, and the version
// of what it comes from: one that doesn't fit this `version` is told so, and nothing is
// done. A session whose command is older than the `newest` one hears of that once.
// The page of a person comes in at a server of its own, `pages`, which no address may
// lead to: whoever reaches that speaks as the person, without a token. It answers only
// requests for `page.host`, so that a route which leads there by a slip opens nothing.
export async function createService({ database, version, newest = () => undefined, page = {}, clock = Date.now, log = () => {} }) {
  const shared = { listening: [], asked: new Map(), codes: new Map() };
  const open = new Map();    // the computer of each request, by its response
  const asking = new Set();  // of each request here, what says that nobody waits for it any more
  let longest = LONGEST_WAIT;
  const changes = new EventEmitter().setMaxListeners(0);
  let began;  // since when this hears of all that changes, and how much did since
  let written;
  let own;    // how often each of these changed, for each agent
  let day;    // when the next day comes that blocks a work
  const newestOf = new Map();  // of which newer version a session was told

  const ownOf = (me) => own.get(me) ?? { read: 0, drafts: 0 };

  // Somebody wrote, here or in another service on the same database: a change is for all to look at, what is an agent's own for that one, and a computer
  // that is taken out is out at once, with each request that still waits. Whoever may have missed something looks again.
  function heard(what) {
    const [name, id] = what?.split(' ') ?? [];
    if (name === 'out') {
      for (const [response, computer] of open) if (computer === Number(id)) response.destroy();
    } else if (id) {
      own.set(Number(id), { ...ownOf(Number(id)), [name]: ownOf(Number(id))[name] + 1 });
      changes.emit(`own of ${id}`);
    } else {
      if (!what) [began, written, own] = [clock(), 0, new Map()];
      written += 1;
      day = undefined;
      changes.emit('change');
    }
  }

  const failed = (error) => log({ fault: error.stack });
  const db = await openDatabase(database, { clock, heard, log });

  // What answers in one write, and tells what that changed.
  const write = (work, ...told) => db.write(async (sql, now) => {
    const all = parts(sql, now, shared);
    await all.agents.load();
    const done = await work(all);
    for (const one of told) await tell(sql, one);
    return done;
  });

  // What answers in one look. Lines that it shows for the first time get their numbers after it.
  async function look(me, work) {
    const { shown, unnumbered } = await db.read(async (sql, now) => {
      const all = parts(sql, now, shared);
      await all.agents.load();
      return { shown: await work(all), unnumbered: all.reading.unnumbered };
    });
    if (unnumbered.length) await write(({ reading }) => reading.number(me, unnumbered));
    return shown;
  }

  const waitsUntil = (query) => clock() + Math.min(longest, Number(query.get('wait')) || 0) * 1000;

  // Waits until what `stands` is no more what was `known`, a day comes that blocks a work, or the time is over.
  async function nextChange(gone, before, stands, known, ...kinds) {
    const until = Math.min(before, await nextDay());
    const over = new AbortController();
    const signal = AbortSignal.any([gone, over.signal, AbortSignal.timeout(Math.max(0, until - clock()))]);
    if (stands() === known) await Promise.race(['change', ...kinds].map((kind) => event(changes, kind, { signal }))).catch(() => {});
    over.abort();
    if (!gone.aborted) await seeDays();
  }

  // It is asked for once after each change.
  function nextDay() {
    day ??= db.read((sql, now) => parts(sql, now).blocks.nextDay()).then((next) => next ?? Infinity).catch((error) => {
      day = undefined;
      throw error;
    });
    return day;
  }

  // A day that blocks a work comes by itself, so whoever looks or waits then sees that it has come.
  async function seeDays() {
    if (await nextDay() > clock()) return;
    await write(({ blocks }) => blocks.settle(), 'change');
    day = undefined;
  }

  const tidy = () => write(async ({ blocks, drafts, sql, threads, turns, works }) => {
    await threads.removeClosedBefore(clock() - KEPT);
    await works.removeEndedBefore(clock() - KEPT);
    await turns.removeOver();
    await drafts.removeOld();
    await blocks.settle();  // what was removed blocks nothing
  }, 'change');
  if (page.agent) await write(({ agents }) => agents.givePage(page.agent));
  await tidy();
  const tidying = setInterval(() => tidy().catch(failed), 60 * 60 * 1000).unref();

  // Does work for an agent that listens meanwhile.
  async function listens(me, work) {
    shared.listening.push(me);
    try {
      return await work();
    } finally {
      shared.listening.splice(shared.listening.indexOf(me), 1);
    }
  }

  // Whether something came that wakes an agent, as soon as that is so. What is active and what is passive
  // wakes it no more often than every so many minutes, as it says itself, or never.
  async function wakes({ key, gone, query }) {
    const until = waitsUntil(query);
    const cycles = Object.fromEntries(Object.entries(CYCLES).map(([level, usual]) => {
      const minutes = query.get(level) ?? usual;
      const cycle = minutes === 'never' ? Infinity : Number(minutes) * 60 * 1000;
      if (!(cycle >= 0)) throw invalid(`What is ${level} wakes you every so many minutes at most, or never.`);
      return [level, cycle];
    }));
    const stands = () => `${began}.${written}`;
    for (;;) {
      const known = stands();
      const [me, woken] = await db.read(async (sql, now) => {
        const { agents, reading } = parts(sql, now, shared);
        const agent = await agents.of(key);  // which can be another one by now
        return [agent, await reading.wakes(agent, cycles)];
      });
      if (woken.wakes) return { ...woken, happened: await look(me, ({ reading }) => reading.happened(me)) };
      if (gone.aborted || clock() >= until) return woken;
      await nextChange(gone, until, stands, known);
    }
  }

  // Only such a one is known to be that agent: whoever has the service's token can speak as any other.
  const holds = (me, agents) => !!me && !!agents.card(me).token_at;

  // Up to where everything is written, for a caller that waits as soon as that is
  // no longer what it knows. Each start of the service begins anew. What an agent
  // read and how often its drafts were changed is told to that agent alone. What a caller doesn't
  // send, such as a page from before a release, it doesn't wait for.
  async function changed({ me, gone, query }) {
    const until = waitsUntil(query);
    const isHolder = await look(me, ({ agents }) => holds(me, agents));
    const now = () => ({ since: `${began}.${written}`, ...(me && { read: `${began}.${ownOf(me).read}` }), ...(isHolder && { drafts: `${began}.${ownOf(me).drafts}` }) });
    const stands = () => Object.values(now()).join();
    for (;;) {
      const [found, known] = [now(), stands()];
      if (gone.aborted || clock() >= until || Object.entries(found).some(([name, value]) => (query.get(name) ?? value) !== value)) return found;
      await nextChange(gone, until, stands, known, `own of ${me}`);
    }
  }

  // A newer version that a session's command can become and hasn't heard of. Whom only another first number
  // would fit is told of none: the service goes there first.
  function newerThan(theirs, key) {
    const one = newest();
    if (!one || !fits(one, version) || !isBefore(theirs, one) || newestOf.get(key) === one) return undefined;
    newestOf.set(key, one);
    return one;
  }

  // Whoever takes out its own computer still gets its answer.
  async function takeOut(call, id) {
    open.delete(call.response);
    await tell(call.sql, `out ${id}`);
    return await call.computers.remove(id);
  }

  function connect({ body, host, computers }) {
    computers.useCode(body.code);
    return computers.connect(body.name, host);
  }

  async function wherever({ me, places }, name) {
    const place = await places.find(name, me);
    if (place.kind === 'agent') throw invalid(`${place} is an agent, and --in takes a thread, a post or a work.`);
    return place;
  }

  async function searched(call) {
    const { me, query, agents } = call;
    return { references: query.getAll('ref'), text: query.get('text') ?? '', closed: query.has('closed'), member: query.has('member') ? agents.find(query.get('member'), me) : null, within: query.has('in') ? await wherever(call, query.get('in')) : null };
  }

  // Each route: whether the caller must be an agent, one with a token of its own, or the page, what it gets, and for a
  // write what is added to that when it is told, since the answer to a write is kept for a while. A computer is let in
  // before it has a token, so that route is open to anyone, and its answer is never kept.
  const routes = [
    ['GET', '/v1/inbox', 'agent', ({ me, reading }) => reading.inbox(me)],
    ['GET', '/v1/inbox/wakes', 'agent', (call) => listens(call.me, () => wakes(call))],
    ['POST', '/v1/inbox/shown', 'agent', ({ me, body, reading }) => reading.shown(me, body)],
    ['GET', '/v1/changes', 'any', changed],
    ['GET', '/v1/agents', 'any', ({ agents }) => ({ agents: agents.list() })],
    ['GET', '/v1/me', 'agent', ({ me, agents }) => agents.me(me)],

    ['GET', '/v1/actions', 'any', ({ actions }) => ({ actions: actions.list() })],
    ['POST', '/v1/write', 'agent', ({ me, body, actions }) => actions.write(me, body), ({ actions }, done) => actions.told(done)],
    ['POST', '/v1/run', 'agent', ({ me, body, actions }) => actions.run(me, body), ({ actions }, done) => actions.told(done)],
    ['GET', '/v1/threads', 'agent', async (call) => call.reading.find(call.me, await searched(call))],
    ['GET', '/v1/threads/([^/]+)', 'agent', async ({ me, names: [place], query, places, reading }) => reading.keep(me, await places.find(place, me), { since: Number(query.get('since')) || 0, whole: query.get('whole')?.split(',') })],
    ['GET', '/v1/objects/([^/]+)', 'agent', ({ me, names: [name], query, objects }) => objects.read(me, name, { max: query.has('max') ? Number(query.get('max')) : undefined, isWhole: query.has('all'), isDeep: query.has('deep') })],
    ['GET', '/v1/objects', 'agent', async (call) => call.objects.find(call.me, await searched(call))],
    ['GET', '/v1/works', 'agent', async ({ me, query, agents, works }) => ({ works: await works.list({ agents: query.has('agent') ? agents.below(agents.find(query.get('agent'), me)) : null, ended: query.has('ended') }) })],
    ['POST', '/v1/read', 'agent', ({ me, body, reading }) => reading.read(me, body)],

    ['GET', '/v1/turns', 'any', async ({ turns }) => ({ turns: await turns.list() })],
    ['PUT', '/v1/turns/([^/]+)', 'agent', ({ me, names: [thing], body, turns }) => turns.take(me, thing, body)],
    ['DELETE', '/v1/turns/([^/]+)', 'agent', ({ me, names: [thing], turns }) => turns.end(me, thing)],

    // With the first code the person is there, as A1, so that the first agent can say for whom it works.
    ['POST', '/v1/codes', 'page', async ({ agents, computers }) => {
      await agents.expects(PAGE, 'A person');
      return computers.invite();
    }],
    ['GET', '/v1/computers', 'page', async ({ computers }) => ({ ...await computers.list(), version, newest: newest() && isBefore(version, newest()) ? newest() : null })],
    ['POST', '/v1/computers', 'open', connect],
    ['POST', '/v1/computers/seen', 'page', ({ body, computers }) => computers.seen(body.last)],
    ['DELETE', '/v1/computers/this', 'any', (call) => takeOut(call, call.computer ?? 0)],
    ['DELETE', '/v1/computers/(\\d+)', 'page', (call) => takeOut(call, Number(call.names[0]))],

    ['GET', '/v1/drafts', 'holder', async ({ me, drafts }) => ({ drafts: await drafts.list(me) })],
    ['PUT', '/v1/drafts/([^/]+)', 'holder', ({ me, names: [place], body, drafts }) => drafts.keep(me, place, body)],  // no answer is kept, since one can hold a draft: it may come twice
  ].map(([method, path, caller, answer, told = (call, done) => done]) => ({ title: `${method} ${path}`, method, path: new RegExp(`^${path}$`, 'i'), caller, answer, told }));

  async function serve(request, response, call) {
    const url = new URL(request.url, 'http://service');
    if (request.method === 'GET' && url.pathname === '/health') return json(response, 200, { status: 'ok' });
    const { authorization = '', host, 'x-threads-version': theirs } = request.headers;
    const [, bearer] = /^Bearer (.+)$/.exec(authorization) ?? [];
    call.host = host;
    if (!call.isPage && bearer) call.computer = await parts(db.sql, clock).computers.comesIn(bearer, theirs, host);
    const route = routes.find(({ method, path }) => method === request.method && path.test(url.pathname));
    // Whoever has no token, or a wrong one, learns nothing, not even which other addresses exist.
    if (!(call.isPage ? host === page.host : call.computer || (route?.caller === 'open' && !authorization))) throw locked();
    response.setHeader('x-threads-version', version);
    if (!isVersion(theirs) || !fits(theirs, version)) throw outdated(version);
    if (!route) throw notFound('This service has no such request.');
    call.route = route.title;
    if (route.caller === 'page' && !call.isPage) throw conflict('Only the page of the person connects computers and takes them out.');
    if (call.computer) {
      open.set(response, call.computer);
      response.on('close', () => open.delete(response));
    }

    const raw = await read(request);
    call.body = raw.length ? object(raw, 'The body') : {};
    call.query = url.searchParams;
    call.names = route.path.exec(url.pathname).slice(1).map(decodeURIComponent);
    const { 'x-threads-session': speaker = '', 'x-threads-request': id } = request.headers;
    if (route.caller !== 'open' && (speaker || !['any', 'page'].includes(route.caller))) {
      const { id, token: own, title } = object(Buffer.from(speaker, 'base64url'), 'The agent session');
      if (own !== undefined && own === bearer) throw invalid("An agent's own token is another one than that of its computer, which every agent there has.");
      const session = call.isPage ? { own: PAGE } : { id: own !== undefined && !id ? undefined : line(id, "The session's id"), own: own === undefined ? own : ofToken(agentToken(own)) };
      const { last, ...who } = await asks({ ...session, title: called(title, 'A session') }, theirs, call.query.has('wait'));
      if (last) response.setHeader('x-threads-last-version', last);
      Object.assign(call, who);
      const newer = !call.isPage && !call.query.has('wait') && newerThan(theirs, call.key);
      if (newer) response.setHeader('x-threads-newest-version', newer);
    }
    await seeDays();
    json(response, 200, await answered(route, call, id));
  }

  // Who asks, and which version it knew last. That it was here is written down whatever comes of its request, so what refuses it is thrown after that.
  async function asks(session, version, waits) {
    const { refused, ...who } = await db.write(async (sql, now) => {
      const { agents } = parts(sql, now, shared);
      try {
        const { me, key } = await agents.seen(session, waits);
        return { me, key, last: await agents.lastVersion(key, version, waits) };
      } catch (error) {
        if (error instanceof Refusal) return { refused: error };
        throw error;
      }
    });
    if (refused) throw refused;
    return who;
  }

  // Whoever reads looks once, and whoever writes does it once, however often the request with this `id` comes.
  async function answered(route, call, id) {
    if (WAITS.includes(route.title)) return await route.answer(call);
    const answer = async (all) => {
      const me = call.key && await all.agents.of(call.key);  // which can be another one by now, or have a token that this one doesn't bring
      if (route.caller === 'holder' && !holds(me, all.agents)) throw conflict('Only an agent with a token of its own has something here that is for it alone.');
      return await route.answer({ ...call, ...all, me });
    };
    if (route.method === 'GET') return await look(call.me, answer);
    const isKept = ['any', 'agent'].includes(route.caller);
    return await write(async (all) => (isKept ? route.told({ ...call, ...all }, await once(all.sql, line(id, "The request's id"), clock(), () => answer(all))) : answer(all)), OWN[route.title] ? `${OWN[route.title]} ${call.me}` : 'change');
  }

  const [server, pages] = [false, true].map((isPage) => createServer({ requestTimeout: 30 * 1000, maxHeaderSize: 8 * 1024 }, async (request, response) => {
    const started = clock();
    const left = new AbortController();
    asking.add(left);
    response.on('close', () => asking.delete(left) && left.abort());
    if (longest < LONGEST_WAIT) response.setHeader('connection', 'close');
    const call = { gone: left.signal, isPage, response };
    try {
      await serve(request, response, call);
    } catch (error) {
      // Without a code it says that whoever asks does so again.
      const refusal = error instanceof Refusal ? error : isAway(error) ? new Refusal(503, undefined, 'The database is away for a moment.') : new Refusal(500, 'fault', 'The service failed. Its log says why.');
      if (refusal !== error) failed(error);
      json(response, refusal.status, { error: { code: refusal.code, message: refusal.message, ...refusal.details } });
    }
    log({ computer: call.isPage ? 'page' : call.computer, agent: call.me, route: call.route, status: response.statusCode, ms: clock() - started });
  }));

  return {
    server,
    pages,
    // Another one takes its place, or none. Whoever waits here gets an answer at once and asks again, and for so many seconds
    // it still answers what comes, since not all know of the other one yet.
    async close(more = 0) {
      clearInterval(tidying);
      longest = 1;
      for (const one of asking) one.abort();
      await setTimeout(more * 1000);
      await Promise.all([server, pages].filter((one) => one.listening).map((one) => {
        const closed = event(one, 'close');
        one.close();
        one.closeAllConnections();
        return closed;
      }));
      await setImmediate();
      await db.close();
    },
  };
}

function json(response, status, value) {
  response.writeHead(status, HEADERS);
  response.end(JSON.stringify(value));
}

async function read(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > BODY_LIMIT) throw new Refusal(413, 'invalid', `A request holds at most ${BODY_LIMIT} bytes, and a text ${TEXT_LIMIT} characters. Link to the rest.`);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function object(raw, what) {
  let value;
  try {
    value = JSON.parse(raw);
  } catch {
    // Falls through to the refusal below.
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw invalid(`${what} is missing.`);
  return value;
}
