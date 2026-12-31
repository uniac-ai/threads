import { type RefObject } from "react";
export type Opener = Pick<HTMLElement, "isConnected" | "focus">;
type Panel<N> = {
    contains(node: N | null): boolean;
} | null;
export declare function focusedOutside<N extends object>(focused: N | null, panel: Panel<N>, page: N): N | null;
export declare function returnFocus<N extends object>(opener: (N & Opener) | null, panel: Panel<N>, focused: N | null, page: N): void;
export declare function useReturnFocus<E extends HTMLElement = HTMLElement>(subject: string | null): RefObject<E | null>;
export {};
