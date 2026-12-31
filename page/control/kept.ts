import { isDraft, neverIn } from "../../service/words.mjs";
import type { Draft } from "./actions";

/** A draft as the service keeps it, with when it was changed last. One that was sent or cancelled has no words. */
export type Kept = Draft & { place: string; changed: number };
/** How the service is asked for the drafts, and told of one: since which change it was written, by which page, and how long ago. It says when its last change is now, and what `stands` there instead when that is another one. */
export type Service = { list: () => Promise<Kept[]>; save: (place: string, draft: Draft & { since: number; by: string; age: number }) => Promise<{ changed: number; stands?: Draft }> };

/** What the service doesn't have yet, by when this browser's clock says that it was typed, and by which page. */
type Unsaved = { words: string; changed: number; since: number; by: string };

const wordsOf = ({ acts, text }: Draft) => JSON.stringify({ acts, text });
export const NOTHING: Draft = { acts: [], text: "" };
const GONE = wordsOf(NOTHING);

const KEY = "threads:draft:";
const STAYS = 30 * 24 * 60 * 60 * 1000;

/** Works in what this browser keeps. It may be full, or refused, and then one writes on and only the service keeps it. */
export function inStorage(work: (storage: Storage) => void) {
  try {
    work(localStorage);
  } catch {}
}

/** What an entry holds, unless nobody changed it for thirty days, it is cut off, or another release wrote it in a way of its own. */
function unsavedIn(entry: string, self: string): Unsaved | undefined {
  try {
    const { changed, since = 0, by = self, ...draft } = JSON.parse(entry);
    return isDraft(draft) && Date.now() - changed < STAYS ? { words: wordsOf(draft), changed, since, by } : undefined;
  } catch {
    return undefined;
  }
}

/** What this browser holds for the service. All else that lies there goes, wherever it was written. */
function stored(self: string) {
  const found: [string, Unsaved][] = [];
  inStorage((storage) => {
    for (const key of Object.keys(storage).filter((one) => one.startsWith(KEY))) {
      const one = unsavedIn(storage.getItem(key)!, self);
      if (one) found.push([key.slice(KEY.length), one]);
      else storage.removeItem(key);
    }
  });
  return found;
}

/**
 * Keeps what is half written: with the service, so that it is there on each of
 * the person's devices, and in this browser until the service has it. `onFound`
 * is told what another device wrote, sent or cancelled, and whether somebody
 * wrote here without having seen that.
 */
export function keeper(onFound: (place: string, draft: Draft, isApart: boolean) => void) {
  /** This page, for the service to know what it wrote. */
  const self = crypto.randomUUID();
  const unsaved = new Map(stored(self));
  /** What the service has, as far as this page shows it. */
  const saved = new Map<string, { words: string; changed: number }>();
  /** Where something stands in a field here that is never kept. No other text takes its place. */
  const never = new Set<string>();
  let service: Service | undefined;
  let pause: ReturnType<typeof setTimeout> | undefined;
  /** One look or save at a time, so that none is overtaken. What fails is tried again at the next. */
  let last: Promise<unknown> = Promise.resolve();
  function inTurn<T>(work: () => Promise<T>, otherwise: T) {
    const done = last.then(work).catch(() => otherwise);
    last = done;
    return done;
  }

  function hold(place: string, one?: Unsaved) {
    if (one) unsaved.set(place, one);
    else unsaved.delete(place);
    inStorage((storage) => {
      if (one) storage.setItem(KEY + place, JSON.stringify({ ...JSON.parse(one.words), changed: one.changed, since: one.since, by: one.by }));
      else storage.removeItem(KEY + place);
    });
  }

  /** Shows what another device wrote, and says whether that is anything. */
  function find(place: string, draft: Draft, changed: number, isApart: boolean) {
    const words = wordsOf(draft);
    const isNew = isApart || words !== (saved.get(place)?.words ?? GONE);
    saved.set(place, { words, changed });
    if (isNew) onFound(place, draft, isApart);
    return isNew && words !== GONE;
  }

  /** Takes in what is new with the service, and says where something is written now. What isn't saved here stays, and saving it shows whether it was written apart. */
  async function look() {
    const found = (await service!.list()).filter(({ place, changed }) => changed > (saved.get(place)?.changed ?? 0) && !unsaved.has(place) && !never.has(place));
    return found.filter(({ place, changed, ...draft }) => find(place, draft, changed, false)).map(({ place }) => place);
  }

  /** Saves one, and says whether another one stands there that was written apart. While somebody types on, that waits. */
  async function isApart([place, one]: [string, Unsaved]) {
    const { changed, stands } = await service!.save(place, { ...JSON.parse(one.words), since: one.since, by: one.by, age: Math.max(0, Date.now() - one.changed) });
    const now = unsaved.get(place)!;
    if (!stands) {
      saved.set(place, { words: one.words, changed });
      hold(place, now === one ? undefined : { ...now, since: changed });
    } else if (now === one && !never.has(place)) {
      hold(place);
      return find(place, stands, changed, true);
    }
    return false;
  }

  /** Says where something is written now that was written apart. */
  async function saveAll() {
    const all = [...unsaved];
    const apart = await Promise.all(all.map((one) => isApart(one).catch(() => false)));
    return all.filter((_, i) => apart[i]).map(([place]) => place);
  }
  const save = () => inTurn(saveAll, []);

  return {
    /** What stood in this browser alone as the page began. */
    unsaved: [...unsaved].filter(([, { words }]) => words !== GONE).map(([place, { words }]) => [place, JSON.parse(words) as Draft] as const),
    connect: (to: Service) => { service = to; },
    /** Whether all that is written here is with the service. */
    isSaved: () => !unsaved.size && !never.size,
    save,
    catchUp: () => inTurn(async () => [...await look(), ...await saveAll()], []),
    /** Keeps what stands at a place now, or lets go of it: at once when it is gone or must never be kept, such as a password, and else when nobody typed for a second. */
    keep(place: string, draft: Draft) {
      const isNever = !!neverIn(draft);
      const isAgain = never.delete(place) && !isNever;
      if (isNever) never.add(place);
      const words = isNever ? GONE : wordsOf(draft);
      const before = unsaved.get(place);
      if (words === ((before ?? saved.get(place))?.words ?? GONE) && !isAgain) return;
      hold(place, { words, changed: Date.now(), since: before?.since ?? saved.get(place)?.changed ?? 0, by: self });
      clearTimeout(pause);
      if (words === GONE) void save();
      else pause = setTimeout(save, 1000);
    },
  };
}
