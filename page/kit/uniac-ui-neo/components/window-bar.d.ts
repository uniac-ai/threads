import type { ReactNode } from "react";
export type WindowBarProps = {
    title: string;
    icon?: ReactNode;
    onClose: () => void;
    closeLabel?: string;
    className?: string;
};
export declare function WindowBar({ title, icon, onClose, closeLabel, className, }: WindowBarProps): import("react/jsx-runtime").JSX.Element;
