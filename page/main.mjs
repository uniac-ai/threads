// The page of a person, who reads and writes threads in the browser as one agent
// among the others, and can do all that any other can. It passes requests on to the
// port of the service where whoever comes in is that person, and only those of its own
// page. So it opens only where a gate before it checks who comes, or where nobody
// comes but from this computer.
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { thisVersion } from '../version.mjs';
import { createGate } from './gate.mjs';

const { THREADS_URL: service, THREADS_PERSON: person = 'A person', THREADS_GITHUB: github = '', THREADS_CONTAINER: isContainer, PORT = 8080 } = process.env;
if (!service) throw new Error('THREADS_URL must be set.');
if (!/^[a-z\d-]*$/i.test(github)) throw new Error('THREADS_GITHUB is the name of an organization or a user on GitHub.');  // it goes into the page as it is

const gate = createGate();
const isHere = (host = '') => ['localhost', '127.0.0.1'].some((name) => host === `${name}:${server.address().port}`);
const closed = async (host) => (isContainer ? gate(host) : isHere(host) ? undefined : 'This page opens at localhost alone.\n');

// Which page this is. One that is open sees by it that a release brought another.
const built = new URL('built/', import.meta.url);
const files = await Promise.all((await readdir(built).catch(() => [])).sort().map((name) => readFile(new URL(name, built))));
const page = createHash('sha256').update(Buffer.concat(files)).digest('hex').slice(0, 12);

const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', woff2: 'font/woff2', png: 'image/png', txt: 'text/plain; charset=utf-8' };
const HEADERS = {
  'cache-control': 'no-store',
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'cross-origin-opener-policy': 'same-origin',
  'cross-origin-resource-policy': 'same-origin',
  'referrer-policy': 'no-referrer',
  'strict-transport-security': 'max-age=31536000',
  'x-content-type-options': 'nosniff',
  'x-page': page,
  'x-robots-tag': 'noindex',
};
const BODY_LIMIT = 16 * 1024;
const zip = promisify(gzip);
const speaker = Buffer.from(JSON.stringify({ title: `${person}, on the page` })).toString('base64url');

const refusal = (status, code, message) => [status, 'application/json', JSON.stringify({ error: { code, message } })];

async function pass({ method, url, headers }, body) {
  const target = new URL(service + url);
  const answer = await fetch(target, {
    method, redirect: 'error', signal: AbortSignal.timeout((15 + Number(target.searchParams.get('wait'))) * 1000), ...(method !== 'GET' && { body }),
    headers: { 'x-threads-version': thisVersion, 'x-threads-session': speaker, 'x-threads-request': headers['x-threads-request'] ?? '' },
  });
  return [answer.status, 'application/json', await answer.text()];
}

async function answer(request) {
  const { method, url, headers: { host, 'sec-fetch-site': site } } = request;
  if (!url.startsWith('/v1/')) {
    const [, name, type] = /^\/([\w-]+\.(js|css|woff2|png|txt))$/.exec(url) ?? (url === '/' ? [url, 'index.html', 'html'] : []);
    const file = method === 'GET' && name && await readFile(new URL(name, built)).catch(() => undefined);
    if (!file) return [404, 'text/plain', 'Not found'];   // also to the gate's own question, which so asks no other one
    const why = await closed(host);
    return why ? [403, 'text/plain', why] : [200, TYPES[type], type === 'html' ? `${file}`.replace('{{THREADS_GITHUB}}', github).replace('{{PAGE}}', page) : file];
  }
  // Another site's page can make the browser send requests here. None gets
  // anywhere, not even to a read.
  if (site !== 'same-origin') return refusal(403, 'foreign', 'Only the page itself may ask this.');
  const why = await closed(host);
  if (why) return refusal(403, 'closed', why.trim());
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > BODY_LIMIT) return refusal(413, 'invalid', 'That is too long; a text has 5000 characters at most. Link to the rest.');
    chunks.push(chunk);
  }
  return pass(request, Buffer.concat(chunks));
}

const server = createServer(async (request, response) => {
  // Also a browser that hangs up while it sends comes to this.
  const [status, type, content] = await answer(request).catch(() => refusal(502, 'unreachable', "The service can't be reached."));
  // What the page is made of has another name once it is another one.
  const isKept = status === 200 && /^\/[\w-]+-[A-Z0-9]{8}\.\w+$/.test(request.url);
  const isZipped = /\bgzip\b/.test(request.headers['accept-encoding']) && /^text|json$/.test(type) && content.length > 1000;
  const headers = { ...HEADERS, 'content-type': type, ...(isKept && { 'cache-control': 'private, max-age=31536000, immutable' }), ...(isZipped && { 'content-encoding': 'gzip' }) };
  response.writeHead(status, headers).end(isZipped ? await zip(content) : content);
});
server.listen(Number(PORT), ...(isContainer ? [] : ['127.0.0.1']), () => console.log(JSON.stringify({ listening: server.address().port })));
// For some seconds not all know of the one that takes its place.
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => setTimeout(() => process.exit(0), 5000));
