import { defineElement, useView } from "@uniac/view-system";
import { memo, useState } from "react";
import { below as belowOf, useRead, whose, type Agent, type Card, type Held, type Listed, type Placement, type Whose, type Work } from "./service";

/** Something that waits for an agent: by its number, how it begins, who asks it, and which works can't go on before it is answered. */
export type Asked = { id: string; opens: string; who: string; blocks: Held[] };
/** One that works for the agent in the center, `level` deep below it, with its open works. One that rests has nothing to do, nor has anybody below it. */
export type Below = Placement & { level: number; works: Work[]; rests?: true };
type Of<Kind extends Listed["kind"]> = Extract<Listed, { kind: Kind }>;
/** What stands around one agent: what belongs to it, and who works for it. */
export type Around = { card: Card; asked: Asked[]; works: Of<"work">[]; turns: Of<"turn">[]; awaited: Of<"post">[]; threads: Of<"thread">[]; below: Below[] };
/** Two ways to look at an agent. */
export const PARTS = ["map", "lists"] as const;
export type Part = (typeof PARTS)[number];

export const AgentElement = defineElement<{
  /** Whom it is about, with what waits for it, what it does and what it waits for. */
  whose: Whose | undefined;
  /** The same as a map, once it is known who works for it. */
  around: Around | undefined;
  part: Part;
  onPart: (part: Part) => void;
  /** There is no such agent, or it can't be read. */
  failed: string | null;
  me: Agent | undefined;
  /** Where one came from, where that isn't beside it. */
  back?: string;
}, "threads/Agent">("threads/Agent");

const asked = (one: Listed): Asked[] => {
  if (one.kind === "note") return [{ id: one.post ?? one.place, opens: one.opens ?? one.work?.title ?? "", who: one.who[0]?.agent ?? "", blocks: one.blocks ?? [] }];
  return one.kind === "post" ? [{ id: one.id, opens: one.opens, who: one.agent.agent, blocks: one.blocks ?? [] }] : [];
};
export const around = ({ card, lists }: Whose, below: Whose): Around => {
  const of = (name: string) => lists.find((one) => one.name === name)?.items ?? [];
  const those = <Kind extends Listed["kind"]>(name: string, kind: Kind) => of(name).filter((one): one is Of<Kind> => one.kind === kind);
  return { card, asked: of("unanswered").flatMap(asked), works: those("works", "work"), turns: those("turns", "turn"), awaited: those("asked", "post"), threads: those("recent", "thread"), below: below.lists[0]!.items as (Of<"agent"> & Below)[] };
};

export const AgentScreen = memo(function AgentScreen({ place, back, isFront }: { place: string; back?: string; isFront: boolean }) {
  const [part, setPart] = useState<Part>("map");
  const { data, error } = useRead<Whose>(whose(place), isFront);
  const all = useRead<Whose>(belowOf(place), isFront && part === "map").data;
  const me = useRead<Agent>("me", isFront).data;
  const View = useView(AgentElement);
  return <View whose={data} around={data && all && around(data, all)} part={part} onPart={setPart} failed={error?.message ?? null} me={me} back={back} />;
});
