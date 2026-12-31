import { goOn } from "./steps";

const levelOf = (head: Element) => Number((head.closest(".reply") as HTMLElement | null)?.style.getPropertyValue("--level")) || 1;

/**
 * The heads that stay at the top while one reads what is below them, one for
 * each level. Swept aside they go behind the first one, which stays, and what
 * one reads has their room. The `--bars` of the line says whether they stand,
 * 0 or 1, and while they move the few that are at the top have their own.
 */
export function barsOf(line: HTMLElement, told: (aside: boolean) => void) {
  const isAside = () => line.style.getPropertyValue("--bars") === "0";
  let swept = Number(isAside());
  let moved: HTMLElement[] = [];
  let stop = () => {};

  /** The heads at the top now, the first one first. */
  const standing = () => {
    const { left, top, width } = line.getBoundingClientRect();
    const found: Element[] = [];
    for (let edge = top; ; ) {
      const heads = document.elementsFromPoint(left + width / 2, edge + 8).filter((one) => one.matches(".said__head") && Math.abs(one.getBoundingClientRect().top - edge) < 2 && !found.includes(one));
      if (!heads.length) return found.sort((one, other) => levelOf(one) - levelOf(other));
      found.push(...heads);
      edge = heads[0]!.getBoundingClientRect().bottom;
    }
  };
  const draw = () => moved.forEach((own) => own.style.setProperty("--bars", String(1 - swept)));

  return {
    /** Whether something is in one of several that stand there. */
    areThere(at: Element) {
      const head = at.closest(".said__head");
      const all = head ? standing() : [];
      if (all.length < 2 || !all.includes(head!)) return false;
      moved = all.map((one) => one.parentElement!);
      return true;
    },
    swept: () => swept,
    sweep(to: number) {
      stop();
      swept = Math.min(1, Math.max(0, to));
      draw();
    },
    /** Goes on to one of the two ends. */
    settle(aside: boolean) {
      stop();
      stop = goOn(swept, Number(aside), 180 * Math.abs(Number(aside) - swept), (now, isEnd) => {
        swept = now;
        if (!isEnd) return draw();
        line.style.setProperty("--bars", aside ? "0" : "1");
        for (const own of moved) own.style.removeProperty("--bars");
        told(aside);
      });
    },
    leave: () => stop(),
  };
}
