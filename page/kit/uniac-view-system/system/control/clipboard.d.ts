import { type Activation } from "./activate";
export type ClipboardControl = {
    copied: boolean;
    refused: boolean;
    copy: () => void;
    activation: Activation<HTMLButtonElement>;
};
export declare function useClipboardControl(text: string): ClipboardControl;
