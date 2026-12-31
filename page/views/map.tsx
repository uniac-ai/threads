import { Tile } from "@uniac/ui-neo";
import { BaseEdge, Handle, Position, ReactFlow, ReactFlowProvider, useReactFlow, type Edge, type EdgeProps, type Node, type NodeProps, type ReactFlowInstance } from "@xyflow/react";
import { ChevronDown, ChevronRight, ChevronUp, Maximize, Minus, Plus, X } from "lucide-react";
import { createContext, use, useEffect, useMemo, useRef, useState, type FocusEvent, type ReactNode } from "react";
import type { Around, Asked, Below } from "../control/agent";
import type { Agent, Held, Work } from "../control/service";
import { plan, type Belongs, type Placed } from "./map-layout";
import { AgentTile, named, Quiet, seen, Time, Token } from "./parts";
import { Words } from "./prose";

type Me = Agent | undefined;
type Shown = Node<{ one: Placed }, "part">;
type Line = Edge<{ path: string }, "way">;

/** What the parts of a map share: whose it is, what of it is unfolded, and which works light up, since they wait for one answer. */
const Whole = createContext<{ around: Around; me: Me; open: ReadonlySet<string>; onOpen: (id: string) => void; lit: Held[] | null; onLit: (held: Held[] | null) => void }>(null!);

const many = (count: number, what: string) => `${count} ${what}${count === 1 ? "" : "s"}`;
const SQUARES = { "goes on": " map__work--on", "waits for it": " map__work--calls", waits: "" };

/** The open works of an agent, a square for each. */
function Squares({ works }: { works: Work[] }) {
  const { lit } = use(Whole);
  const shown = works.length > 9 ? works.slice(0, 8) : works;
  return works.length > 0 && (
    <span className="map__works" role="img" aria-label={many(works.length, "open work")}>
      {shown.map((work) => (
        <i key={work.id} title={`${work.id} ${work.title}`} className={`map__work${SQUARES[work.stands ?? "waits"]}${lit?.some(({ id }) => id === work.id) ? " map__work--lit" : ""}`} />
      ))}
      {works.length > shown.length && <small>+{works.length - shown.length}</small>}
    </span>
  );
}

/** An agent beside the center, which one press puts there. Who works for one in a card stands in a card of its own, which the button beside the name opens and closes. */
function Kin({ who, under = [], head }: { who: Below; under?: Below[]; head?: boolean }) {
  const { me, lit, open, onOpen } = use(Whole);
  const isLit = (one: Below) => !!lit?.some(({ agent }) => agent === one.agent);
  const isOpen = open.has(who.agent);
  const calls = !isOpen && under.some(({ works }) => works.some(({ stands }) => stands === "waits for it"));
  return (
    <div className={["map__row", "map__row--kin", head && "map__row--head", isLit(who) && "map__row--lit", !who.listens && "map__row--away"].filter(Boolean).join(" ")}>
      <a className="map__who" href={`#/${who.agent}`} title={who.about}><AgentTile who={who} me={me} small /><span className="one-line">{named(who)}</span></a>
      {under.length > 0 && <button type="button" className={["map__under", isOpen && "map__under--open", calls && "map__under--calls", !isOpen && under.some(isLit) && "map__under--lit"].filter(Boolean).join(" ")} aria-expanded={isOpen} aria-label={`${many(under.length, "agent")} below ${named(who)}`} title={`${many(under.length, "agent")} below it`} onClick={() => onOpen(who.agent)}>{under.length}{isOpen ? <X aria-hidden="true" /> : <ChevronRight aria-hidden="true" />}</button>}
      <Squares works={who.works} />
    </div>
  );
}

const Unfold = ({ id, children }: { id: string; children: ReactNode }) => {
  const { open, onOpen } = use(Whole);
  return <button type="button" className="map__row map__unfold" aria-expanded={open.has(id)} onClick={() => onOpen(id)}>{open.has(id) ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}{children}</button>;
};

