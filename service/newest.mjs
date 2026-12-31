// The newest version on GitHub. The service asks once a day, and tells the page and the computers, so that
// these speak to nobody but the service. Nothing goes along with the question.
import { RELEASES, isVersion } from '../version.mjs';

const DAY = 24 * 60 * 60 * 1000;

export function askForNewest(ask = fetch) {
  let newest;
  // The address of the latest release leads to the one of its tag, and that is the answer.
  async function look() {
    const answer = await ask(`${RELEASES}/latest`, { method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(10 * 1000) }).catch(() => undefined);
    const version = answer?.headers.get('location')?.split(`${RELEASES}/tag/v`)[1];
    if (isVersion(version)) newest = version;
  }
  look();
  setInterval(look, DAY).unref();
  return () => newest;
}
