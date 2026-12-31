// The service over HTTP: who may call what, and the read that waits.
import { EventEmitter, once as event } from 'node:events';
import { createServer } from 'node:http';
import { setImmediate } from 'node:timers/promises';
import { fits, isBefore, isVersion } from '../version.mjs';
import { once, openDatabase, transaction } from './database.mjs';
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

// How long closed threads stay.
const THREADS_KEPT = 30 * 24 * 60 * 60 * 1000;

const HEADERS = { 'content-type': 'application/json', 'cache-control': 'no-store', 'strict-transport-security': 'max-age=31536000', 'x-content-type-options': 'nosniff' };

// What answers one request. Each has its own, since that keeps what it asked the database for. Who listens and who waits for a turn is no request's alone.
export function parts(db, clock, { listening, waiting } = {}) {
  const agents = new Agents(db, clock, listening);
  const places = new Places(db, clock, agents);
  const choices = new Choices(db, clock, agents, places);
  const blocks = new Blocks(db, clock, agents, places, choices);
  const works = new Works(db, clock, agents, places, blocks);
  const posts = new Posts(db, clock, agents, places, choices, works);
  const threads = new Threads(db, clock, agents, places, posts);
  const marks = new Marks(db, places);
  const reading = new Reading(db, clock, agents, places, choices, posts, threads, works, marks);
  const turns = new Turns(db, clock, agents, waiting);
  const actions = new Actions(agents, places, blocks, posts, threads, works, marks, turns, reading);
  const objects = new Objects(db, agents, places, choices, posts, threads, works, marks, turns, reading);
  return { agents, blocks, posts, places, works, threads, reading, turns, actions, objects };
}

// What an agent listens with.
const LISTENS = ['GET /v1/inbox/wakes', 'POST /v1/inbox/shown'];

// The writes that change something for the agent alone that sends them, by what that is. Nobody else has to look again.
const OWN = { 'POST /v1/inbox/shown': 'read', 'POST /v1/read': 'read', 'PUT /v1/drafts/([^/]+)': 'drafts' };

