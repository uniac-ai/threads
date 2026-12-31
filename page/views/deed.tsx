import { Input } from "@uniac/ui-neo";
import type { PropsOf } from "@uniac/view-system";
import { X } from "lucide-react";
import { useId, type InputHTMLAttributes } from "react";
import type { ActElement, FormElement } from "../control/deed";
import type { Deed } from "../control/deeds";
import { Press, Quiet } from "./parts";

const titled = (name: string) => name.charAt(0).toUpperCase() + name.slice(1);

/** How each kind of field is filled in. */
const KINDS: Record<Exclude<Deed["fields"][number]["kind"], "lines">, InputHTMLAttributes<HTMLInputElement>> = {
  line: { maxLength: 40 }, number: { type: "number", min: 1 }, name: { placeholder: "a name or a number" }, names: { placeholder: "names or numbers, such as A2, A5" },
};

export function FormView({ deed, said, onSay, ready, writing, refused, onSend, onCancel }: PropsOf<typeof FormElement>) {
  const id = useId();
  return (
    <form className="form" onSubmit={(event) => { event.preventDefault(); onSend(); }}>
      {deed.fields.map(({ field, kind, needed, most }, at) => (
        <div className="field" key={field}>
          <span className="field__name" id={id + field}>{titled(field)}{!needed && " (optional)"}</span>
          {kind === "lines" ? <textarea className="field__lines" aria-labelledby={id + field} rows={5} placeholder="One on each line" autoFocus={at === 0} value={said[field] ?? ""} onChange={({ target }) => onSay(field, target.value)} /> : <Input aria-labelledby={id + field} autoFocus={at === 0} {...KINDS[kind]} {...(most && { maxLength: most })} value={said[field] ?? ""} onChange={({ target }) => onSay(field, target.value)} />}
        </div>
      ))}
      <div className="form__line">
        <Press variant="ghost" onClick={onCancel}>Cancel</Press>
        <Press type="submit" disabled={!ready || writing}>{titled(deed.name)}</Press>
      </div>
      {refused && <p role="alert">Not done: {refused}</p>}
    </form>
  );
}

export function ActView({ name, small, onAct, acting, done, refused }: PropsOf<typeof ActElement>) {
  return (
    <>
      {small ? <Press variant="ghost" icon={<X />} label={titled(name)} disabled={acting || done} onClick={onAct} /> : <Press variant="secondary" disabled={acting} onClick={onAct}>{titled(name)}</Press>}
      {(refused || (done && !small)) && <Quiet>{refused ?? "Done"}</Quiet>}
    </>
  );
}
