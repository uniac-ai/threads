import { Mark } from "@uniac/ui-neo";
import { useScrollIntoViewOnMount, type PropsOf } from "@uniac/view-system";
import { ChevronDown, ChevronRight, Hourglass, Plus } from "lucide-react";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { allIn, isOn, isSaid, type Said, type Shown, type Step } from "../control/service";
import type { WorkElement } from "../control/thread";
import { Asks } from "./asks";
import { AgentTile, by, intoView, named, Opener, Press, Quiet, Screen, short, Time, Title, Token, useOnPhone } from "./parts";
import { keepsPlace } from "./place";
import { Ends, Holds, Open, React, Reactions } from "./signs";
import { Around, Coming, End, Flags, isOffered, Replied, Sending, Told, type Props } from "./thread";
import { Blocked, blocks, Far, howIs, isYours, Now, Sign, Stands } from "./works";

const [STEPS, POSTS] = ["Steps", "Posts"];

/** All posts below a place, at every depth. */
const below = (thread: Props["thread"], at: string): Shown[] => (thread.under.get(at) ?? []).flatMap((post) => [post, ...below(thread, post.id)]);
/** All posts at a step and at those in it. */
const said = (thread: Props["thread"], step: Step) => [step, ...allIn(step)].flatMap(({ id }) => below(thread, id));
/** The last step in a work that wasn't called off. One more goes behind it. */
const lastIn = ({ steps = [] }: { steps?: Step[] }) => steps.findLast(({ state }) => state !== "off")?.id;

/**
 * A work from its top: what it is for, and below that its steps or what was
 * said at the work itself, each in a tab. All signs and tiles stand along one
 * edge and all words along another, and nothing stays at the top while one
 * scrolls.
 */
export function WorkView({ back, thread, failed, form, ...rest }: PropsOf<typeof WorkElement>) {
  const page = useRef<HTMLDivElement>(null);
  /** Which of the two the person chose, since they were led somewhere last. */
  const [chosen, setChosen] = useState<{ since: unknown; part: string } | null>(null);
  const isThere = !!thread;
  useEffect(() => (page.current ? keepsPlace(page.current) : undefined), [isThere]);
  if (!thread) return <Screen title="Work">{failed && <p role="alert">{failed}</p>}</Screen>;
  const all = { thread, ...rest };
  const { begin, unread } = thread;
  const since = rest.went ?? begin;
  const led = rest.went?.to ?? begin;
  const { id } = thread.head;
  const work = thread.work!;
  const { steps } = work;
  const posts = below(thread, id);
  // One is led to what is asked for, and else the steps come first, where there are some. What waits or is new behind the other name is said there.
  const shown = chosen && chosen.since === since ? chosen.part : !steps.length || posts.some((post) => post.id === led) ? POSTS : STEPS;
  const parts = [
    { part: STEPS, count: steps.length, calls: steps.some((step) => thread.calls.has(step.id) || isYours(step, rest.me)), news: steps.flatMap((step) => said(thread, step)) },
    { part: POSTS, count: posts.length, calls: posts.some(({ yours }) => yours), news: posts },
  ];
  return (
    <Around back={back} form={shown === POSTS && form} whole={page} {...all}>
      <div className="whole" ref={page}>
        <div className="whole__all">
          <Goal {...all} />
          <section className="box box--rows" aria-label={shown}>
            <div className="parts" role="tablist">
              {parts.map(({ part, count, calls, news }) => (
                <button key={part} type="button" role="tab" className="part" aria-selected={part === shown} onClick={() => setChosen({ since, part })}>
                  {part}<span className="part__count">{count}</span>{part !== shown && (calls ? <Mark tone="call">Waits for you</Mark> : news.some((post) => unread.has(post.id)) && <Mark tone="dot">New</Mark>)}
                </button>
              ))}
            </div>
            {shown === STEPS && <Steps of={work} {...all} />}
            {shown === STEPS && !work.ended_at && rest.adding?.in !== id && <div className="adds"><button type="button" className="link" onClick={() => rest.onAdd({ in: id, after: lastIn(work) })}><Plus />Add a step</button></div>}
            {shown === POSTS && (posts.length || rest.sending.some(({ under }) => under === id) ? <Posts at={id} {...all} /> : <p className="parts__none quiet">Nothing was said at the work itself yet.</p>)}
          </section>
        </div>
      </div>
    </Around>
  );
}

