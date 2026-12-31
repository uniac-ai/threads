import { Mark, Timeline, TimelineDay, TimelineEntry, TimelineNew, TimelineNote } from "@uniac/ui-neo";
import { useScrollIntoViewOnMount, type PropsOf } from "@uniac/view-system";
import { ChevronDown, ChevronLeft, ChevronRight, Flag, Info, ListTodo, MessageSquare, Pin, PinOff, Users } from "lucide-react";
import { Fragment, use, useCallback, useEffect, useRef, type CSSProperties, type MouseEvent, type ReactNode, type RefObject } from "react";
import { allIn, isAbout, isSaid, isWaiting, type Post, type Said, type Shown } from "../control/service";
import type { ThreadElement } from "../control/thread";
import { Asks, asksOf } from "./asks";
import { barsOf } from "./bars";
import { Digest } from "./digest";
import { AgentTile, Bar, Box, by, day, intoView, named, Opener, Press, Quiet, Roomy, Screen, short, Time, Title, Token, Top, useLeaving, useNarrow, useOnPhone, When } from "./parts";
import { keepsPlace } from "./place";
import { Agents, Lead, Prose, Reference, Shows, Words } from "./prose";
import { At, awaited, did, Ends, Holds, Open, React, Reactions } from "./signs";
import { stepsOf } from "./steps";
import { onSwipe } from "./swipe";
import { SHOWS } from "../../service/line.mjs";
import { WorkBox } from "./works";

export type Props = Omit<PropsOf<typeof ThreadElement>, "thread" | "failed" | "form" | "back"> & { thread: NonNullable<PropsOf<typeof ThreadElement>["thread"]> };

/** What stands in the line under the day `on`, or below that. */
type Under = Props & { on: string };

/** From this level on a reply stands beside the post it is under, not inside it. On a phone each level takes less of the width. */
const besideFrom = (isOnPhone: boolean) => (isOnPhone ? 8 : 4);
/** How deep a reply stands, since its head stays below those of all that it is under. */
const deep = (level: number) => ({ "--level": level }) as CSSProperties;

export function ThreadView({ back: from, thread, failed, form, ...rest }: PropsOf<typeof ThreadElement>) {
  const line = useRef<HTMLDivElement>(null);
  const { flat, onFlat, oneBar, onOneBar } = rest;
  const isThere = !!thread;
  useEffect(() => {
    if (!line.current) return;
    const steps = stepsOf(line.current, onFlat);
    const bars = barsOf(line.current, onOneBar);
    const leaves = [keepsPlace(line.current, steps.reads), onSwipe(line.current, [bars, steps]), steps.leave, bars.leave];
    return () => leaves.forEach((leave) => leave());
  }, [isThere]);
  if (!thread) return <Screen lead={<Back to={from} />} title="Thread">{failed && <p role="alert">{failed}</p>}</Screen>;
  const all = { thread, ...rest };
  return <Around back={from} form={form} whole={line} {...all}><div className="thread__line" style={{ "--swept": flat ? 1 : 0, "--bars": oneBar ? 0 : 1 } as CSSProperties} ref={line}><Timely {...all} /></div></Around>;
}

const Back = ({ to }: { to?: string }) => <a className="bar__back" href={`#/${to}`} aria-label="Back"><ChevronLeft /></a>;

