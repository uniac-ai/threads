import type { ReactNode } from "react";
export type SideBarItem = {
    key: string;
    label: string;
    icon?: ReactNode;
    active?: boolean;
};
export type SideBarProps = {
    brand?: ReactNode;
    onBrandPress?: () => void;
    items: SideBarItem[];
    onPress: (key: string) => void;
};
export declare function SideBar({ brand, onBrandPress, items, onPress }: SideBarProps): import("react/jsx-runtime").JSX.Element;
