import type { ReactNode } from "react";
export type ProgressState = "running" | "done" | "failed";
export type ProgressProps = {
    state: ProgressState;
    label?: ReactNode;
    className?: string;
};
export declare function Progress({ state, label, className }: ProgressProps): import("react/jsx-runtime").JSX.Element;
