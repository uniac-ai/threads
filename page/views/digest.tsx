import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type RefObject } from "react";
import { allIn, type Shown, type Step } from "../control/service";
import { along, type Point } from "./along";
import { day, Quiet, short, Time, useLeaving } from "./parts";
import { Words } from "./prose";
import { awaited } from "./signs";
import type { Props } from "./thread";
import { howIs, type How } from "./works";

type Place = Props["line"][number];
/** A line of the digest: a place, or the name of what begins there. */
type Row = Place | { part: string };

/** The places with the days of a thread between them, or with the name that the posts of a work stand under. */
function rowsOf({ line, thread: { head, work, posts } }: Props): Row[] {
  let last = "";
  return line.flatMap((one): Row[] => {
    const post = posts.get(one.at);
    if (post?.under !== head.id) return [one];
    const part = work ? "Posts" : day(post.at);
    if (part === last) return [one];
    last = part;
    return [{ part }, one];
  });
}

/** How long each line of the digest is on the bar, in pixels, in every thread and work. */
const LENGTH = 8;

/** A piece of the bar, from one line of the digest on, and as many lines as it stands for. What waits may be new as well. */
type Piece = { from: number; lines: number; what: string; isNew?: boolean };

/**
 * What isn't ordinary on the bar: where something is new, what waits, for the
 * person and for others, and each step. What is alike and stands together is
 * one piece, as long as its lines. Between them the bar is one thin line.
 */
export function piecesOf(rows: Row[], hows: Map<string, How>): Piece[] {
  const pieces: Piece[] = [];
  rows.forEach((row, from) => {
    if ("part" in row) return;
    const how = hows.get(row.at);
    if (how) pieces.push({ from, lines: 1, what: `step digest__mark--${how.replace(" ", "-")}` });
    const what = row.waits ?? (row.isNew && "new");
    if (!what) return;
    const [last, isNew] = [pieces.at(-1), !!row.waits && !!row.isNew];
    if (last?.what === what && last.isNew === isNew && last.from + last.lines === from) last.lines++;
    else pieces.push({ from, lines: 1, what, isNew });
  });
  return pieces;
}

const classOf = ({ what, isNew }: Pick<Piece, "what" | "isNew">) => `digest__mark digest__mark--${what}${isNew ? " digest__mark--both" : ""}`;

/**
 * A thread or a work as a long bar beside it, from its beginning to its end,
 * and as a digest with one line for each thing. Each line has the same length
 * on the bar. Where that is longer than the screen, a part of it shows, and it
 * moves along as one reads. It says where one is, and one goes along it by
 * dragging. It opens to a page of the digest, and a window on it shows which
 * part that is. What waits or is new further up or down stands at that end.
 */
