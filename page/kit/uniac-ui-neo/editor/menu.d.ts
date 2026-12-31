import { type KeyboardEvent } from "react";
export type Offer = {
    code: string;
    name: string;
    write: string;
};
export declare const fitting: (offers: Offer[], words: string) => Offer[];
type Key = Pick<KeyboardEvent, "key" | "shiftKey" | "ctrlKey" | "metaKey" | "altKey">;
export declare function useMenu({ asked, offers, none, onPick, onClose }: {
    asked: string | null;
    offers: Offer[];
    none?: string;
    onPick: (offer: Offer) => void;
    onClose: () => void;
}): {
    onKey: ({ key, shiftKey, ctrlKey, metaKey, altKey }: Key) => boolean;
    field: {};
    menu: false | import("react/jsx-runtime").JSX.Element;
};
export {};
