import { type ReactNode, type RefObject } from "react";
import { type Offer } from "./menu";
export type EditorField = {
    name: string;
    label: string;
    kind: "words" | "line" | "names" | "pieces" | "flag";
    offers?: EditorName[];
    option?: string;
    needed?: boolean;
    hint?: string;
    says?: (value: string) => ReactNode;
};
export type EditorAction = {
    name: string;
    label: string;
    help: string;
    fields: EditorField[];
    alone?: {
        text: boolean;
    };
    unlisted?: boolean;
    stays?: EditorName[];
};
export type EditorAct = {
    action: string;
    fields: Record<string, string>;
};
export type EditorDraft = {
    acts: EditorAct[];
    text: string;
};
export type EditorName = Offer;
export type EditorProps = {
    draft: EditorDraft;
    onChange: (change: (since: EditorDraft) => EditorDraft) => void;
    onSend: () => void;
    actions: EditorAction[];
    names: EditorName[];
    read: (text: string) => EditorDraft;
    label: string;
    placeholder: string;
    focus?: boolean;
    note?: ReactNode;
    children: ReactNode;
};
export type TextProps = Pick<EditorProps, "label" | "placeholder" | "names"> & {
    text: string;
    turn: number;
    onChange: (text: string) => void;
    actions: (Offer & Pick<EditorAction, "stays">)[];
    taken: (words: string) => EditorDraft | undefined;
    onTake: (acts: EditorAct[], text?: string) => void;
    onOption: (typed: string) => boolean;
    onLeave: (event: {
        repeat: boolean;
    }) => boolean;
    focuses: (field: Element) => boolean;
    left: RefObject<number>;
};
export declare function Editor({ draft, onChange, onSend, actions, names, read, label, placeholder, focus, note, children }: EditorProps): import("react/jsx-runtime").JSX.Element;
