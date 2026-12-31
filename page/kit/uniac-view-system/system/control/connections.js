import { useEffect, useState, useSyncExternalStore } from "react";
export function connections() {
    let held = new Map();
    const listeners = new Set();
    const publish = (next) => {
        held = next;
        for (const notify of listeners)
            notify();
    };
    const connect = ({ key, open }) => {
        let first;
        let handle = null;
        handle = open((state) => {
            if (handle === null)
                first = state;
            else if (held.get(key)?.handle === handle)
                publish(new Map(held).set(key, { handle, state }));
        });
        return { handle, state: first };
    };
    return {
        read: () => held,
        subscribe: (notify) => {
            listeners.add(notify);
            return () => {
                listeners.delete(notify);
            };
        },
        sync(entries) {
            const wanted = new Set(entries.map((entry) => entry.key));
            const gone = [...held].filter(([key]) => !wanted.has(key));
            const next = new Map([...held].filter(([key]) => wanted.has(key)));
            for (const [, { handle }] of gone)
                handle.close();
            const opening = entries.filter((entry) => !next.has(entry.key));
            for (const entry of opening)
                next.set(entry.key, connect(entry));
            if (gone.length > 0 || opening.length > 0)
                publish(next);
        },
        closeAll() {
            const gone = [...held.values()];
            if (gone.length === 0)
                return;
            publish(new Map());
            for (const { handle } of gone)
                handle.close();
        },
    };
}
export function useConnections(entries) {
    const [{ sync, closeAll, subscribe, read }] = useState(() => connections());
    useEffect(() => sync(entries), [entries.map((entry) => entry.key).join("\n")]);
    useEffect(() => closeAll, []);
    return useSyncExternalStore(subscribe, read, read);
}