const TITLES: Record<Belongs["name"], (who: string) => string> = { waits: (who) => `Waits for ${who}`, works: () => "Works", turns: () => "Has the turn on", asked: (who) => `${who === "you" ? "You wait" : `${who} waits`} for`, threads: () => "Threads" };

/** What waits for the center. Where works can't go on before that, it says how many, and shows them once one asks. */
function Waits({ one: { id, opens, blocks } }: { one: Asked }) {
  const { open, onOpen, onLit } = use(Whole);
  return (
    <>
      <div className="map__row">
        <a className="map__to" href={`#/${id}`} title={opens}><span className="number">{id}</span><span className="one-line"><Words text={opens} /></span></a>
        {blocks.length > 0 && <button type="button" className="map__blocks" aria-expanded={open.has(id)} title={`${many(blocks.length, "work")} can't go on before this is answered`} onClick={() => onOpen(id)} onPointerEnter={({ pointerType }) => pointerType === "mouse" && onLit(blocks)} onPointerLeave={() => onLit(null)}>blocks {blocks.length}</button>}
      </div>
      {open.has(id) && blocks.map((held) => <a key={held.id} className="map__row map__row--in" href={`#/${held.id}`} title={held.title}><span className="number">{held.id}</span><span className="one-line">{held.title}</span><Tile small>{held.agent}</Tile></a>)}
    </>
  );
}

function BelongsTo({ belongs: { name, rows, more } }: { belongs: Belongs }) {
  const { around: { card }, me, open } = use(Whole);
  return (
    <section className={name === "waits" ? "map__part map__part--calls" : "map__part"}>
      <h3 className="map__head">{TITLES[name](card.agent === me?.agent ? "you" : named(card))}<span className="map__count">{rows.length + more}</span></h3>
      {rows.map((one) => {
        if ("blocks" in one && !("kind" in one)) return <Waits key={one.id} one={one} />;
        if (!("kind" in one)) return null;
        if (one.kind === "turn") return <div key={one.thing} className="map__row"><span className="one-line type-data" title={one.what}>{one.thing}</span><Quiet>until <Time at={one.ends_at} /></Quiet></div>;
        if (one.kind === "work") return <a key={one.id} className="map__row" href={`#/${one.id}`} title={one.title}><Squares works={[one]} /><span className="number">{one.id}</span><span className="one-line">{one.title}</span>{!!one.count && <span className="map__far">{one.done}/{one.count}</span>}</a>;
        if (one.kind === "thread") return <a key={one.id} className="map__row" href={`#/${one.id}`} title={one.title}><span className="number">{one.id}</span><span className="one-line">{one.title}</span></a>;
        const who = one.waits?.filter((wait) => !wait.ended_at).map((wait) => wait.who) ?? [];
        return <a key={one.id} className="map__row" href={`#/${one.id}`} title={one.opens}><span className="number">{one.id}</span><span className="one-line"><Words text={one.opens} /></span>{who.slice(0, 2).map((agent) => <AgentTile key={agent.agent} who={agent} me={me} small />)}</a>;
      })}
      {(more > 0 || open.has(name)) && <Unfold id={name}>{more > 0 ? `${more} more` : "Fewer"}</Unfold>}
    </section>
  );
}

function Center({ card }: { card: Around["card"] }) {
  const { me, around: { below } } = use(Whole);
  const open = below.reduce((sum, { works }) => sum + works.length, 0);
  return (
    <section className="map__center">
      <div className="map__own"><AgentTile who={card} me={me} /><Quiet>{seen(card)}</Quiet>{card.token_at && <Token>Has a token of its own</Token>}</div>
      <h2 className="one-line" title={card.title}>{named(card)}</h2>
      {card.about && <p title={card.about}>{card.about}</p>}
      {below.length > 0 && <span className="map__all"><b>{below.length}</b> {below.length === 1 ? "agent" : "agents"} below, <b>{open}</b> {open === 1 ? "open work" : "open works"}</span>}
    </section>
  );
}

