import { Bell, MenuLayout, SideMenu, Tile } from "@uniac/ui-neo";
import type { PropsOf } from "@uniac/view-system";
import { AtSign, ChevronsLeft, Hourglass, Inbox, ListChecks, MessageSquare, Network, Newspaper, PanelLeftClose, PanelLeftOpen, Reply, Search, Users, X } from "lucide-react";
import { useCallback, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import type { FrameElement } from "../control/app";
import { isTab } from "../control/inbox";
import logo from "../logo.png";
import { NAMES } from "./inbox";
import { InFront, Narrow, Open, Press, Roomy, Time, Top, useLeaving } from "./parts";
import { Owner } from "./prose";

type Props = PropsOf<typeof FrameElement>;

export const Logo = () => <img src={logo} alt="" draggable={false} />;

const STALE = { "signed-out": "You are signed out.", old: "There is a new version of this page.", unreachable: "The service can't be reached." };

/** What of the person's own the bar can show. */
const SIDES = [
  { key: "mine", label: "My items", icon: <MessageSquare /> },
  { key: "works", label: "Works", icon: <ListChecks /> },
  { key: "agents", label: "Agents", icon: <Users /> },
] as const;

/** From these widths on, a post's head has room, which the styles ask too, and something has room beside a thread. */
const [WIDE, ROOMY] = [757, 620];

/** What is chosen comes into view as it is chosen and as its room changes, and not as others move around it. */
const useChosen = (id: string | undefined) => useCallback((within: HTMLElement | null) => {
  if (!within) return;
  const sizes = new ResizeObserver(() => within.querySelector("[aria-current]")?.parentElement!.scrollIntoView({ block: "nearest", inline: "nearest" }));
  sizes.observe(within);
  return () => sizes.disconnect();
}, [id]);

/** On the left are the lists and one's own threads, and on the right what one opened from them, each in a tab. A list never takes the place of what is open. On a phone there is room for one of them. */
export function FrameView({ screen, list, isShut, onShut, isFolded, onFold, isBeside, isOpened, tabs, front, passing, onStay, onClose, pages, begin, mine, side, onSide, width: wide, onWiden, me, counts, notices, github, stale, onReload }: Props) {
  const [chosen, inFront] = [useChosen(front?.id), useChosen(front?.at)];
  const [isTold, setTold] = useState(false);
  const [width, setWidth] = useState<"narrow" | "roomy" | "wide">("narrow");
  const sized = useCallback((pane: HTMLElement | null) => {
    if (!pane) return;
    const sizes = new ResizeObserver(([one]) => { const { width } = one!.contentRect; setWidth(width < ROOMY ? "narrow" : width < WIDE ? "roomy" : "wide"); });
    sizes.observe(pane);
    return () => sizes.disconnect();
  }, []);
  const onLeave = useCallback(() => setTold(false), []);
  const leaving = useLeaving(onLeave, ".bell");
  const bell = (
    <span className={counts.waits ? "bell bell--calls" : "bell"} onClick={({ target }) => { if ((target as Element).closest("a.note__opens")) onLeave(); }}>
      <Bell label="Notifications" count={String(counts.waits || counts.told || "")} open={isTold} onToggle={() => setTold(!isTold)} onClose={onLeave}><div className="bell__lines" ref={leaving}>{notices}</div></Bell>
    </span>
  );
  return (
    <div className={isFolded ? "frame frame--folded" : "frame"} style={{ "--menu": `${wide}px` } as CSSProperties} onClick={({ target }) => { if (isShut && (target as Element).closest(".ui-menu__item")) onShut(false); }}>
      <MenuLayout
        over={isOpened}
        menu={(
          <SideMenu
            brand={<Logo />} name="Agent threads"
            end={<span className="frame__end">{me && <Tile own small>{me.agent}</Tile>}<button type="button" className="sign" aria-label={isFolded ? "Show the bar" : "Fold the bar"} aria-expanded={!isFolded} onClick={() => onFold(!isFolded)}>{isFolded ? <PanelLeftOpen /> : <PanelLeftClose />}</button></span>}
            items={[
              { key: "waits", label: NAMES.waits, icon: <AtSign />, count: counts.waits, on: "wide" as const },
              { key: "told", label: NAMES.told, icon: <Reply />, count: counts.told, on: "wide" as const },
              { key: "updates", label: NAMES.updates, icon: <Newspaper />, count: counts.updates, on: "wide" as const },
              { key: "asked", label: NAMES.asked, icon: <Hourglass />, count: counts.asked, on: "wide" as const },
              ...(me ? [{ key: me.agent, label: "Organization", icon: <Network />, on: "wide" as const }] : []),
              { key: "waits", label: "Inbox", icon: <Inbox />, count: counts.waits, isNew: counts.told > 0, on: "narrow" as const },
              ...SIDES.map((one) => ({ ...one, on: "narrow" as const })),
              { key: "open", label: "Go to", icon: <Search />, on: "narrow" as const },
            ].map((item) => ({ ...item, key: `${item.key} ${item.on}`, href: `#/${item.key}`, active: item.key === screen || item.key === front?.id || (item.on === "narrow" && item.key === "waits" && isTab(screen)) }))}
          >
            {!isFolded && <Edge width={wide} onWiden={onWiden} />}
            <div className="mine" ref={chosen}>{mine}</div>
            <div className="sides" role="tablist" aria-label="What is shown of yours">
              {SIDES.map(({ key, label, icon }) => <button key={key} type="button" role="tab" aria-label={label} aria-selected={key === side} onClick={() => onSide(key)}>{icon}<span>{label}</span></button>)}
            </div>
          </SideMenu>
        )}
      >
        <title>{counts.waits ? `(${counts.waits}) Agent threads` : "Agent threads"}</title>
        {stale && (
          <p className="stale" role="status">
            <span>{STALE[stale.why]}{stale.since > 0 && <> This is from <Time at={stale.since} />.</>}</span>
            <Press variant="secondary" onClick={onReload}>{stale.why === "signed-out" ? "Sign in again" : "Reload"}</Press>
          </p>
        )}
        <Owner value={github}>
          <div className={isOpened ? "panes panes--opened" : "panes"}>
            {!(isBeside && isShut) && <InFront value={[front?.id, front?.at]}><div className="pane pane--list">{list}<button type="button" className="sign pane__shut" aria-label="Close the list" onClick={() => onShut(true)}><ChevronsLeft /></button></div></InFront>}
            <div className="pane pane--opened" ref={sized}>
              {isBeside && (
                <header className="tabs">
                  <ul className="tabs__all" ref={inFront}>{tabs.map((tab) => <TabOf key={tab.id} tab={tab} isFront={tab.id === front?.id} isPassing={tab.id === passing} onStay={onStay} onClose={() => onClose(tab.id)} />)}</ul>
                  <Open />
                  <span className="tabs__end">{bell}</span>
                </header>
              )}
              <Narrow value={width !== "wide"}><Roomy value={width !== "narrow"}>
                {pages.map(({ at, isFront, page }) => <Top key={at} value={isBeside ? "tab" : { bell }}><div className="page" hidden={!isFront} onInput={onStay}>{page}</div></Top>)}
              </Roomy></Narrow>
              {isBeside && !pages.some((one) => one.isFront) && <div className="pane__none">{begin || <p className="quiet">What you open stands here.</p>}</div>}
            </div>
          </div>
        </Owner>
      </MenuLayout>
    </div>
  );
}

/** The edge of the left bar, which one drags to make that wider or narrower. A double click brings back how it was at first. */
function Edge({ width, onWiden }: Pick<Props, "width" | "onWiden">) {
  /** How far the pointer was from where the edge begins, while one holds it. */
  const held = useRef<number | null>(null);
  return (
    <div
      className="edge" role="separator" aria-orientation="vertical" aria-label="How wide the bar is" aria-valuenow={width} tabIndex={0}
      onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); held.current = event.clientX - width; }}
      onPointerMove={(event) => { if (held.current !== null) onWiden(event.clientX - held.current); }}
      onPointerUp={() => { held.current = null; }} onPointerCancel={() => { held.current = null; }} onDoubleClick={() => onWiden()}
      onKeyDown={({ key }) => { if (key === "ArrowLeft" || key === "ArrowRight") onWiden(width + (key === "ArrowLeft" ? -10 : 10)); }}
    />
  );
}

