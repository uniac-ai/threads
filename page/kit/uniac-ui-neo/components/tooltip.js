import { jsx as _jsx } from "react/jsx-runtime";
import { useRef, useState, } from "react";
import { createPortal } from "react-dom";
import { cx } from "@uniac/view-system";
export function useTooltip(label, placement = "above", delayMs = 0) {
    const [at, setAt] = useState(null);
    const timer = useRef(null);
    const disarm = () => {
        if (timer.current !== null)
            clearTimeout(timer.current);
        timer.current = null;
    };
    if (label === undefined) {
        return { tooltipHandlers: {}, tooltipNode: null };
    }
    return {
        tooltipHandlers: {
            onPointerEnter: (event) => {
                const box = event.currentTarget.getBoundingClientRect();
                const position = placement === "above"
                    ? { x: box.left + box.width / 2, y: box.top }
                    : { x: box.right, y: box.top + box.height / 2 };
                disarm();
                if (delayMs <= 0) {
                    setAt(position);
                    return;
                }
                timer.current = setTimeout(() => setAt(position), delayMs);
            },
            onPointerLeave: () => {
                disarm();
                setAt(null);
            },
        },
        tooltipNode: at &&
            createPortal(_jsx("span", { "aria-hidden": "true", className: cx("ui-tooltip", `ui-tooltip--${placement}`), style: { left: at.x, top: at.y }, children: label }), document.body),
    };
}
