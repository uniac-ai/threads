import type { Around, Asked, Below } from "../control/agent";
import type { Listed } from "../control/service";

/** How high a row and a head are, how much stands around them, and how wide each part is, in pixels at the size that the canvas has at first. */
export const [ROW, HEAD, PAD] = [27, 31, 7];
const [MARGIN, GAP, RAIL, SIDE, CENTER, FAMILY] = [18, 13, 30, 290, 222, 246];
/** How far a card that was opened stands beside the one that it comes from, or further in below it, and how narrow it gets at most. */
const [NEXT, INSET, LEAST] = [36, 17, 210];

/** An agent with those that work for it, each of these with all that have something to do `under` it. Who works for one of these stands in a card of its own, once it is `opened`. */
export type Family = { agent: Below; under: Below[]; rows: { who: Below; under: Below[] }[]; rests: Below[]; opened: { row: number; family: Family }[] };
/** What belongs to the one in the center, by its kind. */
export type Belongs = { name: "waits" | "works" | "turns" | "asked" | "threads"; rows: (Asked | Extract<Listed, { kind: "work" | "turn" | "thread" | "post" }>)[]; /** How many more there are. */ more: number };
export type Placed = { id: string; x: number; y: number; width: number; height: number } & ({ is: "center" } | { is: "up" } | { is: "belongs"; belongs: Belongs } | { is: "family"; family: Family } | { is: "rest"; rests: Below[] });
/** A line to a part, from the center or from the row that it was opened at, along the ways that it shares with the others. */
export type Way = { id: string; to: string; path: string };
export type Plan = { nodes: Placed[]; ways: Way[]; width: number; height: number };

const least = { waits: 6, works: 6, turns: 4, asked: 3, threads: 4 };
/** Lines that some words need, a little more rather than one less. */
const lines = (words: string, width: number, most: number) => Math.min(most, Math.ceil((words.length * 7) / width));

/** The families below the center: each child that has something to do, with those right below it, and from there on those that one has opened. */
export function families(below: Below[], open: ReadonlySet<string>): Family[] {
  const children = Map.groupBy(below, ({ parent }) => parent);
  const on = (agent: Below) => (children.get(agent.agent) ?? []).filter(({ rests }) => !rests);
  const under = (agent: Below): Below[] => on(agent).flatMap((one) => [one, ...under(one)]);
  const family = (agent: Below): Family => {
    const rows = on(agent).map((who) => ({ who, under: under(who) }));
    return {
      agent, rows, under: under(agent), rests: (children.get(agent.agent) ?? []).filter(({ rests }) => rests),
      opened: rows.flatMap(({ who, under: { length } }, row) => (length && open.has(who.agent) ? [{ row, family: family(who) }] : [])),
    };
  };
  return below.filter(({ level, rests }) => level === 1 && !rests).map(family);
}
const high = ({ rows, rests }: Family) => {
  const inside = rows.length + Number(rests.length > 0);
  return HEAD + 3 + inside * ROW + (inside ? PAD : 0);
};
/** How many cards one after the other were opened from one. */
const deep = ({ opened }: Family): number => Math.max(0, ...opened.map(({ family }) => 1 + deep(family)));
/** How high all are together that were opened from one, where they stand below it. */
const tail = ({ opened }: Family): number => opened.reduce((sum, { family }) => sum + GAP + high(family) + tail(family), 0);

