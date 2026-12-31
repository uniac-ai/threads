import { type PointerEvent, type ReactNode } from "react";
export declare function useTooltip(label: string | undefined, placement?: "above" | "right", delayMs?: number): {
    tooltipHandlers: {
        onPointerEnter?: (event: PointerEvent<HTMLElement>) => void;
        onPointerLeave?: () => void;
    };
    tooltipNode: ReactNode;
};
