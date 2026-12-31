import { useMemo, useSyncExternalStore } from "react";
export function clock(everyMs) {
    let now = Date.now();
    return {
        read: () => now,
        subscribe: (notify) => {
            if (everyMs === null)
                return () => { };
            const timer = setInterval(() => {
                now = Date.now();
                notify();
            }, everyMs);
            return () => clearInterval(timer);
        },
    };
}
export function useNow(everyMs) {
    const { subscribe, read } = useMemo(() => clock(everyMs), [everyMs]);
    return useSyncExternalStore(subscribe, read, read);
}