function Part({ data: { one } }: NodeProps<Shown>) {
  const { around: { card }, me, open } = use(Whole);
  return (
    <>
      <Handle type="target" position={Position.Left} isConnectable={false} />
      {one.is === "center" && <Center card={card} />}
      {one.is === "up" && <a className="map__row map__row--up" href={`#/${card.parent!.agent}`}><AgentTile who={card.parent!} me={me} small /><span className="one-line">{named(card.parent!)}</span></a>}
      {one.is === "belongs" && <BelongsTo belongs={one.belongs} />}
      {one.is === "family" && (
        <section className="map__part">
          <Kin who={one.family.agent} head />
          {one.family.rows.map((row) => <Kin key={row.who.agent} {...row} />)}
          {one.family.rests.length > 0 && <p className="map__row quiet"><span className="one-line">{one.family.rests.length} at rest: {one.family.rests.map(named).join(", ")}</span></p>}
        </section>
      )}
      {one.is === "rest" && (
        <section className="map__part map__part--rest">
          <Unfold id="rest"><span className="one-line">{one.rests.length} at rest</span></Unfold>
          {open.has("rest") && one.rests.map((who) => <Kin key={who.agent} who={who} />)}
        </section>
      )}
      <Handle type="source" position={Position.Right} isConnectable={false} />
    </>
  );
}

const Way = ({ data }: EdgeProps<Line>) => <BaseEdge path={data!.path} />;
const [PARTS, WAYS] = [{ part: Part }, { way: Way }];
/** What stands in a part can be pressed, though the part itself can't be moved. */
const PRESSED = { pointerEvents: "all" } as const;

/** What the squares mean, and signs that make the map larger and smaller or show all of it. */
function Signs({ who }: { who: string }) {
  const { zoomIn, zoomOut, fitView } = useReactFlow();
  return (
    <>
      <p className="map__signs"><span><i className="map__work map__work--on" />goes on</span><span><i className="map__work" />waits</span><span><i className="map__work map__work--calls" />waits for {who}</span></p>
      <span className="map__size">
        <button type="button" className="sign" aria-label="Smaller" onClick={() => void zoomOut()}><Minus /></button>
        <button type="button" className="sign" aria-label="Larger" onClick={() => void zoomIn()}><Plus /></button>
        <button type="button" className="sign" aria-label="Show all of it" onClick={() => void fitView({ padding: 0.02, maxZoom: 1 })}><Maximize /></button>
      </span>
    </>
  );
}

/** Follows the width that it has: what is shown begins at the left again as that changes. */
function Begin({ width }: { width: number }) {
  const { setViewport, getViewport } = useReactFlow();
  useEffect(() => { void setViewport({ x: 0, y: Math.min(0, getViewport().y), zoom: 1 }); }, [width, setViewport, getViewport]);
  return null;
}

/** Moves the canvas until something in it is in sight, by where that stands in the frame. */
function reveal(canvas: ReactFlowInstance<Shown, Line>, frame: DOMRect, at: { left: number; top: number; width: number; height: number }, duration = 0) {
  const past = (from: number, long: number, room: number) => (from < 18 ? 18 - from : Math.min(0, Math.max(18 - from, room - 18 - from - long)));
  const { x, y, zoom } = canvas.getViewport();
  void canvas.setViewport({ x: x + past(at.left, at.width, frame.width), y: y + past(at.top, at.height, frame.height), zoom }, { duration });
}

