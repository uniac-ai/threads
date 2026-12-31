import { useState } from "react";
export function useHoverControl() {
    const [index, setIndex] = useState(null);
    return {
        index,
        enter: (i) => ({ onMouseEnter: () => setIndex(i) }),
        leave: { onMouseLeave: () => setIndex(null) },
    };
}
