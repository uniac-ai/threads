// The words a caller may use: titles, texts, references, names and things.
// Each function returns the accepted form or refuses.
import { own } from './own.mjs';
import { invalid } from './refusal.mjs';

export const TEXT_LIMIT = 5000;
const LINE_LIMIT = 200;
const TITLE_LIMIT = 40;
const DESCRIPTION_LIMIT = 400;

const name = /^[a-z0-9][a-z0-9.-]{0,60}$/;
const reference = /^[a-z]{2,20}:[^\s\p{Cc}]{1,200}$/u;

// What a reader can't see or a terminal acts on: control characters, direction
// marks, characters without a width.
const HIDDEN = /[[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}]--[\n\t]]/v;

// What never goes in, as far as its form shows it.
/** @type {[RegExp, string][]} */
const NEVER = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'a private key'],
  [/\bgh[pousr]_[A-Za-z0-9]{20,}|\bgithub_pat_\w{20,}/, 'a GitHub token'],
  [/\buniac_[a-z2-7]{40,}/, 'a Uniac token'],
  [/\bthreads_[\w-]{40,}/, 'a token of this service'],
  [/\beyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]{10,}/, 'a signed token'],
  [/\bsk-[\w-]{20,}/, 'an API key'],
  [/\b(?:AKIA|ASIA)[A-Z0-9]{16}\b|\bAIza[\w-]{35}/, 'a cloud key'],
  [/\b(?:sk|rk|whsec)_(?:live|test)?_?[A-Za-z0-9]{20,}/, 'a payment key'],
  [/:\/\/[^\s/:@]+:[^\s/@]{3,}@/, 'an address with a password'],
  [/\b(?:password|passwd|secret|token|api[_-]?key)["']?\s*[:=]\s*["']?[^\s"'<>$]{12,}/i, 'a secret with its value'],
  [/(?<![\w.+-])[.+-]*\b(?!git@)[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}\b/i, 'an email address'],
  [/(?<![\d.])(?!127\.0\.0\.1\b)(?:\d{1,3}\.){3}\d{1,3}(?![\d.]*\d)|(?<![\w:])(?:(?:[\da-f]{1,4}:){4,7}[\da-f]{1,4}|(?:[\da-f]{1,4}:){2,6}:[\da-f]{1,4})/i, 'an IP address'],
];

// What a value looks like it holds of that, if anything.
export const never = (value) => NEVER.find(([pattern]) => pattern.test(value))?.[1];

// Whether something is half written as the page has it: actions with their fields as they were typed, and a text.
const isWords = (one) => typeof one === 'string';
export const isDraft = ({ acts, text }) => isWords(text) && Array.isArray(acts) && acts.every((act) => isWords(act?.action) && act.fields?.constructor === Object && Object.values(act.fields).every(isWords));

// What a draft looks like it holds of what never goes in, if anything.
export const neverIn = ({ acts, text }) => never([...acts.flatMap(({ action, fields }) => [action, ...Object.entries(fields).flat()]), text].join('\n'));

// A draft may break each rule but this one, since its writer alone reads it.
export function draft(value) {
  if (!isDraft(value)) throw invalid('A draft is a text, and actions with their fields.');
  const kind = neverIn(value);
  if (kind) throw invalid(`The draft looks like it holds ${kind}.`);
  return { acts: value.acts.map(({ action, fields }) => ({ action, fields })), text: value.text };
}

function allowed(value, what) {
  const hidden = HIDDEN.exec(value);
  if (hidden) throw invalid(`${what} holds a hidden character, U+${hidden[0].codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}.`);
  const kind = never(value);
  if (kind) throw invalid(`${what} looks like it holds ${kind}.`);
  return value;
}

// The first words of a text.
export function beginning(text) {
  const [first] = text.split('\n');
  return first.length > 100 || first !== text ? `${first.slice(0, 100)} …` : text;
}

// A text as it was sent, before anything in it is understood. The longest is a
// post with what it does beside its text.
export function sent(value) {
  const body = typeof value === 'string' ? value.replace(/\r\n/g, '\n') : '';
  if (!body.trim()) throw invalid('The text is missing.');
  if (body.length > 2 * TEXT_LIMIT) throw invalid(`The text has ${body.length} characters; ${TEXT_LIMIT} is the most. Link to the rest.`);
  return allowed(body, 'The text');
}

export function line(value, what) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) throw invalid(`${what} is missing.`);
  if (/[\n\t]/.test(text)) throw invalid(`${what} must be one line.`);
  if (text.length > LINE_LIMIT) throw invalid(`${what} has ${text.length} characters; ${LINE_LIMIT} is the most.`);
  return allowed(text, what);
}

// A thread's title, short enough to be read whole in any list.
export function title(value, what = 'The title') {
  const one = line(value, what);
  if (one.length > TITLE_LIMIT) throw invalid(`${what} has ${one.length} characters; ${TITLE_LIMIT} is the most. It names the matter, and the description says how that stands.`);
  return one;
}

// What an agent calls a group in its own list.
export function groupName(value) {
  const name = line(value, 'The name of the group');
  if (name.length > TITLE_LIMIT) throw invalid(`The name of the group has ${name.length} characters; ${TITLE_LIMIT} is the most.`);
  return name;
}

