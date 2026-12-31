import type { ComponentType } from "react";
declare const viewProps: unique symbol;
export interface ElementDef<P, N extends string = string> {
    readonly name: N;
    readonly [viewProps]?: P;
}
export declare function defineElement<P, N extends string = string>(name: N): ElementDef<P, N>;
export type AnyElementDef = ElementDef<unknown, string>;
export type PropsOf<D extends AnyElementDef> = D extends ElementDef<infer P, string> ? P : never;
export type ViewOf<D extends AnyElementDef> = ComponentType<PropsOf<D>>;
export {};