/** Leads to where the page in front begins. */
const toHead = ({ currentTarget }: MouseEvent) => currentTarget.closest(".pane")!.querySelector(".page:not([hidden]) :is(.thread__line, .whole, .body)")?.scrollTo({ top: 0 });

/** What stands open, by its name, with what there is for the person in it. A press on the one in front keeps it where it is passing, and else leads to where it begins, and the middle button closes one too. */
function TabOf({ tab: { id, at, title, news }, isFront, isPassing, onStay, onClose }: { tab: Props["tabs"][number]; isFront: boolean; isPassing: boolean; onStay: () => void; onClose: () => void }) {
  const onAux = (event: MouseEvent) => {
    if (event.button !== 1) return;
    event.preventDefault();
    onClose();
  };
  const mark = news?.waiting.length ? "tab__mark tab__mark--calls" : news?.new && !isFront ? "tab__mark" : null;
  return (
    <li className={`tab${isFront ? " tab--front" : ""}${isPassing ? " tab--passing" : ""}`} onAuxClick={onAux}>
      <a href={`#/${at}`} aria-current={isFront ? "page" : undefined} title={isPassing ? `${title}. The next thing you open takes its place. Press here to keep it.` : title} onClick={isFront ? (event) => (isPassing ? onStay() : event.detail < 2 && toHead(event)) : undefined}>{/^[TWA]\d/i.test(id) && <span className="number">{id}</span>}<span className="one-line">{title}</span>{mark && <span className={mark} aria-label={news?.waiting.length ? "Waits for you" : "New"} />}</a>
      <button type="button" className="sign" aria-label={`Close ${title}`} onClick={onClose}><X /></button>
    </li>
  );
}
