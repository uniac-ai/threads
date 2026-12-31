export type DraftChange = {
    key: string;
    label: string;
    before: string | null;
    after: string;
};
export type DraftBarProps = {
    changes: DraftChange[];
    valid: boolean;
    applying: boolean;
    error: string | null;
    onDiscard: () => void;
    onApply: () => void;
    restarts?: boolean;
    notice?: string | null;
    className?: string;
};
export declare function DraftBar({ changes, valid, applying, error, onDiscard, onApply, restarts, notice, className, }: DraftBarProps): import("react/jsx-runtime").JSX.Element | null;
