import { defineElement, useView } from "@uniac/view-system";
import { useState } from "react";
import { addressOf } from "../../address.mjs";
import { useRead, useWrite, type Placement } from "./service";

/** A computer whose agents come in: the name it gave itself, the version of its command, when it was connected and last came in, and whether the person knows of it. */
export type Computer = { id: number; name: string; version: string | null; connected_at: number; looked_at: number | null; seen: boolean };
/** The last connected first, and where that one came in. */
type Computers = { address: string | null; computers: Computer[]; /** Of the service and this page. */ version: string; /** The newest that there is, when it is newer. */ newest: string | null };

export const useComputers = () => useRead<Computers>("computers").data;

/** No agent is there yet, so what comes next is the person's: to connect a computer, and to begin a session on it. */
export function useIsAlone() {
  const agents = useRead<{ agents: Placement[] }>("agents").data?.agents;
  return !!agents && agents.length < 2;
}

export const ComputersElement = defineElement<{
  computers: Computer[];
  isAlone: boolean;
  version: string;
  newest: string | null;
  /** What lets the next one in, while the person is at it. */
  inviting: {
    /** Where it comes in, as the person writes it, where no computer has told it. */
    address: string | null;
    onAddress: (address: string) => void;
    /** What is run there, a command on each line, once it is known where that comes in. */
    lines: string | null;
    ends_at: number;
  } | null;
  onInvite: () => void;
  onLeave: () => void;
  /** The one that is being taken out, until that is done or the person leaves it. */
  leaving: number | null;
  onTakeOut: (id: number, isSure?: boolean) => void;
  acting: boolean;
  /** Why something wasn't done, in the service's own words. */
  refused: string | null;
}, "threads/Computers">("threads/Computers");

export function ComputersBox() {
  const { address = null, computers, version = "", newest = null } = useComputers() ?? {};
  /** `last` is the last computer from before. A later one came by this code, which is used up then. */
  const [code, setCode] = useState<{ code: string; ends_at: number; last: number } | null>(null);
  const [typed, setTyped] = useState("");
  const [leaving, setLeaving] = useState<number | null>(null);
  const { write, writing, error } = useWrite();
  const View = useView(ComputersElement);
  const isAlone = useIsAlone();
  const last = computers?.[0]?.id ?? 0;
  if (code && last > code.last) setCode(null);
  if (!computers) return null;
  const at = address ?? addressOf(typed);
  return (
    <View
      computers={computers} isAlone={isAlone} version={version} newest={newest} acting={writing} refused={error?.message ?? null} leaving={leaving}
      inviting={code && { address: address ? null : typed, onAddress: setTyped, lines: at ? `npm install -g --allow-remote=root https://github.com/uniac-ai/threads/releases/download/v${version}/threads.tgz\nthreads connect ${at} ${code.code}` : null, ends_at: code.ends_at }}
      onInvite={() => write(["POST", "codes", {}], { onDone: ({ code: made, ends_at }) => setCode({ code: made!, ends_at: ends_at!, last }) })} onLeave={() => { setCode(null); setLeaving(null); }}
      onTakeOut={(id, isSure) => (isSure ? write(["DELETE", `computers/${id}`, {}], { onDone: () => setLeaving(null) }) : setLeaving(id))}
    />
  );
}
