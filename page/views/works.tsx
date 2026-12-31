import type { PropsOf } from "@uniac/view-system";
import { Check, Hourglass, X } from "lucide-react";
import type { Agent, Block, Work } from "../control/service";
import type { WorksElement } from "../control/works";
import { AgentTile, Box, Creates, day, Lead, List, Quiet, short, When } from "./parts";

type Me = Agent | undefined;

const DAY = 24 * 60 * 60 * 1000;

const isDone = ({ ended_at: ended }: Work) => ended !== undefined;
/** What still blocks a work by itself. */
export const blocks = ({ blockedBy = [] }: Work) => blockedBy.filter(({ ended }) => !ended);
/** Whether it is the person's turn at a work, or somewhere in it. */
export const isYours = ({ turn = [] }: Work, me: Me) => turn.some(({ who }) => who.some(({ agent }) => agent === me?.agent));

/** How far a work is, in few words. */
export function Stands({ work, me }: { work: Work; me: Me }) {
  const { state, count, done, agent, ended_at: ended } = work;
  if (state === "completed") return <span className="stands"><Check aria-hidden="true" />Completed <When at={ended!} /></span>;
  if (state === "off") return <span className="stands"><X aria-hidden="true" />Called off <When at={ended!} /></span>;
  if (isYours(work, me)) return <span className="stands stands--call">Waits for you</span>;
  if (state === "waits") return <span className="stands">Waits for {short(agent, me)}</span>;
  return <span className="stands">{state === "blocked" && "Blocked"}{count ? `${state === "blocked" ? ", " : ""}${done} of ${count} done` : state !== "blocked" && "Under way"}</span>;
}

/** How far a work is, in one line with a part for each step in it, and whether it is blocked. */
export function Far({ work: { count = 0, done = 0, state } }: { work: Work }) {
  const isBlocked = state === "blocked";
  if (!count) return isBlocked && <span className="far" role="img" aria-label="Blocked" title="Blocked"><Hourglass /></span>;
  const says = `${done} of ${count} done${isBlocked ? ", and blocked" : ""}`;
  return <span className="far" role="img" aria-label={says} title={says}>{isBlocked && <Hourglass />}<span className="far__line">{Array.from({ length: count }, (_, i) => <i key={i} className={i < done ? "far__done" : i === done && !isBlocked ? "far__now" : undefined} />)}</span></span>;
}

const Number = ({ id }: { id: string }) => (/^\d/.test(id) ? <b>{id}</b> : <b className="number">{id}</b>);

/** What a work is at: whom it waits for and where, the step that can go on, or what blocks it. */
export function Now({ work, me }: { work: Work; me: Me }) {
  const { id, state, blockedWith, count, turn = [] } = work;
  const [by] = blocks(work);
  if (by) return <>Blocked by <Number id={by.id} />, which {by.stands}</>;
  if (blockedWith) return <>Blocked with <Number id={blockedWith} /></>;
  const [first, ...more] = turn.filter((one) => one.id !== id);
  if (!first) return state === "free" && count ? <>All steps are done</> : null;
  const { who, stands, title } = first;
  return <>{stands ? <>Blocked by <Number id={first.id} />, which {stands}</> : title ? <>Now: {title}</> : who.length ? <>Waits for {who.map((one) => short(one, me)).join(", ")} at <Number id={first.id} /></> : <><Number id={first.id} /> is open</>}{more.length > 0 && `, and ${more.length} more`}</>;
}

/** Whether a work is completed, can go on, is to do, or was called off. */
export type How = "done" | "now" | "to do" | "off";
export const howIs = ({ state }: Work): How => (state === "completed" ? "done" : state === "off" ? "off" : state === "blocked" ? "to do" : "now");
export const Sign = ({ how }: { how: How }) => <span className="step__sign">{how === "done" ? <Check aria-label="completed" /> : how === "off" ? <X aria-label="called off" /> : <span aria-label={how} />}</span>;

/** What blocks a work or did, and how each of that stands. */
export const Blocked = ({ by }: { by: Block[] }) => by.map(({ id, ended, stands }) => <p key={id} className={ended ? "step__on quiet" : "step__on"}>{ended ? <Check aria-hidden="true" /> : <Hourglass aria-hidden="true" />}<span>{!ended && "Blocked by "}{/^\d/.test(id) ? <b>{id}</b> : <a className="number" href={`#/${id}`}>{id}</a>}{ended ? " " : ", which "}{stands}</span></p>);

/** A work where a post shows that, as it stands now. */
export function WorkBox({ work, me }: { work: Work; me: Me }) {
  const { id, title } = work;
  return (
    <section className="work" aria-label={title}>
      <a className="work__head" href={`#/${id}`}><span className="number">{id}</span><b className="work__title">{title}</b></a>
      {!isDone(work) && <p className="work__now"><Now work={work} me={me} /></p>}
      <p className="work__foot"><AgentTile who={work.agent} me={me} small /><Far work={work} /><Stands work={work} me={me} /></p>
    </section>
  );
}

/** Since when a work stands still, once that is a day. */
const Still = ({ work: { moved_at: moved, ended_at: ended } }: { work: Work }) => (!ended && Date.now() - moved > DAY ? <Quiet>not moved since {day(moved)}</Quiet> : <Quiet>moved <When at={moved} /></Quiet>);

/** A work in a list: how far it is, what it is at, and which one it is in. */
export function WorkRow({ work, me, who }: { work: Work; me: Me; who?: boolean }) {
  const { id, title, in: whole } = work;
  return (
    <li>
      <Lead place={id}>
        <span className="row__head"><span className="number">{id}</span><span className="row__marks"><Stands work={work} me={me} /></span></span>
        <span className="row__title"><b>{title}</b>{whole && <Quiet> in {whole.id} {whole.title}</Quiet>}</span>
        <span className="work__line">{who && <AgentTile who={work.agent} me={me} small />}<span className="grows one-line">{!isDone(work) && <Now work={work} me={me} />}</span><Still work={work} /></span>
      </Lead>
    </li>
  );
}

export function WorksView({ works, followed, me, ended, onEnded, onBegin, form }: PropsOf<typeof WorksElement>) {
  const { own = [], follows = [], others = [] } = Object.groupBy(works ?? [], ({ id, agent }) => (agent.agent === me?.agent ? "own" : followed.includes(id) ? "follows" : "others"));
  return (
    <>
      {form ? <Box title="Begin a work">{form}</Box> : <Creates onClick={onBegin}>New work</Creates>}
      {works?.length === 0 && <p className="quiet">{ended ? "No work has ended in the last weeks." : "Nobody is at work on anything."}</p>}
      <List title="Yours">{own.map((work) => <WorkRow key={work.id} work={work} me={me} />)}</List>
      <List title="You follow">{follows.map((work) => <WorkRow key={work.id} work={work} me={me} who />)}</List>
      <List title={own.length || follows.length ? "Others" : undefined}>{others.map((work) => <WorkRow key={work.id} work={work} me={me} who />)}</List>
      <button type="button" className="link" onClick={() => onEnded(!ended)}>{ended ? "Show what isn't completed" : "Show what is completed"}</button>
    </>
  );
}
