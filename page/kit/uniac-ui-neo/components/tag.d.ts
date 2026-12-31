export type TagTone = "neutral" | "info" | "success" | "warn" | "project";
export type TagProps = {
    label: string;
    value?: string;
    tone?: TagTone;
    className?: string;
};
export declare function Tag({ label, value, tone, className }: TagProps): import("react/jsx-runtime").JSX.Element;
