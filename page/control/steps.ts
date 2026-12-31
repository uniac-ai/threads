import { useSyncExternalStore } from "react";
import { inStorage } from "./kept";

/** Something that one put aside on this device, or left there, for as long as one likes. The line of a thread sets its own anew by itself, so only what `use`s it is drawn again for it. */
function aside(key: string) {
  let is = false;
  inStorage((storage) => { is = storage.getItem(key) !== null; });
  const told = new Set<() => void>();
  const now = () => is;
  const onSet = (tell: () => void) => {
    told.add(tell);
    return () => told.delete(tell);
  };
  return {
    is: now,
    use: () => useSyncExternalStore(onSet, now),
    set: (next: boolean) => {
      is = next;
      inStorage((storage) => (next ? storage.setItem(key, "") : storage.removeItem(key)));
      for (const tell of told) tell();
    },
  };
}

/** The steps of replies. */
export const steps = aside("threads:flat");
/** The heads of all that one is reading in, but the first. */
export const bars = aside("threads:one-bar");
/** What is told of a thread as a whole stands beside each thread. */
export const pin = aside("threads:pinned");