/** What stands around a thread or a work: its name above it, below it the field to write in, and beside it what is told of it as a whole. */
export function Around({ back, form, whole, children, ...all }: Props & { back?: string; form: ReactNode; /** What scrolls. */ whole: RefObject<HTMLElement | null>; children: ReactNode }) {
  const { thread, about, onAbout, isPinned, onPin } = all;
  const { head } = thread;
  const isRoomy = use(Roomy);
  /** What is told of the thread as a whole stands beside it. */
  const stands = isRoomy && isPinned;
  const leaving = useLeaving(useCallback(() => onAbout(null), [onAbout]), ".about");
  const isInTab = use(Top) === "tab";
  return (
    <>
      <Bar lead={<Back to={back} />} code={head.id} title={head.title} onTitle={() => whole.current!.scrollTo({ top: 0 })}>
        <span className="about"><Press variant="secondary" expanded={!!about} onClick={() => onAbout(about ? null : ABOUT)}>About</Press></span>
      </Bar>
      <div className="thread" onClick={(event) => { if (toShown(event)) onAbout(null); }}>
        <div className="thread__main">
          <Digest whole={whole} {...all} />
          {children}
          {form && <div className="thread__write">{form}</div>}
        </div>
        {(stands || about) && (
          <aside key={`${stands}`} className={stands ? "thread__boxes" : "thread__boxes thread__boxes--over"} aria-label="About this" ref={stands ? undefined : leaving}>
            {isRoomy && <button type="button" className="sign pin" title={stands ? "Unpin" : "Pin it beside each thread"} aria-label="Pin it beside each thread" aria-pressed={stands} onClick={() => { onPin(!stands); onAbout(stands ? ABOUT : null); }}>{stands ? <PinOff /> : <Pin />}</button>}
            <Boxes {...all} />
          </aside>
        )}
        {isInTab && !stands && (
          <nav className="strip about" aria-label="About this">
            {partsOf(thread).map(([part, sign, count]) => <button key={part} type="button" className="sign" title={part} aria-label={part} aria-expanded={about === part} onClick={() => onAbout(about === part ? null : part)}>{sign}{count > 0 && <span>{count}</span>}</button>)}
          </nav>
        )}
      </div>
    </>
  );
}

/** Lets the person be a member there, and be notified of all that is written in it. */
function Follow({ thread: { head, work, standsAt }, act }: Props) {
  if (head.closed_at) return null;
  const runs = (action: string) => act(action, ["POST", "run", { at: head.id, action }]);
  const { member, subscribed } = standsAt(head.id);
  // Whoever follows a work hears of all that happens there.
  if (work) return act(member ? "unfollow" : "follow", ["POST", "run", { at: head.id, action: member ? "leave" : "join" }]);
  return <>{!member && runs("join")}{runs(subscribed.length ? "unsubscribe" : "subscribe")}</>;
}

const [ABOUT, UNFINISHED, MARKS, NAMED] = ["About", "Unanswered", "Your bookmarks", "Named in"];
/** Who follows a work is told of it as a thread's members are of that. */
const membersOf = (work: unknown) => (work ? "Followers" : "Members");
/** The parts of what is told of a thread, each with its sign and how much there is. */
const partsOf = (thread: Props["thread"]) => ([[ABOUT, <Info />, 0], [UNFINISHED, <ListTodo />, unfinishedIn(thread).length], [membersOf(thread.work), <Users />, thread.members.length], [NAMED, <MessageSquare />, thread.work?.named.length], [MARKS, <Flag />, thread.marks.length]] as [string, ReactNode, number][]).filter(([part, , count]) => part === ABOUT || count);

