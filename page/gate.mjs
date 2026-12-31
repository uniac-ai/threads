// Whether a gate stands before the page, which has no sign-in of its own. Uniac tells
// a program neither its address nor who is signed in. So the page asks its own address
// from outside, without a sign-in, for a path that nobody else asks for. A gate answers
// 401, and the page itself never does.
import { randomUUID } from 'node:crypto';

// A proof counts for so long, since somebody can open the address while the page runs.
// It is renewed from half of that on, so that nobody waits for it.
const COUNTS = 60 * 1000;
// Whoever comes where no gate stands makes the page ask no more often.
const PAUSE = 5 * 1000;
const MOST = 100;

const OPEN = `Whoever has this page's address could open it, and write as the person. So it stays closed until a sign-in stands before it. In uniac.yaml, that is "access: private":

    public_ports: [{ port: 8080, type: http, access: private }]

Then run "uniac deploy", and load the page again.
`;
const UNKNOWN = "This page opens once it has seen that a sign-in stands before it, and its own address doesn't answer it now. Load it again in a moment.\n";

export function createGate({ ask = fetch, clock = Date.now } = {}) {
  const seen = new Map();

  async function look(host, one) {
    const at = clock();
    const answer = await ask(`https://${host}/${randomUUID()}`, { redirect: 'manual', signal: AbortSignal.timeout(10 * 1000) }).catch(() => undefined);
    // Whoever is busy or down says nothing about who may come in.
    const says = answer && answer.status !== 429 && answer.status < 500;
    if (answer?.status === 401) one.proven = at;
    else if (says) one.proven = -Infinity;
    one.why = says ? OPEN : UNKNOWN;
  }

  // Says why the page is closed to who comes by a hostname, or nothing when it isn't.
  return async function closed(host = '') {
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(host)) return OPEN;
    if (!seen.has(host) && seen.size === MOST) seen.clear();
    const one = seen.get(host) ?? seen.set(host, { proven: -Infinity, asked: -Infinity }).get(host);
    const counts = () => clock() - one.proven < COUNTS;
    if (clock() - one.proven >= COUNTS / 2 && clock() - one.asked >= PAUSE) {
      one.asked = clock();
      one.looks = look(host, one);
    }
    if (!counts()) await one.looks;
    return counts() ? undefined : one.why;
  };
}
