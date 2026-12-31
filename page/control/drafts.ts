import { useSyncExternalStore } from "react";
import type { Draft } from "./actions";
import { keeper, NOTHING } from "./kept.ts";

/** What is half written at a place, and what was written there and is on its way. `times` is how often somebody was led there, for its field to take the cursor anew. */
export type Half = { draft: Draft; sent?: Draft; times: number };

/** All of it, with what is on its way: that isn't gone from here before the service has it. */
export const whole = ({ draft, sent }: Half): Draft => (sent ? { acts: [...sent.acts, ...draft.acts], text: [sent.text, draft.text].filter(Boolean).join("\n\n") } : draft);

/** What somebody typed in it. An action that was only chosen is none of that. */
const typed = (half: Half) => {
  const { acts, text } = whole(half);
  return [...acts.flatMap(({ fields }) => Object.values(fields)), text].join("\n").trim();
};
export const isTyped = (half: Half | undefined) => !!half && !!typed(half);

const holds = (one: string, other: string) => one.startsWith(other) || one.endsWith(other);
/** Both of what was written apart, the `other` behind the `one`, unless one of them holds the other. */
const both = (one: Draft, other: Draft): Draft => ({
  acts: [...one.acts, ...other.acts.filter((act) => !one.acts.some((same) => JSON.stringify(same) === JSON.stringify(act)))],
  text: holds(one.text, other.text) ? one.text : holds(other.text, one.text) ? other.text : `${one.text}\n\n${other.text}`,
});

const kept = keeper((place, draft, isApart) => {
  const half = at(place);
  if (!isTyped({ draft, times: 0 })) set(place, undefined);
  else if (isApart) put(place, { ...half, draft: both(draft, half.draft) });
  else set(place, { ...half, draft });
});
export const { connect, isSaved, save } = kept;

let all: ReadonlyMap<string, Half> = new Map(kept.unsaved.map(([place, draft]) => [place, { draft, times: 0 }]));
/** What stands in a thread or a work, and not at its end. */
const isWithin = (place: string) => /^P/.test(place);
const atPosts = () => new Map([...all].filter(([at]) => isWithin(at)));
/** Apart from the rest, so that a letter typed in the thread's own field doesn't draw the whole thread anew. */
let replies: ReadonlyMap<string, Half> = atPosts();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

function set(place: string, half: Half | undefined) {
  all = new Map(half ? [...all, [place, half]] : [...all].filter(([one]) => one !== place));
  if (isWithin(place)) replies = atPosts();
  for (const listener of listeners) listener();
}
/** Also keeps what somebody typed. */
function put(place: string, half: Half | undefined, isTheirs = true) {
  set(place, half);
  kept.keep(place, half && isTheirs && isTyped(half) ? whole(half) : NOTHING);
}
/** Whether the page has asked what other devices wrote, so that nobody writes over it unseen. */
let isKnown = false;
/** Takes in what other devices wrote, and says where. */
export async function catchUp() {
  const written = await kept.catchUp();
  isKnown = true;
  for (const listener of listeners) listener();
  return written;
}

const at = (place: string): Half => all.get(place) ?? { draft: NOTHING, times: 0 };

/** Changes what is written at a place, from what it was to `begin` with. What was only `given` for it isn't theirs yet. */
export function write(place: string, begin: Draft, change: (since: Draft) => { draft: Draft; isGiven?: boolean }) {
  const { draft, isGiven } = change(all.get(place)?.draft ?? begin);
  put(place, { ...at(place), draft }, !isGiven);
}

/** Leads to the reply at a post. What was written there stays. */
export function lead(place: string) {
  const half = at(place);
  put(place, { ...half, times: half.times + 1 });
}

/** Sends off what is written at a place, which is free for the next then. */
export const send = (place: string, sent: Draft) => put(place, { ...at(place), draft: NOTHING, sent });

/** The service has taken what was sent off or written, or refused it. Then it is there again, before what was written since. */
export function settle(place: string, one: Draft, isTaken: boolean) {
  const { sent, ...half } = at(place);
  if (sent === one) put(place, !isTaken ? { ...half, draft: whole({ ...half, sent }) } : half.draft === NOTHING ? undefined : half);
  else if (isTaken && half.draft === one) put(place, undefined);
}

export const drop = (place: string) => put(place, undefined);

/** The posts and works where somebody typed a reply that isn't sent. */
export const typedAt = () => [...replies].filter(([, half]) => isTyped(half)).map(([post]) => post);

export const useHalf = (place: string) => useSyncExternalStore(subscribe, () => all.get(place));
export const useIsTyped = (place: string | undefined) => useSyncExternalStore(subscribe, () => !!place && isTyped(all.get(place)));
export const useIsKnown = () => useSyncExternalStore(subscribe, () => isKnown);
export const useReplies = () => useSyncExternalStore(subscribe, () => replies);
