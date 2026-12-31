import { type PointerEvent } from "react";
export type DialogControl = {
    scrim: {
        onPointerDown: (event: PointerEvent<HTMLDivElement>) => void;
    };
};
export declare function useDialogControl({ open, onClose, }: {
    open: boolean;
    onClose: () => void;
}): DialogControl;
