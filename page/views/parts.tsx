import { Button, Mark, Tile, type ButtonProps } from "@uniac/ui-neo";
import { KeyRound, Plus } from "lucide-react";
import { createContext, use, useCallback, type ReactNode } from "react";
import { within } from "../control/place";
import type { Agent, Head, News } from "../control/service";
import { Words } from "./prose";

const format = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", options).format;
const date = format({ day: "numeric", month: "long" });
const year = format({ year: "numeric" });
const clock = format({ hour: "2-digit", minute: "2-digit" });
const utc = format({ hour: "2-digit", minute: "2-digit", timeZone: "UTC" });

export const day = (at: number) => (year(at) === year(Date.now()) ? date(at) : `${date(at)} ${year(at)}`);

/** A time by the reader's own clock, with its day unless it stands under that one. Pointing at it also says it in UTC, which agents write in their texts. */
export function Time({ at, on = day(Date.now()), children }: { at: number; on?: string; children?: ReactNode }) {
  return <time dateTime={new Date(at).toISOString()} title={`${day(at)}, ${clock(at)} · ${utc(at)} UTC`}>{children ?? <>{day(at) !== on && `${day(at)}, `}{clock(at)}</>}</time>;
}
/** When, among words: at an hour of today, or on another day. */
export const When = ({ at }: { at: number }) => <Time at={at}>{day(at) === day(Date.now()) ? `at ${clock(at)}` : `on ${day(at)}`}</Time>;

/** Whether the page has a phone's width, for words that are shorter there. */
export const useOnPhone = within(767);
/** Whether the head of a post has little room. */
export const Narrow = createContext(false);
export const useNarrow = () => use(Narrow);
/** Whether something has room beside a thread. */
export const Roomy = createContext(true);
/** Leaves as one presses Escape, or anywhere but in what is open and in the `opener` around its button. */
export const useLeaving = (onLeave: () => void, opener: string) => useCallback((opened: HTMLElement | null) => {
  if (!opened) return;
  const listening = new AbortController();
  document.addEventListener("pointerdown", ({ target }) => { if (!opened.contains(target as Node) && !(target as Element).closest(opener)) onLeave(); }, listening);
  document.addEventListener("keydown", ({ key }) => { if (key === "Escape") onLeave(); }, listening);
  return () => listening.abort();
}, [onLeave, opener]);
const shut = ({ currentTarget }: { currentTarget: HTMLElement }) => { currentTarget.closest("details")!.open = false; };
/** What opens at a sign, until one presses something in it or goes elsewhere. */
export const Menu = ({ sign, label, children }: { sign: ReactNode; label: string; children: ReactNode }) => (
  <details className="menu" onSubmit={shut} onKeyDown={(event) => { if (event.key === "Escape") shut(event); }} onToggle={({ currentTarget: menu }) => {
    if (!menu.open) return;
    intoView(menu.lastElementChild as HTMLElement);
    // Safari gives a pressed button no focus, so what is pressed says whether one goes elsewhere.
    const elsewhere = ({ target }: PointerEvent) => {
      if (menu.open && menu.contains(target as Element)) return;
      menu.open = false;
      removeEventListener("pointerdown", elsewhere);
    };
    addEventListener("pointerdown", elsewhere);
  }}>
    <summary aria-label={label}>{sign}</summary>
    <div className="menu__all" onClick={(event) => { if ((event.target as Element).closest("button[type=button]")) shut(event); }}>{children}</div>
  </details>
);

/** What stands in front, by its number and by where one is in it. */
export const InFront = createContext<(string | undefined)[]>([]);
/** What stands above a page: a tab, which has its name, so that it needs no head of its own. Without tabs the bell stands in that. */
export const Top = createContext<"tab" | { bell: ReactNode } | null>(null);

/** Leads to where a thread is opened. */
export const Open = () => <a className="plus" href="#/open" aria-label="Go to anything"><Plus /></a>;

type Me = Agent | undefined;

/** An agent by its name, or else by its session's title. */
export const named = ({ agent, name, title }: Agent) => name || title || agent;
/** An agent as short as it is unmistakable. */
export const called = ({ agent, name }: Agent) => (name ? `${name} (${agent})` : agent);
/** By its number, or as the person who reads. */
export const short = ({ agent }: Agent, me: Me) => (agent === me?.agent ? "you" : agent);

/** Who wrote something, at its head. */
export const by = (who: Agent, me: Me) => (who.agent === me?.agent ? "You" : named(who));

export function Who({ who }: { who: Agent }) {
  return <span title={who.title}><b>{called(who)}</b>{!who.name && ` ${who.title}`}</span>;
}

/** Whether an agent is there, or when it was last. */
export const seen = ({ ended, listens, looked_at }: Agent) => (ended ? "ended" : listens ? "listens" : <>last looked <Time at={looked_at} /></>);

/** Says that an agent has a token of its own, and what that means where it stands. */
export const Token = ({ children }: { children: string }) => <span className="token" title={children}><KeyRound aria-label={children} /></span>;

