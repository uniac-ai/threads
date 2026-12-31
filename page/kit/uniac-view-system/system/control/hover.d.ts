export type HoverControl = {
    index: number | null;
    enter: (index: number) => {
        onMouseEnter: () => void;
    };
    leave: {
        onMouseLeave: () => void;
    };
};
export declare function useHoverControl(): HoverControl;
