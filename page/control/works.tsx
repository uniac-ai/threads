import { defineElement, useView } from "@uniac/view-system";
import { useState, type ReactNode } from "react";
import { Form } from "./deed";
import { ADD, BEGIN, GIVE, type Spot } from "./deeds";
import { useItems } from "./items";
import { useRead, type Agent, type Work } from "./service";

export const WorksElement = defineElement<{
  /** What all agents are at work on, what moved on last first. */
  works: Work[] | undefined;
  /** Which of them the person is part of. */
  followed: string[];
  me: Agent | undefined;
  /** What ended is shown instead. */
  ended: boolean;
  onEnded: (ended: boolean) => void;
  onBegin: () => void;
  /** Where one is begun. */
  form: ReactNode;
}, "threads/Works">("threads/Works");

export function WorksScreen() {
  const [ended, setEnded] = useState(false);
  const [begins, setBegins] = useState(false);
  const View = useView(WorksElement);
  return (
    <View
      works={useRead<{ works: Work[] }>(ended ? "works?ended" : "works").data?.works} followed={(useItems() ?? []).map(({ id }) => id)} me={useRead<Agent>("me").data} ended={ended} onEnded={setEnded} onBegin={() => setBegins(true)}
      form={begins && <Form deed={BEGIN} given={{}} onLeave={() => setBegins(false)} />}
    />
  );
}

/** Gives a work to an agent. */
export const Giving = ({ work, onLeave }: { work: Work; onLeave: () => void }) => <Form deed={GIVE(work.id)} given={{}} onLeave={onLeave} />;

/** Puts a step into a work. In one that somebody else does it is for that one. */
export const Adding = ({ spot, whole, me, onLeave }: { spot: Spot; whole: Work; me: Agent | undefined; onLeave: () => void }) => <Form deed={ADD(spot)} given={whole.agent.agent === me?.agent ? {} : { "who does it": whole.agent.agent }} onLeave={onLeave} />;
