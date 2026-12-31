export type Health = "healthy" | "degraded" | "down" | "maintenance";
export type StatusPillProps = {
    status: Health;
    label?: string;
    className?: string;
};
export declare function StatusPill({ status, label, className }: StatusPillProps): import("react/jsx-runtime").JSX.Element;
