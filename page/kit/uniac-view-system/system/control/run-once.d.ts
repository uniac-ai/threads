export type RunState<T> = {
    status: "running";
} | {
    status: "done";
    value: T;
} | {
    status: "failed";
    error: unknown;
};
export declare function run<T>(task: () => Promise<T>): {
    read: () => RunState<T>;
    subscribe: (notify: () => void) => () => void;
};
export declare function useRunOnce<T>(task: () => Promise<T>): RunState<T>;
