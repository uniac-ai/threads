import { useCallback, useLayoutEffect, useRef, useState } from "react";
const SLACK = 8;
export function atEnd(pane) {
    return pane.scrollHeight - pane.scrollTop - pane.clientHeight < SLACK;
}
export function toEnd(pane) {
    pane.scrollTop = pane.scrollHeight;
    return Math.max(0, pane.scrollHeight - pane.clientHeight);
}
export function fellShort(pane, put) {
    return !atEnd(pane) && pane.scrollTop >= put - 1;
}
export function afterScroll(held, pane, newest) {
    if (atEnd(pane))
        return null;
    return held ?? { seen: newest };
}
export function usePinnedScroll(last) {
    const pane = useRef(null);
    const newest = useRef(last);
    const put = useRef(null);
    const [left, setLeft] = useState(null);
    const pinned = left === null;
    useLayoutEffect(() => {
        newest.current = last;
        put.current = pinned && pane.current ? toEnd(pane.current) : null;
    }, [pinned, last]);
    const ref = useCallback((element) => {
        pane.current = element;
        const onScroll = () => {
            if (put.current !== null && fellShort(element, put.current)) {
                put.current = toEnd(element);
                return;
            }
            setLeft((held) => afterScroll(held, element, newest.current));
        };
        element.addEventListener("scroll", onScroll, { passive: true });
        return () => {
            element.removeEventListener("scroll", onScroll);
            pane.current = null;
        };
    }, []);
    const pin = useCallback(() => setLeft(null), []);
    return { ref, seen: left ? left.seen : last, pin };
}
