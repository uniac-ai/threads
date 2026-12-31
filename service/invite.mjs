// Prints a code that lets one computer in, once and for ten minutes, as "Connect a computer" on the page does:
// uniac exec threads -- node service/invite.mjs. Whoever can run it here can write as the person anyway.
import { request } from 'node:http';
import { thisVersion } from '../version.mjs';

const { THREADS_PAGE_HOST: host = process.env.THREADS_CONTAINER ? 'threads:8081' : 'localhost:8081' } = process.env;
const { port } = new URL(`http://${host}`);
request({ host: '127.0.0.1', port, method: 'POST', path: '/v1/codes', headers: { host, 'x-threads-version': thisVersion } }, async (answer) => {
  const { code, error } = JSON.parse(Buffer.concat(await answer.toArray()));
  if (error) throw new Error(error.message);
  console.log(code);
}).end();
