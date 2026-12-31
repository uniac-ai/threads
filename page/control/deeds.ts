import type { Request } from "./service";

export type Said = Record<string, string>;
/** What an agent does that is no text: its fields, and the request it makes of them. */
export type Deed = { name: string; fields: { field: string; kind: "line" | "lines" | "name" | "names" | "number"; needed: boolean; /** How many characters a line can have, where that isn't 40. */ most?: number }[]; request: (said: Said) => Request };

export const TURN: Deed = {
  name: "take a turn", fields: [{ field: "thing", kind: "line", needed: true }, { field: "what you do there", kind: "line", needed: true }, { field: "minutes", kind: "number", needed: true }],
  request: ({ thing = "", "what you do there": what, minutes }) => ["PUT", `turns/${encodeURIComponent(thing)}`, { what, minutes: Number(minutes) }],
};

const lines = (words = "") => words.split("\n").map((one) => one.trim()).filter(Boolean);

const DESCRIPTION = { field: "description", kind: "line", needed: false } as const;
const run = (action: string, given: object) => ["POST", "run", { action: `/${action} ${JSON.stringify(given)}` }] as const;

export const BEGIN: Deed = {
  name: "begin it", fields: [{ field: "title", kind: "line", needed: true }, DESCRIPTION, { field: "steps", kind: "lines", needed: false }, { field: "who does it", kind: "name", needed: false }, { field: "who follows it", kind: "names", needed: false }],
  request: ({ title, description = "", steps, "who does it": to, "who follows it": followers }) => run("WorkCreate", { title, description, ...(lines(steps).length && { steps: lines(steps) }), ...(to && { to }), ...(followers && { followers }) }),
};
/** Where a step goes in a work: behind one, and before another. */
export type Spot = { in: string; after?: string; before?: string };
export const ADD = ({ in: whole, after, before }: Spot): Deed => ({
  name: "add it", fields: [{ field: "what is there then", kind: "line", needed: true, most: 80 }, { field: "who does it", kind: "name", needed: false }],
  request: ({ "what is there then": title, "who does it": to }) => run("WorkCreate", { in: whole, title, ...(to && { to }), ...(after && { blockedBy: after }), ...(before && { blocks: before }) }),
});
export const GIVE = (work: string): Deed => ({ name: "give it", fields: [{ field: "who does it", kind: "name", needed: true }], request: ({ "who does it": to }) => run(`WorkUpdate ${work}`, { to }) });

export const CARD: Deed = {
  name: "change your card", fields: [{ field: "name", kind: "line", needed: true }, { field: "what you are for", kind: "line", needed: false }, { field: "parent", kind: "name", needed: false }],
  request: ({ name, "what you are for": about, parent }) => run("AgentUpdate me", { name, ...(about && { about }), ...(parent && { parent }) }),
};
