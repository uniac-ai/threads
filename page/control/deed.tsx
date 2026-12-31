import { defineElement, useView } from "@uniac/view-system";
import { useState } from "react";
import type { Deed, Said } from "./deeds";
import { useWrite, type Request } from "./service";

export const FormElement = defineElement<{
  deed: Deed;
  said: Said;
  onSay: (field: string, words: string) => void;
  ready: boolean;
  writing: boolean;
  /** Why it wasn't done, in the service's own words. */
  refused: string | null;
  onSend: () => void;
  onCancel: () => void;
}, "threads/Form">("threads/Form");

export const ActElement = defineElement<{ name: string; /** It stands at the end of a line. */ small: boolean; onAct: () => void; acting: boolean; done: boolean; refused: string | null }, "threads/Act">("threads/Act");

/** Does a deed. What nobody changed in it stays as it is `given`. */
export function Form({ deed, given, onLeave }: { deed: Deed; given: Said; onLeave: () => void }) {
  const [said, setSaid] = useState(given);
  const { write, writing, error } = useWrite();
  const View = useView(FormElement);
  return (
    <View
      deed={deed} said={said} onSay={(field, words) => setSaid({ ...said, [field]: words })} ready={deed.fields.every(({ field, needed }) => !needed || said[field]?.trim())}
      writing={writing} refused={error?.message ?? null} onSend={() => write(deed.request(said), { onDone: onLeave })} onCancel={onLeave}
    />
  );
}

/** Does what needs no words. */
function Act({ name, request, small }: { name: string; request: Request; small: boolean }) {
  const { write, writing, done, error } = useWrite();
  const View = useView(ActElement);
  return <View name={name} small={small} onAct={() => write(request)} acting={writing} done={done} refused={error?.message ?? null} />;
}

export const act = (name: string, request: Request, small = false) => <Act key={name} name={name} request={request} small={small} />;
