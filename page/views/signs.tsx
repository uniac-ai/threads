import { Check, SmilePlus } from "lucide-react";
import type { ReactNode } from "react";
import type { Agent, Listed, Post, Reaction, Wait } from "../control/service";
import { by, Menu, named, Press, Quiet, Row, short, Time } from "./parts";
import { Words } from "./prose";

type Me = Agent | undefined;
type Runs = { onRun: (post: string, action: string) => void };

const isOn = ({ ended_at: ended }: Wait) => !ended;
/** The agents that a post waits for. */
export const awaited = ({ waits = [] }: Pick<Post, "waits">) => waits.filter(isOn).map(({ who }) => who);

/** An agent that a post names, in color while that waits for it. */
export function At({ children, wait, me }: { children: ReactNode; wait?: Wait; me?: Me }) {
  if (!wait || !isOn(wait)) return <b>{/^@A\d+$/.test(String(children)) ? <a href={`#/${String(children).slice(1)}`}>{children}</a> : children}</b>;
  const { who } = wait;
  return <a className={who.agent === me?.agent ? "at at--mine" : "at"} href={`#/${who.agent}`} title={`Waits for ${named(who)}`}>{children}</a>;
}

/** What stands in front of a post's words: that it ends something, or what it chose. */
export const did = ({ under, role, chose, completed }: Pick<Post, "under" | "role" | "chose" | "completed">) => (role || chose || completed) && <span className="did"><Check aria-hidden="true" />{completed?.map(({ id, title }) => (id === under ? "Closed" : `${id} ${title}`)).join(", ") || chose?.flatMap(({ words }) => words).join(", ") || (role === "outcome" ? "Closed" : "Ack")}</span>;

/** The works that a post blocks, or what it asks. */
export const Holds = ({ post: { blocks = [] } }: { post: Post }) => blocks.map(({ id, title }) => <p key={id} className="holds">Blocks <a className="number" href={`#/${id}`}>{id}</a> {title}</p>);

/** Ends the person's own part in what waits for them, without a word. */
export const Ends = ({ post: { id, yours }, writes, onRun }: Runs & { post: Post; /** The person writes a reply there, which has the same button. */ writes: boolean }) => yours && !writes && <Press variant="secondary" onClick={() => onRun(id, "ack")}>Ack</Press>;

/** Whom something waits for, in a line where nothing is pressed. */
export const WaitsFor = ({ agents, me }: { agents: Agent[]; me: Me }) => agents.length > 0 && <Quiet>waits for {agents.map((who) => short(who, me)).join(", ")}</Quiet>;

/** How a post stands while it is open: whom else it waits for, or that somebody has to close it. That it waits for the person is told by its color. */
export const Open = ({ post: { item, waits }, me }: { post: Pick<Post, "item" | "waits">; me: Me }) => (item && !item.ended_at ? <span className="open">Open</span> : <WaitsFor agents={awaited({ waits }).filter(({ agent }) => agent !== me?.agent)} me={me} />);

/** A post in a list: how it begins or where a word stands in it, who wrote it, when, and in which thread. */
export const PostRow = ({ post: { id, opens, agent, at, in: within, under, waits }, me }: { post: Extract<Listed, { kind: "post" }>; me: Me }) => (
  <Row place={id} title={<Words text={opens} />} marks={<WaitsFor agents={awaited({ waits })} me={me} />}><Quiet>{by(agent, me)}, <Time at={at} />, in {within ?? under}</Quiet></Row>
);

/** The pictures of the reactions there are. One without a picture is its word alone. */
const PICTURES: Record<string, string> = { looking: "👀", agree: "👍", thanks: "🙏" };

/** The reactions at a post, each with whose it is. A press adds the person's own, or takes it away. */
export function Reactions({ post: { id, reactions = [] }, me, onRun }: Runs & { post: Post; me: Me }) {
  const whose = (all: Reaction[], name: (who: Agent) => string) => all.map(({ who }) => name(who)).join(", ");
  return reactions.length > 0 && (
    <div className="reactions">
      {[...Map.groupBy(reactions, ({ word }) => word)].map(([word, all]) => {
        const own = all.some(({ who }) => who.agent === me?.agent);
        return <button key={word} type="button" className="reaction" aria-pressed={own} title={`${word}: ${whose(all, ({ name, title }) => name ?? title)}`} onClick={() => onRun(id, `react ${own ? "--off " : ""}${word}`)}>
          {PICTURES[word] ? <span role="img" aria-label={word}>{PICTURES[word]}</span> : word}<span className="reaction__whose">{whose(all, (who) => short(who, me))}</span>
        </button>;
      })}
    </div>
  );
}

/** Puts one of the `words` at a post as a reaction. */
export function React({ post: { id }, words, onRun }: Runs & { post: Post; words: string[] }) {
  return (
    <Menu label="React" sign={<SmilePlus />}>
      {words.map((word) => <button key={word} type="button" title={word} onClick={() => onRun(id, `react ${word}`)}>{PICTURES[word] ? <span role="img" aria-label={word}>{PICTURES[word]}</span> : word}</button>)}
    </Menu>
  );
}
