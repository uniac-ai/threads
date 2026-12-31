import type { InputHTMLAttributes, ReactNode, Ref } from "react";
export type InputProps = InputHTMLAttributes<HTMLInputElement> & {
    icon?: ReactNode;
    kbd?: string;
    ref?: Ref<HTMLInputElement>;
};
export declare function Input({ icon, kbd, className, ref, ...props }: InputProps): import("react/jsx-runtime").JSX.Element;
