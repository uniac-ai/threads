import { Check, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { PropsOf } from "@uniac/view-system";
import { firstWords } from "../../service/line.mjs";
import { KINDS, TABS, type InboxElement, type Kind, type Tab } from "../control/inbox";
import type { Head, Inbox, Note } from "../control/service";
import { Press, Quiet, Time, Who } from "./parts";
import { Words } from "./prose";
import { WaitsFor } from "./signs";
import { Now } from "./works";

/** What each part of the inbox is called, and what it says when it is empty. */
export const NAMES: Record<Tab, string> = { waits: "Waits for you", told: "For you", updates: "Updates", asked: "You wait for" };
const NONE: Record<Tab, string> = { waits: "Nothing waits for you.", told: "Nothing new for you.", updates: "Nothing is new where you are a member.", asked: "You wait for nobody." };
const LABELS: Record<Kind, string> = { blocks: "Blocks a work", works: "Works", threads: "Threads" };
const ENDS = { ack: { icon: <Check />, label: "Ack" }, clear: { icon: <X />, label: "Clear" } };

type Props = PropsOf<typeof InboxElement>;

export function InboxView({ tab, counts, notes, awaited, kinds, kind, onKind, me, opened, onTab, onEnd, computers, onKnown, begin }: Props) {
  const how = tab === "waits" ? "ack" : "clear";
  const some = KINDS.filter((one) => kinds[one]);
  return (
    <>
      <header className="bar inbox__bar">
        <h1 className="bar__title">{NAMES[tab]}</h1>
        {how === "clear" && notes && notes.length > 0 && <button type="button" className="link" onClick={() => onEnd(how, notes.map(({ number }) => number))}>Clear all</button>}
      </header>
      <nav className="inbox__tabs" aria-label="Inbox">
        {TABS.map((one) => <a key={one} href={`#/${one}`} onClick={onTab && ((event) => { event.preventDefault(); onTab(one); })} aria-current={one === tab ? "page" : undefined} className={`inbox__tab inbox__tab--${one}`}><b className={counts[one] ? "inbox__count" : "inbox__count quiet"}>{counts[one]}</b>{NAMES[one]}</a>)}
      </nav>
      {some.length > 1 && (
        <div className="kinds" role="group" aria-label="Show">
          <button type="button" className="kind" aria-pressed={!kind} onClick={() => onKind(null)}>All</button>
          {some.map((one) => <button key={one} type="button" className="kind" aria-pressed={one === kind} onClick={() => onKind(one)}>{LABELS[one]} <b className="number">{kinds[one]}</b></button>)}
        </div>
      )}
      <div className="inbox__lines">
        {notes && !counts[tab] && !opened && <p className="inbox__none quiet">{NONE[tab]}</p>}
        {tab === "waits" && computers.length > 0 && <NewComputers computers={computers} onKnown={onKnown} />}
        {tab === "asked" ? <Asked all={awaited} me={me} opened={opened} /> : notes && <Notes key={tab} how={how} notes={notes} opened={opened} onEnd={onEnd} me={me} />}
        {tab === "waits" && begin && <div className="inbox__begin">{begin}</div>}
      </div>
    </>
  );
}

/** One line, in two rows: who did what, where and when, and below that what it is about. */
const Line = ({ place, number, did, blocks = 0, news = 0, at, title, children }: { place: string; number?: string; did: ReactNode; /** How many works it blocks. */ blocks?: number; /** How much is new below it. */ news?: number; at: number; /** All of the lower row, where it has no room. */ title?: string; children: ReactNode }) => (
  <a className="note__opens" href={`#/${place}`} title={title}>
    <span className="note__head"><span className="note__did small one-line">{number && <span className="number note__number">{number}</span>}{did}</span><Quiet>{blocks > 0 && <><b className="note__blocks">blocks {blocks}</b> · </>}{news > 0 && `${news} new · `}<Time at={at} /></Quiet></span>
    <span className="note__words one-line">{children}</span>
  </a>
);
/** Where something was said: the thread, and the post above it. */
const In = ({ thread, above }: { thread: Head; above?: { id: string } }) => <span className="quiet"> in <b className="number">{thread.id}</b>{above && <> › <b className="number">{above.id}</b></>} {thread.title}</span>;

/** Which computers came in, in one line, since their agents can read and write here from then on. */
const NewComputers = ({ computers, onKnown }: Pick<Props, "computers" | "onKnown">) => (
  <ul>
    <li className="note note--call">
      <Line place="agents" at={computers[0]!.connected_at} did={computers.length > 1 ? "Computers were connected" : "A computer was connected"}><b>{computers.map(({ name }) => name).join(", ")}</b> <span className="quiet">Agents there can read and write here.</span></Line>
      <span className="note__end"><Press variant="ghost" icon={<Check />} label={computers.length > 1 ? "I know them" : "I know it"} onClick={onKnown} /></span>
    </li>
  </ul>
);

/** What the person wrote that isn't finished, the last first, and whom it waits for. */
const Asked = ({ all, me, opened }: { all: Inbox["awaited"]; opened: string | null } & Pick<Props, "me">) => (
  <ul>{all.toReversed().map(({ id, text, thread, at, waits = [] }) => {
    const by = waits.filter((one) => !one.ended_at).map(({ who }) => who);
    return <li key={id} className={id === opened ? "note note--opened" : "note"}><Line place={id} at={at} did={<>{by.length ? <WaitsFor agents={by} me={me} /> : "open"}<In thread={thread} /></>}><b><Words text={firstWords(text)} /></b></Line></li>;
  })}</ul>
);

/** The lines of one part, each with the press that ends it. One that ends as it is opened stays, in passing, for as long as that is open. */
function Notes({ how, notes, opened, onEnd, me }: Pick<Props, "opened" | "onEnd" | "me"> & { how: keyof typeof ENDS; notes: Note[] }) {
  const [last, setLast] = useState<{ note: Note; at: number } | null>(null);
  const isGone = last && opened === last.note.place && !notes.some(({ place }) => place === opened);
  const all = isGone ? notes.toSpliced(last.at, 0, last.note) : notes;
  return (
    <ul>
      {all.map((note, at) => (
        <li key={`${note.place} ${note.did}`} className={`note${how === "ack" ? " note--call" : ""}${note.place === opened ? " note--opened" : ""}${isGone && note === last.note ? " note--gone" : ""}`} onClick={() => setLast({ note, at })}>
          <Said {...note} me={me} />
          {!(isGone && note === last.note) && <span className="note__end"><Press variant="ghost" {...ENDS[how]} onClick={() => onEnd(how, [note.number])} /></span>}
        </li>
      ))}
    </ul>
  );
}

/** What a line says: of a post its subject, or else how it begins, as its number shows it to an agent too. Of a work or a thread it is the title. */
function Said({ number, place, who, did, at, new: news = 0, above, me, ...note }: Note & Pick<Props, "me">) {
  const whose = who.map((one, i) => <span key={one.agent}>{i > 0 && ", "}<Who who={one} /></span>);
  if (note.work) {
    const { work } = note;
    const { id, title, in: whole } = work;
    return <Line place={place} number={number} at={at} news={news} did={<>{whose} {did} <span className="quiet"><b className="number">{id}</b>{whole && <> in <b className="number">{whole.id}</b> {whole.title}</>}</span></>}><b>{title}</b>{!work.ended_at && <span className="quiet"> <Now work={work} me={me} /></span>}</Line>;
  }
  const { thread, heading, text, blocks = [], over = [] } = note;
  const about = heading ?? text;
  return (
    <Line place={place} number={number} at={at} title={about} blocks={blocks.length} news={did ? news : 0} did={<>{did ? <>{whose} {did}</> : <><b>{news} new</b> by {whose}</>}{over.map(({ id }) => <span key={id} className="quiet">, and <b className="number">{id}</b> has ended</span>)}{about ? <In thread={thread} above={above} /> : <span className="quiet"> in <b className="number">{thread.id}</b></span>}</>}>
      {about ? heading ? <b><Words text={heading} /></b> : <Words text={about} /> : <b>{above?.called ?? thread.title}</b>}
    </Line>
  );
}
