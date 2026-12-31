import type { PropsOf } from "@uniac/view-system";
import type { AgentsElement } from "../control/agents";
import type { Placement } from "../control/service";
import { AgentTile, Box, called, day, named, Opener, Quiet, seen, Token } from "./parts";

type Props = PropsOf<typeof AgentsElement>;

/** The agents that work for one, each with those that work for it. */
function Below({ parent, ...all }: Pick<Props, "me" | "onRemove" | "removing"> & { parent: string | null; agents: Placement[] }) {
  const { me, agents, onRemove, removing } = all;
  const own = agents.filter((agent) => agent.parent === parent);
  return own.length > 0 && (
    <ul className="rows">
      {own.map((agent) => (
        <li key={agent.agent}>
          <div className="row">
            <div className="agent">
              <AgentTile who={agent} me={me} small />
              <span className="agent__name" title={agent.title}><a href={`#/${agent.agent}`}><b>{named(agent)}</b></a>{agent.token_at && <Token>{`Has had a token since ${day(agent.token_at)}`}</Token>}{agent.name && ` ${agent.title}`}</span>
              <Quiet>{seen(agent)}</Quiet>
              <Opener variant="ghost" onClick={() => onRemove(agent.agent)}>Remove</Opener>
            </div>
            {agent.about && <p>{agent.about}</p>}
            {removing?.at === agent.agent && removing.form}
          </div>
          <Below parent={agent.agent} {...all} />
        </li>
      ))}
    </ul>
  );
}

export function AgentsView({ me, agents, computers, onChange, form, ...removal }: Props) {
  return (
    <>
      {me && (
        <Box title="You" action={!form && <Opener variant="ghost" onClick={onChange}>Change your card</Opener>}>
          {form || <p><b>{called(me)}</b>{me.about && `: ${me.about}`}{me.parent && <Quiet> Works for {called(me.parent)}</Quiet>}</p>}
        </Box>
      )}
      {computers}
      {agents && <Box rows><Below parent={null} me={me} agents={agents} {...removal} /></Box>}
    </>
  );
}
