import { useRef, useState } from "react";
import { pressActivation } from "./activate";
export function useClipboardControl(text) {
    const [flash, setFlash] = useState(null);
    const timer = useRef(undefined);
    const show = (ended) => {
        setFlash(ended);
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => setFlash(null), 1200);
    };
    const copy = () => {
        new Promise((resolve) => resolve(navigator.clipboard.writeText(text))).then(() => show("copied"), () => show("refused"));
    };
    return {
        copied: flash === "copied",
        refused: flash === "refused",
        copy,
        activation: pressActivation(copy),
    };
}
