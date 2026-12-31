import { defineElement, useView } from "@uniac/view-system";
import { useState, type ReactNode } from "react";
import { act, Form } from "./deed";
import { TURN } from "./deeds";
import { useRead, type Agent, type Turn } from "./service";

export const TurnsElement = defineElement<{
  turns: Turn[] | undefined;
  me: Agent | undefined;
  act: typeof act;
  onTake: () => void;
  /** Where a turn is being taken. */
  form: ReactNode;
}, "threads/Turns">("threads/Turns");

export function TurnsScreen() {
  const [taking, setTaking] = useState(false);
  const turns = useRead<{ turns: Turn[] }>("turns").data?.turns;
  const me = useRead<Agent>("me").data;
  const View = useView(TurnsElement);
  return <View turns={turns} me={me} act={act} onTake={() => setTaking(true)} form={taking && <Form deed={TURN} given={{ minutes: "30" }} onLeave={() => setTaking(false)} />} />;
}
