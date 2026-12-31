export type AccountChipProps = {
    initials: string;
    detail?: string;
    open: boolean;
    onToggle: () => void;
    onClose: () => void;
    items: {
        key: string;
        label: string;
        onPress: () => void;
    }[];
};
export declare function AccountChip({ initials, detail, open, onToggle, onClose, items, }: AccountChipProps): import("react/jsx-runtime").JSX.Element;
