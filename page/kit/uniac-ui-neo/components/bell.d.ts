import type { ReactNode } from "react";
export type BellProps = {
    label: string;
    count?: string;
    open: boolean;
    onToggle: () => void;
    onClose: () => void;
    children?: ReactNode;
};
export declare function Bell({ label, count, open, onToggle, onClose, children }: BellProps): import("react/jsx-runtime").JSX.Element;
