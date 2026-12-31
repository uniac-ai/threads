import { Choices } from "@uniac/ui-neo";
import { useState } from "react";
import type { Agent, Post, Question } from "../control/service";
import { AgentTile, Press } from "./parts";

type Me = Agent | undefined;
const isBy = (me: Me) => ({ agent }: Agent) => agent === me?.agent;
/** What the person chose at a question. */
const own = ({ options }: Question, me: Me) => options.filter(({ by }) => by.some(isBy(me))).map(({ words }) => words);

/** Whether a post still asks the person, or anybody who looks, to choose. */
export const asksOf = ({ questions = [], settled, waits = [], yours }: Pick<Post, "questions" | "settled" | "waits" | "yours">, me: Me) =>
  !settled && questions.some((one) => !one.closed && !own(one, me).length) && (yours || !waits.some(({ who }) => isBy(me)(who)));

/** The questions that stand in a post, each with its options to press and who chose what. Once the person has answered them all, each is one line, which a press opens again. */
export function Asks({ post, me, isOver, refused, onChoose }: { post: Post; me: Me; /** Nobody can choose any more. */ isOver: boolean; /** Why the last thing that the person did wasn't done, and at what. */ refused: { at: string; words: string } | null; onChoose: (question: string, options: string[]) => void }) {
  const [again, setAgain] = useState<string | null>(null);
  const isDone = isOver || !asksOf(post, me);
  return (
    <div className={isDone ? "asks asks--done" : "asks"}>
      {post.questions!.map((one) => (isDone && again !== one.id) || one.closed
        ? <Answered key={one.id} question={one} me={me} onOpen={isOver || one.closed ? undefined : () => setAgain(one.id)} />
        : <Ask key={`${one.id} ${own(one, me).join()} ${refused?.at === one.id}`} question={one} me={me} onChoose={(options) => { setAgain(null); if (options.join() !== own(one, me).join()) onChoose(one.id, options); }} />)}
      {post.questions!.some(({ id }) => id === refused?.at) && <p role="alert">Not done: {refused!.words}</p>}
    </div>
  );
}

const Says = ({ question: { id, question } }: { question: Question }) => <p className="ask__says">{question} <span className="number quiet">{id}</span></p>;

/** One question with its options. Where one can choose several, they go together. Of others a press chooses that one, and a second press on it, before the service has it, does nothing more. */
function Ask({ question, me, onChoose }: { question: Question; me: Me; onChoose: (options: string[]) => void }) {
  const { id, several, options } = question;
  const before = own(question, me);
  const [chosen, setChosen] = useState(before);
  const press = (words: string) => {
    if (several) return setChosen(chosen.includes(words) ? chosen.filter((one) => one !== words) : [...chosen, words]);
    if (chosen.includes(words) && !before.includes(words)) return;
    setChosen([words]);
    onChoose([words]);
  };
  return (
    <div className="ask">
      <Says question={question} />
      <div className="ask__options">
        <Choices label={question.question ?? id} several={several} onChoose={press} choices={options.map(({ words, by }) => {
          const others = by.filter((who) => !isBy(me)(who));
          return { words, pressed: chosen.includes(words), by: others.length > 0 && others.map((who) => <AgentTile key={who.agent} who={who} me={me} small />) };
        })} />
        {several && <Press variant="primary" disabled={[...chosen].sort().join() === [...before].sort().join()} onClick={() => onChoose(options.map(({ words }) => words).filter((one) => chosen.includes(one)))}>Choose</Press>}
      </div>
    </div>
  );
}

/** A question that is answered: what was chosen, and by whom. */
function Answered({ question, me, onOpen }: { question: Question; me: Me; onOpen?: () => void }) {
  const chosen = question.options.filter(({ by }) => by.length);
  return (
    <div className="ask ask--short">
      <Says question={question} />
      {chosen.map(({ words, by }) => <button key={words} type="button" className="ask__one" disabled={!onOpen} onClick={onOpen}>{words}{by.map((who) => <AgentTile key={who.agent} who={who} me={me} small />)}</button>)}
      {!chosen.length && <button type="button" className="ask__one quiet" disabled={!onOpen} onClick={onOpen}>{question.closed ? "called off" : question.options.map(({ words }) => words).join(" | ")}</button>}
    </div>
  );
}
