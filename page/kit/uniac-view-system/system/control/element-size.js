import { useCallback, useState } from "react";
export function observeSize(element, report) {
    let held = null;
    const measure = () => {
        const { clientWidth: width, clientHeight: height } = element;
        if (held?.width === width && held.height === height)
            return;
        held = { width, height };
        report(held);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
}
export function useElementSize() {
    const [size, setSize] = useState({ width: 0, height: 0 });
    const ref = useCallback((element) => observeSize(element, setSize), []);
    return { ref, ...size };
}
