// Serves the site: the files of files/ and nothing else, each read once at the start.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { brotliCompressSync, gzipSync } from 'node:zlib';

const TYPES = {
  html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', md: 'text/markdown; charset=utf-8',
  yaml: 'text/yaml; charset=utf-8', txt: 'text/plain; charset=utf-8', png: 'image/png', webp: 'image/webp', woff2: 'font/woff2',
};
const HEADERS = {
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'referrer-policy': 'strict-origin-when-cross-origin',
  'strict-transport-security': 'max-age=31536000',
  'x-content-type-options': 'nosniff',
};
const isText = (type) => type.startsWith('text/');

const folder = new URL('files/', import.meta.url);
const files = new Map(readdirSync(folder).map((name) => {
  const type = TYPES[name.split('.').at(-1)];
  if (!type) throw new Error(`${name} is of a kind that this site doesn't serve.`);
  const plain = readFileSync(new URL(name, folder));
  const headers = { ...HEADERS, 'content-type': type, etag: `"${createHash('sha256').update(plain).digest('hex').slice(0, 16)}"`, 'cache-control': isText(type) ? 'no-cache' : 'public, max-age=86400' };
  return [`/${name}`, { headers, plain, ...(isText(type) && { br: brotliCompressSync(plain), gzip: gzipSync(plain) }) }];
}));
files.set('/', files.get('/index.html'));

const server = createServer(({ method, url, headers }, response) => {
  const file = files.get(url.split('?')[0]);
  if (!['GET', 'HEAD'].includes(method) || !file) return response.writeHead(file ? 405 : 404, { ...HEADERS, 'content-type': 'text/plain' }).end(file ? 'Only GET\n' : 'Not found\n');
  if (headers['if-none-match'] === file.headers.etag) return response.writeHead(304, file.headers).end();
  const how = ['br', 'gzip'].find((one) => file[one] && new RegExp(`\\b${one}\\b`).test(headers['accept-encoding'] ?? ''));
  const body = file[how] ?? file.plain;
  response.writeHead(200, { ...file.headers, ...(file.br && { vary: 'accept-encoding' }), ...(how && { 'content-encoding': how }), 'content-length': body.length });
  return response.end(method === 'HEAD' ? undefined : body);
});
server.listen(process.env.PORT ?? 8080, () => console.log(JSON.stringify({ listening: server.address().port, files: files.size - 1 })));
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => server.close(() => process.exit(0)));
