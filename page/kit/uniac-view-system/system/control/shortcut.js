import { useEffect } from "react";
const APPLE = /^(Mac|iPhone|iPad|iPod)/;
export function platformShortcut(key, platform) {
    return { modifier: APPLE.test(platform) ? "meta" : "control", key };
}
export function isShortcut({ modifier, key }, event) {
    return (event.key.toLowerCase() === key.toLowerCase() &&
        event.metaKey === (modifier === "meta") &&
        event.ctrlKey === (modifier === "control") &&
        !event.altKey &&
        !event.shiftKey);
}
export function shortcutHandler(shortcut, onPress) {
    return (event) => {
        if (!isShortcut(shortcut, event))
            return;
        event.preventDefault();
        if (!event.repeat)
            onPress();
    };
}
export function useShortcut(key, onPress) {
    const { modifier } = platformShortcut(key, navigator.platform);
    useEffect(() => {
        const onKey = shortcutHandler({ modifier, key }, onPress);
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [modifier, key, onPress]);
    return { modifier, key };
}