/** Something beside its sign or its writer's tile. */
const Beside = ({ sign, children }: { sign: ReactNode; children: ReactNode }) => <div className="beside"><span className="beside__sign">{sign}</span><div className="beside__words">{children}</div></div>;

/** What it is for, who does it and how far it is, with what one can do about all of it. */
function Goal({ thread: { work }, me, refused, closes, onRun, onGive, giving }: Props) {
  const { id, title, description, agent, maker, state, why, in: whole, blockedBy = [], blockedWith, ended_at: ended } = work!;
  const isMine = agent.agent === me?.agent;
  const waits = state === "waits" && isMine;
  return (
    <section id={id} className={waits ? "box goal goal--call" : "box goal"} aria-label="What it is for">
      {whole && <Quiet>In <a className="number" href={`#/${whole.id}`}>{whole.id}</a> {whole.title}</Quiet>}
      <Title code={id}>{title}</Title>
      <Beside sign={<AgentTile who={agent} me={me} small />}>
        <p className="goal__whose"><b className="grows one-line">{isMine ? "You" : named(agent)}</b><Far work={work!} /><Stands work={work!} me={me} /></p>
        {!ended && <Blocked by={blockedBy.filter((one) => !one.ended)} />}
        {blockedWith && <p className="step__on"><Hourglass aria-hidden="true" /><span>Blocked with <a className="number" href={`#/${blockedWith}`}>{blockedWith}</a></span></p>}
        {(why ?? description) && <p>{why ?? description}</p>}
        {maker.agent !== agent.agent && <Quiet>Begun by {short(maker, me)}</Quiet>}
        {!ended && !giving && (
          <div className="can">
            {waits && <Press onClick={() => onRun(id, "ack")}>Take it</Press>}
            {closes.has(id) && <Press onClick={() => onRun(id, "close")}>Complete it</Press>}
            <button type="button" className="link" onClick={onGive}>Give it to…</button>
          </div>
        )}
        {giving}
        {refused?.at === id && <p role="alert">Not done: {refused.words}</p>}
      </Beside>
    </section>
  );
}

/** The steps in a work, each in a row. Where one comes behind the other, another one can go between them. */
function Steps({ of, ...all }: Props & { of: Pick<Step, "id" | "agent" | "ended_at" | "steps"> }) {
  const { id, steps = [], agent, ended_at: ended } = of;
  const { adding, onAdd, isTheirs } = all;
  const form = (before?: string) => adding?.in === id && adding.before === before && <li className="at-step"><Beside sign={<Plus />}>{adding.form}</Beside></li>;
  return (
    <ol className="rows">
      {steps.map((step, i) => {
        const after = steps[i - 1]?.id;
        const isBetween = !ended && !step.ended_at && isTheirs(id) && step.blockedBy?.some((one) => one.id === after);
        return (
          <Fragment key={step.id}>
            {form(step.id)}
            <AtStep step={step} isApart={step.agent.agent !== agent.agent} near={steps} onBefore={isBetween ? () => onAdd({ in: id, after, before: step.id }) : undefined} {...all} />
          </Fragment>
        );
      })}
      {form()}
    </ol>
  );
}

