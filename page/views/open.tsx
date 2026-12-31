import { Input } from "@uniac/ui-neo";
import type { PropsOf } from "@uniac/view-system";
import type { Kind, OpenElement } from "../control/open";
import { Line } from "./agent";
import { List, Screen, useOnPhone } from "./parts";

const KINDS: Record<Kind, string> = { threads: "Threads", works: "Works", agents: "Agents", turns: "Turns" };
const TITLES: Record<string, string> = { ...KINDS, posts: "Posts" };

/** One field for all that there is, and below it what fits, or a kind of it row by row. */
export function OpenView({ sought, onSeek, onGo, found, kind, onKind, all, me }: PropsOf<typeof OpenElement>) {
  const isOnPhone = useOnPhone();
  return (
    <Screen title="Go to">
      <form className="seeks" onSubmit={(event) => { event.preventDefault(); onGo(); }}>
        <Input autoFocus={!isOnPhone} aria-label="A number, words or references" placeholder="A number such as W6, words, or env:dev" value={sought} onFocus={(event) => event.target.select()} onChange={(event) => onSeek(event.target.value)} />
      </form>
      {sought.trim() ? (
        <>
          {found?.length === 0 && <p className="quiet">Nothing has these words.</p>}
          {found?.map(({ name, count, items }) => <List key={name} title={`${TITLES[name]}${count > items.length ? `, ${items.length} of ${count}` : ""}`}>{items.map((one, i) => <Line key={i} one={one} me={me} own={false} />)}</List>)}
        </>
      ) : (
        <>
          <div className="parts parts--alone" role="tablist">{Object.entries(KINDS).map(([one, label]) => <button key={one} type="button" role="tab" className="part" aria-selected={one === kind} onClick={() => onKind(one as Kind)}>{label}</button>)}</div>
          {all}
        </>
      )}
    </Screen>
  );
}
