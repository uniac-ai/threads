import { Mark, SideMenuList } from "@uniac/ui-neo";
import type { PropsOf } from "@uniac/view-system";
import { ChevronDown, ChevronRight, Ellipsis, Network, Pin } from "lucide-react";
import type { ItemsElement } from "../control/items";
import type { Item } from "../control/service";
import { AgentTile, Menu, named, Open, Quiet, Screen, seen } from "./parts";
import { Far, Now } from "./works";

type Props = PropsOf<typeof ItemsElement>;

/** How many of those in no group the bar shows. */
const SHOWN = 10;

/** One of them, with what there is for the person, and what they can do with it. A work among works says what it is at too. */
function Row({ item: { id, title, work, waiting, new: news, pinned, group, grouped_by: by }, side, groups, at, front, me, onPin, onGroup }: Pick<Props, "side" | "at" | "front" | "me" | "onPin" | "onGroup"> & { item: Item; groups: string[] }) {
  return (
    <li className="item">
      <a className="item__opens" href={`#/${at(id)}`} aria-current={id === front ? "page" : undefined}>
        <span className="item__head">
          <span className="number">{id}</span>
          <span className="item__marks">
            {pinned && <Pin aria-label="pinned" />}
            {work && work.agent.agent !== me?.agent && <span className="quiet small one-line">{named(work.agent)}</span>}
            {work && <Far work={work} />}
            {waiting.length > 0 ? <Mark tone="call">Waits</Mark> : news > 0 && <Mark tone="dot">{news} new</Mark>}
          </span>
        </span>
        <span className="item__title one-line">{title}</span>
        {side === "works" && work && <span className="item__at quiet small one-line"><Now work={work} me={me} /></span>}
      </a>
      <Menu sign={<Ellipsis />} label={`What to do with ${id}`}>
        <button type="button" onClick={() => onPin(id, !pinned)}><Pin />{pinned ? "Unpin" : "Pin"}</button>
        {groups.map((one) => <button key={one} type="button" aria-pressed={one === group} onClick={() => onGroup(id, one === group ? null : one)}><span className="one-line">{one}</span>{one === group && by && <span className="quiet small one-line">by {named(by)}</span>}</button>)}
        <form onSubmit={(event) => { event.preventDefault(); onGroup(id, String(new FormData(event.currentTarget).get("group")).trim()); }}>
          <input name="group" aria-label="New group" placeholder="New group" required pattern=".*\S.*" maxLength={40} autoComplete="off" />
          <button type="submit">Add</button>
        </form>
      </Menu>
    </li>
  );
}

const NAMES = { mine: "My items", works: "My works", agents: "My agents" };
const NONE = { mine: "You are in no open thread or work.", works: "You do and follow no work.", agents: "No agent works for you." };

/** The person's threads and works in one list: what they pinned, then their groups, then the rest, what moved last first. The agents that work for them are a list of their own. */
export function ItemsView({ items, agents, computers, isInBar, folded, onFold, ...of }: Props) {
  const { side, front, me } = of;
  const { pinned = [], grouped = [], recent = [] } = Object.groupBy(items ?? [], (one) => (one.pinned ? "pinned" : one.group ? "grouped" : "recent"));
  const groups = [...new Set((items ?? []).flatMap(({ group }) => group ?? []))].sort((one, other) => one.localeCompare(other));
  const rows = (all: Item[]) => all.map((item) => <Row key={item.id} item={item} groups={groups} {...of} />);
  const shown = isInBar ? recent.slice(0, SHOWN) : recent;
  const all = side === "agents" ? agents?.map((agent) => (
    <li key={agent.agent} className="item">
      <a className="item__opens" href={`#/${agent.agent}`} aria-current={agent.agent === front ? "page" : undefined}>
        <span className="item__head"><AgentTile who={agent} me={me} small /><span className="item__marks"><Quiet>{seen(agent)}</Quiet></span></span>
        <span className="item__title one-line">{named(agent)}</span>
        {agent.about && <span className="item__at quiet small one-line">{agent.about}</span>}
      </a>
    </li>
  )) : (
    <>
      {rows(pinned)}
      {groups.map((name) => {
        const [own, isFolded] = [grouped.filter(({ group }) => group === name), folded.includes(name)];
        return own.length > 0 && (
          <li key={name}>
            <button type="button" className="items__name" aria-expanded={!isFolded} onClick={() => onFold(name)}>
              {isFolded ? <ChevronRight /> : <ChevronDown />}<span className="grows one-line">{name}</span>{isFolded && own.some(({ waiting }) => waiting.length) && <Mark tone="call">Waits</Mark>}<span className="quiet">{own.length}</span>
            </button>
            {!isFolded && <ul>{rows(own)}</ul>}
          </li>
        );
      })}
      {shown.length > 0 && shown.length < (items ?? []).length && (pinned.length > 0 || grouped.length > 0) && <li className="items__name">Recent</li>}
      {rows(shown)}
      {shown.length < recent.length && <li><a className="items__all small" href={`#/${side}`}>All {recent.length}</a></li>}
    </>
  );
  const none = (side === "agents" ? agents : items)?.length === 0 && <p className="items__none quiet small">{NONE[side]}</p>;
  if (isInBar) return <SideMenuList title={NAMES[side]} action={<Open />}>{none ? <li>{none}</li> : all}</SideMenuList>;
  return (
    <Screen title={NAMES[side]} end={<Open />}>
      {side === "agents" && me && <a className="items__whole" href={`#/${me.agent}`}><Network aria-hidden="true" />The whole organization</a>}
      {none || <ul className="items">{all}</ul>}
      {computers}
    </Screen>
  );
}
