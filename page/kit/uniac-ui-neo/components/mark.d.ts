import type { ReactNode } from "react";
export type MarkProps = {
    tone: "count" | "call" | "new" | "dot";
    children: ReactNode;
};
export declare function Mark({ tone, children }: MarkProps): import("react/jsx-runtime").JSX.Element;