/** What is told of the thread as a whole. */
function Boxes({ ...all }: Props) {
  const { about, thread: { head, members, marks, work }, descriptions: [description, ...before], me, act, earlier, onEarlier } = all;
  return (
    <>
      {marks.length > 0 && (
        <Box title={MARKS} isAt={about === MARKS}>
          {marks.map(({ name, post }) => <p key={name} className="line"><Flag /><a className="grows one-line" href={`#/${post}`}>{name}</a><Quiet>{post}</Quiet>{act(`take the bookmark ${name} away`, ["POST", "run", { at: head.id, action: `mark --off ${name}` }], true)}</p>)}
        </Box>
      )}
      <Box title={ABOUT} action={before.length > 0 && <button type="button" className="link small" aria-expanded={earlier} onClick={() => onEarlier(!earlier)}>Earlier ones</button>}>
        {description && (isSaid(description) ? <Told post={description} me={me} small /> : <Coming post={description} {...all} />)}
        <Quiet>Begun by {short(head.opener, me)} on {day(head.opened_at)}{head.closed_at && `, closed on ${day(head.closed_at)}`}</Quiet>
        {head.references.length > 0 && <div className="row__marks">{head.references.map((reference) => <Reference key={reference} text={reference} />)}</div>}
        <div className="follow"><Follow {...all} /></div>
        {earlier && before.map((post) => <Fragment key={post.id}><Quiet>By {short(post.agent, me)} <When at={post.at} /></Quiet>{isSaid(post) ? <Prose text={post.text} small quiet /> : <Coming post={post} {...all} />}</Fragment>)}
      </Box>
      {unfinishedIn(all.thread).length > 0 && <Box title={UNFINISHED} isAt={about === UNFINISHED}><Unfinished {...all} /></Box>}
      <Box title={membersOf(work)} isAt={about === membersOf(work)}>
        {[...members.map((agent) => ({ agent, step: null })), ...allIn(work ?? {}).flatMap(({ id, followers = [] }) => followers.map((agent) => ({ agent, step: id })))].map(({ agent, step }) => (
          <p key={`${agent.agent} ${step}`} className="line" title={agent.title}><AgentTile who={agent} me={me} small /><span className="grows one-line">{named(agent)}</span>{step ? <Quiet>only <a className="number" href={`#/${step}`}>{step}</a></Quiet> : agent.listens && agent.agent !== me?.agent && <Quiet>listens</Quiet>}</p>
        ))}
      </Box>
      {work && work.named.length > 0 && <Box title={NAMED} isAt={about === NAMED}>{work.named.map(({ id, called, thread }) => <a key={id} className="line" href={`#/${id}`} title={`${thread.id} ${thread.title}`}><span className="number">{id}</span><span className="grows one-line"><Words text={called} /></span><Quiet>{thread.id}</Quiet></a>)}</Box>}
    </>
  );
}

const isOpen = ({ item }: Shown) => !!item && !item.ended_at;
/** What isn't finished below a place, at every depth. */
const unfinishedBelow = (thread: Props["thread"], id: string): Shown[] => (thread.under.get(id) ?? []).flatMap((post) => [...(isWaiting(post) ? [post] : []), ...unfinishedBelow(thread, post.id)]);
const unfinishedIn = (thread: Props["thread"]) => [thread.head.id, ...allIn(thread.work ?? {}).map(({ id }) => id)].flatMap((id) => unfinishedBelow(thread, id));

/** What isn't finished there: what is open, each with what is waited for below it, and what else waits for somebody. */
function Unfinished({ thread, me }: Props) {
  const all = unfinishedIn(thread);
  const within = new Set(all.filter(isOpen).flatMap(({ id }) => unfinishedBelow(thread, id)));
  return (
    <ul className="unfinished">
      {all.map((post) => {
        const { id, opens, yours } = post;
        return (
          <li key={id} className={within.has(post) ? "unfinished__within" : undefined}>
            <a className="line" href={`#/${id}`}>
              <span className="number">{id}</span>
              <span className={isOpen(post) ? "grows one-line unfinished__open" : "grows one-line"}><Words text={opens} /></span>
              {yours ? <Mark tone="call">Waits for you</Mark> : <Quiet>{awaited(post).map((who) => short(who, me)).join(", ")}</Quiet>}
            </a>
          </li>
        );
      })}
    </ul>
  );
}