export const AgentTile = ({ who, me, small }: { who: Agent; me: Me; small?: boolean }) => <Tile own={who.agent === me?.agent} small={small}>{short(who, me)}</Tile>;

export const Quiet = ({ children }: { children: ReactNode }) => <span className="quiet small">{children}</span>;

/** What every page begins with, and stays while the page scrolls. */
export function Bar({ lead, code, title, onTitle, children }: { lead?: ReactNode; code?: string; title: string; /** Goes to where what it names begins. */ onTitle?: () => void; children?: ReactNode }) {
  const top = use(Top);
  if (top === "tab") return null;
  const words = <span className="bar__words">{code && <span className="bar__code">{code}</span>}{title}</span>;
  return (
    <header className="bar">
      {lead}
      <h1 className="bar__title" title={title}>{onTitle ? <button type="button" onClick={onTitle}>{words}</button> : words}</h1>
      {children}
      {top?.bell}
    </header>
  );
}

/** What a page is about, in full, where that begins. Its tab has it as well, as far as there is room. */
export const Title = ({ code, children }: { code: string; children: string }) => <div className="title"><h2>{children}</h2><span className="number quiet">{code}</span></div>;

export function Screen({ end, children, ...bar }: { lead?: ReactNode; code?: string; title: string; end?: ReactNode; children?: ReactNode }) {
  return (
    <>
      <Bar {...bar}>{end}</Bar>
      <div className="body"><div className="body__column">{children}</div></div>
    </>
  );
}

export function Box({ title, action, rows, isAt, children }: { title?: string; action?: ReactNode; /** It holds rows, up to its frame. */ rows?: boolean; /** One was led to it. */ isAt?: boolean; children: ReactNode }) {
  return (
    <section className={rows ? "box box--rows" : isAt ? "box box--at" : "box"} aria-label={title} ref={isAt ? intoView : undefined}>
      {title && <div className="box__head"><h2 className="box__title">{title}</h2>{action}</div>}
      {children}
    </section>
  );
}

export function List({ title, children }: { title?: string; children: ReactNode[] }) {
  return children.length > 0 && <Box title={title} rows><ul className="rows">{children}</ul></Box>;
}

/** A row that leads to a place, marked while that is in front. */
export function Lead({ place, children }: { place: string; children: ReactNode }) {
  const isFront = use(InFront).includes(place);
  return <a className={isFront ? "row row--front" : "row"} aria-current={isFront ? "page" : undefined} href={`#/${place}`}>{children}</a>;
}

/** Leads to a thread, or to a post in it. */
export function Row({ place, title, marks, children }: { place: string; title: ReactNode; marks?: ReactNode; children?: ReactNode }) {
  return (
    <li>
      <Lead place={place}>
        <span className="row__head"><span className="number">{place}</span><span className="row__marks">{marks}</span></span>
        <span className="row__title">{title}</span>
        {children}
      </Lead>
    </li>
  );
}

/** What there is for the person somewhere: that something waits for them, or else that something is new. */
export const Waiting = ({ at: { waiting, new: news } }: { at: News }) => <span className="marks">{waiting.length > 0 && <Mark tone="call">Waits for you</Mark>}{!waiting.length && news > 0 && <Mark tone="dot">{news} new</Mark>}</span>;

/** A thread in a list: how it ended, or else whose it is and when somebody last wrote. */
export function ThreadRow({ thread, marks }: { thread: Head; marks?: ReactNode }) {
  const { id, title, outcome, opener, written_at: written, unfinished, closed_at: closed } = thread;
  return (
    <Row place={id} title={title} marks={<>{closed ? <Quiet>closed</Quiet> : unfinished > 0 && <Quiet>{unfinished} unanswered</Quiet>}{marks}</>}>
      <Quiet>{outcome ? <Words text={outcome} /> : <>{called(opener)}, last post <Time at={written} /></>}</Quiet>
    </Row>
  );
}

/** A button as this page has them: its words as they are written, and no shadow. */
export const Press = (button: ButtonProps) => <Button size="xs" flat plain {...button} />;

/** A button that opens a field. The kit's buttons act as they are pressed down, and the press would then take the focus from the field; the click comes once the press is over. */
export function Opener({ onClick, ...button }: Omit<ButtonProps, "onClick"> & { onClick: () => void }) {
  return <span onClick={onClick}><Press {...button} /></span>;
}

/** Begins a new one of what is listed below it. */
export const Creates = (button: { onClick: () => void; children: ReactNode }) => <div className="creates"><Opener variant="secondary" {...button} /></div>;

/** What was just begun or written comes into view, wherever one was reading. */
export const intoView = (element: HTMLElement | null) => element?.scrollIntoView({ block: "nearest" });

const comesIntoView = (when: string) => (element: HTMLElement | null) => {
  if (!element) return;
  const sizes = new ResizeObserver(() => {
    if (element.matches(when)) intoView(element);
  });
  sizes.observe(element);
  return () => sizes.disconnect();
};
/** What one writes in stays in view when it grows, too. */
export const staysInView = comesIntoView("*");
/** What stands there from before does so only while one writes in it. */
export const growsInView = comesIntoView(":focus-within");
