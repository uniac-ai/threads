export type ConnectionEntry<H, S> = {
    key: string;
    open: (report: (state: S) => void) => H;
};
export type Connection<H, S> = {
    handle: H;
    state: S | undefined;
};
export declare function connections<H extends {
    close(): void;
}, S>(): {
    read: () => ReadonlyMap<string, Connection<H, S>>;
    subscribe: (notify: () => void) => () => void;
    sync(entries: readonly ConnectionEntry<H, S>[]): void;
    closeAll(): void;
};
export declare function useConnections<H extends {
    close(): void;
}, S>(entries: readonly ConnectionEntry<H, S>[]): ReadonlyMap<string, Connection<H, S>>;
