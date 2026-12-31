import { type ReactNode } from "react";
export type LayoutProps = {
    side?: ReactNode;
    corner?: ReactNode;
    stripEnd?: ReactNode;
    children: ReactNode;
};
export declare function Layout({ side, corner, stripEnd, children }: LayoutProps): import("react/jsx-runtime").JSX.Element;
export declare function Strip({ className, children, }: {
    className?: string;
    children: ReactNode;
}): import("react/jsx-runtime").JSX.Element;
