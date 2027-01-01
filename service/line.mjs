// The actions in a text. A line that begins with a slash and a word is one, in the
// writer's own words. The service does what stands there, and the page shows it before
// it is sent, so both read it here, by the list of the actions with their fields.
import { braces } from './braces.mjs';
import { own } from './own.mjs';

const BEHIND = 'Behind > or in backticks it is text.';
const behindNames = (line) => /^(?:@[\w-]+[\s,:]+)+\/([a-z]+)(?=\s|$)/i.exec(line)?.[1];
const begun = (line) => /^\/([^\s/]+)(?=\s|$)/.exec(line)?.[1];
// Whether an action has a name, in small letters or large ones.
export const isCalled = (action, name) => action.name.toLowerCase() === name?.toLowerCase();
const isOption = ({ field }) => field.startsWith('--');
const isWords = ({ kind }) => kind === 'line' || kind === 'text';
// What a line names that holds nothing else, so that a number that begins a sentence stays text.
const NAMED = /^[ \t]+([TPNCW]\d+(?:[ \t,]+[TPNCW]\d+)*)[ \t]*$/i;
const isList = ({ kind }) => ['targets', 'which', 'choices', 'chosen', 'lines'].includes(kind);

// What stands behind an action's name for each kind of field, up to where it ends. A question ends with its mark, and
// options go on to the end of the line.
const OPTIONS = /^[ \t]+((?:(?![ \t]--[a-z])[^\n])+)/;
const LIST = /^[ \t]*([^\s,]+(?:,[ \t]*[^\s,]+)*)/;
const FIELDS = { targets: LIST, which: LIST, choices: OPTIONS, chosen: OPTIONS, question: /^[ \t]+([^\n]*?\?)(?=[ \t]+\S)/, number: /^[ \t]+(C\d+)(?=\s|$)/i, work: /^[ \t]+(W\d+)(?=\s|$)/i, me: /^[ \t]+(me)(?=\s|$)/i };
const patternOf = ({ kind, needed }) => (kind === 'lines' ? (needed ? /^[ \t]+(\S[^\n]*)/ : NAMED) : FIELDS[kind] ?? /^[ \t]+(\S+)/);

// Where an action can be done, by what stands there. Without a place there is nothing yet, or what is one's own: the inbox and oneself.
const ANY = ['place', 'anywhere', 'whatever', 'text'];
const FITS = { nothing: ['nothing', 'text'], inbox: ['inbox', 'oneself', 'anywhere'], thread: ['thread', ...ANY], post: ['post', 'question', ...ANY], work: ['work', ...ANY], agent: ['whatever'] };
export const fitting = (actions, kind = 'nothing') => actions.filter(({ at }) => FITS[kind].includes(at));

// The beginning of a long text, up to the end of a word unless that one is very long.
function cut(text, most) {
  if (text.length <= most) return text;
  const at = text.slice(0, most + 1).search(/\s\S*$/);
  return `${text.slice(0, at > most - 40 ? at : most).replace(/[\ud800-\udbff]$/, '').trimEnd()} …`;
}

