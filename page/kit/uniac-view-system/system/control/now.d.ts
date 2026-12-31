export declare function clock(everyMs: number | null): {
    read: () => number;
    subscribe: (notify: () => void) => () => void;
};
export declare function useNow(everyMs: number | null): number;
