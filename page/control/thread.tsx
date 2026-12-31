import { defineElement, useView, type PropsOf } from "@uniac/view-system";
import { memo, useState, type ReactNode } from "react";
import { idle, reactions } from "./actions";
import { act } from "./deed";
import type { Spot } from "./deeds";
import { isTyped, lead, useIsTyped, useReplies } from "./drafts";
import { lineOf, type OnLine } from "./line";
import { allIn, isAbout, useActions, useRead, useSending, useThread, useWrite, type Agent, type Sending, type Shown, type Step, type Thread } from "./service";
import { bars, pin, steps as levels } from "./steps";
import { Adding, Giving } from "./works";
import { Writing } from "./writing";

export const ThreadElement = defineElement<{
  thread: Thread | undefined;
  /** What the thread is about, the newest first. */
  descriptions: Shown[];
  /** Somebody comes near a post whose words aren't there yet. */
  onNear: (post: string) => void;
  /** What the person said just now, until the thread has it. */
  sending: Sending[];
  /** There is no such place, or it can't be read. */
  failed: string | null;
  me: Agent | undefined;
  /** Shows what stands in and under a post, or folds it. */
  onShow: (post: string, shown: boolean) => void;
  /** The levels of replies share one narrow strip, on a phone. */
  flat: boolean;
  onFlat: (flat: boolean) => void;
  /** Of the heads that stay at the top only the first does. */
  oneBar: boolean;
  onOneBar: (oneBar: boolean) => void;
  /** Where one came from, where that isn't beside it. */
  back?: string;
  /** What there is in it, from its beginning to its end. */
  line: OnLine[];
  /** Goes to a place in it, wherever that stands folded. */
  onGo: (at: string) => void;
  /** Where that led last. */
  went: { to: string } | null;
  /** The end of a post came into sight. */
  onSee: (post: string) => void;
  act: typeof act;
  /** Does at a place what needs no words, such as "ack". */
  onRun: (at: string, action: string) => void;
  /** Why the last of that wasn't done, in the service's words. */
  refused: { at: string; words: string } | null;
  /** The words that one can put at a post as a reaction. */
  reactions: string[];
  /** The works there that the person can complete now. */
  closes: Set<string>;
  /** Whether a work is the person's to change, since they do or began it or one that it is in. */
  isTheirs: (work: string) => boolean;
  /** Begins to give the work to somebody, and where that is written. */
  onGive: () => void;
  giving: ReactNode;
  /** Begins to put a step into a work there, and where that is written. */
  onAdd: (spot: Spot) => void;
  adding: (Spot & { form: ReactNode }) | null;
  /** Begins to write at a post or a work. */
  onBegin: (at: string) => void;
  /** Chooses at a question, in place of what the person chose there before, or nothing any more. */
  onChoose: (question: string, options: string[]) => void;
  /** What was begun there and not sent, by its place. */
  begun: Map<string, ReactNode>;
  /** Writes in the thread or the work itself, unless it is closed and nothing is half written there. */
  form: ReactNode;
  /** What is told of it as a whole is open over it, for this part of it. */
  about: string | null;
  onAbout: (about: string | null) => void;
  /** It stands beside each thread instead, where there is room. */
  isPinned: boolean;
  onPin: (isPinned: boolean) => void;
  /** The earlier descriptions are shown too. */
  earlier: boolean;
  onEarlier: (earlier: boolean) => void;
}, "threads/Thread">("threads/Thread");
/** A work, with the steps in it at every depth, and what was said at each of them and at the work itself. */
export const WorkElement = defineElement<PropsOf<typeof ThreadElement>, "works/Work">("works/Work");

