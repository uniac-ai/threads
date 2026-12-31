import { useState, useSyncExternalStore } from "react";
export function run(task) {
    let state = { status: "running" };
    let started = false;
    const listeners = new Set();
    const settle = (next) => {
        state = next;
        for (const notify of listeners)
            notify();
    };
    return {
        read: () => state,
        subscribe: (notify) => {
            listeners.add(notify);
            if (!started) {
                started = true;
                new Promise((resolve) => resolve(task())).then((value) => settle({ status: "done", value }), (error) => settle({ status: "failed", error }));
            }
            return () => {
                listeners.delete(notify);
            };
        },
    };
}
export function useRunOnce(task) {
    const [{ subscribe, read }] = useState(() => run(task));
    return useSyncExternalStore(subscribe, read, read);
}
