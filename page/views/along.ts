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
