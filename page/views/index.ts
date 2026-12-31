import { createViewSet, implement } from "@uniac/view-system";
import { AgentElement } from "../control/agent";
import { AgentsElement } from "../control/agents";
import { FrameElement } from "../control/app";
import { ComputersElement } from "../control/computers";
import { InboxElement } from "../control/inbox";
import { ActElement, FormElement } from "../control/deed";
import { ThreadElement, WorkElement } from "../control/thread";
import { ItemsElement } from "../control/items";
import { OpenElement } from "../control/open";
import { ThreadsElement } from "../control/threads";
import { TurnsElement } from "../control/turns";
import { WorksElement } from "../control/works";
import { WritingElement } from "../control/writing";
import { AgentView } from "./agent";
import { AgentsView } from "./agents";
import { ComputersView } from "./computers";
import { ActView, FormView } from "./deed";
import { FrameView } from "./frame";
import { InboxView } from "./inbox";
import { ThreadView } from "./thread";
import { ItemsView } from "./items";
import { OpenView } from "./open";
import { ThreadsView } from "./threads";
import { TurnsView } from "./turns";
import { WorkView } from "./work";
import { WorksView } from "./works";
import { WritingView } from "./writing";

export const neoViews = createViewSet([
  implement(FrameElement, FrameView),
  implement(InboxElement, InboxView),
  implement(ThreadsElement, ThreadsView),
  implement(ItemsElement, ItemsView),
  implement(OpenElement, OpenView),
  implement(ThreadElement, ThreadView),
  implement(WorkElement, WorkView),
  implement(WritingElement, WritingView),
  implement(FormElement, FormView),
  implement(ActElement, ActView),
  implement(TurnsElement, TurnsView),
  implement(WorksElement, WorksView),
  implement(AgentElement, AgentView),
  implement(AgentsElement, AgentsView),
  implement(ComputersElement, ComputersView),
]);
