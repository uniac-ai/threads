import { defineElement, useView } from "@uniac/view-system";
import { useState, type ReactNode } from "react";
import { several } from "./actions";
import { AgentsScreen } from "./agents";
import { go } from "./place";
import { useRead, type Agent, type Listed } from "./service";
import { ThreadsScreen } from "./threads";
import { TurnsScreen } from "./turns";
import { WorksScreen } from "./works";

const KINDS = { threads: ThreadsScreen, works: WorksScreen, agents: AgentsScreen, turns: TurnsScreen };
export type Kind = keyof typeof KINDS;

export const OpenElement = defineElement<{
  /** A number, or words and references that all that is found has. */
  sought: string;
  onSeek: (sought: string) => void;
  /** Goes to what has that number. */
  onGo: () => void;
  /** What has the words, by its kind. Without words there is none, and one goes through all of a `kind`. */
  found: { name: string; count: number; items: Listed[] }[] | undefined;
  kind: Kind;
  onKind: (kind: Kind) => void;
  all: ReactNode;
  me: Agent | undefined;
}, "threads/Open">("threads/Open");

const isReference = (word: string) => /^[a-z]{2,20}:./.test(word);
const isNumber = (words: string) => /^[tpwa]\d+$/i.test(words);

/** What one looked for last, so that one comes back to it. */
const last: { sought: string; kind: Kind } = { sought: "", kind: "threads" };

/** What there is of everybody's, to go to any of it: by its number, by words, or row by row. */
export function OpenScreen() {
  const [{ sought, kind }, set] = useState(last);
  const look = (next: Partial<typeof last>) => set({ ...Object.assign(last, next) });
  const words = several(sought);
  const query = new URLSearchParams([["text", words.filter((word) => !isReference(word)).join(" ")], ...words.filter(isReference).map((word) => ["ref", word]), ["closed", ""]]);
  const found = useRead<{ lists: { name: string; count: number; items: Listed[] }[] }>(`objects?${query}`).data?.lists;
  const [View, All] = [useView(OpenElement), KINDS[kind]];
  return (
    <View
      sought={sought} onSeek={(sought) => look({ sought })} onGo={() => { if (isNumber(sought.trim())) go(sought.trim().toUpperCase()); }}
      found={words.length ? found : undefined} kind={kind} onKind={(kind) => look({ kind })} all={<All />} me={useRead<Agent>("me").data}
    />
  );
}
