import { defineElement, useView } from "@uniac/view-system";
import type { ReactNode } from "react";
import { AgentScreen } from "./agent";
import { InboxScreen, isTab, Notices, useCounts, type Counts, type Tab } from "./inbox";
import { ComputersBox, useIsAlone } from "./computers";
import { useAlone, usePlace } from "./place";
import { Items, SIDES, useItems, type Side } from "./items";
import { Refused, useRead, type Agent, type Inbox, type News } from "./service";
import { OPEN, useFrame, WIDTH, type Opened } from "./tabs";
import { ThreadScreen } from "./thread";
import { OpenScreen } from "./open";

/** A list on the left: a part of the inbox, or of the person's own. Where one looks among everything is one too, unless there is room for tabs. */
export type Screen = Tab | Side | typeof OPEN;
const isSide = (place: string): place is Side => SIDES.some((one) => one === place);
const isScreen = (place: string): place is Screen => isTab(place) || isSide(place) || place === OPEN;

export const FrameElement = defineElement<{
  /** Which list the left shows, and what is in it. */
  screen: Screen;
  list: ReactNode;
  isShut: boolean;
  onShut: (isShut: boolean) => void;
  /** The left bar shows its signs alone. */
  isFolded: boolean;
  onFold: (isFolded: boolean) => void;
  /** The list has room beside what is open. Where it hasn't, `isOpened` says which of them is shown. */
  isBeside: boolean;
  isOpened: boolean;
  /** What stands open, with what is there for the person, and which of it is in front. */
  tabs: (Opened & { news?: News })[];
  front: Opened | null;
  onClose: (id: string) => void;
  /** The one whose place the next thing takes, unless one says that it stays. */
  passing: string | null;
  onStay: () => void;
  /** What is in front, and what was, as one left it. */
  pages: { at: string; isFront: boolean; page: ReactNode }[];
  /** What stands there before anything can be opened, as long as no agent is there. */
  begin: ReactNode;
  /** The person's own, and which of it the bar shows. */
  mine: ReactNode;
  side: Side;
  onSide: (side: Side) => void;
  /** How wide the left bar is, in pixels. Without a `width` it is as at first. */
  width: number;
  onWiden: (width?: number) => void;
  me: Agent | undefined;
  /** How much stands in each part of the person's inbox, and its lines. */
  counts: Counts;
  notices: ReactNode;
  /** Whose repositories on GitHub are meant where one is named without its owner. */
  github: string;
  /** What is shown is from this time, since the last look failed, and why. */
  stale: { since: number; why: "signed-out" | "old" | "unreachable" } | null;
  /** Loads the page anew, which also signs in again. */
  onReload: () => void;
}, "threads/Frame">("threads/Frame");

export function App() {
  const place = usePlace();
  const isBeside = !useAlone();
  const { error, dataUpdatedAt } = useRead<Inbox>("inbox");
  const isOpened = (isBeside && place === OPEN) || /^(?:[TPWtpw]|A)\d+$/.test(place);
  const { list, front, inFront, pages, tabs, passing, stay, close, fold, shut, isFolded, isShut, folded, foldGroup, side: kept, turn, width, widen } = useFrame(place, isOpened ? null : isScreen(place) ? place : "waits", isBeside);
  const screen = isScreen(list) && !(isBeside && list === OPEN) ? list : "waits";
  const side = isSide(kept) ? kept : "mine";
  const items = useItems();
  const begin = useIsAlone() && <ComputersBox />;
  const mine = (side: Side, isInBar: boolean) => <Items side={side} isInBar={isInBar} at={(id) => tabs.find((one) => one.id === id)?.at ?? id} front={inFront?.id} folded={folded} onFold={foldGroup} />;
  const View = useView(FrameElement);
  const pageAt = (at: string, isFront: boolean) => {
    if (at === OPEN) return <OpenScreen />;
    if (at.startsWith("A")) return <AgentScreen place={at} back={isBeside ? undefined : screen} isFront={isFront} />;
    return <ThreadScreen place={at} back={isBeside ? undefined : screen} isFront={isFront} />;
  };
  return (
    <View
      screen={screen} list={screen === OPEN ? <OpenScreen /> : isTab(screen) ? <InboxScreen tab={screen} opened={front} begin={!isBeside && begin} /> : mine(screen, false)} isShut={isShut} onShut={shut} isFolded={isFolded} onFold={fold}
      isBeside={isBeside} isOpened={isOpened} tabs={tabs.map((tab) => ({ ...tab, news: items?.find(({ id }) => id === tab.id) }))} passing={passing} onStay={stay} front={inFront} onClose={close} pages={pages.map((at) => ({ at, isFront: at === front, page: pageAt(at, at === front) }))}
      begin={begin} mine={mine(side, true)} side={side} onSide={turn} width={width} onWiden={(to = WIDTH) => widen(to)} me={useRead<Agent>("me").data} counts={useCounts()} notices={<Notices />} github={document.documentElement.dataset.github!}
      stale={error && { since: dataUpdatedAt, why: error instanceof Refused && (error.code === "signed-out" || error.code === "old") ? error.code : "unreachable" }} onReload={() => location.reload()}
    />
  );
}
