// Starts the service from its environment.
import { existsSync } from 'node:fs';
import { thisVersion } from '../version.mjs';
import { move } from './move.mjs';
import { askForNewest } from './newest.mjs';
import { createService } from './server.mjs';

// Outside of a container it listens on this computer alone: whoever reaches the page's
// port speaks as the person.
const isContainer = !!process.env.THREADS_CONTAINER;
const { THREADS_DATABASE: database, THREADS_FILE: before, THREADS_PAGE_HOST: host = isContainer ? 'threads:8081' : 'localhost:8081', THREADS_ASK_GITHUB: asks = 'yes' } = process.env;
if (!database?.startsWith('postgres')) throw new Error('THREADS_DATABASE is no address of a Postgres, such as postgres://threads@db/threads.');
const log = (entry) => console.log(JSON.stringify({ at: new Date().toISOString(), ...entry }));

const moved = existsSync(before) && await move(database, before, { log });
if (moved) log({ moved });

const service = await createService({
  database,
  version: thisVersion,
  newest: asks === 'no' ? undefined : askForNewest(),
  page: { host },
  log,
});

for (const [server, port] of [[service.pages, new URL(`http://${host}`).port], [service.server, process.env.PORT ?? 8080]]) {
  server.listen(Number(port), ...(isContainer ? [] : ['127.0.0.1']), () => console.log(JSON.stringify({ listening: server.address().port })));
}
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => service.close(5).then(() => process.exit(0)));
