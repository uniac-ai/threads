import type { ReactNode } from "react";
export type TileProps = {
    own?: boolean;
    small?: boolean;
    children: ReactNode;
};
export declare function Tile({ own, small, children }: TileProps): import("react/jsx-runtime").JSX.Element;
