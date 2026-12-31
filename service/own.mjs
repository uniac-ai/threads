// What of a text is said in the writer's own words, by the rules of Markdown: not in
// a quote, not in code, and not after a backslash. Only there an @ or a slash does
// something. The service reads a text so, and the page does before it sends one.

// The page shows what is nested deeper than this as it is written.
const DEEPEST = 40;
const RULE = /^([-*_])[ \t]*(?:\1[ \t]*){2,}$/;

// Reads the lines of a text in their order. What each is depends on what is open: words
// that go on, a quote, which is a text of its own, or a fence.
class Lines {
  #depth;
  #open;
  #items = [];  // where the text of each list item begins that a line can be in

  constructor(depth = 0) {
    this.#depth = depth;
  }

  // Whether a line of words goes on with what is open, also without the sign of its quote.
  goesOn = () => this.#open?.words || this.#open?.quote?.goesOn();

  // Reads a line. It is `words`, or `more` of those before it, or none of the writer's own.
  read(line) {
    let rest = line;
    let column = 0;
    const skip = (pattern) => {
      const [taken] = pattern.exec(rest);
      for (const one of taken) column += one === '\t' ? 4 - (column % 4) : 1;
      rest = rest.slice(taken.length);
    };
    skip(/^[ \t]*/);
    const open = this.#open;
    const within = this.#items.filter((item) => item <= column);
    const inAll = within.length === this.#items.length;
    const isDeep = () => column - (within.at(-1) ?? 0) > 3;
    if (open?.fence && (!rest || inAll)) {
      if (!isDeep() && rest.startsWith(open.fence) && !rest.replaceAll(open.fence[0], '').trim()) this.#open = undefined;
      return undefined;
    }

    const goesOn = rest !== '' && this.goesOn();
    let isItem = false;
    let isCode = !goesOn && isDeep();
    while (!isCode && !isDeep() && !RULE.test(rest)) {
      const [marker, number = 1] = /^(?:[-*+]|(\d{1,9})[.)])(?=[ \t]|$)/.exec(rest) ?? [];
      if (!marker || (!isItem && open?.words && inAll && (rest.trim() === marker || Number(number) !== 1))) break;
      isItem = true;
      skip(/^\S+/);
      const next = column + 1;
      skip(/^[ \t]*/);
      isCode = rest !== '' && column - next > 3;
      within.push(isCode || !rest ? next : column);
    }

    const begins = (pattern) => !isCode && !isDeep() && pattern.exec(rest)?.[0];
    const fence = begins(/^(?:`{3,}(?!.*`)|~{3,})/);
    const isQuote = begins(/^>/);
    const isAlone = begins(RULE) || begins(/^#{1,6}(?=[ \t]|$)/);
    if (goesOn && !isItem && !fence && !isQuote && !isAlone) return open.quote ? open.quote.read(line) && undefined : 'more';
    if (line.trim()) this.#items = within;
    else if (open?.item) this.#items.pop();
    if (isQuote) {
      skip(/^>/);
      const next = column + 1;
      skip(/^[ \t]*/);
      const quote = (inAll && !isItem && open?.quote) || new Lines(this.#depth + 1);
      if (quote.#depth < DEEPEST) quote.read(' '.repeat(Math.max(0, column - next)) + rest);
      this.#open = { quote };
    } else if (fence) this.#open = { fence };
    else if (!rest) this.#open = { item: line.trim() !== '' };
    else this.#open = isAlone || isCode ? undefined : { words: true };
    return isQuote || fence || isCode ? undefined : 'words';
  }
}

// Within words: a character with a backslash before it, code, backticks that begin none,
// or an address, which can hold a backtick.
const PIECES = /\\[^a-z\d]|(`+)(?!`)[^]*?(?<!`)\1(?!`)|`+|(?<![a-z])https?:\/\/[a-z\d](?:(?!\][([])[^\s<])*|(?<![^\s*_~(])www\.(?:(?!\][([])[^\s<])*/gi;

const blank = (words) => words.replace(/[^\n]/g, ' ');

// The text with blanks for all that isn't said in the writer's own words.
export function own(text) {
  const lines = new Lines();
  const found = [];
  for (const line of text.split('\n')) {
    const is = lines.read(line);
    if (is === 'more') found.push(`${found.pop()}\n${line}`);
    else found.push(is ? line : blank(line));
  }
  return found.map((words) => words.replace(PIECES, (piece) => (/^[\\`]/.test(piece) ? blank(piece) : piece))).join('\n');
}
