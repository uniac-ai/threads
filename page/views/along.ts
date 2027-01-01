/** Where something in what one reads stands on the line beside it: how far down it begins in each. */
export type Point = { read: number; line: number };

/** Goes from one of the two to the other. Between two points it is as far along in both, so what has more room on the line is passed more slowly. */
export function along(points: Point[], at: number, from: keyof Point): number {
  const to = from === "read" ? "line" : "read";
  const [first, last] = [points[0], points.at(-1)];
  if (!first || !last) return 0;
  if (at <= first[from]) return first[to];
  const i = points.findIndex((point) => point[from] >= at);
  if (i < 0) return last[to];
  const [before, after] = [points[i - 1]!, points[i]!];
  const part = after[from] === before[from] ? 1 : (at - before[from]) / (after[from] - before[from]);
  return before[to] + part * (after[to] - before[to]);
}

/**
 * How far the line is moved up in the room that shows it, where it is longer than that: what one reads stands as far
 * down the room as one is in the whole, at the top where that begins and at the bottom where it ends. The line goes
 * along under it, and has its own two ends at those of the room. All but `part` are in pixels.
 */
export const movedUp = (from: number, size: number, part: number, long: number, room: number): number => Math.min(Math.max(0, from - part * (room - size)), Math.max(0, long - room));

/**
 * Where the list stands beside the pointer, in the room of the line: where it stood, or taken along as far as the pointer
 * goes past its first or last row, whose middle is this far from its end. So one gets from the line into it everywhere.
 */
export const besideAt = (stood: number, high: number, pointer: number, room: number, end = 24): number => Math.max(0, Math.min(Math.max(stood, pointer - high + end), pointer - end, room - high));
