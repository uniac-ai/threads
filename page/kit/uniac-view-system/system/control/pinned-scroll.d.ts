import { type RefCallback } from "react";
export type Reach = Pick<Element, "scrollHeight" | "scrollTop" | "clientHeight">;
export type Left<T> = {
    seen: T;
} | null;
export declare function atEnd(pane: Reach): boolean;
export declare function toEnd(pane: Reach): number;
export declare function fellShort(pane: Reach, put: number): boolean;
export declare function afterScroll<T>(held: Left<T>, pane: Reach, newest: T): Left<T>;
export declare function usePinnedScroll<T>(last: T): {
    ref: RefCallback<HTMLElement>;
    seen: T;
    pin: () => void;
};
