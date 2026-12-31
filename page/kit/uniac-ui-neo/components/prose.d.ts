import type { ReactNode } from "react";
export type ProseProps = {
    small?: boolean;
    quiet?: boolean;
    children: ReactNode;
};
export declare function Prose({ small, quiet, children }: ProseProps): import("react/jsx-runtime").JSX.Element;
