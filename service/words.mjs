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
// marks, characters without a width. The flags that are spelled out stay, and so does what joins letters or emoji, but behind
// plain letters and digits, where it joins nothing and would only make a word look like another one.
const HIDDEN = /(\p{RGI_Emoji_Tag_Sequence})|[[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Default_Ignorable_Code_Point}]--[\n\t\u200c\u200d\ufe0e\ufe0f]]/gv;

const IDLE = /(?<=^|[\0-\x7f])[\u200c\u200d\ufe0e\ufe0f]+(?!\u20e3)/gu;

// A text without what is hidden in it, which comes along with what one copies. What ends a line in some programs alone is a
// space here: whoever put a > before each line of a pasted text didn't see that one, and what follows it would act.
export const seen = (value) => (typeof value === 'string' ? value.replace(/\r\n/g, '\n').replace(/[\r\v\f\x85\u2028\u2029]/g, ' ').replace(HIDDEN, '$1').replace(IDLE, '') : '');

// Whether something is half written as the page has it: actions with their fields as they were typed, and a text.
const isWords = (one) => typeof one === 'string';
export const isDraft = ({ acts, text }) => isWords(text) && Array.isArray(acts) && acts.every((act) => isWords(act?.action) && act.fields?.constructor === Object && Object.values(act.fields).every(isWords));

// A draft may break each rule, since its writer alone reads it.
export function draft(value) {
  if (!isDraft(value)) throw invalid('A draft is a text, and actions with their fields.');
  return { acts: value.acts.map(({ action, fields }) => ({ action, fields })), text: value.text };
}

// The first words of a text.
export function beginning(text) {
  const [first] = text.split('\n');
  return first.length > 100 || first !== text ? `${first.slice(0, 100)} …` : text;
}

// A text as it was sent, before anything in it is understood. The longest is a
// post with what it does beside its text.
export function sent(value) {
  const body = seen(value);
  if (!body.trim()) throw invalid('The text is missing.');
  if (body.length > 2 * TEXT_LIMIT) throw invalid(`The text has ${body.length} characters; ${TEXT_LIMIT} is the most. Link to the rest.`);
  return body;
}

export function line(value, what) {
  const text = seen(value).trim();
  if (!text) throw invalid(`${what} is missing.`);
  if (/[\n\t]/.test(text)) throw invalid(`${what} must be one line.`);
  if (text.length > LINE_LIMIT) throw invalid(`${what} has ${text.length} characters; ${LINE_LIMIT} is the most.`);
  return text;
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
  const body = seen(value).replace(/^(?:[ \t]*\n)+/, '').trimEnd();
  if (!body) throw invalid(`${what} is missing.`);
  if (body.length > TEXT_LIMIT) throw invalid(`${what} has ${body.length} characters; ${TEXT_LIMIT} is the most. Link to the rest.`);
  return body;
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
  return value;
}

// The token that an agent has for itself alone. In this form it is long enough
// that nobody guesses it.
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
  const all = values.map(seen);
  for (const one of all) if (!reference.test(one)) throw invalid(`"${one}" is not a reference such as env:dev or pr:shop#2487.`);
  return [...new Set(all)];
}

// A thing is a path: an environment, or a part of one.
export function thing(value) {
  const parts = typeof value === 'string' ? value.split('/') : [];
  if (!parts.length || parts.length > 4 || !parts.every((part) => name.test(part))) throw invalid(`"${value}" is not a thing such as dev or dev/postgres.`);
  return value;
}

// One covers the other when it is the same thing or holds it.
export const overlap = (a, b) => a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);
