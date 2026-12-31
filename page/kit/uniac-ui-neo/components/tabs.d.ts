export type TabItem = {
    id: string;
    label: string;
    count?: number;
    align?: "start" | "end";
};
export type TabsProps = {
    items: TabItem[];
    active: string;
    onChange: (id: string) => void;
    variant?: "underline" | "framed" | "boxed";
    className?: string;
};
export declare function Tabs({ items, active, onChange, variant, className, }: TabsProps): import("react/jsx-runtime").JSX.Element;
