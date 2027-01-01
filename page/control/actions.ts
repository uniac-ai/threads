import * as line from "../../service/line.mjs";
import { seen } from "../../service/words.mjs";
import type { Request } from "./service";

export type Field = { field: string; kind: "targets" | "which" | "lines" | "reference" | "question" | "number" | "choices" | "chosen" | "flag" | "word" | "one" | "line" | "text" | "work" | "agent" | "agents" | "steps" | "inside" | "works" | "blockers" | "me"; /** The words of which it is one. */ of?: string[]; needed: boolean; /** It is written within braces. */ within?: boolean };
/** What one does beside one's words. The service has the list. */
export type Action = { name: string; at: string; /** It stands beside nothing else, and may have a whole text. */ alone: boolean; /** Its line stays in the text. */ stays?: boolean; does: string; /** What others see of it. */ seen: string; fields: Field[]; /** How it is written in a text, if it can be. */ written?: string; /** How it is run without a text, if it can be. */ run?: string };
/** An action with its fields as they were typed. */
export type Act = { action: string; fields: Record<string, string> };
/** What is being written: what it does, and its text. */
export type Draft = { acts: Act[]; text: string };

export const several = (words = "") => words.split(/[\s,]+/).filter(Boolean);
/** Choices are of some words each, so only a comma parts them. */
const choices = (words = "") => words.split(",").map((one) => one.trim()).filter(Boolean);
/** A step can hold a comma itself. The space behind that one doesn't break, by which it is told from one that parts two steps. One with fields of its own stands in its braces, and those that go side by side in a list. */
const steps = (words = "") => words.split(", ").map((one) => one.replaceAll(",\u00a0", ", ").trim()).filter(Boolean).map((one) => { try { return /^[{[]/.test(one) ? JSON.parse(one) as object : one; } catch { return one; } });
const inOne = (steps: (string | object)[]) => steps.map((one) => (typeof one === "string" ? one : JSON.stringify(one)).replaceAll(", ", ",\u00a0")).join(", ");

export type Place = "thread" | "post" | "work" | "agent" | "nothing";
/** What can be done at a place, each once: first as it is written in a text. */
export const fitting = (actions: Action[], place: Place): Action[] => line.fitting(actions, place).filter(({ name }: Action, i: number, all: Action[]) => all.findIndex((one) => one.name === name) === i);
/** An action as it is at a place, or elsewhere where it can't be done there any more. */
const known = (actions: Action[], place: Place, name: string) => [...fitting(actions, place), ...actions].find((one) => one.name === name);

/** The words that one can react with. */
export const reactions = (actions: Action[] = []) => actions.flatMap(({ name, fields }) => (name === "react" ? fields.flatMap(({ of = [] }) => of) : []));

/** What does nothing at a place for the person: by how they stand there, and at a post by whether they can close it, and whether it waits for them. */
export const idle = ({ member, subscribed }: { member: boolean; subscribed: string[] }, post?: { closes: boolean; waits: boolean }) => [
  member ? "join" : "leave", ...(subscribed.length ? [] : ["unsubscribe"]), ...(subscribed.includes("all") ? ["subscribe"] : []),
  ...(!post || post.closes ? [] : ["close"]), ...(post?.waits ? [] : ["ack"]),
];

/** A draft as an agent would type it at a place. What can't be done there any more is written all the same, and the service says why not. */
export function written(actions: Action[], place: Place, { acts, text }: Draft): string {
  const all = acts.map(({ action: name, fields }) => {
    const action = known(actions, place, name)!;
    const said = ({ field, kind }: Field) => (kind === "text" ? action.alone && text : kind === "flag" ? !!fields[field] : ["choices", "chosen", "blockers"].includes(kind) ? choices(fields[field]) : kind === "steps" ? steps(fields[field]) : kind === "question" ? fields[field]?.trim().replace(/[^?]$/, "$&?") : ["targets", "which", "lines", "reference", "agents", "works"].includes(kind) ? several(fields[field]) : fields[field]?.trim());
    return { action, said: Object.fromEntries(action.fields.map((one) => [one.field, said(one)])) };
  });
  return line.write(all, all.some(({ action }) => hasText(action)) ? "" : text);
}
const hasText = ({ alone, fields }: Action) => alone && fields.some(({ kind }) => kind === "text");

/** Whether a draft makes no post: it has no words, and its one action can be run without, also one that is for what stands in the inbox. */
const isRun = (actions: Action[], place: Place, { acts: [act, ...more], text }: Draft) => !!act && !more.length && !text.trim() && [...line.fitting(actions, place), ...line.fitting(actions, "inbox")].some(({ name, run }) => name === act.action && run);

/** What sends a draft to a place. */
export const request = (actions: Action[], place: Place, at: string | undefined, draft: Draft): Request => {
  const text = written(actions, place, draft).trimEnd();
  return isRun(actions, place, draft) ? ["POST", "run", { ...(known(actions, place, draft.acts[0]!.action)!.at !== "anywhere" && { at }), action: text.slice(1) }] : ["POST", "write", { at, text }];
};

/** What an agent would type as a draft, without what is hidden in it, as the service reads it. A line that can't act there stays in its text. */
export function understood(actions: Action[], typed: string): Draft {
  const { acts, text } = line.read(actions, seen(typed));
  const draft: Draft = { acts: [], text: text.replaceAll(line.SHOWN, "").trim() };
  for (const { name, action, said } of acts) {
    if (!said || action!.stays) continue;
    const fields: Act["fields"] = {};
    for (const { field, kind } of action!.fields) {
      const value = said[field];
      const words = value === true ? "yes" : Array.isArray(value) ? (kind === "steps" ? inOne(value) : value.join(", ")) : value;
      if (words && kind === "text") draft.text = words;
      else if (words) fields[field] = words;
    }
    draft.acts.push({ action: name, fields });
  }
  return draft;
}

/** Whether there are its actions, with all that they need, or a text where nothing else is. */
export function isWhole(actions: Action[], place: Place, draft: Draft) {
  const { acts, text } = draft;
  const has = (fields: Act["fields"]) => ({ field, kind, needed }: Field) => {
    const said = kind === "text" ? text : fields[field];
    return kind === "choices" ? choices(said).length > 1 : !needed || !!said?.trim() || (kind === "text" && isRun(actions, place, draft));
  };
  return acts.every(({ action, fields }) => known(actions, place, action)?.fields.every(has(fields))) && (acts.length > 0 || !!text.trim());
}