// A post's heading, if it begins with one, and what stands below that. Names in front only say whom it is
// for, unless the sentence goes on from them.
function parts(text) {
  const own = unnamed(text.replace(SHOWS, '$1'));
  const [, heading, below] = /^#{1,6}[ \t]+(\S[^\n]*)([^]*)$/.exec(own) ?? [];
  return { heading, body: heading ? unnamed(below) : own };
}
const NAMES = /^(?:(?:[\s,]+and\s+|[\s,]*)@[\w-]+)+(?:\s*[,:]\s*|\s+(?![\sa-z]))/;
const unnamed = (text) => text.replace(NAMES, '').trim() || text.trim();
// The same text with its heading in a line of its own, where it stands in that of the names.
export const laidOut = (text) => text.replace(NAMES, (names, _, all) => (/^#{1,6}[ \t]+\S/.test(all.slice(names.length)) ? `${names.trimEnd()}\n\n` : names));

// What a post says first: its heading, or else its first line.
export function firstWords(text) {
  const { heading, body } = parts(text);
  return heading ?? body.split('\n')[0];
}

// How long a post's heading can be, which is its subject and stands whole wherever the post is named.
export const SUBJECT = 80;
const plain = (words) => words?.replace(/\*\*(\S(?:.*?\S)?)\*\*/g, '$1');
export const subject = (text) => plain(parts(text).heading);

// What a post is called where another one names it: by its subject, or else by its first words, in quotation marks. Neither shows that it is bold.
export function called(text) {
  const known = subject(text);
  return known ? cut(known, SUBJECT) : `“${cut(plain(firstWords(text)), 60)}”`;
}

// A post in one line: its subject, or else as much of its first line. A … says that more follows.
const LINE = 100;
// How much stands in front of the word that somebody looks for.
const AROUND = 30;
export function opening(text) {
  const { heading, body } = parts(text);
  const [first, ...more] = body.split('\n');
  const line = cut(plain(first), LINE);
  return heading ? cut(plain(heading), SUBJECT) : more.length && !line.endsWith('…') ? `${line} …` : line;
}

// The passage of a text in which a word stands, in one line. A … stands for what is left out.
export function passage(text, word) {
  const all = plain(text).replace(/\s+/g, ' ').trim();
  const at = all.toLowerCase().indexOf(word.toLowerCase()) - AROUND;
  const space = all.indexOf(' ', at);
  const from = at <= 0 ? 0 : space >= 0 && space < at + AROUND ? space + 1 : at;
  return `${from ? '… ' : ''}${cut(all.slice(from).replace(/^[\udc00-\udfff]/, ''), LINE)}`;
}

// The same text without the line of its subject.
export const withoutSubject = (text) => (subject(text) ? laidOut(text).replace(/^#{1,6}[ \t]+\S.*$\n*/m, '').trim() : text);

// How a post begins, for whoever doesn't open it: its heading, and its first paragraph, as much of it as is seen. A … stands for what is left out.
export const SEEN = 280;
export function begins(text) {
  const { heading, body } = parts(text);
  const [first] = body.split(/\n\s*\n/);
  const words = cut(first, SEEN);
  return { ...(heading && { heading }), text: words === first && first !== body ? `${words} …` : words };
}

// What stands in a text for something that its action makes and that is shown there.
export const SHOWN = '\0';
// A line of a text that shows what it names, which stays there.
export const SHOWS = /^[ \t]*\/show[ \t]+(W\d+)[ \t]*$/gim;

// Takes a text apart. `acts` are its actions in their order, each with its `name`, the
// `action` of the list, what it `said` in its fields, and in `wrong` what is first
// missing or too much there, or that a name stands in front of it. `text` is all the rest, with the lines that said nothing
// since they can't act there. An action that `stays` is done and keeps its line. One that stands `alone` begins the text and has all of it, beside those that stay in that.
export function read(actions, text) {
  const lines = text.split('\n');
  // An action's word is whole in the writer's own words: no code or backslash goes on in it.
  const quoted = own(text).split('\n');
  const names = quoted.map((line, i) => (begun(line) === begun(lines[i]) ? begun(line) : undefined));
  const first = lines.findIndex((line) => line.trim());
  const acts = [];
  const left = [];
  let until = 0;  // the line up to which braces were read
  for (const [i, line] of lines.entries()) {
    if (i < until) continue;
    const typed = names[i];
    const action = actions.find((one) => isCalled(one, typed));
    const name = action?.name ?? typed;
    if (action?.alone && i === first) {
      const { said, wrong, rest } = fields(`/${name}`, action.fields, lines.slice(i).join('\n').slice(name.length + 1));
      const { acts: below } = read(actions.filter((one) => one.stays), lines.slice(i + 1).join('\n'));
      const other = below.find((one) => !one.action)?.name;
      return { acts: [{ name, action, said, wrong: wrong ?? (rest.trim() ? `/${name} takes no more text.` : other && `/${name} stands alone, and below it is /${other}. ${BEHIND}`) }, ...below], text: '' };
    }
    if (!action || action.alone) {
      if (name) acts.push({ name, action, ...(action && { wrong: `/${name} stands alone, in the first line. ${BEHIND}` }) });
      const late = actions.find((one) => isCalled(one, behindNames(quoted[i])));
      if (late) acts.push({ name: late.name, action: late, wrong: `/${late.name} stands behind a name, and acts only where a line begins with it. ${BEHIND}` });
      left.push(line);
      continue;
    }
    const hasBraces = action.fields.some((one) => one.within);
    const whole = (hasBraces ? lines.slice(i).join('\n') : line).slice(name.length + 1);
    const { said, wrong, rest: behind } = fields(`/${name}`, action.fields.filter((one) => one.within || !isWords(one)), whole);
    const [rest] = behind.split('\n');
    until = i + whole.slice(0, whole.length - behind.length).split('\n').length;
    acts.push({ name, action, said, wrong: wrong ?? (action.stays && rest.trim() ? `/${name} takes no more words.` : undefined), line: rest.trim() });
    if (action.shown && !wrong) left.push(SHOWN);
    if (action.stays) left.push(line);
    // Another action behind it has a line of its own, so that /ack /fyi Thanks is both.
    else if (actions.some((one) => !one.alone && isCalled(one, begun(rest.trim())))) for (const [all, one] of [[lines, rest.trim()], [quoted, rest.trim()], [names, begun(rest.trim())]]) all.splice(until, 0, one);
    else if (rest.trim()) left.push(rest.trim());
  }
  return { acts, text: left.join('\n').replace(/^(?:[ \t]*\n)+/, '').trimEnd() };
}

// Several names in one text, which commas or spaces part, or a list of them.
const several = (parting) => (given) => {
  const all = typeof given === 'string' ? given.split(parting).map((one) => one.trim()).filter(Boolean) : given;
  return Array.isArray(all) && all.every((one) => typeof one === 'string') ? all : undefined;
};
// What a name in braces can hold, and what is said of anything else. A day can have a time behind it.
const GIVEN = {
  steps: [(given) => (Array.isArray(given) ? given : undefined), () => 'Steps are a list of titles, or of braces as for a work. A list of these in it goes side by side.'],
  agents: [several(/[,\s]+/), (name) => `${name} are agents, such as "A2,A5".`],
  works: [several(/[,\s]+/), (name) => `${name} is a work, or several such as "W8,W9".`],
  blockers: [several(/,|\s+(?=[a-z]\d|\d{4}-)/i), (name) => `${name} is a work, a question, a post or a day, or several such as "W8,C7,2027-01-04".`],
  flag: [(given) => given === 'true' || undefined, (name) => `${name} is true, or left out.`],
};
const TEXT = [(given) => (typeof given === 'string' ? given : undefined), (name) => `${name} is a text in quotes.`];
// What a step can't have, since it stands in its work already.
const OUTSIDE = ['in', 'replaces'];

// Takes apart what stands in braces by the fields that it can have. A step is its title alone, or has braces with the same fields, and several can stand in a list of their own.
function given(called, within, braced) {
  const said = {};
  for (const [written, words] of braced) {
    const one = within.find(({ field }) => field.toLowerCase() === written.toLowerCase().replace('_', ''));
    if (!one) return { said, wrong: `${called} has no ${written}, but ${within.map(({ field }) => field).join(', ')}.` };
    const { field: name } = one;
    const [take, otherwise] = GIVEN[one.kind] ?? TEXT;
    said[name] = take(words);
    if (said[name] === undefined) return { said, wrong: otherwise(name) };
    if (one.kind !== 'steps') continue;
    const step = (one) => (one instanceof Map ? given('A step', within.filter(({ field }) => !OUTSIDE.includes(field)), one) : { said: one, ...(typeof one !== 'string' && { wrong: otherwise(name) }) });
    const steps = said[name].map((one) => (Array.isArray(one) && one.length ? one.map(step) : step(one)));
    const wrong = steps.flat().find((one) => one.wrong);
    if (wrong) return { said, wrong: wrong.wrong };
    said[name] = steps.map((one) => (Array.isArray(one) ? one.map((beside) => beside.said) : one.said));
  }
  const lacks = within.find(({ field, needed }) => needed && !said[field]?.length);
  return { said, ...(lacks && { wrong: `${called} lacks its ${lacks.field}.` }) };
}

// Takes apart by an action's fields what follows its name, as it is `called` there: its
// options, whom or what it is for, then its words as they were written. `rest` is what
// none of them took.
export function fields(called, all, rest) {
  /** @type {Record<string, true | string | string[]>} */
  const said = {};
  const [within, before] = [true, false].map((isWithin) => all.filter((one) => !!one.within === isWithin));
  const left = new Set(before);
  const take = (pattern) => {
    const [taken, value] = pattern.exec(rest) ?? [''];
    rest = rest.slice(taken.length);
    return value;
  };
  for (;;) {
    const option = take(/^[ \t]*(--[a-z]+)(?=\s|$)/);
    const one = [...left].find(({ field, kind }) => (option ? field === option : !isOption({ field }) && !isWords({ kind })));
    if (!one && option) return { said, rest: `${option}${rest}`, wrong: `${called} has no ${option}.` };
    if (!one) break;
    const value = one.kind === 'flag' || take(patternOf(one));
    if (!option) left.delete(one);
    if (!value && !option && !one.needed) continue;
    if (!value) return { said, rest, wrong: option ? `${option} needs its value.` : one.kind === 'targets' ? `${called} says nobody.` : `${called} lacks its ${one.field}.` };
    if (one.of && !one.of.includes(value)) return { said, rest, wrong: `There is no ${one.field} "${value}".` };
    said[one.field] = isList(one) ? [...said[one.field] ?? [], ...value.split(one.kind === 'lines' ? /[,\s]+/ : /,[ \t]*/).filter((word) => word.trim())] : one.kind === 'reference' ? [...said[one.field] ?? [], value] : value;
  }
  if (within.length) {
    const { value, rest: behind, wrong } = braces(rest);
    rest = behind;
    if (!value) return { said, rest, wrong: wrong ? `In the braces of ${called}: ${wrong}` : `${called} lacks its braces.` };
    const { said: inside, ...wrongly } = given(called, within, value);
    return { said: Object.assign(said, inside), rest, ...wrongly };
  }
  // An option may stand behind the words of a line too.
  const options = before.filter(isOption);
  const behind = new RegExp(`^(.*?\\S)([ \\t]+(?:${options.map(({ field }) => field).join('|')})(?:\\s.*)?)$`);
  for (const { field, kind, needed } of before.filter(isWords)) {
    let value = take(kind === 'line' ? /^([^\n]*)\n?/ : /^(?:[ \t]*\n|[ \t]+)?([^]*)/);
    const [, words, more] = (kind === 'line' && options.length && behind.exec(value)) || [];
    if (more) {
      const also = fields(called, options, more);
      if (also.wrong || also.rest.trim()) return { said, rest, wrong: also.wrong ?? `${called} has words on both sides of its options: ${also.rest.trim()}.` };
      for (const [name, one] of Object.entries(also.said)) said[name] = Array.isArray(one) ? [...said[name] ?? [], ...one] : one;
      value = words;
    }
    if (value.trim()) said[field] = kind === 'line' ? value.trim() : value;
    else if (needed) return { said, rest, wrong: `${called} lacks its ${field}.` };
  }
  return { said, rest };
}

// Writes a text as `read` takes it apart: each action on a line of its own, then the
// words, where nothing is an option.
export function write(acts, text) {
  const inBraces = (all, said) => ` {${all.flatMap(({ field }) => (said[field] === true || said[field]?.length ? [`${field}: ${JSON.stringify(said[field])}`] : [])).join(', ')}}`;
  return [...acts.map(({ action: { name, fields: all }, said }) => `/${name}${all.map((one, i) => {
    if (one.within) return i === all.findIndex(({ within }) => within) ? inBraces(all.filter(({ within }) => within), said) : '';
    const value = said[one.field];
    if (!value?.length && value !== true) return '';
    if (one.kind === 'text') return `\n${value}`;
    const words = one.kind === 'flag' ? [''] : one.kind === 'reference' ? value : [isList(one) ? value.join(',') : value];
    return words.map((word) => ` ${isOption(one) ? `${one.field} ` : ''}${word}`.trimEnd()).join('');
  }).join('')}`), ...(text ? [text] : [])].join('\n');
}
