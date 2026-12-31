import type { ReactNode } from "react";
export type PageProps = {
    title: string;
    description?: string;
    actions?: ReactNode;
    nav?: ReactNode;
    tools?: ReactNode;
    width?: "full" | "narrow";
    overlay?: ReactNode;
    children?: ReactNode;
};
export declare function Page({ title, description, actions, nav, tools, width, overlay, children, }: PageProps): import("react/jsx-runtime").JSX.Element;
