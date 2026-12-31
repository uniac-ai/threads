import { defineElement, useView } from "@uniac/view-system";
import { neverIn } from "../../service/words.mjs";
import { fitting, isWhole, request, understood, type Act, type Action, type Draft, type Place } from "./actions";
import { useItems } from "./items";
import { drop, send as sendOff, settle, useHalf, useIsKnown, write as writeAt } from "./drafts";
import { NOTHING } from "./kept.ts";
import { useRead, useWrite, type Agent, type Item, type Made, type Placement } from "./service";

export const WritingElement = defineElement<{
  draft: Draft;
  onChange: (change: (since: Draft) => Draft) => void;
  /** What can be done here. */
  actions: Action[];
  /** What of that would do nothing. */
  idle: string[];
  /** Whom one can name, those who are in the thread first. */
  names: Agent[];
  /** The person's own threads and works, what moved last first. */
  items: Item[];
  /** Takes the lines that act out of a text. */
  read: (text: string) => Draft;
  ready: boolean;
  writing: boolean;
  /** Why the last one wasn't sent, in the service's words. */
  refused: string | null;
  /** What it holds that never goes into a thread, such as "a password", so that it is kept nowhere meanwhile. */
  unkept: string | undefined;
  /** How many posts there are new to the person, who has just written there. */
  news: number;
  onSend: () => void;
  /** How the post that it is under ends: it waits for the person, until they ack it, or they can close it. */
  ends: "ack" | "close" | null;
  /** Sends it, and ends that. */
  onEnd: () => void;
  /** Somebody was led here just now, to write. */
  led: boolean;
  /** It is a reply, and not a post in a thread or at a work. */
  isReply: boolean;
  /** Leaves it undone. What has no such way stays in reach. */
  onCancel: (() => void) | null;
}, "threads/Writing">("threads/Writing");

/**
 * Writes a text at a place, with what it does there. What it says in a
 * `thread` stands there at once, and is here again when it is refused. An
 * action that is chosen begins with what is `given` for it. What is half
 * written stays until it is sent or cancelled, on each of the person's devices.
 */
export function Writing({ at, place, thread, members = [], unseen = 0, begin = NOTHING, given = {}, idle = [], ends = null, onLeave, led = !!onLeave }: {
  at?: string;
  place: Place;
  thread?: string;
  members?: Agent[];
  /** How many posts there are new to the person and didn't come into their sight. */
  unseen?: number;
  begin?: Draft;
  given?: Record<string, Draft>;
  idle?: string[];
  ends?: "ack" | "close" | null;
  onLeave?: (made?: Made) => void;
  led?: boolean;
}) {
  const here = at ?? place;
  const { draft = begin, sent: onItsWay } = useHalf(here) ?? {};
  const isKnown = useIsKnown();
  const { write, writing: isWriting, done, error } = useWrite(thread);
  const writing = isWriting || !!onItsWay;
  const all = useRead<{ actions: Action[] }>("actions").data?.actions ?? [];
  const actions = fitting(all, place);
  const agents = useRead<{ agents: Placement[] }>("agents").data?.agents ?? [];
  const me = useRead<Agent>("me").data;
  const items = useItems() ?? [];
  const View = useView(WritingElement);
  const does = draft.acts.map(({ action }) => action);
  const isAlone = actions.some(({ name, alone }) => alone && does.includes(name));
  const send = (...more: Act[]) => {
    const sent = { ...draft, acts: [...draft.acts, ...more] };
    // What acts goes to the head before it is sent, so that all of it was seen there.
    const found = isAlone ? NOTHING : understood(actions, draft.text);
    if (found.acts.length) return writeAt(here, begin, ({ acts }) => ({ draft: { ...found, acts: [...acts, ...found.acts] } }));
    if (!isWhole(all, place, sent) || writing) return;
    const words = at && draft.text.trim() ? { under: at, does: sent.acts.map(({ action }) => action), text: draft.text } : undefined;
    write(request(all, place, at, sent), { words, onSettled: (isTaken) => settle(here, draft, isTaken), onDone: onLeave });
    if (words) sendOff(here, draft);
  };
  if (!isKnown || (onItsWay && onLeave)) return null;
  const names = [...members, ...agents.filter(({ agent, ended }) => !ended && !members.some((one) => one.agent === agent))].filter(({ agent }) => agent !== me?.agent);
  return (
    <View
      draft={draft} onChange={(change) => writeAt(here, begin, (since) => {
        const next = change(since);
        const [first] = next.acts;
        const own = first && !since.acts.length && !next.text && !Object.keys(first.fields).length ? given[first.action] : undefined;
        return { draft: own ?? next, isGiven: !!own };
      })}
      actions={actions} idle={idle} names={names} items={items}
      read={(text) => understood(actions, text)} ready={isWhole(all, place, draft)} writing={writing}
      refused={error?.message ?? null} unkept={neverIn(draft)} news={done ? unseen : 0}
      ends={does.some((name) => name !== "fyi") ? null : ends} onEnd={() => ends && send({ action: ends, fields: {} })} led={led} isReply={place === "post"} onSend={() => send()} onCancel={onLeave ? () => { drop(here); onLeave(); } : null}
    />
  );
}