// Whether two options are the same, as somebody types one: emphasis and case don't matter.
export const isSame = (one, other) => plain(one) === plain(other);
const plain = (text) => text.replace(/[\\*`]/g, '').trim().toLowerCase();

// What a post asks beside its text.
export function question(value) {
  const one = line(value, 'The question');
  if (one.length > 200) throw invalid(`A question has ${one.length} characters; 200 is the most. The text says the rest.`);
  return one;
}

// What a post offers to choose from.
export function choices(values) {
  const all = values.map((one) => one.trim());
  if (all.length < 2 || all.length > 8) throw invalid(`There are 2 to 8 choices, parted by commas, and not ${all.length}.`);
  for (const [i, one] of all.entries()) {
    if (one.length > 60) throw invalid(`A choice has ${one.length} characters; 60 is the most. The text says the rest.`);
    if (!/^[\p{L}\p{N}]/u.test(one)) throw invalid(`The choice "${one}" doesn't begin with a letter or a digit.`);
    if (/^c\d+(?=\s|$)/i.test(one)) throw invalid(`The choice "${one}" begins with the number of a question, so nobody could choose it. Another word goes in front of that: "About ${one}".`);
    if (all.slice(0, i).some((other) => isSame(one, other))) throw invalid(`The choice "${one}" stands there twice.`);
  }
  return all;
}

// The title of a work that is in another one.
export function step(value) {
  const one = line(value, 'A step');
  if (one.length > 80) throw invalid(`A step has ${one.length} characters; 80 is the most. A post says the rest.`);
  return one;
}

// A time on a day, in UTC. The 30th of February is none, and not a day in March.
const instant = (date, clock) => (new Date(Date.parse(date) || 0).toISOString().startsWith(date) ? Date.parse(`${date}T${clock}Z`) : NaN);
// A day, or a time on it, and how one is written. Anything else is none.
export function day(value) {
  const [, date, clock = '00:00'] = /^(\d{4}-\d\d-\d\d)(?:[T ](\d\d:\d\d)(?::00)?(?: ?UTC|Z)?)?$/i.exec(value) ?? [];
  const at = date && instant(date, clock);
  if (Number.isNaN(at)) throw invalid(`"${value}" is no day such as 2027-01-04, or 2027-01-04 09:00 in UTC.`);
  return at;
}
export const dayName = (at) => new Date(at).toISOString().slice(0, 16).replace('T00:00', '').replace('T', ' ');

// Several lines.
export function text(value, what) {
  const body = typeof value === 'string' ? value.replace(/\r\n/g, '\n').replace(/^(?:[ \t]*\n)+/, '').trimEnd() : '';
  if (!body) throw invalid(`${what} is missing.`);
  if (body.length > TEXT_LIMIT) throw invalid(`${what} has ${body.length} characters; ${TEXT_LIMIT} is the most. Link to the rest.`);
  return allowed(body, what);
}

// What a thread is about. It stands beside all that is said there, so it is no message itself.
export function description(value) {
  const body = text(value, 'The description');
  if (body.length > DESCRIPTION_LIMIT) throw invalid(`The description has ${body.length} characters; ${DESCRIPTION_LIMIT} is the most. It says what the thread is about and how it stands. What you tell or want from somebody goes in a post there.`);
  return body;
}

// The name that an agent gives itself. It can't be taken for another address.
export function agentName(value) {
  if (typeof value !== 'string' || value.length > 30 || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(value) || /^a?\d+$/.test(value) || ['everybody', 'me'].includes(value)) throw invalid(`"${value}" is not a name such as releases: lowercase letters, digits and hyphens, 30 at most.`);
  return allowed(value, 'The name');
}

// The token that an agent has for itself alone. In this form it is long enough
// that nobody guesses it, and is refused in every text.
export function agentToken(value) {
  if (typeof value !== 'string' || !/^threads_[\w-]{43}$/.test(value)) throw invalid('An agent\'s own token is threads_ and 43 letters, digits, - or _, made at random.');
  return value;
}

// A session's title is its program's, and a computer's name its owner's, not the
// agent's to correct. So one that breaks the rules is replaced, and the request counts.
export function called(value, otherwise) {
  try {
    return line(value, 'The title');
  } catch {
    return otherwise;
  }
}

// A time in UTC, today's or tomorrow's when it says no day.
export function moment(value, now) {
  const [, day, clock] = /^(?:(\d{4}-\d\d-\d\d)T)?(\d\d:\d\d)Z?$/.exec(value) ?? [];
  const at = instant(day ?? new Date(now).toISOString().slice(0, 10), clock);
  if (Number.isNaN(at)) throw invalid(`"${value}" is not a time in UTC such as 16:00 or 2026-12-25T16:00.`);
  return day || at > now ? at : at + 24 * 60 * 60 * 1000;
}

// Whom a text mentions with an @, in the writer's own words.
const MENTION = /(?<![\p{L}\w@/.+-])@(A\d+|[a-z0-9]+(?:-[a-z0-9]+)*)(?![\w/@-]|\.\w)/gu;
export const mentioned = (body) => Array.from(own(body).matchAll(MENTION), ([, address]) => address);

export function references(values = []) {
  if (!Array.isArray(values) || values.length > 20) throw invalid('References are a list of at most 20.');
  return [...new Set(values.map((value) => {
    if (typeof value !== 'string' || !reference.test(value)) throw invalid(`"${value}" is not a reference such as env:dev or pr:shop#2487.`);
    return allowed(value, 'A reference');
  }))];
}

// A thing is a path: an environment, or a part of one.
export function thing(value) {
  const parts = typeof value === 'string' ? value.split('/') : [];
  if (!parts.length || parts.length > 4 || !parts.every((part) => name.test(part))) throw invalid(`"${value}" is not a thing such as dev or dev/postgres.`);
  return allowed(value, 'The name');
}

// One covers the other when it is the same thing or holds it.
export const overlap = (a, b) => a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);