/** A step in one row, and what blocks it. Below it, once one looks into it, are the steps to it, what was said there and what one can do. */
function AtStep({ step, isApart, near, onBefore, ...all }: Props & { step: Step; /** Another agent does it than the work that it is in. */ isApart: boolean; /** The steps beside it. */ near: Step[]; onBefore?: () => void }) {
  const { thread, me, closes, refused, begun, onShow, onBegin, onRun, onAdd } = all;
  const { id, title, agent, state, count, done, blockedBy = [], ended_at: ended, ended_by: who, said: end } = step;
  const ref = useScrollIntoViewOnMount<HTMLLIElement>(id === thread.begin);
  const how = howIs(step);
  const open = thread.open.has(id);
  const posts = said(thread, step);
  const news = posts.filter((post) => thread.unread.has(post.id)).length;
  // What stands in the same list is named in the row, and what blocks it from elsewhere below that.
  const isNear = ({ id }: { id: string }) => near.some((one) => one.id === id);
  const after = blocks(step).filter(isNear);
  const elsewhere = blockedBy.filter((one) => !isNear(one) && (open || !one.ended));
  const calls = thread.calls.has(id) || isYours(step, me);
  const isWithWork = [...thread.upFrom(id).slice(1), thread.head.id].some((one) => thread.standsAt(one).member);
  const follow = !ended && !isWithWork && (thread.standsAt(id).member ? "leave" : "join");
  return (
    <li ref={ref} id={id} className={`at-step at-step--${how}`}>
      {onBefore && <button type="button" className="at-step__before" aria-label={`Add a step before ${id}`} title="Add a step here" onClick={onBefore}><Plus /></button>}
      <Beside sign={<Sign how={how} />}>
        <div className="at-step__row">
          <button type="button" className="at-step__title" aria-expanded={open} onClick={() => onShow(id, !open)}>{title}</button>
          {isApart && !ended && <span className="at-step__who"><AgentTile who={agent} me={me} small /><Quiet>{named(agent)}</Quiet></span>}
          {!!count && !ended && <Quiet>{done} of {count}</Quiet>}
          {!ended && after.length > 0 && <span className="at-step__after quiet small" title={`Blocked by ${after.map((one) => one.id).join(", ")}`}><Hourglass aria-label="Blocked by" />{after.map((one) => <span key={one.id} className="number">{one.id}</span>)}</span>}
          {ended && <Quiet>{how === "off" && "called off by "}{short(who!, me)}, <Time at={ended} /></Quiet>}
          <span className="at-step__mark">{calls && !ended ? <Mark tone="call">Waits for you</Mark> : news > 0 && <Mark tone="dot">{news} new</Mark>}</span>
          <span className="at-step__more quiet">{posts.length > 0 && posts.length}{open ? <ChevronDown /> : <ChevronRight />}</span>
          <a className="number quiet" href={`#/${id}`}>{id}</a>
        </div>
        <Blocked by={elsewhere} />
        {isOn(step) && !calls && step.turn?.some((one) => one.in ?? one.stands) && <p className="step__on"><Hourglass aria-hidden="true" /><span><Now work={step} me={me} /></span></p>}
        {open && step.why && <Quiet>{step.why}</Quiet>}
        {open && step.description && <p>{step.description}</p>}
        {open && end && !thread.posts.has(end) && <Quiet>Closed with <a className="number" href={`#/${end}`}>{end}</a></Quiet>}
      </Beside>
      {open && (
        <div className="at-step__said">
          {(step.steps || all.adding?.in === id) && <div className="at-step__in"><Steps of={step} {...all} /></div>}
          <Posts at={id} {...all} />
          {!thread.head.closed_at && how !== "off" && (
            <Beside sign={null}>
              {!begun.has(id) && (
                <div className="can">
                  {state === "waits" && agent.agent === me?.agent && <Press onClick={() => onRun(id, "ack")}>Take it</Press>}
                  {closes.has(id) && <Press onClick={() => onRun(id, "close")}>Close this step</Press>}
                  <button type="button" className="link" onClick={() => onBegin(id)}>Write here</button>
                  {!ended && <button type="button" className="link" onClick={() => onAdd({ in: id, after: lastIn(step) })}>Add a step to it</button>}
                  {onBefore && <button type="button" className="link at-step__touch" onClick={onBefore}>Add a step before it</button>}
                  {follow && <button type="button" className="link" onClick={() => onRun(id, follow)}>{follow === "leave" ? "Unfollow" : "Follow this step"}</button>}
                </div>
              )}
              {refused?.at === id && <p role="alert">Not done: {refused.words}</p>}
              {begun.get(id)}
            </Beside>
          )}
        </div>
      )}
    </li>
  );
}

