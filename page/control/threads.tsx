import { defineElement, useView } from "@uniac/view-system";
import { useState, type ReactNode } from "react";
import { go } from "./place";
import { useRead, type Found } from "./service";
import { Writing } from "./writing";

export const ThreadsElement = defineElement<{
  threads: Found[] | undefined;
  /** How many there are, of which these are the first. */
  found: number | undefined;
  onBegin: () => void;
  /** Where a new one is written. */
  form: ReactNode;
}, "threads/Threads">("threads/Threads");

export function ThreadsScreen() {
  const [begins, setBegins] = useState(false);
  const { data } = useRead<{ threads: Found[]; found: number }>("threads");
  const View = useView(ThreadsElement);
  const leave = (made?: string) => { setBegins(false); if (made) go(made); };
  return <View threads={data?.threads} found={data?.found} onBegin={() => setBegins(true)} form={begins && <Writing place="nothing" begin={{ acts: [{ action: "open", fields: {} }], text: "" }} onLeave={(made) => leave(made?.thread?.id)} />} />;
}
