import type { Shown, Step, Thread } from "./service";

/** A line of the digest: a place, how deep it stands below others, whether it waits for the person or is open or waits for others, and whether the person hasn't seen it. */
export type OnLine = { at: string; depth: number; waits?: "yours" | "others"; isNew?: true };

const isWaiting = ({ item, waits = [] }: Shown) => (!!item && !item.ended_at) || waits.some((one) => !one.ended_at);

/** All that there is in a thread or a work, in the order in which one reads: itself, each step of a work with the steps to that, and each post with its replies. A reply is new only when it was told to the person, since nobody opens them all. */
export function lineOf({ head, work, under, unread, news, seen }: Pick<Thread, "head" | "work" | "under" | "unread" | "news" | "seen">, me?: string): OnLine[] {
  const below = (at: string, depth: number): OnLine[] => (under.get(at) ?? []).flatMap((post) => {
    const waits = post.yours ? "yours" : isWaiting(post) ? "others" : undefined;
    const isNew = unread.has(post.id) && !seen.has(post.id) && (news.has(post.id) || !at.startsWith("P"));
    return [{ at: post.id, depth, ...(waits && { waits }), ...(isNew && { isNew }) }, ...below(post.id, depth + 1)];
  });
  const offered = (one?: Pick<Step, "state" | "agent">) => (one?.state === "waits" && one.agent.agent === me ? { waits: "yours" as const } : {});
  const within = (steps: Step[] = [], depth: number): OnLine[] => steps.flatMap((step) => [{ at: step.id, depth, ...offered(step) }, ...within(step.steps, depth + 1), ...below(step.id, depth + 1)]);
  return [{ at: head.id, depth: 0, ...offered(work) }, ...within(work?.steps, 0), ...below(head.id, 0)];
}
