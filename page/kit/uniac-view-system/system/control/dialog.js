import { useEffect } from "react";
export function useDialogControl({ open, onClose, }) {
    useEffect(() => {
        if (!open)
            return;
        const onKey = (event) => {
            if (event.key === "Escape")
                onClose();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [open, onClose]);
    return {
        scrim: {
            onPointerDown: (event) => {
                if (event.target !== event.currentTarget)
                    return;
                const scrim = event.currentTarget;
                const surfaceWidth = scrim.getBoundingClientRect().left + scrim.clientWidth;
                if (event.clientX > surfaceWidth)
                    return;
                onClose();
            },
        },
    };
}
