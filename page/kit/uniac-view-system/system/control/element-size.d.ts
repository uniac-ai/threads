import { type RefCallback } from "react";
export type Size = {
    width: number;
    height: number;
};
export declare function observeSize(element: Element, report: (size: Size) => void): () => void;
export declare function useElementSize<E extends Element = HTMLElement>(): Size & {
    ref: RefCallback<E>;
};