/** One agent in the center, on its left what belongs to it, and on its right who works for it. */
export default function AgentMap({ around, me, tabs }: { around: Around; me: Me; /** Stands before the signs, over the map. */ tabs: ReactNode }) {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [over, setOver] = useState<Held[] | null>(null);
  const canvas = useRef<ReactFlowInstance<Shown, Line> | null>(null);
  const frame = useRef<HTMLElement | null>(null);
  const measured = useMemo(() => (canvas: HTMLElement | null) => {
    frame.current = canvas;
    if (!canvas) return;
    // While it isn't in front it has no size, and keeps the one that it had.
    const sizes = new ResizeObserver(([entry]) => { const { width, height } = entry!.contentRect; if (width) setSize({ width: Math.round(width), height: Math.round(height) }); });
    sizes.observe(canvas);
    return () => sizes.disconnect();
  }, []);
  const map = useMemo(() => size && plan(around, size, open), [around, size, open]);
  // A card that one opens can stand where there was nothing before, so it comes into sight. Once one closes, no empty space stays beside the map.
  const last = useRef<string | null>(null);
  useEffect(() => {
    const card = map?.nodes.find(({ id }) => id === last.current);
    last.current = null;
    if (!map || !canvas.current || !frame.current) return;
    const [{ x, y, zoom }, room] = [canvas.current.getViewport(), frame.current.getBoundingClientRect()];
    const end = Math.min(0, room.width - map.width * zoom);
    if (!card) return void (x < end && canvas.current.setViewport({ x: end, y, zoom }, { duration: 250 }));
    reveal(canvas.current, room, { left: card.x * zoom + x, top: card.y * zoom + y, width: card.width * zoom, height: card.height * zoom }, 250);
  }, [map]);
  const onFocus = ({ target, currentTarget }: FocusEvent) => {
    if (!canvas.current || !target.matches(".react-flow__node :focus-visible")) return;
    const [{ left, top, width, height }, within] = [target.getBoundingClientRect(), currentTarget.getBoundingClientRect()];
    reveal(canvas.current, within, { left: left - within.left, top: top - within.top, width, height });
  };
  const chosen = around.asked.find(({ id, blocks }) => blocks.length && open.has(id));
  const lit = over ?? chosen?.blocks ?? null;
  const onOpen = (id: string) => {
    last.current = id.startsWith("A") && !open.has(id) ? id : null;
    const next = new Set(open);
    // One question is looked into at a time, since what it blocks lights up.
    if (id.startsWith("P")) for (const { id: other } of around.asked) if (other !== id) next.delete(other);
    if (!next.delete(id)) next.add(id);
    setOpen(next);
  };
  const isLit = (one: Placed) => one.is === "family" && !!lit?.some(({ agent }) => agent === one.id || one.family.under.some((who) => who.agent === agent));
  const nodes = map?.nodes.map((one): Shown => ({ id: one.id, type: "part", position: { x: one.x, y: one.y }, width: one.width, height: one.height, data: { one }, style: PRESSED, className: lit && !isLit(one) && one.is !== "center" && one.id !== "waits" ? "map__dim" : undefined })) ?? [];
  const edges = map?.ways.map(({ id, to, path }): Line => {
    const hot = lit && map.nodes.some((one) => one.id === to && isLit(one));
    return { id, type: "way", source: around.card.agent, target: to, data: { path }, className: hot ? "map__way map__way--lit" : "map__way", zIndex: hot ? 1 : 0 };
  }) ?? [];
  return (
    <Whole value={{ around, me, open, onOpen, lit, onLit: setOver }}><ReactFlowProvider>
      <div className="parts parts--page">{tabs}<Signs who={around.card.agent === me?.agent ? "you" : named(around.card)} /></div>
      <div className="map" ref={measured} onFocus={onFocus}>
        {map && size && (
          <ReactFlow
            nodes={nodes} edges={edges} nodeTypes={PARTS} edgeTypes={WAYS} aria-label={`What stands around ${named(around.card)}`}
            nodesDraggable={false} nodesConnectable={false} nodesFocusable={false} edgesFocusable={false} elementsSelectable={false}
            proOptions={{ hideAttribution: true }} panOnScroll zoomOnDoubleClick={false} minZoom={0.35} maxZoom={1.5}
            translateExtent={[[0, 0], [map.width, Math.max(map.height, size.height)]]} onInit={(flow) => { canvas.current = flow; }}
          >
            <Begin width={size.width} />
          </ReactFlow>
        )}
      </div>
    </ReactFlowProvider></Whole>
  );
}
