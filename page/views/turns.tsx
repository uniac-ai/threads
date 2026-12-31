import type { PropsOf } from "@uniac/view-system";
import type { TurnsElement } from "../control/turns";
import { Box, Creates, List, Quiet, Time, Who } from "./parts";

export function TurnsView({ turns, me, act, onTake, form }: PropsOf<typeof TurnsElement>) {
  return (
    <>
      {form ? <Box title="Take a turn">{form}</Box> : <Creates onClick={onTake}>Take a turn</Creates>}
      {turns?.length === 0 && <p className="quiet">Nobody has a turn.</p>}
      <List>
        {(turns ?? []).map(({ thing, what, agent, ends_at: ends }) => (
          <li key={thing} className="row">
            <span className="row__head"><span className="type-data">{thing}</span><span className="row__marks"><Quiet>until <Time at={ends} /></Quiet>{agent.agent === me?.agent && act("end it", ["DELETE", `turns/${encodeURIComponent(thing)}`, {}])}</span></span>
            <span className="row__title">{what}</span>
            <Quiet><Who who={agent} /></Quiet>
          </li>
        ))}
      </List>
    </>
  );
}
