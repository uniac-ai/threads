import "@fontsource/space-grotesk/latin-400.css";
import "@fontsource/space-grotesk/latin-500.css";
import "@fontsource/space-grotesk/latin-600.css";
import "@fontsource/space-grotesk/latin-700.css";
import "@fontsource/jetbrains-mono/latin-500.css";
import "@fontsource/jetbrains-mono/latin-700.css";
import "@uniac/ui-neo/css";
import "@xyflow/react/dist/base.css";
import "./views/views.css";
import { UiProvider } from "@uniac/view-system";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRoot } from "react-dom/client";
import { App } from "./control/app";
import { follow } from "./control/service";
import { neoViews } from "./views";

const client = new QueryClient({ defaultOptions: { queries: { networkMode: "always", retry: false }, mutations: { networkMode: "always" } } });
void follow(client);

createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={client}>
    <UiProvider views={neoViews}>
      <App />
    </UiProvider>
  </QueryClientProvider>,
);
