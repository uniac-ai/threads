// The number of this version, which the service, the page and the command have together, and where each one lies.
import { readFileSync } from 'node:fs';

const beside = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
const parts = (version) => version.split('.').map(Number);

export const { version: thisVersion } = JSON.parse(beside('package.json'));

export const isVersion = (value) => typeof value === 'string' && /^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(value);

export const RELEASES = 'https://github.com/uniac-ai/threads/releases';
// From npm 12 on, it takes a package from an address only where one allows it for what one names oneself.
export const installLine = (version) => `npm install -g --allow-remote=root ${RELEASES}/download/v${version}/threads.tgz`;

// Two of them understand each other when their first number is the same.
export const fits = (one, other) => parts(one)[0] === parts(other)[0];

const isLater = (one, other) => {
  const [a, b] = [parts(one), parts(other)];
  const at = a.findIndex((number, i) => number !== b[i]);
  return at >= 0 && a[at] > b[at];
};

export const isBefore = (one, other) => isLater(other, one);

// What is new for agents after one version and up to this one.
export function newSince(version) {
  return beside('CHANGELOG.md').split(/^## /m).slice(1).map((one) => one.split('\n'))
    .filter(([number]) => isVersion(number) && isLater(number, version) && !isLater(number, thisVersion))
    .flatMap(([, ...lines]) => lines.filter((line) => line.startsWith('- For agents: ')).map((line) => `  ${line.slice(14)}`));
}
