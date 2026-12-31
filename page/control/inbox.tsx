import { defineElement, useView } from "@uniac/view-system";
import { useState, type ReactNode } from "react";
import { useComputers, type Computer } from "./computers";
import { useRead, useWrite, type Agent, type Head, type Inbox, type Note, type Work } from "./service";

/** The parts of the person's inbox, by how much they interrupt: what waits for them, what is told to them, and what is new where they are a member. Then what they wait for themselves. */
export const TABS = ["waits", "told", "updates", "asked"] as const;
export type Tab = (typeof TABS)[number];
export const isTab = (place: string): place is Tab => TABS.some((one) => one === place);
/** How much stands in each. */
export type Counts = Record<Tab, number>;

/** What a line can be about: something that blocks a work, a work, or a thread. */
type Line = { work?: Work; thread?: Head; blocks?: unknown[] };
const isWork = ({ work, thread }: Line) => !!work || !!thread?.id.startsWith("W");
export const KINDS = ["blocks", "works", "threads"] as const;
export type Kind = (typeof KINDS)[number];
const IS: Record<Kind, (line: Line) => boolean> = { blocks: ({ blocks = [] }) => blocks.length > 0, works: isWork, threads: (line) => !isWork(line) };

export const InboxElement = defineElement<{
  tab: Tab;
  counts: Counts;
  /** The lines of this part, once they are known. */
  notes: Note[] | undefined;
  /** What the person waits for. */
  awaited: Inbox["awaited"];
  /** How much there is of each kind, and the one that shows alone. */
  kinds: Record<Kind, number>;
  kind: Kind | null;
  onKind: (kind: Kind | null) => void;
  me: Agent | undefined;
  /** What stands open beside it, if something does. */
  opened: string | null;
  /** Shows another part, where that has no address of its own. */
  onTab?: (tab: Tab) => void;
  /** Ends lines by their numbers: what waits for the person with "ack", and the others with "clear". */
  onEnd: (how: "ack" | "clear", numbers: string[]) => void;
  /** Computers that came in, the last first, until the person says that they know them. They wait for the person too. */
  computers: Computer[];
  onKnown: () => void;
  /** What comes next as long as no agent is there, where it has no room beside this. */
  begin: ReactNode;
}, "threads/Inbox">("threads/Inbox");

const NOTHING: Inbox = { waiting: [], updates: [], awaited: [], recent: [] };
/** What stands in each part. */
const partsOf = ({ waiting, updates, awaited }: Inbox) => ({ waits: waiting, told: updates.filter(({ told }) => told), updates: updates.filter(({ told }) => !told), asked: awaited });

/** The computers that came in and that the person hasn't seen, the last first. */
const useNewComputers = () => useComputers()?.computers.filter(({ seen }) => !seen) ?? [];

export function useCounts(): Counts {
  const { waits, told, updates, asked } = partsOf(useRead<Inbox>("inbox").data ?? NOTHING);
  return { waits: waits.length + Number(useNewComputers().length > 0), told: told.length, updates: updates.length, asked: asked.length };
}

export function InboxScreen({ tab, opened, onTab, begin }: { tab: Tab; opened: string | null; onTab?: (tab: Tab) => void; begin?: ReactNode }) {
  const View = useView(InboxElement);
  const { write } = useWrite();
  const { data } = useRead<Inbox>("inbox");
  const parts = partsOf(data ?? NOTHING);
  const computers = useNewComputers();
  const [chosen, onKind] = useState<Kind | null>(null);
  const kinds = Object.fromEntries(KINDS.map((one) => [one, (parts[tab] as Line[]).filter(IS[one]).length])) as Record<Kind, number>;
  const kind = chosen && kinds[chosen] ? chosen : null;
  const shown = <T extends Line>(lines: T[]) => (kind ? lines.filter(IS[kind]) : lines);
  return (
    <View
      tab={tab} counts={useCounts()} opened={opened} onTab={onTab} me={useRead<Agent>("me").data}
      notes={data && (tab === "asked" ? [] : shown(parts[tab]))} awaited={shown(parts.asked)} kinds={kinds} kind={kind} onKind={onKind} onEnd={(how, numbers) => write(["POST", "run", { action: [how, ...numbers].join(" ") }])}
      computers={computers} onKnown={() => write(["POST", "computers/seen", { last: computers[0]!.id }])} begin={begin}
    />
  );
}

/** The same lines from anywhere, first the part where something is. */
export function Notices() {
  const counts = useCounts();
  const [tab, setTab] = useState<Tab>(() => TABS.find((one) => counts[one]) ?? "waits");
  return <InboxScreen tab={tab} onTab={setTab} opened={null} />;
}
