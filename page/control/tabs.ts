import { useState } from "react";
import { inStorage } from "./kept";
import { go } from "./place";
import { useNamed } from "./service";

/** What stands open: a thread or a work by its number, where in it one was led last, and what it is called. */
export type Opened = { id: string; at: string; title: string };

type Kept = {
  tabs: Opened[];
  /** The one whose place the next thing takes that one opens. One keeps it by writing there or pressing its tab. */
  passing: string | null;
  /** Where in it the one in front was led to. */
  front: string | null;
  /** The list on the left. */
  list: string;
  /** The left bar shows its signs alone. */
  isFolded: boolean;
  /** The list isn't shown. */
  isShut: boolean;
  /** The groups of the person's own list that show their name alone. */
  folded: string[];
  /** What of the person's own the left bar shows. */
  side: string;
  /** How wide that bar is, in pixels. */
  width: number;
};

/** Where one looks among all that there is. */
export const OPEN = "open";

/** How wide the left bar is at first, and may be. */
export const [WIDTH, LEAST, MOST] = [208, 170, 420];

const KEY = "threads:frame";
const FIRST: Kept = { tabs: [], passing: null, front: null, list: "waits", isFolded: false, isShut: false, folded: [], side: "mine", width: WIDTH };
const isTab = ({ id, at, title }: Opened) => [id, at, title].every((one) => typeof one === "string");
/** How it was last, by what the browser holds of it, unless there is nothing or another release wrote it in a way of its own. */
export function understood(entry: string | null): Kept {
  try {
    const { tabs, passing = null, front, list, isFolded, isShut, folded = [], side = "mine", width = WIDTH } = JSON.parse(entry!);
    return tabs.every(isTab) && width >= LEAST && width <= MOST && [passing ?? "", front ?? "", list, side, ...folded].every((one) => typeof one === "string") ? { tabs, passing, front, list, isFolded: !!isFolded, isShut: !!isShut, folded, side, width } : FIRST;
  } catch {
    return FIRST;
  }
}
function before(): Kept {
  let entry = null;
  inStorage((storage) => { entry = storage.getItem(KEY); });
  return understood(entry);
}

/** With this one in front. What stood open already keeps its tab, also where one was led to another post in it. Anything else comes in place of what is passing, and passes in its turn. Where one looks among everything has a tab beside that, and whatever comes to the front next takes its place. */
export function opened({ tabs, passing, ...kept }: Kept, one: Opened): Kept {
  const at = (id: string | null) => tabs.findIndex((tab) => tab.id === id);
  const known = at(one.id);
  if (known >= 0) return { ...kept, passing, tabs: tabs.with(known, one).filter(({ id }) => id !== OPEN || one.id === OPEN), front: one.at };
  if (one.id === OPEN) return { ...kept, passing, tabs: [...tabs, one], front: one.at };
  const free = at(OPEN) < 0 ? at(passing) : at(OPEN);
  return { ...kept, passing: one.id, tabs: free < 0 ? [...tabs, one] : tabs.with(free, one), front: one.at };
}

/** Without this one. If it was in front, the tab behind it comes there, or the one before. */
export function closed({ tabs, ...kept }: Kept, id: string): Kept {
  const at = tabs.findIndex((one) => one.id === id);
  const passing = kept.passing === id ? null : kept.passing;
  const others = tabs.toSpliced(at, 1);
  return { ...kept, passing, tabs: others, front: tabs[at]?.at === kept.front ? (others[at] ?? others[at - 1])?.at ?? null : kept.front };
}

/**
 * What stands open beside the lists, on this device. The address names what one went to last: a list, or something to
 * open. With room for both, `isBeside`, what is open has a tab each, and a list leaves in front what is there.
 */
export function useFrame(place: string, list: string | null, isBeside: boolean) {
  const [kept, set] = useState(before);
  const [came, setCame] = useState<string | null>(null);
  const [shown, setShown] = useState<string[]>([]);
  const keep = (next: Kept) => {
    inStorage((storage) => storage.setItem(KEY, JSON.stringify(next)));
    set(next);
  };
  const front = !list ? place : isBeside ? kept.front : null;
  const named = useNamed(front);
  const tab = kept.tabs.find(({ at }) => at === front);
  if (came !== place) setCame(place);
  if (front && !shown.includes(front)) setShown([...shown, front]);
  if (list && came !== place) keep({ ...kept, list, isShut: false });
  else if (isBeside && named && !(kept.front === front && tab?.title === named.title)) keep(opened(kept, named));
  const close = (id: string) => {
    const next = closed({ ...kept, front }, id);
    keep(next);
    setShown(shown.filter((at) => next.tabs.some((one) => one.at === at)));
    if (!list) go(next.front ?? kept.list);
  };
  return {
    ...kept, front, inFront: named ?? tab ?? null, close,
    /** The one in front, and each that was there since the page was loaded, so that it stays as one left it. */
    pages: [...new Set([...(isBeside ? kept.tabs.map(({ at }) => at).filter((at) => shown.includes(at)) : []), ...(front ? [front] : [])])],
    /** The one in front stays, if it was passing. */
    stay: () => { if (tab && tab.id === kept.passing) keep({ ...kept, passing: null }); },
    fold: (isFolded: boolean) => keep({ ...kept, isFolded }),
    shut: (isShut: boolean) => keep({ ...kept, isShut }),
    turn: (side: string) => keep({ ...kept, side, isFolded: false }),
    /** Within what fits. */
    widen: (width: number) => keep({ ...kept, width: Math.round(Math.min(MOST, Math.max(LEAST, width))) }),
    foldGroup: (group: string) => keep({ ...kept, folded: kept.folded.includes(group) ? kept.folded.filter((one) => one !== group) : [...kept.folded, group] }),
  };
}
