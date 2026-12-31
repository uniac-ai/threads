// Starts the service from its environment.
import { thisVersion } from '../version.mjs';
import { askForNewest } from './newest.mjs';
import { createService } from './server.mjs';

// Outside of a container it listens on this computer alone: whoever reaches the page's
// port speaks as the person.
const isContainer = !!process.env.THREADS_CONTAINER;
const { THREADS_DATABASE: file, THREADS_PAGE_HOST: host = isContainer ? 'threads:8081' : 'localhost:8081', THREADS_ASK_GITHUB: asks = 'yes' } = process.env;
if (!file) throw new Error('THREADS_DATABASE is not set.');

const service = createService({
  file,
  version: thisVersion,
  newest: asks === 'no' ? undefined : askForNewest(),
  page: { host },
  log: (entry) => console.log(JSON.stringify({ at: new Date().toISOString(), ...entry })),
});

for (const [server, port] of [[service.pages, new URL(`http://${host}`).port], [service.server, process.env.PORT ?? 8080]]) {
  server.listen(Number(port), ...(isContainer ? [] : ['127.0.0.1']), () => console.log(JSON.stringify({ listening: server.address().port })));
}
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => service.close().then(() => process.exit(0)));
