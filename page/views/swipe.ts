/** What a finger puts aside, from 0 to 1. */
type Swept = { /** Whether there is any where a finger begins. */ areThere: (at: Element) => boolean; swept: () => number; sweep: (to: number) => void; settle: (aside: boolean) => void };

/** How far a finger goes sideways to put all steps aside, from where on it goes sideways at all, how fast it has to be to go on by itself, and from how near to the edge that is the browser's own way back. */
const WAY = 72;
const BEGINS = 8;
const FAST = 0.3;
const EDGE = 24;

/** Something under a finger that goes sideways itself, or holds what one writes. */
const isTaken = (at: Element, line: Element) => {
  for (let one: Element | null = at; one && one !== line; one = one.parentElement) if (one.scrollWidth > one.clientWidth + 1 && getComputedStyle(one).overflowX !== "visible" && getComputedStyle(one).overflowX !== "hidden") return true;
  return !!at.closest(".writing");
};

/**
 * Lets a finger drag something in a line aside, to the left, and back: the first
 * of these that is there where it begins. Once it is lifted that goes on to the
 * nearer end, or where a quick finger was going.
 *
 * The page listens as a whole, and has no `touch-action`: Safari would look
 * through all that stands in the line for either, in each frame, and in a long
 * one that takes longer than the frame.
 */
export function onSwipe(line: HTMLElement, all: Swept[]) {
  const page = line.ownerDocument;
  let finger: { x: number; y: number; what: Swept; swept: number; drags: boolean; last: { x: number; at: number }; speed: number } | null = null;

  const onStart = ({ touches: [one, other], target, timeStamp }: TouchEvent) => {
    if (finger?.drags) return;
    const free = one && !other && line.contains(target as Element) && one.clientX > EDGE && !isTaken(target as Element, line) && getSelection()?.isCollapsed !== false;
    const what = free && all.find(({ areThere }) => areThere(target as Element));
    finger = what ? { x: one.clientX, y: one.clientY, what, swept: 0, drags: false, last: { x: one.clientX, at: timeStamp }, speed: 0 } : null;
  };
  const onMove = (event: TouchEvent) => {
    const one = event.touches[0];
    if (!finger || !one) return;
    const { clientX: x, clientY: y } = one;
    if (!finger.drags) {
      const [aside, down] = [Math.abs(x - finger.x), Math.abs(y - finger.y)];
      if (Math.max(aside, down) < BEGINS) return;
      // What goes down as well is the page's own way to scroll.
      if (aside < 1.5 * down || !event.cancelable) { finger = null; return; }
      Object.assign(finger, { x, swept: finger.what.swept(), drags: true });
    }
    event.preventDefault();
    finger.speed = (x - finger.last.x) / Math.max(1, event.timeStamp - finger.last.at);
    finger.last = { x, at: event.timeStamp };
    finger.what.sweep(finger.swept + (finger.x - x) / WAY);
  };
  const onEnd = ({ timeStamp }: TouchEvent) => {
    if (finger?.drags) {
      const { what, speed, last } = finger;
      what.settle(Math.abs(speed) > FAST && timeStamp - last.at < 60 ? speed < 0 : what.swept() > 0.5);
    }
    finger = null;
  };
  page.addEventListener("touchstart", onStart, { passive: true });
  page.addEventListener("touchmove", onMove, { passive: false });
  page.addEventListener("touchend", onEnd, { passive: true });
  page.addEventListener("touchcancel", onEnd, { passive: true });
  return () => {
    page.removeEventListener("touchstart", onStart);
    page.removeEventListener("touchmove", onMove);
    page.removeEventListener("touchend", onEnd);
    page.removeEventListener("touchcancel", onEnd);
  };
}