/** What was said right in the thread, and what the person is just saying there. */
function Timely({ ...all }: Props) {
  const isOnPhone = useOnPhone();
  const { thread: { head, news, under }, descriptions: [about], sending, me } = all;
  const [first, ...later] = under.get(head.id) ?? [];
  const timeline = first && first !== about ? [first, ...later] : later;
  const saying = sending.filter(({ under }) => under === head.id);
  const today = day(Date.now());
  const firstNew = timeline.find(({ id }) => news.has(id));
  return (
    <Timeline>
      <About {...all} />
      {timeline.map((one, i) => (
        <Fragment key={one.id}>
          {day(one.at) !== (i > 0 && day(timeline[i - 1]!.at)) && <TimelineDay>{day(one.at)}</TimelineDay>}
          {one === firstNew && <TimelineNew>New</TimelineNew>}
          <Happened post={one} isFirst={one === first} {...all} />
        </Fragment>
      ))}
      {saying.length > 0 && today !== (timeline.length > 0 && day(timeline.at(-1)!.at)) && <TimelineDay>{today}</TimelineDay>}
      {saying.map((one) => <TimelineEntry key={one.key} ref={intoView} tile={me && !isOnPhone && <AgentTile who={me} me={me} />}><div className="said"><div className="said__own"><Sending one={one} tile={me && isOnPhone && <AgentTile who={me} me={me} small />} /><div className="said__foot" /></div></div></TimelineEntry>)}
    </Timeline>
  );
}

/** What a thread is about as it holds now, whoever renewed it and when, and what isn't answered there. */
function About({ ...rest }: Props) {
  const isOnPhone = useOnPhone();
  const all = { on: day(Date.now()), ...rest };
  const { thread: { head, begin, under }, descriptions: [post], me } = all;
  const ref = useScrollIntoViewOnMount<HTMLLIElement>([post?.id, under.get(head.id)?.[0]?.id].includes(begin));
  return post && (
    <TimelineEntry ref={ref} tile={!isOnPhone && <AgentTile who={post.agent} me={me} />} call={post.yours}>
      <Title code={head.id}>{head.title}</Title>
      <Entry post={post} {...all} />
      {unfinishedIn(all.thread).length > 0 && <section className="unanswered" aria-label={UNFINISHED}><b>{UNFINISHED}</b><Unfinished {...all} /></section>}
    </TimelineEntry>
  );
}

function Happened({ post, isFirst, ...rest }: Props & { post: Shown; isFirst: boolean }) {
  const isOnPhone = useOnPhone();
  const { id, at, agent } = post;
  const on = day(at);
  const all = { on, ...rest };
  const { thread, descriptions: [about], me, onShow } = all;
  // What it is about now stands above all that happened, so of that there is only a note here, which leads there.
  const isAbove = id === about?.id;
  const ref = useScrollIntoViewOnMount<HTMLLIElement>(id === thread.begin && !isAbove && !isFirst);
  if (!isAbout(post)) return <TimelineEntry ref={ref} tile={!isOnPhone && <AgentTile who={agent} me={me} />} call={post.yours}><Entry post={post} {...all} /></TimelineEntry>;
  const who = <b>{agent.agent === me?.agent ? "You" : agent.agent}</b>;
  const did = isFirst ? "began the thread" : "renewed what the thread is about";
  return (
    <TimelineNote ref={ref} note={<>{who} {isAbove ? <a href={`#/${id}`}>{did}</a> : did}, <Quiet><Time at={at} on={on} /></Quiet><Flags post={id} {...all} /><End post={id} {...all} /></>} open={!isAbove && thread.open.has(id)} onOpen={isAbove ? undefined : (open) => onShow(id, open)}>
      {!isAbove && <>{isSaid(post) ? <><Told post={post} me={me} /><Foot post={post} {...all} /></> : <Coming post={post} {...all} />}<Below post={post} {...all} /></>}
    </TimelineNote>
  );
}

export function Sending({ one: { does, text }, tile }: { one: Props["sending"][number]; tile?: ReactNode }) {
  return (
    <>
      <p className="said__head">{tile}<b>You</b>{does.map((name) => `/${name}`).join(" ")}<Quiet>on its way</Quiet></p>
      <Prose text={text} />
    </>
  );
}

/** Marks a post that the person gave a name. */
export const Flags = ({ post, thread: { marks } }: Pick<Props, "thread"> & { post: string }) => marks.filter((one) => one.post === post).map(({ name }) => <span key={name} className="flag" title={name}><Flag aria-label={`Your bookmark ${name}`} /></span>);

