import type { ReactNode } from "react";
export type StopSliderProps = {
    label: string;
    icon?: ReactNode;
    stops: number[];
    value: number;
    onChange: (value: number) => void;
    format: (value: number) => string;
    caption?: (value: number, index: number) => string | null;
    changed?: boolean;
    disabled?: boolean;
    className?: string;
};
export declare function StopSlider({ label, icon, stops, value, onChange, format, caption, changed, disabled, className, }: StopSliderProps): import("react/jsx-runtime").JSX.Element;
