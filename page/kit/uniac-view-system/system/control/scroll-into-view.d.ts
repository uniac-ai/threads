import { type RefCallback } from "react";
export type Arrival = {
    shown: boolean;
    scrolled: boolean;
};
export declare function scrollOnArrival(arrival: Arrival, element: Pick<Element, "scrollIntoView">): void;
export declare function useScrollIntoViewOnMount<E extends Element = HTMLElement>(shown: boolean): RefCallback<E>;
