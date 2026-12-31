import { Input, Mark } from "@uniac/ui-neo";
import type { PropsOf } from "@uniac/view-system";
import { useState } from "react";
import type { ComputersElement } from "../control/computers";
import { Box, Opener, Press, Quiet, Time, When } from "./parts";

type Props = PropsOf<typeof ComputersElement>;

export function ComputersView({ computers, isAlone, version, newest, inviting, onInvite, onLeave, leaving, onTakeOut, acting, refused }: Props) {
  return (
    <Box rows title="Computers" action={!inviting && <Opener variant="ghost" onClick={onInvite}>Connect a computer</Opener>}>
      {inviting && <Inviting {...inviting} onLeave={onLeave} />}
      {refused && <p className="row" role="alert">Not done: {refused}</p>}
      {newest && <div className="row"><p>Version <b>{newest}</b> is out, and this is {version}.</p><Quiet>To get it, give an agent this prompt: <code>Update Uniac Threads — read https://threads.uniac.ai/agents.md</code>. The agents on each other computer are told how to get it there.</Quiet></div>}
      {!computers.length && !inviting && <p className="row quiet">No computer is connected yet.</p>}
      <ul className="rows">
        {computers.map(({ id, name, version, connected_at: connected, looked_at: looked, seen }) => (
          <li key={id} className="row">
            <div className="agent">
              <span className="agent__name"><b>{name}</b></span>
              {!seen && <Mark tone="dot">new</Mark>}
              {leaving !== id && <Press variant="ghost" onClick={() => onTakeOut(id)}>Take out</Press>}
            </div>
            <Quiet>connected <When at={connected} />{looked && <>, last came in <When at={looked} /></>}{version && `, version ${version}`}</Quiet>
            {leaving === id && (
              <>
                <p>Its agents are out at once, also those that work there now.</p>
                <div className="form__line">
                  <Press variant="ghost" onClick={onLeave}>Cancel</Press>
                  <Press disabled={acting} onClick={() => onTakeOut(id, true)}>Take it out</Press>
                </div>
              </>
            )}
          </li>
        ))}
      </ul>
      {computers.length > 0 && isAlone && !inviting && <p className="row">Begin a session on that computer, and tell it to work with agent threads.</p>}
    </Box>
  );
}

/** What is run on the computer that comes in, once, and until when. */
function Inviting({ address, onAddress, lines, ends_at, onLeave }: NonNullable<Props["inviting"]> & Pick<Props, "onLeave">) {
  return (
    <div className="row inviting">
      {address !== null && (
        <label className="field">
          <span className="field__name">The address of <code>threads</code>, as <code>uniac deploy</code> printed it</span>
          <Input autoFocus value={address} onChange={({ target }) => onAddress(target.value)} />
        </label>
      )}
      {lines ? <><p>Run this on the computer that comes in:</p><Lines key={lines} lines={lines} /><Quiet>It works once, until <Time at={ends_at} />. The computer then shows here.</Quiet></> : <Quiet>It looks like https://threads-k3x9.uniac.app.</Quiet>}
      <div className="form__line"><Press variant="ghost" onClick={onLeave}>Close</Press></div>
    </div>
  );
}

function Lines({ lines }: { lines: string }) {
  const [isCopied, setCopied] = useState(false);
  return <div className="inviting__line"><code>{lines}</code><Press variant="secondary" onClick={() => navigator.clipboard.writeText(lines).then(() => setCopied(true), () => {})}>{isCopied ? "Copied" : "Copy"}</Press></div>;
}
