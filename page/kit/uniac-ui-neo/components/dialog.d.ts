import type { ReactNode } from "react";
export type DialogProps = {
    open: boolean;
    title: string;
    onClose: () => void;
    footer?: ReactNode;
    children: ReactNode;
};
export declare function Dialog(props: DialogProps): import("react").ReactPortal | null;