export function Digest({ whole, ...all }: Props & { /** What scrolls. */ whole: RefObject<HTMLElement | null> }) {
  const { line, thread, me, onGo, went } = all;
  const { head, work, posts } = thread;
  const own = useRef<HTMLElement | null>(null);
  const page = useRef<HTMLDivElement>(null);
  const points = useRef<Point[]>([]);
  /** Where one pressed on the bar, at which line, and whether one moves along it since. */
  const held = useRef<{ y: number; at: number; moves: boolean } | null>(null);
  const isTouch = useRef(false);
  const [isOpen, setOpen] = useState(false);
  const leaving = useLeaving(useCallback(() => setOpen(false), []), ".digest");
  const rows = rowsOf(all);
  const steps = new Map(allIn(work ?? {}).map((step) => [step.id, { step, how: howIs(step) }]));
  const led = useRef(went);

  // What it stands in may still have to open.
  useEffect(() => {
    if (!went || led.current === went) return;
    const there = document.getElementById(went.to)?.closest("li, .goal");
    if (went.to === head.id && !there) whole.current?.scrollTo({ top: 0 });
    else if (!there) return;
    led.current = went;
    there?.scrollIntoView();
    there?.animate([{ outline: "3px solid var(--blue)", outlineOffset: "4px" }, { outline: "3px solid transparent", outlineOffset: "4px" }], { duration: 1400, easing: "ease-in" });
  });

  /** Marks a part of the whole, wherever that is shown. Each mark is moved alone, since what is set at the digest is reckoned again for all of its lines. */
  const mark = (what: string, from: number, to: number) => {
    for (const { style } of own.current!.querySelectorAll<HTMLElement>(what)) Object.assign(style, { top: `${from * 100}%`, height: `${(to - from) * 100}%` });
  };
  /** How high all of it is, and a line of the digest. */
  const size = useRef({ high: 0, row: 1 });
  /** How many lines there are, how many of them the bar shows, and how many the page of the digest. */
  const sizes = () => ({ all: rows.length, bar: Math.min(rows.length, size.current.high / LENGTH), page: Math.min(rows.length, size.current.high / size.current.row) });
  /** Which line stands at the top of the bar, once the digest shows this one in its middle. Both reach their end together. */
  const topFor = (middle: number) => {
    const { all, bar, page } = sizes();
    return bar >= all ? 0 : Math.min(1, Math.max(0, (middle - page / 2) / (all - page))) * (all - bar);
  };
  /** Moves the bar, and names at each end what waits or is new beyond it. */
  const top = useRef(0);
  const move = (to: number) => {
    top.current = to;
    const [long, ...ends] = own.current!.firstElementChild!.children as unknown as HTMLElement[];
    long!.style.transform = `translateY(${-Math.round(to * LENGTH)}px)`;
    const { bar } = sizes();
    const beyond = [rows.slice(0, Math.ceil(to - 0.5)).reverse(), rows.slice(Math.floor(to + bar + 0.5))];
    ends.forEach((end, i) => {
      const [yours, isNew] = [beyond[i]!.find((row) => "at" in row && row.waits === "yours"), beyond[i]!.find((row) => "at" in row && row.isNew)] as (Place | undefined)[];
      end.hidden = !yours && !isNew;
      end.dataset.to = (yours ?? isNew)?.at;
      end.className = `digest__end digest__mark digest__mark--${yours ? "yours" : "new"}`;
    });
  };
  /** Says which part of the whole the page of the digest shows. */
  const showPage = () => {
    const { scrollTop, clientHeight, scrollHeight } = page.current!;
    own.current!.toggleAttribute("data-fits", scrollHeight <= clientHeight);
    mark(".digest__window", scrollTop / scrollHeight, (scrollTop + clientHeight) / scrollHeight);
    move(topFor(((scrollTop + clientHeight / 2) / scrollHeight) * rows.length));
  };
  /** Says which part of the whole is in sight. The digest goes along while one moves on the bar. */
  const showSight = (isLed = held.current?.moves) => {
    const read = whole.current!;
    const [from, to] = [read.scrollTop, read.scrollTop + read.clientHeight].map((at) => along(points.current, at, "read")) as [number, number];
    mark(".digest__sight", from, to);
    if (!page.current) move(topFor(((from + to) / 2) * rows.length));
    else if (isLed) page.current.scrollTop = ((from + to) / 2) * page.current.scrollHeight - page.current.clientHeight / 2;
  };

  const now = useRef({ rows, posts, showSight });
  now.current = { rows, posts, showSight };
  const places = line.map(({ at }) => at).join(" ");
  useEffect(() => {
    const read = whole.current;
    if (!read) return;
    const measure = () => {
      if (!read.clientHeight) return; // It is behind another tab.
      own.current!.style.setProperty("--whole", `${read.clientHeight}px`);
      size.current = { high: own.current!.clientHeight, row: parseFloat(getComputedStyle(own.current!).getPropertyValue("--row")) };
      const { rows, posts } = now.current;
      const begin = read.getBoundingClientRect().top - read.scrollTop;
      let [end, isCut] = [0, false];
      points.current = [];
      rows.forEach((row, i) => {
        if ("part" in row) return;
        const there = row.at === head.id ? read : read.querySelector(`#${row.at}`);
        // What stands in another tab of a work isn't in sight, so what follows it begins at the top. What is folded counts to what it is folded in.
        if (!there) { isCut ||= !!work && (posts.get(row.at)?.under ?? head.id) === head.id; return; }
        if (isCut) points.current = [];
        isCut = false;
        const last = points.current.at(-1);
        points.current.push({ read: last ? Math.max(last.read, there.getBoundingClientRect().top - begin) : 0, line: i / rows.length });
        end = i + 1;
      });
      while (end < rows.length && "depth" in rows[end]! && (rows[end] as Place).depth > 0) end++;
      points.current.push({ read: read.scrollHeight, line: end / rows.length });
      now.current.showSight();
    };
    const seen = new ResizeObserver(measure);
    for (const one of [read, read.firstElementChild!]) seen.observe(one);
    measure();
    const draw = () => now.current.showSight();
    read.addEventListener("scroll", draw, { passive: true });
    return () => { seen.disconnect(); read.removeEventListener("scroll", draw); };
  }, [places, thread.open]);

  // What waits or is new may have changed beyond the ends.
  useEffect(() => { if (whole.current?.clientHeight) page.current ? showPage() : showSight(); }, [line]);

  // It opens where one is.
  useLayoutEffect(() => {
    if (!isOpen) return;
    showSight(true);
    showPage();
  }, [isOpen]);

  const goTo = (at: number) => {
    whole.current!.scrollTop = along(points.current, at / rows.length, "line") - whole.current!.clientHeight / 2;
    showSight();
  };
  const onDown = (event: PointerEvent) => {
    if (event.button) return;
    const { to } = (event.target as HTMLElement).dataset;
    if (to) return onGo(to);
    event.currentTarget.setPointerCapture(event.pointerId);
    const sight = along(points.current, whole.current!.scrollTop + whole.current!.clientHeight / 2, "read") * rows.length;
    // The first touch only opens it, and one drags on from where one is.
    held.current = { y: event.clientY, at: isTouch.current ? sight : top.current + (event.clientY - event.currentTarget.getBoundingClientRect().top) / LENGTH, moves: !isTouch.current };
    if (isTouch.current) setOpen(true);
    else goTo(held.current.at);
  };
  const onMove = ({ clientY }: PointerEvent) => {
    if (!held.current) return;
    const far = clientY - held.current.y;
    held.current.moves ||= Math.abs(far) > 3;
    const { all, bar, page } = sizes();
    // Where the bar moves too, the whole way along what shows of it leads through all of it.
    if (held.current.moves) goTo(held.current.at + (far / LENGTH) * (bar >= all ? 1 : (all - page) / (bar - page)));
  };
  const onLetGo = () => {
    if (isTouch.current && held.current?.moves) setOpen(false);
    held.current = null;
  };

  return (
    <nav
      className={isOpen ? "digest digest--open" : "digest"} aria-label="From its beginning to its end" ref={(nav) => { own.current = nav; const leave = leaving(nav); return () => { own.current = null; leave?.(); }; }}
      onPointerDownCapture={({ pointerType }) => { isTouch.current = pointerType !== "mouse"; }}
      onPointerMove={({ pointerType, buttons }) => { if (pointerType === "mouse" && !buttons) setOpen(true); }} onPointerLeave={({ pointerType }) => { if (pointerType === "mouse" && !held.current) setOpen(false); }}
      onBlur={({ currentTarget, relatedTarget }) => { if (relatedTarget && !currentTarget.contains(relatedTarget)) setOpen(false); }}
    >
      <button
        type="button" className="digest__bar" style={{ maxHeight: rows.length * LENGTH }} aria-label="One line for each post" aria-expanded={isOpen} onClick={({ detail }) => { if (!detail) setOpen(!isOpen); }}
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onLetGo} onPointerCancel={onLetGo} onWheel={({ deltaY }) => { if (page.current) page.current.scrollTop += deltaY; }}
      >
        <span className="digest__long" style={{ height: rows.length * LENGTH }}>
          <span className="digest__whole" />
          {piecesOf(rows, new Map([...steps].map(([id, { how }]) => [id, how]))).map(({ from, lines, what, isNew }) => <span key={`${what}${from}`} className={classOf({ what, isNew })} style={{ top: from * LENGTH, height: lines * LENGTH }} />)}
          <span className="digest__sight" />
          {isOpen && <span className="digest__window" />}
        </span>
        <span className="digest__end" hidden /><span className="digest__end" hidden />
      </button>
      {isOpen && (
        <div className="digest__page" ref={page} onScroll={showPage}>
          <ol className="digest__lines" onClick={({ target }) => {
            const { at } = (target as Element).closest<HTMLElement>("[data-at]")?.dataset ?? {};
            if (!at) return;
            onGo(at);
            if (isTouch.current) setOpen(false);
          }}>
            {rows.map((row) => ("part" in row ? <li key={row.part} className="digest__part">{row.part}</li> : <Line key={row.at} {...row} post={posts.get(row.at)} step={steps.get(row.at)?.step} how={steps.get(row.at)?.how} title={head.title} me={me} />))}
            <li className="digest__sight" aria-hidden />
          </ol>
        </div>
      )}
    </nav>
  );
}

/** One thing in one line: a sign where one may look for it, its first words, and who said it when. */
const Line = memo(function Line({ at, depth, waits, isNew, post, step, how, title, me }: Place & { post?: Shown; step?: Step; how?: How; title: string; me: Props["me"] }) {
  const waiting = post && waits === "others" ? awaited(post) : [];
  const [mark] = piecesOf([{ at, depth, waits, isNew }], new Map(how && [[at, how]])).slice(-1);
  return (
    <li className={`digest__row${waits === "yours" ? " digest__row--yours" : ""}${how === "done" || how === "off" ? " digest__row--over" : ""}${depth ? "" : " digest__row--top"}`}>
      <button type="button" data-at={at} style={{ "--depth": Math.min(depth, 4) } as CSSProperties}>
        <span className={mark ? classOf(mark) : "digest__mark"} role={how && "img"} aria-label={how} />
        <span className="grows one-line"><Words text={step?.title ?? post?.opens ?? title} /></span>
        {post && <Quiet>{waiting.length ? `waits for ${waiting.map((who) => short(who, me)).join(", ")}` : <>{short(post.agent, me)} <Time at={post.at} on={day(post.at)} /></>}</Quiet>}
      </button>
    </li>
  );
});
