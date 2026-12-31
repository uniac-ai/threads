import type { ReactNode } from "react";
export type StageProps = {
    active: "first" | "second";
    first: ReactNode;
    second: ReactNode;
    className?: string;
};
export declare function Stage({ active, first, second, className }: StageProps): import("react/jsx-runtime").JSX.Element;
