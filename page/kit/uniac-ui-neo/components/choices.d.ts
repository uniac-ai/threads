import type { ReactNode } from "react";
export type Choice = {
    words: string;
    pressed?: boolean;
    by?: ReactNode;
};
export type ChoicesProps = {
    label: string;
    choices: Choice[];
    several?: boolean;
    onChoose?: (words: string) => void;
};
export declare function Choices({ label, choices, several, onChoose }: ChoicesProps): import("react/jsx-runtime").JSX.Element;
