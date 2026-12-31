// What stands in braces behind an action, as JSON or as one writes it by hand: a name needs no quotes, a string can go
// over several lines, single quotes and a phone's curved ones count, and a comma may stand behind the last one.
const STRING = /\s*(?:"((?:[^"\\]|\\[^])*)"|'((?:[^'\\]|\\[^])*)'|[“”]([^“”]*)[“”])/y;
const NAME = /\s*([A-Za-z]\w*)/y;
const SIGN = /\s*([{}[\]:,])/y;
const DEEPEST = 8;  // a step in a step in a step
const ESCAPED = { n: '\n', t: '\t' };

/** @typedef {string | Value[] | Map<string, Value>} Value */

// Reads that at the beginning of a text: its `value`, a Map by names, and the `rest` behind it, or what is `wrong`.
/** @returns {{ value?: Value, rest: string, wrong?: string }} */
export function braces(text) {
  let at = 0;
  const take = (pattern) => {
    pattern.lastIndex = at;
    const found = pattern.exec(text);
    if (found) at = pattern.lastIndex;
    return found;
  };
  const isSign = (sign) => {
    const before = at;
    if (take(SIGN)?.[1] === sign) return true;
    at = before;
    return false;
  };
  const missing = (what) => {
    const next = text.slice(at).trim();
    throw new SyntaxError(`${what} is missing ${next ? `before ${next.slice(0, 20).split('\n')[0]}` : 'at the end'}.`);
  };
  const string = () => {
    const [, one, other, curved] = take(STRING) ?? [];
    return curved ?? (one ?? other)?.replace(/\\(?:u([\da-f]{4})|([^]))/gi, (_, code, sign) => (code ? String.fromCharCode(parseInt(code, 16)) : ESCAPED[sign] ?? sign));
  };
  const all = (end, one) => {
    while (!isSign(end)) {
      one();
      if (!isSign(',') && !isSign(end)) missing(`A , or ${end}`);
      else if (text[at - 1] === end) return;
    }
  };
  const value = (depth) => {
    if (depth > DEEPEST) throw new SyntaxError('That is nested too deep.');
    if (isSign('{')) {
      const found = new Map();
      all('}', () => {
        const name = take(NAME)?.[1] ?? string() ?? missing('A name');
        if (!isSign(':')) missing(`A : behind ${name}`);
        found.set(name, value(depth + 1));
      });
      return found;
    }
    if (isSign('[')) {
      const found = [];
      all(']', () => found.push(value(depth + 1)));
      return found;
    }
    return string() ?? take(NAME)?.[1] ?? missing('A value in quotes');
  };
  try {
    if (!/^\s*\{/.test(text)) return { rest: text };
    return { value: value(1), rest: text.slice(at) };
  } catch (error) {
    return { rest: text, wrong: error.message };
  }
}