/** One in a tab behind isn't drawn again as something else on the page changes. */
export const ThreadScreen = memo(function ThreadScreen({ place, back, isFront }: { place: string; back?: string; isFront: boolean }) {
  const { thread, error, show, uncover, see, come } = useThread(place, isFront);
  const { head, work } = thread ?? {};
  const id = head?.id;
  const me = useRead<Agent>("me", isFront).data;
  /** Where the person was led to a reply last. That one is open also while nothing stands in it. */
  const [led, setLed] = useState<string | null>(null);
  const [about, setAbout] = useState<string | null>(null);
  const [gives, setGives] = useState(false);
  const [adds, setAdds] = useState<Spot | null>(null);
  const [earlier, setEarlier] = useState(false);
  const [went, setWent] = useState<{ to: string } | null>(null);
  const sending = useSending(id, thread);
  const replies = useReplies();
  const isHalfWritten = useIsTyped(id);
  const { write: run, error: unrun } = useWrite();
  const [ran, setRan] = useState("");
  const words = reactions(useActions());
  const [OfThread, OfWork] = [useView(ThreadElement), useView(WorkElement)];
  const View = work ? OfWork : OfThread;
  const begin = (at: string) => {
    lead(at);
    setLed(at);
    show(at, true);
  };
  const onRun = (at: string, action: string) => {
    setRan(at);
    run(["POST", "run", { at, action }]);
  };
  const onGo = (to: string) => {
    uncover(to);
    setWent({ to });
  };
  const descriptions = ((id && thread?.under.get(id)) || []).filter(isAbout).reverse();
  /** How many posts right in the thread are new to the person and didn't come into their sight. */
  const unseen = (id && thread?.under.get(id)?.filter((post) => thread.unread.has(post.id) && !thread.seen.has(post.id)).length) || 0;
  /** The person can close what is open, and what they wrote that still waits for somebody. */
  const canClose = ({ item, agent, waits = [] }: Shown) => (!!item && !item.ended_at) || (agent.agent === me?.agent && waits.some((one) => !one.ended_at));
  const steps = new Map([work, ...allIn(work ?? {})].flatMap((one) => (one ? [[one.id, one as Step] as const] : [])));
  const closes = new Set([...steps.values()].filter(({ state, agent }) => state === "free" && agent.agent === me?.agent).map((one) => one.id));
  const isTheirs = (at: string) => !!work && [at, ...thread!.upFrom(at), work.id].some((one) => steps.get(one)?.agent.agent === me?.agent) || work?.maker.agent === me?.agent;
  const idleAt = (at: string) => {
    const post = thread?.posts.get(at);
    const step = steps.get(at);
    // Whoever follows a work follows all in it.
    const isWithWork = !!step && at !== id && [...thread!.upFrom(at).slice(1), id!].some((one) => thread!.standsAt(one).member);
    const waits = step ? step.state === "waits" && step.agent.agent === me?.agent : !!post?.yours;
    return thread ? [...idle(thread.standsAt(at), at === id && !work ? undefined : { closes: post ? canClose(post) : isTheirs(at), waits }), ...(isWithWork ? ["join", "leave"] : [])] : [];
  };
  const begun = new Map([...replies].flatMap(([at, half]) => {
    const post = thread?.posts.get(at);
    const isLed = led === at;
    if (!(post || (steps.has(at) && at !== id)) || !(isLed || isTyped(half))) return [];
    const ends = post?.yours ? "ack" : (post ? canClose(post) : closes.has(at)) ? "close" : null;
    return [[at, (
      <Writing
        key={`${at} ${half.times}`} led={isLed} at={at} place={post ? "post" : "work"} ends={ends} thread={id} members={thread!.members} idle={idleAt(at)}
        onLeave={() => setLed((since) => (since === at ? null : since))}
      />
    )] as const];
  }));
  return (
    <View
      back={back} thread={thread} descriptions={descriptions} sending={sending} failed={error?.message ?? null} me={me} onShow={show} flat={levels.is()} onFlat={levels.set} oneBar={bars.is()} onOneBar={bars.set} onSee={see} onNear={come} act={act} onBegin={begin}
      line={thread ? lineOf(thread, me?.agent) : []} onGo={onGo} went={went}
      onRun={onRun} refused={unrun && { at: ran, words: unrun.message }} reactions={words}
      onChoose={(question, options) => onRun(question, options.length ? `choose ${options.join(", ")}` : "ack")}
      begun={begun} closes={closes} isTheirs={isTheirs} onGive={() => setGives(true)} giving={work && gives && <Giving work={work} onLeave={() => setGives(false)} />}
      onAdd={setAdds} adding={adds && steps.has(adds.in) ? { ...adds, form: <Adding key={Object.values(adds).join(" ")} spot={adds} whole={steps.get(adds.in)!} me={me} onLeave={() => setAdds(null)} /> } : null}
      form={thread && id && (!head!.closed_at || isHalfWritten) && <Writing key={id} at={id} place={work ? "work" : "thread"} ends={closes.has(id) ? "close" : null} thread={id} members={thread.members} unseen={unseen} idle={idleAt(id)} given={{ describe: { acts: [{ action: "describe", fields: { title: head!.title } }], text: descriptions[0]?.text ?? "" } }} />}
      about={about} onAbout={setAbout} isPinned={pin.use()} onPin={pin.set} earlier={earlier} onEarlier={setEarlier}
    />
  );
});