/** The end of what a post says. Once that comes into sight the post is read. One that was in sight as it became unread again is read once the reader comes back to it. */
export function End({ post, thread, onSee }: Pick<Props, "thread" | "onSee"> & { post: string }) {
  const isUnread = thread.unread.has(post);
  const isFirst = useRef(isUnread);
  const watch = useCallback((end: HTMLElement | null) => {
    if (!end) return;
    let counts = isFirst.current;
    isFirst.current = false;
    const sight = new IntersectionObserver(([{ isIntersecting } = { isIntersecting: false }]) => {
      if (isIntersecting && counts) onSee(post);
      counts ||= !isIntersecting;
    });
    sight.observe(end);
    return () => sight.disconnect();
  }, [isUnread]);
  return isUnread && <span ref={watch} />;
}

/** Whether the person can answer a post by choosing. */
export const isOffered = (post: Shown, { head }: Props["thread"], me: Props["me"]) => !head.closed_at && !!asksOf(post, me);

/** A post's words, with what it does in front of them and each agent that it names as far as it is there. */
export function Told({ post: { under, text: written, waits, role, chose, completed, works }, small, me }: Pick<Props, "me"> & { post: Post; small?: boolean }) {
  // What a thread is about is said where it stands.
  const front = role !== "description" && did({ under, role, chose, completed });
  // A work stands apart from the words, also where these go on right above it.
  const text = works ? written.replace(SHOWS, (_, name) => `\n/show ${name.toUpperCase()}\n`) : written;
  return (text || front) && (
    <Lead value={front}>
      <Agents value={(name) => <At wait={waits?.find(({ who }) => [who.agent, who.name].includes(name.slice(1)))} me={me}>{name}</At>}>
        <Shows value={(name) => { const work = works?.find(({ id }) => id === name); return work && <WorkBox work={work} me={me} />; }}><Prose text={text} small={small} led={!!front} /></Shows>
      </Agents>
    </Lead>
  );
}

/** How many letters of a post stand in one line. */
const inLine = (isOnPhone: boolean) => (isOnPhone ? 44 : 92);

/** Where the words of a post are to come, as high as they will be. They are asked for while there is still a screen in between. */
export function Coming({ post: { id, opens, size }, onNear }: Pick<Props, "onNear"> & { post: Shown }) {
  const lines = Math.ceil(size / inLine(useOnPhone()));
  const comes = useCallback((there: HTMLElement | null) => {
    if (!there) return;
    const sight = new IntersectionObserver(([one]) => { if (one!.isIntersecting) onNear(id); }, { root: there.closest(".thread__line, .whole"), rootMargin: "100% 0px" });
    sight.observe(there);
    return () => sight.disconnect();
  }, [id]);
  return <p ref={comes} className="coming" style={{ "--lines": lines } as CSSProperties}><span className="one-line"><Words text={opens} /></span></p>;
}

/** What a post says, and what it asks with options to choose from, with the press that ends the person's own part below that. */
function Text({ post, small, thread, me, begun, refused, onChoose, onRun, onSee }: Under & { post: Said; small?: boolean }) {
  const { id, questions } = post;
  return (
    <div className="said__text">
      <Told post={post} small={small} me={me} />
      <Holds post={post} />
      {questions && <Asks post={post} me={me} isOver={!!thread.head.closed_at} refused={refused} onChoose={onChoose} />}
      {isOffered(post, thread, me) && <div className="acts"><Ends post={post} writes={begun.has(id)} onRun={onRun} /></div>}
      <End post={id} thread={thread} onSee={onSee} />
    </div>
  );
}

/** Where a post or a step is shown already, what leads to it goes there, and nothing is loaded anew. It says whether it did. */
const toShown = (event: MouseEvent<HTMLElement>) => {
  const link = (event.target as Element).closest("a:is([href^='#/P'], [href^='#/S'])");
  const post = link && !event.metaKey && !event.ctrlKey && !event.shiftKey && document.getElementById(link.getAttribute("href")!.slice(2));
  if (!post) return false;
  event.preventDefault();
  post.closest("li")!.scrollIntoView();
  return true;
};

