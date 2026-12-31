export type Shortcut = {
    modifier: "meta" | "control";
    key: string;
};
export declare function platformShortcut(key: string, platform: string): Shortcut;
type Keys = Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey">;
export declare function isShortcut({ modifier, key }: Shortcut, event: Keys): boolean;
export declare function shortcutHandler(shortcut: Shortcut, onPress: () => void): (event: Keys & Pick<KeyboardEvent, "repeat" | "preventDefault">) => void;
export declare function useShortcut(key: string, onPress: () => void): Shortcut;
export {};
