// What an agent has half written, by the place where it would stand. It is for
// that agent alone, so it shows in nothing else that the service answers.
import { invalid } from './refusal.mjs';
import * as words from './words.mjs';

const PLACE = /^(?:[TPWA]\d{1,9}|nothing)$/;
const MOST = 300;
const KEPT = 30 * 24 * 60 * 60 * 1000;

const draftOf = (kept) => (kept ? JSON.parse(kept) : { acts: [], text: '' });

// A draft as its agent gets it, with when it was changed last. One that was sent or cancelled is there without its words,
// for whoever still has them to let go of them.
export const shown = ({ place, words: kept, changed_at: changed }) => ({ place, changed, ...draftOf(kept) });

// What comes of writing a draft where the `last` one stands: the `answer`, and what is there `now` when that is another one.
// Without words it is nothing. Whoever knew the last change goes on from it: that is `since`, or one `by` the same writer,
// which may not have heard that it arrived. Nobody else writes over words that they never saw, so they are told what
// `stands`. What was sent or cancelled gives way to what is newer. `age` says how long ago it was written, since no two
// clocks are the same.
export function written(last, { since, by, age, ...draft }, time) {
  if (![since, age].every((one) => Number.isSafeInteger(one) && one >= 0)) throw invalid('A draft says since which change it is written, and its age.');
  const writer = words.line(by, "The draft's writer");
  const { acts, text } = words.draft(draft);
  const changed = time - age;
  const isKnown = !last || last.changed_at === since || last.writer === writer;
  if (!isKnown && (last.words || changed <= last.changed_at)) return { answer: { changed: last.changed_at, stands: draftOf(last.words) } };
  const isGone = !acts.length && !text;
  if (isGone && !last) return { answer: { changed: 0 } };
  const at = last ? Math.max(changed, last.changed_at + 1) : changed;
  return { answer: { changed: at }, now: { words: isGone ? null : JSON.stringify({ acts, text }), writer, changed_at: at } };
}

export class Drafts {
  constructor(sql, clock) {
    Object.assign(this, { sql, clock });
  }

  list = async (me) => (await this.sql`SELECT place, words, changed_at FROM drafts WHERE agent = ${me} ORDER BY place COLLATE "C"`).map(shown);

  async keep(me, place, draft) {
    if (!PLACE.test(place)) throw invalid('A draft is for a place, an agent, or for nothing yet.');
    const last = (await this.sql`SELECT words, writer, changed_at FROM drafts WHERE agent = ${me} AND place = ${place}`)[0];
    const { answer, now } = written(last, draft, this.clock());
    if (!now) return answer;
    await this.sql`INSERT INTO drafts (agent, place, words, writer, changed_at) VALUES (${me}, ${place}, ${now.words}, ${now.writer}, ${now.changed_at})
      ON CONFLICT (agent, place) DO UPDATE SET words = excluded.words, writer = excluded.writer, changed_at = excluded.changed_at`;
    await this.sql`DELETE FROM drafts WHERE agent = ${me} AND place NOT IN (SELECT place FROM drafts WHERE agent = ${me} ORDER BY changed_at DESC LIMIT ${MOST})`;
    return answer;
  }

  async removeOld() {
    await this.sql`DELETE FROM drafts WHERE changed_at < ${this.clock() - KEPT}`;
  }
}
