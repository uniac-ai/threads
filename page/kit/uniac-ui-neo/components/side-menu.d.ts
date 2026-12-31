import type { ReactNode } from "react";
export type MenuLayoutProps = {
    menu: ReactNode;
    over?: boolean;
    children: ReactNode;
};
export declare function MenuLayout({ menu, over, children }: MenuLayoutProps): import("react/jsx-runtime").JSX.Element;
export type SideMenuItem = {
    key: string;
    href: string;
    label: string;
    icon: ReactNode;
    count?: number;
    isNew?: boolean;
    active?: boolean;
    on?: "narrow" | "wide";
};
export type SideMenuProps = {
    brand: ReactNode;
    name: string;
    end?: ReactNode;
    items: SideMenuItem[];
    children?: ReactNode;
};
export declare function SideMenu({ brand, name, end, items, children }: SideMenuProps): import("react/jsx-runtime").JSX.Element;
export type SideMenuListProps = {
    title: string;
    action?: ReactNode;
    children: ReactNode;
};
export declare function SideMenuList({ title, action, children }: SideMenuListProps): import("react/jsx-runtime").JSX.Element;
export type SideMenuEntryProps = {
    href: string;
    code: string;
    title: string;
    mark?: ReactNode;
    active?: boolean;
};
export declare function SideMenuEntry({ href, code, title, mark, active }: SideMenuEntryProps): import("react/jsx-runtime").JSX.Element;