/** What was said right at a place, in time, and what the person is just saying there. */
function Posts({ at, level = 1, ...all }: Props & { at: string; level?: number }) {
  const { thread, sending, me } = all;
  const posts = thread.under.get(at) ?? [];
  const saying = sending.filter(({ under }) => under === at);
  return posts.length + saying.length > 0 && (
    <ol className={level > 1 ? "posts posts--below" : "posts"}>
      {posts.map((post) => <AtPost key={post.id} post={post} level={level} {...all} />)}
      {saying.map((one) => <li key={one.key} ref={intoView}><Beside sign={me && <AgentTile who={me} me={me} small />}><Sending one={one} /></Beside></li>)}
    </ol>
  );
}

/** How far in replies go. Below that they stand one after the other. */
const deepest = (isOnPhone: boolean) => (isOnPhone ? 2 : 4);

/** A post: who says it and when, its words, and what one can do there. What stands below it is folded behind how much that is. */
function AtPost({ post, level, ...all }: Props & { post: Shown; level: number }) {
  const { thread, me } = all;
  const { id, agent, at, by_token: token, yours, replies } = post;
  const ref = useScrollIntoViewOnMount<HTMLLIElement>(id === thread.begin);
  const isDeep = level >= deepest(useOnPhone());
  const open = thread.open.has(id);
  const answers = !!replies && open && <Posts at={id} level={level + 1} {...all} />;
  return (
    <>
      <li ref={ref} id={id} className={yours ? "at-post at-post--call" : "at-post"}>
        <Beside sign={<AgentTile who={agent} me={me} small />}>
          <p className="at-post__head">
            <b className="one-line" title={agent.title}>{by(agent, me)}</b>
            {token && <Token>Written with this agent's token</Token>}
            <Quiet><Time at={at} /></Quiet>
            <Open post={post} me={me} />
            {thread.news.has(id) && <Mark tone="new">New</Mark>}
            <span className="at-post__end"><Flags post={id} thread={thread} /><a className="number quiet" href={`#/${id}`}>{id}</a></span>
          </p>
          {isSaid(post) ? <Text post={post} small={level > 1} {...all} /> : <Coming post={post} {...all} />}
          {!isDeep && answers}
        </Beside>
      </li>
      {isDeep && answers && <li>{answers}</li>}
    </>
  );
}

/** What a post says, and what one can do there. */
function Text({ post, small, thread, me, reactions, refused, begun, onShow, onBegin, onRun, onChoose, onSee }: Props & { post: Said; small: boolean }) {
  const { id, questions, yours, replies } = post;
  const isOver = !!thread.head.closed_at;
  const open = thread.open.has(id);
  const offered = isOffered(post, thread, me);
  return (
    <>
      <Told post={post} small={small} me={me} />
      <Holds post={post} />
      {questions && <Asks post={post} me={me} isOver={isOver} refused={refused} onChoose={onChoose} />}
      <End post={id} thread={thread} onSee={onSee} />
      <div className="can">
        {yours && !offered && !isOver && <Opener onClick={() => onBegin(id)}>Reply</Opener>}
        <Ends post={post} writes={begun.has(id)} onRun={onRun} />
        {!isOver && !(yours && !offered) && <button type="button" className="link" onClick={() => onBegin(id)}>{offered ? "Answer in your own words" : "Reply"}</button>}
        {!isOver && <React post={post} words={reactions} onRun={onRun} />}
        <Reactions post={post} me={me} onRun={onRun} />
        {replies && <button type="button" className="link at-post__replies" aria-expanded={open} onClick={() => onShow(id, !open)}>{open ? <ChevronDown /> : <ChevronRight />}<span><Replied {...replies} open={open} me={me} /></span></button>}
      </div>
      {refused?.at === id && <p role="alert">Not done: {refused.words}</p>}
      {begun.get(id)}
    </>
  );
}
