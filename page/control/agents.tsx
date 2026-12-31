import { defineElement, useView } from "@uniac/view-system";
import { useState, type ReactNode } from "react";
import { ComputersBox } from "./computers";
import { Form } from "./deed";
import { CARD } from "./deeds";
import { useRead, type Card, type Placement } from "./service";
import { Writing } from "./writing";

export const AgentsElement = defineElement<{
  me: Card | undefined;
  /** Those that are there, and all above them. */
  agents: Placement[] | undefined;
  /** From which their sessions come in. */
  computers: ReactNode;
  onChange: () => void;
  /** Where the own card is changed. */
  form: ReactNode;
  /** Begins to take out an agent's name and purpose. */
  onRemove: (agent: string) => void;
  /** Whose are being taken out. */
  removing: { at: string; form: ReactNode } | null;
}, "threads/Agents">("threads/Agents");

export function AgentsScreen() {
  const [begun, setBegun] = useState<string | null>(null);
  const me = useRead<Card>("me").data;
  const agents = useRead<{ agents: Placement[] }>("agents").data?.agents;
  const View = useView(AgentsElement);
  const leave = () => setBegun(null);
  return (
    <View
      me={me} agents={agents} computers={<ComputersBox />} onChange={() => setBegun("me")} onRemove={setBegun}
      form={begun === "me" && me && <Form deed={CARD} given={{ name: me.name ?? "", "what you are for": me.about, parent: me.parent?.agent ?? "" }} onLeave={leave} />}
      removing={begun && begun !== "me" ? { at: begun, form: <Writing key={begun} at={begun} place="agent" begin={{ acts: [{ action: "remove", fields: {} }], text: "" }} onLeave={leave} /> } : null}
    />
  );
}
