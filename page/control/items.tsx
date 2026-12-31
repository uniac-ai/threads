import { defineElement, useView } from "@uniac/view-system";
import type { ReactNode } from "react";
import { ComputersBox } from "./computers";
import { useRead, useWrite, type Agent, type Item, type Placement } from "./service";

/** The threads and works that the person is part of, what moved last first. */
export const useItems = () => useRead<{ recent: Item[] }>("recent").data?.recent;

/** What of the person's own is shown: all of it, or the works with what each is at, or the agents that work for them. */
export const SIDES = ["mine", "works", "agents"] as const;
export type Side = (typeof SIDES)[number];

type Given = {
  side: Side;
  /** Where one is in it, if it stands open. */
  at: (id: string) => string;
  /** The one in front. */
  front: string | undefined;
  /** The groups that show their name alone. */
  folded: string[];
  onFold: (group: string) => void;
  /** It stands in the bar, where there is room for the last ones, and not on a page of its own. */
  isInBar: boolean;
};

export const ItemsElement = defineElement<Given & {
  items: Item[] | undefined;
  agents: Placement[] | undefined;
  me: Agent | undefined;
  /** From which the agents come in, on the page of these. */
  computers: ReactNode;
  /** Lets one stand first, or no more. */
  onPin: (id: string, isPinned: boolean) => void;
  /** Puts one in a group, or in none. */
  onGroup: (id: string, group: string | null) => void;
}, "threads/Items">("threads/Items");

export function Items(given: Given) {
  const View = useView(ItemsElement);
  const { write } = useWrite();
  const run = (at: string, action: string) => write(["POST", "run", { at, action }]);
  const [items, all, me] = [useItems(), useRead<{ agents: Placement[] }>("agents").data?.agents, useRead<Agent>("me").data];
  return <View {...given} items={given.side === "works" ? items?.filter(({ work }) => work) : items} agents={all?.filter(({ parent }) => parent === me?.agent)} me={me} computers={given.side === "agents" && !given.isInBar && <ComputersBox />} onPin={(id, isPinned) => run(id, isPinned ? "pin" : "pin --off")} onGroup={(id, group) => run(id, `group ${group ?? "--off"}`)} />;
}
