import type { PropsOf } from "@uniac/view-system";
import type { ThreadsElement } from "../control/threads";
import { Box, Creates, List, Quiet, ThreadRow, Waiting } from "./parts";

export function ThreadsView({ threads = [], found, onBegin, form }: PropsOf<typeof ThreadsElement>) {
  return (
    <>
      {form ? <Box title="Begin a thread">{form}</Box> : <Creates onClick={onBegin}>New thread</Creates>}
      <List>{threads.map((thread) => <ThreadRow key={thread.id} thread={thread} marks={<Waiting at={thread} />} />)}</List>
      {found !== undefined && found > threads.length && <Quiet>The first {threads.length} of {found}. Words find the others.</Quiet>}
    </>
  );
}
