import type { DragEvent, MouseEvent, PointerEvent } from "react";
export type Activation<T extends HTMLElement = HTMLElement> = {
    onPointerDown: (event: PointerEvent<T>) => void;
    onClick: (event: MouseEvent<T>) => void;
    draggable: false;
    onDragStart: (event: DragEvent<T>) => void;
};
export declare function pressActivation<T extends HTMLElement = HTMLElement>(onActivate?: (event: MouseEvent<T> | PointerEvent<T>) => void): Activation<T>;
