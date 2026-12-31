// What an agent has half written, by the place where it would stand. It is for
// that agent alone, so it shows in nothing else that the service answers.
import { invalid } from './refusal.mjs';
import * as words from './words.mjs';

const PLACE = /^(?:[TPWA]\d{1,9}|nothing)$/;
const MOST = 300;
const KEPT = 30 * 24 * 60 * 60 * 1000;

const draftOf = (kept) => (kept ? JSON.parse(kept) : { acts: [], text: '' });

export class Drafts {
  constructor(db, clock) {
    Object.assign(this, { db, clock });
  }

  // Each with when it was changed last. One that was sent or cancelled is there
  // without its words, for whoever still has them to let go of them.
  list(me) {
    return this.db.prepare('SELECT place, words, changed_at FROM drafts WHERE agent = ?').all(me)
      .map(({ place, words: kept, changed_at: changed }) => ({ place, changed, ...draftOf(kept) }));
  }

  // Keeps what stands at a place now; without words that is nothing. Whoever knew the
  // last change goes on from it: that is `since`, or one `by` the same writer, which
  // may not have heard that it arrived. Nobody else writes over words that they
  // never saw, so they are told what `stands`. What was sent or cancelled gives way to
  // what is newer. `age` says how long ago it was written, since no two clocks are the same.
  keep(me, place, { since, by, age, ...draft }) {
    if (!PLACE.test(place)) throw invalid('A draft is for a place, an agent, or for nothing yet.');
    if (![since, age].every((one) => Number.isSafeInteger(one) && one >= 0)) throw invalid('A draft says since which change it is written, and its age.');
    const writer = words.line(by, "The draft's writer");
    const { acts, text } = words.draft(draft);
    const last = this.db.prepare('SELECT words, writer, changed_at FROM drafts WHERE agent = ? AND place = ?').get(me, place);
    const changed = this.clock() - age;
    const isKnown = !last || last.changed_at === since || last.writer === writer;
    if (!isKnown && (last.words || changed <= last.changed_at)) return { changed: last.changed_at, stands: draftOf(last.words) };
    const isGone = !acts.length && !text;
    if (isGone && !last) return { changed: 0 };
    const at = last ? Math.max(changed, last.changed_at + 1) : changed;
    this.db.prepare('INSERT OR REPLACE INTO drafts (agent, place, words, writer, changed_at) VALUES (?, ?, ?, ?, ?)').run(me, place, isGone ? null : JSON.stringify({ acts, text }), writer, at);
    this.db.prepare('DELETE FROM drafts WHERE agent = :me AND place NOT IN (SELECT place FROM drafts WHERE agent = :me ORDER BY changed_at DESC LIMIT :most)').run({ me, most: MOST });
    return { changed: at };
  }

  removeOld() {
    this.db.prepare('DELETE FROM drafts WHERE changed_at < ?').run(this.clock() - KEPT);
  }
}