/** Goes to where a post begins, from its head that stays at the top. */
const toBegin = ({ target, currentTarget }: MouseEvent<HTMLElement>) => {
  if (!(target as Element).closest("a, summary, .menu, .said__end button")) currentTarget.closest("li")!.scrollIntoView();
};

/** Folds what stands below a post, or shows it. It says how much that is, and whether something there waits for the person. Whoever folds it from further down is back at the post. */
function Fold({ post: { id, replies }, thread: { open, calls }, onShow }: Pick<Under, "thread" | "onShow"> & { post: Shown }) {
  if (!replies) return null;
  const isOpen = open.has(id);
  const onClick = ({ currentTarget }: MouseEvent<HTMLElement>) => {
    const post = currentTarget.closest("li")!;
    if (isOpen && post.getBoundingClientRect().top < currentTarget.closest(".said__head")!.getBoundingClientRect().top - 8) post.scrollIntoView();
    onShow(id, !isOpen);
  };
  return (
    <button type="button" className="link fold" aria-expanded={isOpen} aria-label={`${replies.count} below${calls.has(id) ? ", and something there waits for you" : ""}`} onClick={onClick}>
      {replies.count}{isOpen ? <ChevronDown /> : <ChevronRight />}
    </button>
  );
}

/** Who says something, what that does and when, and its number. It stays in sight while one reads what is below it, and leads back to where that begins. Where it has little room, only the name stays. */
function Head({ post, tile, isNew, me, on, thread, children }: Pick<Under, "me" | "on" | "thread"> & { post: Shown; tile?: ReactNode; isNew?: boolean; children?: ReactNode }) {
  const { id, agent, item, at } = post;
  const isNarrow = useNarrow();
  const token = post.by_token && <Token>Written with this agent's token</Token>;
  const when = <><Quiet><Time at={at} on={on} /></Quiet><Open post={post} me={me} />{item?.ended_at && <Quiet>closed{item.ended_by && ` by ${short(item.ended_by, me)}`}</Quiet>}</>;
  return (
    <>
      <div className="said__head" onClick={toBegin}>
        {tile}
        <button type="button" className="said__who one-line" title={agent.title}>
          <b>{by(agent, me)}</b>{!isNarrow && token}
        </button>
        {isNarrow ? token : when}
        {isNew && <Mark tone="new">New</Mark>}
        <span className="said__end">{children}<Flags post={id} thread={thread} /><a className="number quiet" href={`#/${id}`}>{thread.calls.has(id) && <span className="below-calls" />}{id}</a></span>
      </div>
      {isNarrow && <p className="said__when">{when}</p>}
    </>
  );
}

/** How many replies stand under a post, and while they aren't shown, whose the last is. */
export function Replied({ count, last, open, me }: NonNullable<Shown["replies"]> & Pick<Props, "me"> & { open: boolean }) {
  return <>{count === 1 ? "1 reply" : `${count} replies`}{!open && <>, last by {short(last.agent, me)}<span className="wide"> <When at={last.at} /></span></>}</>;
}

function Entry({ post, ...all }: Under & { post: Shown }) {
  const isOnPhone = useOnPhone();
  return (
    <div className="said" id={post.id}>
      <div className="said__own">
        <Head post={post} tile={isOnPhone && <AgentTile who={post.agent} me={all.me} small />} {...all}><Fold post={post} {...all} /></Head>
        {isSaid(post) ? <><Text post={post} {...all} /><Foot post={post} {...all} /></> : <Coming post={post} {...all} />}
      </div>
      <Below post={post} {...all} />
    </div>
  );
}

