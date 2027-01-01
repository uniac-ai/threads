import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type RefObject } from "react";
import { allIn, type Shown, type Step } from "../control/service";
import { along, besideAt, movedUp, type Point } from "./along";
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

/** How long each line of the digest is on the bar at least, in pixels. Where that leaves room, they share all of it. */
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

/** Lets something fade at its top and bottom, as far as it goes on there. */
const fade = ({ style }: HTMLElement, above: number, below: number) => {
  style.maskImage = `linear-gradient(transparent, #000 ${Math.round(Math.min(32, above))}px calc(100% - ${Math.round(Math.min(32, below))}px), transparent)`;
};

/**
 * A thread or a work as a bar beside it, from its beginning to its end, and as
 * a digest with one line for each thing. The bar takes all the room there is.
 * Where its lines need more, a part of it shows, and it moves along as one
 * reads, so that where one is stands as far down the bar as in the whole. One
 * goes along by dragging. It has a mark at each of its ends, and fades where it
 * goes on. It opens to a page of the digest, and a window on it shows which
 * part that is. What waits or is new beyond an end of it is named there.
 */
export function Digest({ whole, ...all }: Props & { /** What scrolls. */ whole: RefObject<HTMLElement | null> }) {
  const { line, thread, me, onGo, went } = all;
  const { head, work, posts } = thread;
  const own = useRef<HTMLElement | null>(null);
  const page = useRef<HTMLDivElement>(null);
  const points = useRef<Point[]>([]);
  /** Where one pressed on the bar, how far that is from the middle of what one reads, and whether one moves along it since. */
  const held = useRef<{ y: number; off: number; moves: boolean } | null>(null);
  const isTouch = useRef(false);
  const [isOpen, setOpen] = useState(false);
  const leaving = useLeaving(useCallback(() => setOpen(false), []), ".digest");
  const rows = rowsOf(all);
  const steps = new Map(allIn(work ?? {}).map((step) => [step.id, { step, how: howIs(step) }]));
  const led = useRef(went);
  const share = (lines: number) => `${(lines / rows.length) * 100}%`;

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
  /** How high the room is that shows the bar, and how long the bar itself. */
  const size = useRef({ room: 0, long: 1 });
  /** Where what one reads stands on the bar, and how far that is moved up then, in pixels, once one has scrolled this far. */
  const sightAt = (top: number) => {
    const { clientHeight, scrollHeight } = whole.current!;
    const { room, long } = size.current;
    const [from, to] = [top, top + clientHeight].map((at) => along(points.current, at, "read")) as [number, number];
    const high = Math.max(8, (to - from) * long);
    const up = movedUp(from * long, high, top / Math.max(1, scrollHeight - clientHeight), long, room);
    return { from, to, up, middle: from * long - up + high / 2 };
  };
  /** Moves the bar, lets it fade where it goes on, and names at each end what waits or is new beyond it. */
  const up = useRef(0);
  const move = (to: number) => {
    up.current = to;
    const { room, long } = size.current;
    const [shown, ...ends] = own.current!.firstElementChild!.children as unknown as HTMLElement[];
    (shown!.firstElementChild as HTMLElement).style.transform = `translateY(${-Math.round(to)}px)`;
    fade(shown!, to, long - room - to);
    const [first, after] = [to, to + room].map((at) => (at / long) * rows.length) as [number, number];
    const beyond = [rows.slice(0, Math.ceil(first - 0.5)).reverse(), rows.slice(Math.floor(after + 0.5))];
    ends.forEach((end, i) => {
      const [yours, isNew] = [beyond[i]!.find((row) => "at" in row && row.waits === "yours"), beyond[i]!.find((row) => "at" in row && row.isNew)] as (Place | undefined)[];
      end.hidden = !yours && !isNew;
      end.dataset.to = (yours ?? isNew)?.at;
      end.className = `digest__end digest__end--${yours ? "yours" : "new"}`;
    });
  };
  /** How far the page of the digest was scrolled, and the bar moved up, when both last went along with what one reads. */
  const met = useRef({ top: 0, up: 0 });
  /** Says which part of the whole the page of the digest shows. Whoever scrolls it moves the bar as well, and both reach their ends together. */
  const showPage = () => {
    const { scrollTop, clientHeight, scrollHeight } = page.current!;
    const { offsetTop, offsetHeight } = page.current!.firstElementChild as HTMLElement;
    own.current!.toggleAttribute("data-fits", scrollHeight <= clientHeight);
    mark(".digest__window", Math.max(0, scrollTop - offsetTop) / offsetHeight, Math.min(1, (scrollTop - offsetTop + clientHeight) / offsetHeight));
    fade(page.current!, scrollTop, scrollHeight - clientHeight - scrollTop);
    const { top, up } = met.current;
    const { room, long } = size.current;
    move(scrollTop <= top ? up * (top ? scrollTop / top : 1) : up + ((long - room - up) * (scrollTop - top)) / (scrollHeight - clientHeight - top));
  };
  /** Says which part of the whole is in sight. The digest goes along while one moves on the bar. */
  const showSight = (isLed = !!held.current?.moves) => {
    const { from, to, up } = sightAt(whole.current!.scrollTop);
    mark(".digest__sight", from, to);
    if (!page.current) move(up);
    else if (isLed) {
      // Its page shows what one reads in its middle, as far as that is a part of what the bar shows.
      const { clientHeight, scrollHeight } = page.current;
      const { room, long } = size.current;
      const top = Math.min(Math.max(((from + to) / 2) * scrollHeight - clientHeight / 2, (up / long) * scrollHeight), ((up + room) / long) * scrollHeight - clientHeight);
      met.current = { top: Math.max(0, top), up };
      page.current.scrollTop = top;
      showPage();
    }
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
      const { rows, posts } = now.current;
      const room = own.current!.clientHeight;
      size.current = { room, long: Math.max(room, rows.length * LENGTH) };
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

  /** Where the page of the digest is shorter than the bar, it opens around the pointer, and goes along with it. */
  const middle = useRef(0);
  const stand = (y: number) => {
    const { style, offsetHeight } = page.current!.parentElement!;
    const top = besideAt(middle.current - offsetHeight / 2, offsetHeight, y, own.current!.clientHeight);
    style.top = `${top}px`;
    middle.current = top + offsetHeight / 2;
  };
  useLayoutEffect(() => { if (isOpen) stand(middle.current); }, [isOpen, rows.length]);
  useLayoutEffect(() => { if (isOpen) showSight(true); }, [isOpen]);

  /** Scrolls until the middle of what one reads stands this far down the bar. */
  const goDown = (y: number) => {
    let [low, high] = [0, whole.current!.scrollHeight - whole.current!.clientHeight];
    while (high - low > 1) {
      const between = (low + high) / 2;
      if (sightAt(between).middle < y) low = between; else high = between;
    }
    whole.current!.scrollTop = y <= sightAt(0).middle ? 0 : high;
    showSight();
  };
  const open = (y: number) => { middle.current = y; setOpen(true); };
  const downTo = (clientY: number) => clientY - own.current!.getBoundingClientRect().top;
  const onDown = (event: PointerEvent) => {
    if (event.button) return;
    const { to } = (event.target as HTMLElement).dataset;
    if (to) return onGo(to);
    event.currentTarget.setPointerCapture(event.pointerId);
    const y = downTo(event.clientY);
    // The first touch only opens it. Either way one drags on from where one is then.
    if (isTouch.current) open(y);
    else {
      whole.current!.scrollTop = along(points.current, (up.current + y) / size.current.long, "line") - whole.current!.clientHeight / 2;
      showSight(true);
    }
    held.current = { y, off: y - sightAt(whole.current!.scrollTop).middle, moves: false };
  };
  const onMove = ({ clientY }: PointerEvent) => {
    const y = downTo(clientY);
    if (page.current) stand(y);
    if (!held.current) return;
    held.current.moves ||= Math.abs(y - held.current.y) > 3;
    if (held.current.moves) goDown(y - held.current.off);
  };
  const onLetGo = () => {
    if (isTouch.current && held.current?.moves) setOpen(false);
    held.current = null;
  };

  return (
    <nav
      className={isOpen ? "digest digest--open" : "digest"} aria-label="From its beginning to its end" ref={(nav) => { own.current = nav; const leave = leaving(nav); return () => { own.current = null; leave?.(); }; }}
      onPointerDownCapture={({ pointerType }) => { isTouch.current = pointerType !== "mouse"; }}
      onPointerMove={({ pointerType, buttons, clientY }) => { if (pointerType === "mouse" && !buttons && !isOpen) open(downTo(clientY)); }} onPointerLeave={({ pointerType }) => { if (pointerType === "mouse" && !held.current) setOpen(false); }}
      onBlur={({ currentTarget, relatedTarget }) => { if (relatedTarget && !currentTarget.contains(relatedTarget)) setOpen(false); }}
    >
      <button
        type="button" className="digest__bar" aria-label="One line for each post" aria-expanded={isOpen} onClick={({ detail }) => { if (!detail) isOpen ? setOpen(false) : open(sightAt(whole.current!.scrollTop).middle); }}
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onLetGo} onPointerCancel={onLetGo} onWheel={({ deltaY }) => { if (page.current) page.current.scrollTop += deltaY; }}
      >
        <span className="digest__room">
          <span className="digest__long" style={{ height: rows.length * LENGTH }}>
            <span className="digest__sight" />
            <span className="digest__whole" />
            {piecesOf(rows, new Map([...steps].map(([id, { how }]) => [id, how]))).map(({ from, lines, what, isNew }) => <span key={`${what}${from}`} className={classOf({ what, isNew })} style={{ top: share(from), height: share(lines) }} />)}
            {isOpen && <span className="digest__window" />}
          </span>
        </span>
        <span className="digest__end" hidden /><span className="digest__end" hidden />
      </button>
      {isOpen && (
        <div className="digest__page"><div className="digest__rows" ref={page} onScroll={showPage}>
          <ol className="digest__lines" onClick={({ target }) => {
            const { at } = (target as Element).closest<HTMLElement>("[data-at]")?.dataset ?? {};
            if (!at) return;
            onGo(at);
            if (isTouch.current) setOpen(false);
          }}>
            {rows.map((row) => ("part" in row ? <li key={row.part} className="digest__part">{row.part}</li> : <Line key={row.at} {...row} post={posts.get(row.at)} step={steps.get(row.at)?.step} how={steps.get(row.at)?.how} title={head.title} me={me} />))}
            <li className="digest__sight" aria-hidden />
          </ol>
        </div></div>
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
