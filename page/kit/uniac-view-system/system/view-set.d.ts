import type { ComponentType } from "react";
import type { AnyElementDef, ViewOf } from "./element";
export type Implementation<D extends AnyElementDef = AnyElementDef> = {
    readonly def: D;
    readonly view: ViewOf<D>;
};
export declare function implement<D extends AnyElementDef>(def: D, view: ViewOf<D>): Implementation<D>;
declare const implementedNames: unique symbol;
export type ViewSet<N extends string = never> = {
    readonly views: ReadonlyMap<string, ComponentType<never>>;
    readonly [implementedNames]?: (names: N) => void;
};
export type Covering<Defs extends readonly AnyElementDef[]> = ViewSet<Defs[number]["name"]>;
type NamesOf<Impls extends readonly Implementation[]> = Impls[number]["def"]["name"];
export declare function createViewSet<const Impls extends readonly Implementation[]>(implementations: Impls): ViewSet<NamesOf<Impls>>;
export declare function extendViewSet<BaseNames extends string, const Impls extends readonly Implementation[]>(base: ViewSet<BaseNames>, implementations: Impls): ViewSet<BaseNames | NamesOf<Impls>>;
export {};
