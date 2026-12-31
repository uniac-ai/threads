import { useLayoutEffect, useRef } from "react";
export function focusedOutside(focused, panel, page) {
    if (focused === page || panel?.contains(focused))
        return null;
    return focused;
}
export function returnFocus(opener, panel, focused, page) {
    if (opener === null || opener === page || !opener.isConnected)
        return;
    if (focusedOutside(focused, panel, page) !== null)
        return;
    opener.focus();
}
const outside = (panel) => {
    const focused = focusedOutside(document.activeElement, panel, document.body);
    return focused instanceof HTMLElement ? focused : null;
};
export function useReturnFocus(subject) {
    const panel = useRef(null);
    const opener = useRef(null);
    const closed = useRef(null);
    useLayoutEffect(() => {
        if (subject !== null) {
            const shown = panel.current;
            return () => {
                closed.current = shown;
                opener.current = outside(shown) ?? opener.current;
            };
        }
        if (closed.current) {
            returnFocus(opener.current, closed.current, document.activeElement, document.body);
        }
        return () => {
            opener.current = outside(null);
        };
    }, [subject]);
    return panel;
}
