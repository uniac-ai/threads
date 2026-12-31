// The newest version that npm has. The service asks once a day, and tells the page and the computers, so
// that these speak to nobody but the service. Nothing goes along with the question.
import { PACKAGE, isVersion } from '../version.mjs';

const DAY = 24 * 60 * 60 * 1000;
const ADDRESS = `https://registry.npmjs.org/-/package/${PACKAGE}/dist-tags`;

export function askForNewest(ask = fetch) {
  let newest;
  async function look() {
    const tags = await ask(ADDRESS, { redirect: 'error', signal: AbortSignal.timeout(10 * 1000) }).then((answer) => answer.json()).catch(() => undefined);
    if (isVersion(tags?.latest)) newest = tags.latest;
  }
  look();
  setInterval(look, DAY).unref();
  return () => newest;
}