/** What one can do at a post in the line, how much stands under it, and what the person is writing there. */
function Foot({ post, ...all }: Under & { post: Said }) {
  const { id, yours, replies } = post;
  const { thread, me, reactions, refused, onShow, onBegin, onRun, begun } = all;
  const open = thread.open.has(id);
  const offered = isOffered(post, thread, me);
  const calls = yours && !offered;
  return (
    <>
      <div className={calls ? "said__foot said__foot--call" : "said__foot"}>
        {!thread.head.closed_at && (calls ? <Opener onClick={() => onBegin(id)}>Reply</Opener> : <button type="button" className="link" onClick={() => onBegin(id)}>{offered ? "Answer in your own words" : "Reply"}</button>)}
        {calls && <Ends post={post} writes={begun.has(id)} onRun={onRun} />}
        {!thread.head.closed_at && <React post={post} words={reactions} onRun={onRun} />}
        <Reactions post={post} me={me} onRun={onRun} />
        {replies && <button type="button" className="link" aria-expanded={open} onClick={() => onShow(id, !open)}><Replied {...replies} open={open} me={me} /></button>}
      </div>
      {refused?.at === id && <p role="alert">Not done: {refused.words}</p>}
      {begun.get(id)}
    </>
  );
}

/** Whether one sees what stands under a post, once there is something. */
const isShown = ({ id, replies }: Shown, { open }: Props["thread"]) => open.has(id) || !replies;

/** What stands under a post, once that is opened. */
const Below = ({ post, level = 2, ...all }: Under & { post: Shown; level?: number }) => isShown(post, all.thread) && <Replies under={post.id} level={level} {...all} />;

/** All that stands under a post, at every depth, and what the person is just saying there. */
function Replies({ under, level, ...all }: Under & { under: string; level: number }) {
  const { thread, sending, me } = all;
  const beside = level >= besideFrom(useOnPhone());
  const rows = (at: string): ReactNode[] => [
    ...(thread.under.get(at) ?? []).flatMap((post) => [<Reply key={post.id} post={post} level={level} {...all} />, ...(beside && isShown(post, thread) ? rows(post.id) : [])]),
    ...sending.filter((one) => one.under === at).map((one) => <li key={one.key} ref={intoView} className="said reply" style={deep(level)}><div className="said__own"><Sending one={one} tile={me && <AgentTile who={me} me={me} small />} /></div></li>),
  ];
  const shown = rows(under);
  return shown.length > 0 && <ol className="replies">{shown}</ol>;
}

function Reply({ post, level, ...all }: Under & { post: Shown; level: number }) {
  const isOnPhone = useOnPhone();
  const { thread, me, reactions, refused, onShow, onBegin, onRun, begun } = all;
  const { id, yours, agent, replies } = post;
  const ref = useScrollIntoViewOnMount<HTMLLIElement>(id === thread.begin);
  return (
    <li ref={ref} id={id} className={yours ? "said reply reply--call" : "said reply"} style={deep(level)}>
      <div className="said__own">
        <Head post={post} tile={<AgentTile who={agent} me={me} small />} isNew={thread.news.has(id)} {...all}>
          <Fold post={post} {...all} />
          {isSaid(post) && !thread.head.closed_at && <><React post={post} words={reactions} onRun={onRun} /><button type="button" className="link" onClick={() => onBegin(id)}>Reply</button></>}
        </Head>
        {isSaid(post) ? (
          <>
            <Text post={post} small {...all} />
            {yours && !isOffered(post, thread, me) && <div className="acts"><Ends post={post} writes={begun.has(id)} onRun={onRun} /></div>}
            <Reactions post={post} me={me} onRun={onRun} />
            {refused?.at === id && <p role="alert">Not done: {refused.words}</p>}
            {begun.get(id)}
          </>
        ) : <Coming post={post} {...all} />}
        {replies && !thread.open.has(id) && <button type="button" className="link replied" onClick={() => onShow(id, true)}><Replied {...replies} open={false} me={me} /></button>}
      </div>
      {level < besideFrom(isOnPhone) && <Below post={post} level={level + 1} {...all} />}
    </li>
  );
}
