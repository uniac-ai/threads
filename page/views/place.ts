/** What stands within something, also in what has no box of its own there. */
function* standing(within: Element): Generator<Element> {
  for (const one of within.children) if (getComputedStyle(one).display === "contents") yield* standing(one); else yield one;
}

/** What one reads: the first thing within that begins below an edge, or goes below it and holds nothing else. A head that stays at the top moves the edge below itself. */
function firstBelow(within: Element, edge: number): Element | undefined {
  for (const one of standing(within)) {
    const { top, bottom } = one.getBoundingClientRect();
    if (bottom <= edge) continue;
    if (getComputedStyle(one).position === "sticky") { edge = bottom; continue; }
    const found = top >= edge || !one.children.length ? one : firstBelow(one, edge);
    if (found) return found;
  }
}

/**
 * What one reads in a line of entries stays where it is when something new
 * stands further up. Who is at the end stays there when something new stands
 * in the line, and when the field below it grows. Some browsers do the first
 * by themselves and Safari doesn't, so the line has `overflow-anchor: none`,
 * and it is the same in all of them. What one reads is `told` each time.
 */
export function keepsPlace(line: HTMLElement, told: (read: Element) => void = () => {}) {
  const entries = line.lastElementChild!;
  const from = (one: Element) => one.getBoundingClientRect().top - line.getBoundingClientRect().top;
  const now = () => {
    const read = firstBelow(entries, line.getBoundingClientRect().top) ?? entries;
    told(read);
    return { read, at: from(read), last: entries.lastElementChild, height: line.clientHeight, top: line.scrollTop, ended: line.scrollHeight - line.scrollTop - line.clientHeight < 8 };
  };
  let before = now();
  const onScroll = () => {
    if (!line.clientHeight) return;
    const { last, height, ended } = before;
    const after = now();
    before = { ...after, last, height, ended: after.ended || (ended && after.top >= before.top) };
  };
  const sizes = new ResizeObserver(() => {
    if (!line.clientHeight) return; // It is behind another tab.
    if (before.ended && (entries.lastElementChild !== before.last || line.clientHeight < before.height)) line.scrollTop = line.scrollHeight;
    else if (before.read.isConnected) line.scrollTop += from(before.read) - before.at;
    before = now();
  });
  sizes.observe(line);
  sizes.observe(entries);
  line.addEventListener("scroll", onScroll, { passive: true });
  return () => {
    line.removeEventListener("scroll", onScroll);
    sizes.disconnect();
  };
}
