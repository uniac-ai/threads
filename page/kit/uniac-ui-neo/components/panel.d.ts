import type { MouseEvent, ReactNode } from "react";
export type PanelProps = {
    title?: string;
    icon?: ReactNode;
    action?: ReactNode;
    raised?: boolean;
    alert?: boolean;
    flush?: boolean;
    onClick?: (event: MouseEvent<HTMLButtonElement>) => void;
    className?: string;
    children?: ReactNode;
};
export declare function Panel({ title, icon, action, raised, alert, flush, onClick, className, children, }: PanelProps): import("react/jsx-runtime").JSX.Element;
