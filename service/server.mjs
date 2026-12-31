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
  const agents = new Agents(db, time);
  const places = new Places(db, time, agents);
  const choices = new Choices(db, time, agents, places);
  const blocks = new Blocks(db, time, agents, places, choices);
  const works = new Works(db, time, agents, places, blocks);
  const posts = new Posts(db, time, agents, places, choices, works);
  const threads = new Threads(db, time, agents, places, posts);
  const marks = new Marks(db, places);
  const reading = new Reading(db, time, agents, places, choices, posts, threads, works, marks);
  const turns = new Turns(db, time, agents);
  const actions = new Actions(agents, places, blocks, posts, threads, works, marks, turns, reading);
  const objects = new Objects(db, agents, places, choices, blocks, posts, threads, works, marks, turns, reading);
  const drafts = new Drafts(db, time);
  const computers = new Computers(db, time);
  const open = new Set();
  const changes = new EventEmitter().setMaxListeners(0);
  const began = clock();
  let written = 0;
  const saves = new Map();
  const heard = new Map();  // of which newer version a session was told

  const waitsUntil = (query) => clock() + Math.min(LONGEST_WAIT, Number(query.get('wait')) || 0) * 1000;
  async function nextChange(gone, before, ...kinds) {
    const over = new AbortController();
    const until = Math.min(before, blocks.nextDay() ?? before);
    const signal = AbortSignal.any([gone, over.signal, AbortSignal.timeout(Math.max(0, until - clock()))]);
    await Promise.race(['change', ...kinds].map((kind) => event(changes, kind, { signal }))).catch(() => {});
    over.abort();
    if (!gone.aborted) seeDays();
  }

  function hasChanged() {
    written += 1;
    changes.emit('change');
  }

  const settle = () => transaction(db, () => atOnce(() => blocks.settle()));

  // A day that blocks a work comes by itself, so whoever looks or waits then sees that it has come.
  function seeDays() {
    if (!blocks.isDue()) return;
    settle();
    hasChanged();
  }

  const tidy = () => {
    threads.removeClosedBefore(clock() - THREADS_KEPT);
    works.removeEndedBefore(clock() - THREADS_KEPT);
    turns.removeOver();
    drafts.removeOld();
    settle();  // what was removed blocks nothing
  };
  tidy();
  const tidying = setInterval(tidy, 60 * 60 * 1000).unref();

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
    let woken;
    do {
      woken = reading.wakes(agents.of(key), cycles);
      if (!woken.wakes) await nextChange(gone, until);
    } while (!woken.wakes && !gone.aborted && clock() < until);
    return woken.wakes ? { ...woken, happened: reading.happened(agents.of(key)) } : woken;
  }

  // Only such a one is known to be that agent: whoever has the service's token can speak as any other.
  const holds = (me) => !!me && !!agents.card(me).token_at;

  // Up to where everything is written, for a caller that waits as soon as that is
  // no longer what it knows. Each start of the service begins anew. How often an
  // agent's drafts were changed is told to that agent alone. What a caller doesn't
  // send, such as a page from before a release, it doesn't wait for.
  async function changed({ me, gone, query }) {
    const until = waitsUntil(query);
    const now = () => ({ since: `${began}.${written}`, ...(holds(me) && { drafts: String(saves.get(me) ?? 0) }) });
    let found;
    do {
      found = now();
      if (Object.entries(found).some(([name, value]) => (query.get(name) ?? value) !== value)) return found;
      await nextChange(gone, until, `drafts of ${me}`);
    } while (!gone.aborted && clock() < until);
    return found;
  }

  // No answer to it is kept, since one can hold a draft: it may come twice.
  function saveDraft({ me, names: [place], body }) {
    const saved = drafts.keep(me, place, body);
    saves.set(me, (saves.get(me) ?? 0) + 1);
    changes.emit(`drafts of ${me}`);
    return saved;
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

  function wherever(me, name) {
    const place = places.find(name, me);
    if (place.kind === 'agent') throw invalid(`${place} is an agent, and --in takes a thread, a post or a work.`);
    return place;
  }

  const searched = (me, query) => ({ references: query.getAll('ref'), text: query.get('text') ?? '', closed: query.has('closed'), member: query.has('member') ? agents.find(query.get('member'), me) : null, within: query.has('in') ? wherever(me, query.get('in')) : null });

  // Each route: whether the caller must be an agent, one with a token of its own, or the page, what it gets, and for a
  // write what is added to that when it is told, since the answer to a write is kept for a while. A computer is let in
  // before it has a token, so that route is open to anyone, and its answer is never kept.
  const routes = [
    ['GET', '/v1/inbox', 'agent', ({ me }) => reading.inbox(me)],
    ['GET', '/v1/inbox/wakes', 'agent', (call) => agents.listens(call.me, () => wakes(call))],
    ['POST', '/v1/inbox/shown', 'agent', ({ me, body }) => reading.shown(me, body)],
    ['GET', '/v1/changes', 'any', changed],
    ['GET', '/v1/agents', 'any', () => ({ agents: agents.list() })],
    ['GET', '/v1/me', 'agent', ({ me }) => agents.me(me)],

    ['GET', '/v1/actions', 'any', () => ({ actions: actions.list() })],
    ['POST', '/v1/write', 'agent', ({ me, body }) => actions.write(me, body), (done) => actions.told(done)],
    ['POST', '/v1/run', 'agent', ({ me, body }) => actions.run(me, body), (done) => actions.told(done)],
    ['GET', '/v1/threads', 'agent', ({ me, query }) => reading.find(me, searched(me, query))],
    ['GET', '/v1/threads/([^/]+)', 'agent', ({ me, names: [place], query }) => reading.keep(me, places.find(place, me), Number(query.get('since')) || 0)],
    ['GET', '/v1/places/([^/]+)', 'agent', ({ me, names: [place], query }) => reading.show(me, place, { all: query.has('all'), outline: query.has('outline') })],
    ['GET', '/v1/objects/([^/]+)', 'agent', ({ me, names: [name], query }) => objects.read(me, name, { max: query.has('max') ? Number(query.get('max')) : undefined, isWhole: query.has('all'), isDeep: query.has('deep') })],
    ['GET', '/v1/objects', 'agent', ({ me, query }) => objects.find(me, searched(me, query))],
    ['GET', '/v1/posts', 'agent', ({ me, query }) => objects.said(me, searched(me, query))],
    ['GET', '/v1/works', 'agent', ({ me, query }) => ({ works: works.list({ agents: query.has('agent') ? agents.below(agents.find(query.get('agent'), me)) : null, ended: query.has('ended') }) })],
    ['GET', '/v1/works/(w\\d+)', 'agent', ({ me, names: [name] }) => works.one(me, places.find(name, me).id)],
    ['GET', '/v1/recent', 'agent', ({ me }) => reading.recent(me)],
    ['GET', '/v1/news', 'agent', ({ me }) => reading.news(me)],
    ['POST', '/v1/read', 'agent', ({ me, body }) => reading.read(me, body)],

    ['GET', '/v1/turns', 'any', () => ({ turns: turns.list() })],
    ['PUT', '/v1/turns/([^/]+)', 'agent', ({ me, names: [thing], body }) => turns.take(me, thing, body)],
    ['DELETE', '/v1/turns/([^/]+)', 'agent', ({ me, names: [thing] }) => turns.end(me, thing)],

    // With the first code the person is there, as A1, so that the first agent can say for whom it works.
    ['POST', '/v1/codes', 'page', () => {
      agents.expects(PAGE, 'A person');
      return computers.invite();
    }],
    ['GET', '/v1/computers', 'page', () => ({ ...computers.list(), version, newest: newest() && isBefore(version, newest()) ? newest() : null })],
    ['POST', '/v1/computers', 'open', connect],
    ['POST', '/v1/computers/seen', 'page', ({ body }) => computers.seen(body.last)],
    ['DELETE', '/v1/computers/this', 'any', ({ computer = 0, response }) => takeOut(computer, response)],
    ['DELETE', '/v1/computers/(\\d+)', 'page', ({ names: [id] }) => takeOut(Number(id))],

    ['GET', '/v1/drafts', 'holder', ({ me }) => ({ drafts: drafts.list(me) })],
    ['PUT', '/v1/drafts/([^/]+)', 'holder', saveDraft],
  ].map(([method, path, caller, answer, told = (done) => done]) => ({ title: `${method} ${path}`, method, path: new RegExp(`^${path}$`, 'i'), caller, answer, told }));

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
      Object.assign(call, agents.seen({ ...session, title: called(title, 'A session') }, call.query.has('wait')));
    }
    if (route.caller === 'holder' && !holds(call.me)) throw conflict('Only an agent with a token of its own has something here that is for it alone.');

    seeDays();
    const writes = request.method !== 'GET' && route.caller !== 'holder';
    const isKept = writes && ['any', 'agent'].includes(route.caller);
    const last = call.me && agents.lastVersion(call.key, theirs, call.query.has('wait'));
    if (last) response.setHeader('x-threads-last-version', last);
    const newer = call.me && !call.isPage && !call.query.has('wait') && newerThan(theirs, call.key);
    if (newer) response.setHeader('x-threads-newest-version', newer);
    json(response, 200, isKept ? route.told(once(db, line(id, "The request's id"), clock(), () => atOnce(() => route.answer(call)))) : await route.answer(call));
    if (writes) hasChanged();
  }

  const [server, pages] = [false, true].map((isPage) => createServer({ requestTimeout: 30 * 1000, maxHeaderSize: 8 * 1024 }, async (request, response) => {
    const started = clock();
    const left = new AbortController();
    response.on('close', () => left.abort());
    const call = { gone: left.signal, isPage, response };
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
