import type { ComponentProps, MouseEvent } from "react";
export declare function Table({ className, ...props }: ComponentProps<"table">): import("react/jsx-runtime").JSX.Element;
export declare function TableHeader(props: ComponentProps<"thead">): import("react/jsx-runtime").JSX.Element;
export declare function TableBody(props: ComponentProps<"tbody">): import("react/jsx-runtime").JSX.Element;
export type TableRowProps = Omit<ComponentProps<"tr">, "onClick"> & {
    onClick?: (event: MouseEvent<HTMLTableRowElement>) => void;
};
export declare function TableRow({ className, onClick, ...props }: TableRowProps): import("react/jsx-runtime").JSX.Element;
export declare function TableHead(props: ComponentProps<"th">): import("react/jsx-runtime").JSX.Element;
export declare function TableCell(props: ComponentProps<"td">): import("react/jsx-runtime").JSX.Element;
