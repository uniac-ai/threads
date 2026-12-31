import { useSyncExternalStore } from "react";

/** What the page shows is in its address, after the #. */
const subscribe = (notify: () => void) => {
  addEventListener("hashchange", notify);
  return () => removeEventListener("hashchange", notify);
};

export const usePlace = () => useSyncExternalStore(subscribe, () => location.hash.replace(/^#\/?/, "") || "inbox");

/** Whether the page is at most so wide. */
export function within(width: number) {
  const media = matchMedia(`(max-width: ${width}px)`);
  const matches = () => media.matches;
  const onTurned = (turned: () => void) => {
    media.addEventListener("change", turned);
    return () => media.removeEventListener("change", turned);
  };
  return () => useSyncExternalStore(onTurned, matches, matches);
}
/** Whether there is room for a list or for what one opens from it, and not for both. The styles ask the same. */
export const useAlone = within(899);

export const go = (place: string) => {
  location.hash = `/${place}`;
};
