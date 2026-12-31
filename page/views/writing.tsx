import { Editor, type EditorField, type EditorName } from "@uniac/ui-neo/editor";
import type { PropsOf } from "@uniac/view-system";
import type { Action, Field } from "../control/actions";
import type { WritingElement } from "../control/writing";
import { growsInView, Press, staysInView, useOnPhone } from "./parts";

type Props = PropsOf<typeof WritingElement>;

/** A name as one reads it: WorkCreate is "Work create". */
const titled = (name: string) => name.charAt(0).toUpperCase() + name.slice(1).replace(/[A-Z]/g, (one) => ` ${one.toLowerCase()}`);
/** What an action does, in few words, and what others see of it. */
const briefly = ({ does, seen }: Action) => `${titled(does.split(/[.:] /)[0]!)}. Others see ${seen}`;

/** What one can subscribe to beside what some agents write. */
const WHICH = [{ code: "all", name: "All that is written there", write: "all" }, { code: "members", name: "What members write", write: "members" }, { code: "posts", name: "Posts right there, without the replies", write: "posts" }];

/** What an action takes of its own accord where one writes: `ack` and `close` mean that place. */
const isGiven = ({ kind }: Field) => kind === "lines";

/** What has a button of its own: a bookmark is taken away where it is listed, a reaction stands at each post, what one can choose at its question, and one's own list is put in order there. It shows once it was typed. */
const ELSEWHERE = ["react", "choose", "pin", "group"];
const isElsewhere = ({ name }: Action, { field }: Field) => ELSEWHERE.includes(field) || (field === "--off" && name !== "close");

/** An action's fields beside its text, the needed ones first. */
const fieldsOf = (fields: Field[], offers: Record<"targets" | "which", EditorName[]>): EditorField[] => {
  const kinds: Record<Exclude<Field["kind"], "text">, Pick<EditorField, "kind" | "hint" | "offers"> & { label?: string }> = {
    targets: { kind: "names", hint: "a name or a number", offers: offers.targets }, which: { kind: "names", hint: "all", offers: offers.which }, lines: { kind: "words" }, inside: { kind: "words", hint: "W8" }, works: { kind: "words", hint: "W8, W9" }, blockers: { kind: "words", hint: "W30, C7, 2027-01-04" },
    question: { kind: "line", hint: "When does it go out?" }, choices: { kind: "pieces", label: "choice", hint: "Tonight, Not yet" }, number: { kind: "words", hint: "C5" }, chosen: { kind: "pieces", hint: "Tonight" }, reference: { kind: "words", hint: "env:dev, part:web" }, word: { kind: "words" }, one: { kind: "names" }, line: { kind: "line" }, steps: { kind: "pieces", label: "step", hint: "Write it, Have it read" }, work: { kind: "words", hint: "W8" }, agent: { kind: "names", hint: "a name or a number", offers: offers.targets }, agents: { kind: "names", hint: "names or numbers", offers: offers.targets }, flag: { kind: "flag" }, me: { kind: "words", hint: "me" },
  };
  return fields.toSorted((one, other) => Number(other.needed) - Number(one.needed)).flatMap(({ field, kind, of, needed }) => (kind === "text" ? [] : [{ name: field, label: field.replace("--", ""), ...(field.startsWith("--") && { option: field }), needed, ...kinds[kind], ...(of && { offers: of.map((word) => ({ code: word, name: word, write: word })) }) }]));
};

/** A field to write in, with what the text does at its head. */
export function WritingView({ draft, onChange, actions, idle, names, items, read, ready, writing, refused, unkept, news, ends, onEnd, led, isReply, onSend, onCancel }: Props) {
  const phone = useOnPhone();
  const agents = names.map(({ agent, name, title }) => ({ code: agent, name: name ?? title, write: name ?? agent }));
  const offers = { targets: draft.acts.some(({ action }) => action === "open") ? [...agents, { code: "everybody", name: "All agents", write: "everybody" }] : agents, which: [...WHICH, ...agents] };
  const works = items.flatMap(({ id, title, work }) => (work ? [{ code: id, name: title, write: id }] : []));
  const last = actions.find(({ name }) => name === draft.acts.at(-1)?.action);
  const text = last?.alone && last.fields.find(({ kind }) => kind === "text");
  const own = isReply ? "Reply" : "Post";
  const says = !!draft.text.trim();
  // Where something waits for the person, to end that is what one mostly does.
  const calls = ends === "ack";
  const isEnd = calls && says;
  const buttons = [
    ends && <Press key="end" variant={isEnd ? "primary" : "secondary"} disabled={writing} onClick={onEnd}>{says ? `${own} and ${ends}` : titled(ends)}</Press>,
    <Press key="send" variant={isEnd ? "secondary" : "primary"} disabled={!ready || writing} onClick={onSend}>{last && (last.alone || !says) ? titled(last.name) : own}</Press>,
  ];
  return (
    <div className="writing" ref={onCancel && (led ? staysInView : growsInView)}>
      <Editor
        draft={draft} onChange={onChange} onSend={isEnd ? onEnd : onSend} focus={led} read={read}
        actions={actions.map((action) => ({ name: action.name, label: titled(action.name), help: briefly(action), fields: fieldsOf(action.fields.filter((one) => (!isElsewhere(action, one) && !isGiven(one)) || draft.acts.some(({ fields }) => fields[one.field])), offers), unlisted: idle.includes(action.name) || ELSEWHERE.includes(action.name), ...(action.stays && { stays: works }), ...(action.alone && { alone: { text: action.fields.some(({ kind }) => kind === "text") } }) }))}
        names={agents}
        label={text ? titled(text.field) : own}
        placeholder={text ? titled(text.field) : phone ? "Write, or / for an action" : `Write ${isReply ? "a reply" : "a post"}, /fyi when it needs nothing, @ for an agent`}
        note={<><strong className="unkept" role="status">{unkept && `Not kept while it holds ${unkept}. `}</strong>{last && (phone ? `${briefly(last)}. ` : `${last.does.charAt(0).toUpperCase() + last.does.slice(1)}. Others see ${last.seen}. `)}{calls && "Ack ends the waiting for you. The reply waits for an answer, unless it says /fyi. "}</>}
      >
        {onCancel && <Press variant="ghost" onClick={onCancel}>Cancel</Press>}
        {calls ? buttons.reverse() : buttons}
      </Editor>
      {refused && <p role="alert">Not sent: {refused}</p>}
      {news > 0 && <p role="status">{news === 1 ? "A post here is" : `${news} posts here are`} new to you.</p>}
    </div>
  );
}
