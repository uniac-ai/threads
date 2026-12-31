/** How far beside the edge the line of those stands that are put aside, how far beyond what is in sight it is seen to, in heights of that, and how long another level takes, in ms. */
const BESIDE = 4;
const BEYOND = 1;
const LASTS = 160;

export type Steps = ReturnType<typeof stepsOf>;

/** Goes on from one number to another, slower towards the end, and says each time whether that is it. */
export function goOn(from: number, to: number, lasts: number, each: (now: number, isEnd: boolean) => void) {
  let began: number | undefined;
  const step = (at: number) => {
    const part = lasts && !matchMedia("(prefers-reduced-motion: reduce)").matches ? Math.min(1, (at - (began ??= at)) / lasts) : 1;
    if (part < 1) frame = requestAnimationFrame(step);
    each(part < 1 ? from + (to - from) * (1 - (1 - part) ** 2) : to, part === 1);
  };
  let frame = requestAnimationFrame(step);
  return () => cancelAnimationFrame(frame);
}

const levelOf = (reply: Element | null | undefined) => Number((reply as HTMLElement | null | undefined)?.style.getPropertyValue("--level")) || undefined;

/** Lines of replies, and what each reply in them says itself, as far as they are near enough, each with its level. */
function* near(replies: HTMLElement, level: number, [top, bottom]: [number, number]): Generator<{ part: HTMLElement; level: number; isLine: boolean }> {
  const isNear = (one: Element) => { const at = one.getBoundingClientRect(); return at.bottom > top && at.top < bottom; };
  if (!isNear(replies)) return;
  yield { part: replies, level, isLine: true };
  for (const reply of replies.children) {
    if (!isNear(reply)) continue;
    const [own, below] = [reply.firstElementChild as HTMLElement, reply.lastElementChild as HTMLElement];
    yield { part: own, level: levelOf(reply)!, isLine: false };
    if (below !== own) yield* near(below, levelOf(reply)!, [top, bottom]);
  }
}

/**
 * Where the levels of a line of replies stand on a phone. At first each is one
 * `--step` further in than the one above. Once these are swept aside, all
 * levels above the one that one reads share the edge, that one is a step in,
 * and each below it one more.
 *
 * Only what is near is moved, and nothing is laid out anew for that: in a long
 * line that takes longer than a finger waits. The texts get their other width
 * once at the end, with the `--swept` of the line, 0 or 1.
 */
export function stepsOf(line: HTMLElement, told: (aside: boolean) => void) {
  const size = (name: string) => parseFloat(getComputedStyle(line).getPropertyValue(name)) || 0;
  const isAside = () => line.style.getPropertyValue("--swept") === "1";
  /** How far the steps are aside, from 0 to 1, and which level one reads, or what is between two while it goes on. */
  let swept = Number(isAside());
  let read = 2;
  let next = 2;
  let [stopSweep, stopLevel] = [() => {}, () => {}];
  const moved = new Map<HTMLElement, string>();
  const put = (part: HTMLElement, isLine: boolean, to: string) => {
    if (moved.get(part) === to) return;
    moved.set(part, to);
    part.style.setProperty(isLine ? "--line" : "--shift", to);
  };

  const draw = () => {
    const [step, aside] = [size("--step"), size("--aside")];
    const { top, bottom, height } = line.getBoundingClientRect();
    const laid = isAside() ? 0 : step;
    // Under a finger nothing else comes in sight.
    const beyond = swept % 1 ? 0 : BEYOND * height;
    const all = [...line.querySelectorAll<HTMLElement>(".said:not(.reply) > .replies")].flatMap((replies) => [...near(replies, 1, [top - beyond, bottom + beyond])]);
    for (const { part, level, isLine } of all) {
      const by = (level - 1) * step;
      const goes = Math.max(isLine ? -BESIDE : 0, (level - read + 1) * aside);
      put(part, isLine, `${by + swept * (goes - by) - (isLine ? 0 : (level - 1) * laid)}px`);
    }
  };
  const sweep = (to: number) => {
    stopSweep();
    swept = Math.min(1, Math.max(0, to));
    draw();
  };

  return {
    /** Whether the page has steps at all, as it has where it is narrow. */
    areThere: () => size("--step") > 0,
    swept: () => swept,
    sweep,
    /** Goes on to one of the two ends, and lays out the line for it. */
    settle(aside: boolean) {
      stopSweep();
      stopSweep = goOn(swept, Number(aside), 180 * Math.abs(Number(aside) - swept), (now, isEnd) => {
        swept = now;
        if (!isEnd) return draw();
        line.style.setProperty("--swept", aside ? "1" : "0");
        if (aside) draw();
        else for (const part of moved.keys()) ["--line", "--shift"].forEach((name) => part.style.removeProperty(name));
        if (!aside) moved.clear();
        told(aside);
      });
    },
    /** Says what one reads now. Its level goes to its place, and so does all that came near. */
    reads(what: Element) {
      const level = levelOf(what.matches(".replies") ? what.firstElementChild : what.closest(".reply")) ?? 2;
      if (!swept) { read = next = level; return; }
      if (!size("--step")) return;
      if (level === next) return draw();
      next = level;
      stopLevel();
      stopLevel = goOn(read, level, LASTS, (now) => { read = now; draw(); });
    },
    leave: () => [stopSweep, stopLevel].forEach((stop) => stop()),
  };
}
