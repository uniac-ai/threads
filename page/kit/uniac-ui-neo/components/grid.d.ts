import type { ReactNode } from "react";
export type GridProps = {
    variant?: "cards" | "halves";
    children: ReactNode;
};
export declare function Grid({ variant, children }: GridProps): import("react/jsx-runtime").JSX.Element;
