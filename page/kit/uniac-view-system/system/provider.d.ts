import { type ReactNode } from "react";
import type { AnyElementDef, ViewOf } from "./element";
import type { ViewSet } from "./view-set";
export declare function UiProvider({ views, children, }: {
    views: ViewSet;
    children: ReactNode;
}): import("react/jsx-runtime").JSX.Element;
export declare function useView<D extends AnyElementDef>(def: D): ViewOf<D>;
