import type { ReactNode } from "react";
export type KeyValueRow = {
    key: string;
    value: ReactNode;
};
export type KeyValueProps = {
    rows: KeyValueRow[];
    className?: string;
};
export declare function KeyValue({ rows, className }: KeyValueProps): import("react/jsx-runtime").JSX.Element;
