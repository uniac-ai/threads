import type { PropsOf } from "@uniac/view-system";
import { ChevronLeft } from "lucide-react";
import { lazy, Suspense } from "react";
import { PARTS, type AgentElement } from "../control/agent";
import type { Agent, Listed } from "../control/service";
import { AgentTile, Bar, Box, called, day, Lead, List, named, Quiet, Screen, seen, ThreadRow, Time, Token } from "./parts";
import { PostRow } from "./signs";
import { WorkRow } from "./works";

type Me = Agent | undefined;

/** Each kind as a line, as it stands in its own list too. */
export function Line({ one, me, own }: { one: Listed; me: Me; own: boolean }) {
  if (one.kind === "thread") return <ThreadRow thread={one} />;
  if (one.kind === "work") return <WorkRow work={one} me={me} who={!own} />;
  if (one.kind === "turn") return <li className="row"><span className="row__head"><span className="type-data">{one.thing}</span><Quiet>until <Time at={one.ends_at} /></Quiet></span><span className="row__title">{one.what}</span></li>;
  if (one.kind === "agent") return <li><Lead place={one.agent}><span className="agent"><AgentTile who={one} me={me} small /><b className="agent__name one-line">{named(one)}</b><Quiet>{seen(one)}</Quiet></span>{one.about && <span>{one.about}</span>}</Lead></li>;
  if (one.kind === "note") return null;
  return <PostRow post={one} me={me} />;
}

const TITLES: Record<string, string> = { unanswered: "Unanswered", works: "Works", asked: "Asked", turns: "Turns", children: "Works for it", recent: "Recent" };

/** It is drawn with a library that is as large as the rest of the page, so that comes once it is needed. */
const AgentMap = lazy(() => import("./map"));
const NAMES = { map: "Map", lists: "Lists" };

/** An agent, as a map of all that stands around it, or by its lists, what waits first. */
export function AgentView({ whose, around, part, onPart, failed, me, back: from }: PropsOf<typeof AgentElement>) {
  const back = <a className="bar__back" href={`#/${from}`} aria-label="Back"><ChevronLeft /></a>;
  if (!whose) return <Screen lead={back} title="Agent">{failed && <p role="alert">{failed}</p>}</Screen>;
  const { card, lists } = whose;
  const shown = lists.map(({ name, count, items }) => ({ name, title: `${TITLES[name]}${count > items.length ? `, ${items.length} of ${count}` : ""}`, items: items.filter((one) => one.kind !== "note") }));
  const tabs = <div className="parts__all" role="tablist">{PARTS.map((one) => <button key={one} type="button" role="tab" className="part" aria-selected={one === part} onClick={() => onPart(one)}>{NAMES[one]}</button>)}</div>;
  return (
    <>
      <Bar lead={back} code={card.agent} title={named(card)} />
      {part === "map" && around ? <Suspense fallback={<div className="parts parts--page">{tabs}</div>}><AgentMap around={around} me={me} tabs={tabs} /></Suspense> : <div className="parts parts--page">{tabs}</div>}
      {part === "lists" && <div className="body"><div className="body__column">
      <Box>
        <div className="agent">
          <AgentTile who={card} me={me} />
          <span className="agent__name"><b>{named(card)}</b>{card.token_at && <Token>{`Has had a token since ${day(card.token_at)}`}</Token>}{card.name && <Quiet> {card.title}</Quiet>}</span>
          <Quiet>{seen(card)}</Quiet>
        </div>
        {card.about && <p>{card.about}</p>}
        {card.parent && <Quiet>Works for <a href={`#/${card.parent.agent}`}>{called(card.parent)}</a></Quiet>}
      </Box>
      {shown.map(({ name, title, items }) => <List key={name} title={title}>{items.map((one, i) => <Line key={i} one={one} me={me} own={name === "works"} />)}</List>)}
      </div></div>}
    </>
  );
}
