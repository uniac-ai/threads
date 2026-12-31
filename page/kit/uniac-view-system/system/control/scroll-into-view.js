import { useCallback, useRef } from "react";
export function scrollOnArrival(arrival, element) {
    if (!arrival.shown || arrival.scrolled)
        return;
    arrival.scrolled = true;
    element.scrollIntoView({ block: "start" });
}
export function useScrollIntoViewOnMount(shown) {
    const arrival = useRef({ shown, scrolled: false });
    return useCallback((element) => {
        if (element)
            scrollOnArrival(arrival.current, element);
    }, []);
}