// `file` is the database. Each request brings the token of its computer, and the version
// of what it comes from: one that doesn't fit this `version` is told so, and nothing is
// done. A session whose command is older than the `newest` one hears of that once.
// The page of a person comes in at a server of its own, `pages`, which no address may
// lead to: whoever reaches that speaks as the person, without a token. It answers only
// requests for `page.host`, so that a route which leads there by a slip opens nothing.
export function createService({ file, version, newest = () => undefined, page = {}, clock = Date.now, log = () => {} }) {
  const db = openDatabase(file);
  // All that one request writes happens at one time.
  let during;
  const time = () => during ?? clock();
  function atOnce(work) {
    during = clock();
    try {
      return work();
    } finally {
      during = undefined;
    }
  }
  const shared = { listening: [], waiting: new Map() };
  const answering = () => parts(db, time, shared);
  const drafts = new Drafts(db, time);
  const computers = new Computers(db, time);
  const open = new Set();
  const changes = new EventEmitter().setMaxListeners(0);
  const began = clock();
  let written = 0;
  const own = new Map();    // how often each of these changed, for each agent
  const heard = new Map();  // of which newer version a session was told

  const waitsUntil = (query) => clock() + Math.min(LONGEST_WAIT, Number(query.get('wait')) || 0) * 1000;
  async function nextChange(gone, before, ...kinds) {
    const over = new AbortController();
    const until = Math.min(before, answering().blocks.nextDay() ?? before);
    const signal = AbortSignal.any([gone, over.signal, AbortSignal.timeout(Math.max(0, until - clock()))]);
    await Promise.race(['change', ...kinds].map((kind) => event(changes, kind, { signal }))).catch(() => {});
    over.abort();
    if (!gone.aborted) seeDays();
  }

  function hasChanged() {
    written += 1;
    changes.emit('change');
  }

  const ownOf = (me) => own.get(me) ?? { read: 0, drafts: 0 };

  function hasOwn(me, what) {
    own.set(me, { ...ownOf(me), [what]: ownOf(me)[what] + 1 });
    changes.emit(`own of ${me}`);
  }

  const settle = (blocks) => transaction(db, () => atOnce(() => blocks.settle()));

  // A day that blocks a work comes by itself, so whoever looks or waits then sees that it has come.
  function seeDays() {
    const { agents, blocks } = answering();
    if (!blocks.isDue()) return;
    agents.load();
    settle(blocks);
    hasChanged();
  }

  const tidy = () => {
    const { agents, blocks, threads, turns, works } = answering();
    agents.load();
    threads.removeClosedBefore(clock() - THREADS_KEPT);
    works.removeEndedBefore(clock() - THREADS_KEPT);
    turns.removeOver();
    drafts.removeOld();
    settle(blocks);  // what was removed blocks nothing
  };
  tidy();
  const tidying = setInterval(tidy, 60 * 60 * 1000).unref();

  // Whether something came that wakes an agent, as soon as that is so. What is active and what is passive
  // wakes it no more often than every so many minutes, as it says itself, or never.
  async function wakes({ me, key, gone, query, agents, reading }) {
    const until = waitsUntil(query);
    const cycles = Object.fromEntries(Object.entries(CYCLES).map(([level, usual]) => {
      const minutes = query.get(level) ?? usual;
      const cycle = minutes === 'never' ? Infinity : Number(minutes) * 60 * 1000;
      if (!(cycle >= 0)) throw invalid(`What is ${level} wakes you every so many minutes at most, or never.`);
      return [level, cycle];
    }));
    let woken;
    do {
      woken = reading.wakes(agents.of(key), cycles);
      if (!woken.wakes) await nextChange(gone, until);
    } while (!woken.wakes && !gone.aborted && clock() < until);
    if (!woken.wakes) return woken;
    agents.load();
    return { ...woken, happened: reading.happened(agents.of(key)) };
  }

  // Only such a one is known to be that agent: whoever has the service's token can speak as any other.
  const holds = ({ me, agents }) => !!me && !!agents.card(me).token_at;

  // Up to where everything is written, for a caller that waits as soon as that is
  // no longer what it knows. Each start of the service begins anew. What an agent
  // read and how often its drafts were changed is told to that agent alone. What a caller doesn't
  // send, such as a page from before a release, it doesn't wait for.
  async function changed(call) {
    const { me, gone, query } = call;
    const until = waitsUntil(query);
    const now = () => ({ since: `${began}.${written}`, ...(me && { read: String(ownOf(me).read) }), ...(holds(call) && { drafts: String(ownOf(me).drafts) }) });
    let found;
    do {
      found = now();
      if (Object.entries(found).some(([name, value]) => (query.get(name) ?? value) !== value)) return found;
      await nextChange(gone, until, `own of ${me}`);
    } while (!gone.aborted && clock() < until);
    return found;
  }

  // A newer version that a session's command can become and hasn't heard of. Whom only another first number
  // would fit is told of none: the service goes there first.
  function newerThan(theirs, key) {
    const one = newest();
    if (!one || !fits(one, version) || !isBefore(theirs, one) || heard.get(key) === one) return undefined;
    heard.set(key, one);
    return one;
  }

  // A computer that is taken out is out at once, with each request that still waits.
  function takeOut(id, asking) {
    const done = computers.remove(id);
    for (const { computer, response } of open) if (computer === id && response !== asking) response.destroy();
    return done;
  }

  function connect({ body, host }) {
    computers.useCode(body.code);
    return computers.connect(body.name, /^[a-z0-9.:-]{1,255}$/i.test(host) ? host : null);
  }

  function wherever({ me, places }, name) {
    const place = places.find(name, me);
    if (place.kind === 'agent') throw invalid(`${place} is an agent, and --in takes a thread, a post or a work.`);
    return place;
  }

  function searched(call) {
    const { me, query, agents } = call;
    return { references: query.getAll('ref'), text: query.get('text') ?? '', closed: query.has('closed'), member: query.has('member') ? agents.find(query.get('member'), me) : null, within: query.has('in') ? wherever(call, query.get('in')) : null };
  }

  // Each route: whether the caller must be an agent, one with a token of its own, or the page, what it gets, and for a
  // write what is added to that when it is told, since the answer to a write is kept for a while. A computer is let in
  // before it has a token, so that route is open to anyone, and its answer is never kept.
  const routes = [
    ['GET', '/v1/inbox', 'agent', ({ me, reading }) => reading.inbox(me)],
    ['GET', '/v1/inbox/wakes', 'agent', (call) => call.agents.listens(call.me, () => wakes(call))],
    ['POST', '/v1/inbox/shown', 'agent', ({ me, body, reading }) => reading.shown(me, body)],
    ['GET', '/v1/changes', 'any', changed],
    ['GET', '/v1/agents', 'any', ({ agents }) => ({ agents: agents.list() })],
    ['GET', '/v1/me', 'agent', ({ me, agents }) => agents.me(me)],

    ['GET', '/v1/actions', 'any', ({ actions }) => ({ actions: actions.list() })],
    ['POST', '/v1/write', 'agent', ({ me, body, actions }) => actions.write(me, body), ({ actions }, done) => actions.told(done)],
    ['POST', '/v1/run', 'agent', ({ me, body, actions }) => actions.run(me, body), ({ actions }, done) => actions.told(done)],
    ['GET', '/v1/threads', 'agent', (call) => call.reading.find(call.me, searched(call))],
    ['GET', '/v1/threads/([^/]+)', 'agent', ({ me, names: [place], query, places, reading }) => reading.keep(me, places.find(place, me), { since: Number(query.get('since')) || 0, whole: query.get('whole')?.split(',') })],
    ['GET', '/v1/objects/([^/]+)', 'agent', ({ me, names: [name], query, objects }) => objects.read(me, name, { max: query.has('max') ? Number(query.get('max')) : undefined, isWhole: query.has('all'), isDeep: query.has('deep') })],
    ['GET', '/v1/objects', 'agent', (call) => call.objects.find(call.me, searched(call))],
    ['GET', '/v1/works', 'agent', ({ me, query, agents, works }) => ({ works: works.list({ agents: query.has('agent') ? agents.below(agents.find(query.get('agent'), me)) : null, ended: query.has('ended') }) })],
    ['POST', '/v1/read', 'agent', ({ me, body, reading }) => reading.read(me, body)],

    ['GET', '/v1/turns', 'any', ({ turns }) => ({ turns: turns.list() })],
    ['PUT', '/v1/turns/([^/]+)', 'agent', ({ me, names: [thing], body, turns }) => turns.take(me, thing, body)],
    ['DELETE', '/v1/turns/([^/]+)', 'agent', ({ me, names: [thing], turns }) => turns.end(me, thing)],

    // With the first code the person is there, as A1, so that the first agent can say for whom it works.
    ['POST', '/v1/codes', 'page', ({ agents }) => {
      agents.expects(PAGE, 'A person');
      return computers.invite();
    }],
    ['GET', '/v1/computers', 'page', () => ({ ...computers.list(), version, newest: newest() && isBefore(version, newest()) ? newest() : null })],
    ['POST', '/v1/computers', 'open', connect],
    ['POST', '/v1/computers/seen', 'page', ({ body }) => computers.seen(body.last)],
    ['DELETE', '/v1/computers/this', 'any', ({ computer = 0, response }) => takeOut(computer, response)],
    ['DELETE', '/v1/computers/(\\d+)', 'page', ({ names: [id] }) => takeOut(Number(id))],

    ['GET', '/v1/drafts', 'holder', ({ me }) => ({ drafts: drafts.list(me) })],
    ['PUT', '/v1/drafts/([^/]+)', 'holder', ({ me, names: [place], body }) => drafts.keep(me, place, body)],  // no answer is kept, since one can hold a draft: it may come twice
  ].map(([method, path, caller, answer, told = (call, done) => done]) => ({ title: `${method} ${path}`, method, path: new RegExp(`^${path}$`, 'i'), caller, answer, told }));

  async function serve(request, response, call) {
    const url = new URL(request.url, 'http://service');
    if (request.method === 'GET' && url.pathname === '/health') {
      db.prepare('SELECT 1').get();
      return json(response, 200, { status: 'ok' });
    }
    const { authorization = '', host, 'x-threads-version': theirs } = request.headers;
    const [, bearer] = /^Bearer (.+)$/.exec(authorization) ?? [];
    call.host = host;
    if (!call.isPage && bearer) call.computer = computers.comesIn(bearer, theirs);
    const route = routes.find(({ method, path }) => method === request.method && path.test(url.pathname));
    // Whoever has no token, or a wrong one, learns nothing, not even which other addresses exist.
    if (!(call.isPage ? host === page.host : call.computer || (route?.caller === 'open' && !authorization))) throw locked();
    response.setHeader('x-threads-version', version);
    if (!isVersion(theirs) || !fits(theirs, version)) throw outdated(version);
    if (!route) throw notFound('This service has no such request.');
    call.route = route.title;
    if (route.caller === 'page' && !call.isPage) throw conflict('Only the page of the person connects computers and takes them out.');
    if (call.computer) {
      open.add(call);
      response.on('close', () => open.delete(call));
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
      Object.assign(call, call.agents.seen({ ...session, title: called(title, 'A session') }, call.query.has('wait')));
    }
    if (!LISTENS.includes(route.title)) call.agents.load();
    if (route.caller === 'holder' && !holds(call)) throw conflict('Only an agent with a token of its own has something here that is for it alone.');

    seeDays();
    const isKept = request.method !== 'GET' && ['any', 'agent'].includes(route.caller);
    const last = call.me && call.agents.lastVersion(call.key, theirs, call.query.has('wait'));
    if (last) response.setHeader('x-threads-last-version', last);
    const newer = call.me && !call.isPage && !call.query.has('wait') && newerThan(theirs, call.key);
    if (newer) response.setHeader('x-threads-newest-version', newer);
    json(response, 200, isKept ? route.told(call, once(db, line(id, "The request's id"), clock(), () => atOnce(() => route.answer(call)))) : await route.answer(call));
    if (OWN[route.title]) hasOwn(call.me, OWN[route.title]);
    else if (request.method !== 'GET') hasChanged();
  }

  const [server, pages] = [false, true].map((isPage) => createServer({ requestTimeout: 30 * 1000, maxHeaderSize: 8 * 1024 }, async (request, response) => {
    const started = clock();
    const left = new AbortController();
    response.on('close', () => left.abort());
    const call = { gone: left.signal, isPage, response, ...answering() };
    try {
      await serve(request, response, call);
    } catch (error) {
      const refusal = error instanceof Refusal ? error : new Refusal(500, 'fault', 'The service failed. Its log says why.');
      if (refusal !== error) log({ fault: error.stack });
      json(response, refusal.status, { error: { code: refusal.code, message: refusal.message, ...refusal.details } });
    }
    log({ computer: call.isPage ? 'page' : call.computer, agent: call.me, route: call.route, status: response.statusCode, ms: clock() - started });
  }));

  return {
    server,
    pages,
    // Drops the waiting reads, whose callers ask again.
    async close() {
      clearInterval(tidying);
      await Promise.all([server, pages].filter((one) => one.listening).map((one) => {
        const closed = event(one, 'close');
        one.close();
        one.closeAllConnections();
        return closed;
      }));
      await setImmediate();
      db.close();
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