/** Where each part stands in a canvas of some size. Beside each other they stand left and right of the center, and where there is no room for that, below it. What one opens stands beside or below the row that it comes from in the same way, and nothing else moves up or down for it. */
export function plan({ card, asked, works, turns, awaited, threads, below }: Around, { width, height }: { width: number; height: number }, open: ReadonlySet<string>): Plan {
  const isBeside = width >= 2 * MARGIN + SIDE + CENTER + FAMILY + 4 * RAIL;
  const isAlone = width < 2 * MARGIN + 2 * FAMILY + 2 * RAIL;
  const rest = below.filter((one) => one.level === 1 && one.rests);
  const belongs = ([["waits", asked], ["works", works], ["turns", turns], ["asked", awaited], ["threads", threads]] as [Belongs["name"], Belongs["rows"]][]).filter(([, rows]) => rows.length).map(([name, rows]) => {
    // One more row would take no more room than the words that there is one more.
    const few = isAlone ? 3 : least[name];
    const first = rows.length > few + 1 ? rows.slice(0, few) : rows;
    const shown = open.has(name) ? rows : first;
    const more = rows.length - shown.length;
    const inside = name === "waits" ? (shown as Asked[]).filter(({ id }) => open.has(id)).reduce((sum, { blocks }) => sum + blocks.length, 0) : 0;
    return { id: name, is: "belongs" as const, belongs: { name, rows: shown, more }, folded: HEAD + (first.length + Number(rows.length > first.length)) * ROW + PAD, height: HEAD + (shown.length + inside + Number(rows.length > first.length)) * ROW + PAD };
  });
  const kids = families(below, open).map((family) => ({ id: family.agent.agent, is: "family" as const, family, folded: high(family), height: high(family) }));
  const resting = rest.length ? [{ id: "rest", is: "rest" as const, rests: rest, folded: HEAD, height: HEAD + (open.has("rest") ? rest.length * ROW + PAD : 0) }] : [];
  type Part = (typeof belongs | typeof kids | typeof resting)[number];
  const tall = (all: Part[], by: "height" | "folded" = "height") => all.reduce((sum, one) => sum + one[by] + (by === "height" && one.is === "family" && !isBeside ? tail(one.family) : 0), 0) + GAP * Math.max(0, all.length - 1);
  /** In columns that are about as high as each other, read one after the other. What unfolds puts nothing into another one. */
  const columns = (all: Part[], many: number) => {
    const most = tall(all, "folded") / many;
    const found: Part[][] = [[]];
    for (const one of all) {
      const last = found.at(-1)!;
      if (last.length && found.length < many && tall(last, "folded") + one.folded / 2 > most) found.push([one]);
      else last.push(one);
    }
    return found.filter((one) => one.length);
  };
  const nodes: Placed[] = [];
  const ways: Way[] = [];
  const middle = { width: isBeside ? CENTER : Math.min(width - 2 * MARGIN, 420) };
  const own = 74 + (card.about ? lines(card.about, middle.width - 28, 3) * 17 + 5 : 0) + (below.length ? 23 : 0);
  const up = card.parent ? HEAD + 18 : 0;
  const add = (family: Family, x: number, y: number, width: number, path: string) => {
    nodes.push({ id: family.agent.agent, is: "family", family, x, y, width, height: high(family) });
    ways.push({ id: `to ${family.agent.agent}`, to: family.agent.agent, path: `${path} V${y + HEAD / 2 + 1} H${x}` });
  };
  const rowAt = (y: number, row: number) => y + HEAD + 2 + (row + 0.5) * ROW;
  /** What was opened from a card stands beside it, at the height of its row or as soon below that as there is room. */
  const beside = ({ opened }: Family, x: number, y: number, width: number, free: number[], level = 0) => {
    opened.forEach(({ row, family }, i) => {
      const [from, its] = [rowAt(y, row), x + width + NEXT];
      const top = Math.max(from - HEAD / 2 - 1, free[level] ?? 0);
      free[level] = top + high(family) + GAP;
      // Of several lines the lower one turns first, so that none crosses another.
      add(family, its, top, width, `M${x + width},${from} H${Math.max(x + width + 6, its - 9 - i * 5)}`);
      beside(family, its, top, width, free, level + 1);
    });
  };
  /** Or it stands below the card, a little further in. Gives where the next one can stand. */
  const under = (family: Family, x: number, y: number, width: number): number => {
    let end = y + high(family) + GAP;
    for (const { row, family: one } of family.opened) {
      const its = Math.max(LEAST, width - INSET);
      add(one, x + INSET, end, its, `M${x},${rowAt(y, row)} H${x - 7}`);
      end = under(one, x + INSET, end, its);
    }
    return end;
  };
  const stand = (all: Part[], x: number, y: number, width: number, way: (at: number) => string) => {
    const free: number[] = [];
    for (const one of all) {
      nodes.push({ ...one, x, y, width } as Placed);
      ways.push({ id: `to ${one.id}`, to: one.id, path: way(y + HEAD / 2 + 1) });
      const end = y + one.height + GAP;
      y = one.is !== "family" ? end : isBeside ? (beside(one.family, x, y, width, free), end) : under(one.family, x, y, width);
    }
  };
  const around = (x: number, y: number) => {
    nodes.push({ id: card.agent, is: "center", x, y, width: middle.width, height: own });
    if (!card.parent) return;
    nodes.push({ id: "up", is: "up", x, y: y - up, width: middle.width, height: HEAD });
    ways.push({ id: "up", to: "up", path: `M${x + middle.width / 2},${y} V${y - up + HEAD}` });
  };
  const kin = [...kids, ...resting];
  const whole = () => ({ nodes, ways, width: Math.max(width, ...nodes.map((one) => one.x + one.width + MARGIN)), height: Math.max(...nodes.map((one) => one.y + one.height)) + MARGIN });
  if (isBeside) {
    const left = belongs.length ? SIDE + 2 * RAIL : 0;
    const most = Math.floor((width - 2 * MARGIN - left - CENTER - RAIL) / (FAMILY + RAIL));
    const many = Math.max(1, Math.min(most, Math.ceil(tall(kin, "folded") / Math.max(320, height - 2 * MARGIN)), kin.length));
    const right = columns(kin, many);
    // What is left over makes the parts wider, up to where a line gets too long to read, and stands around all of it.
    const spare = Math.max(0, width - 2 * MARGIN - left - CENTER - many * (FAMILY + RAIL) - RAIL);
    const each = kin.length ? Math.min(FAMILY + 54, FAMILY + spare / (many + 1)) : FAMILY;
    const side = Math.min(SIDE + 90, SIDE + spare / (many + 1));
    const used = (belongs.length ? side + 2 * RAIL : 0) + CENTER + (kin.length ? RAIL + right.length * (each + RAIL) : 0);
    const begin = Math.max(MARGIN, (width - used) / 2);
    const x = begin + (belongs.length ? side + 2 * RAIL : 0);
    const seen = height - 2 * MARGIN;
    const highest = Math.max(up + own, tall(belongs), ...right.map((all) => tall(all)));
    // A small one stands a little above the middle.
    const at = MARGIN + Math.max(up + own / 2, Math.min(seen, Math.max(highest, seen * 0.84)) / 2);
    around(x, at - own / 2);
    const from = (all: Part[]) => MARGIN + Math.max(0, at - MARGIN - tall(all) / 2 > 0 && tall(all) < seen ? at - MARGIN - tall(all) / 2 : 0);
    const rail = x - RAIL;
    stand(belongs, begin, from(belongs), side, (y) => `M${x},${at} H${rail} V${y} H${begin + side}`);
    const trunk = x + CENTER + RAIL;
    const top = MARGIN / 2;
    let its = trunk;
    for (const all of right) {
      const here = its;
      stand(all, here + RAIL * 0.6, right.length > 1 ? MARGIN : from(all), each, (y) => `M${x + CENTER},${at} H${trunk}${here > trunk ? ` V${top} H${here}` : ""} V${y} H${here + RAIL * 0.6}`);
      its += each + RAIL + Math.max(0, ...all.map((one) => (one.is === "family" ? deep(one.family) : 0))) * (each + NEXT);
    }
    return whole();
  }
  const x = (width - middle.width) / 2;
  around(x, MARGIN + up);
  const below_ = MARGIN + up + own;
  if (isAlone) {
    // One below the other: what is urgent, then the agents, then the rest.
    const isFirst = ({ id }: { id: Belongs["name"] }) => id === "waits" || id === "works";
    const rail = x + 11;
    stand([...belongs.filter(isFirst), ...kin, ...belongs.filter((one) => !isFirst(one))], x + 24, below_ + GAP + 3, middle.width - 24, (y) => `M${rail},${below_} V${y} H${x + 24}`);
  } else {
    const many = Math.floor((width - 2 * MARGIN + GAP) / (FAMILY + RAIL));
    const all = columns([...belongs, ...kin], Math.max(1, Math.min(many, belongs.length + kin.length)));
    const each = Math.min(340, (width - 2 * MARGIN - all.length * RAIL * 0.6 - (all.length - 1) * GAP) / all.length);
    const trunk = below_ + GAP + 1;
    const begin = (width - all.length * (each + RAIL * 0.6) - (all.length - 1) * GAP) / 2 + 3;
    all.forEach((some, i) => {
      const here = begin + i * (each + RAIL * 0.6 + GAP);
      stand(some, here + RAIL * 0.6 - 3, trunk + GAP + 2, each, (y) => `M${x + middle.width / 2},${below_} V${trunk} H${here} V${y} H${here + RAIL * 0.6 - 3}`);
    });
  }
  return whole();
}
