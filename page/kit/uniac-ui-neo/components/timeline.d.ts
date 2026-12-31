import type { ReactNode, Ref } from "react";
export declare function Timeline({ children }: {
    children: ReactNode;
}): import("react/jsx-runtime").JSX.Element;
export type TimelineEntryProps = {
    tile: ReactNode;
    call?: boolean;
    ref?: Ref<HTMLLIElement>;
    children: ReactNode;
};
export declare function TimelineEntry({ tile, call, ref, children }: TimelineEntryProps): import("react/jsx-runtime").JSX.Element;
export type TimelineNoteProps = {
    note: ReactNode;
    onOpen?: (open: boolean) => void;
    open?: boolean;
    ref?: Ref<HTMLLIElement>;
    children?: ReactNode;
};
export declare function TimelineNote({ note, onOpen, open, ref, children }: TimelineNoteProps): import("react/jsx-runtime").JSX.Element;
export declare function TimelineDay({ children }: {
    children: ReactNode;
}): import("react/jsx-runtime").JSX.Element;
export declare function TimelineNew({ children }: {
    children: ReactNode;
}): import("react/jsx-runtime").JSX.Element;
