export function pressActivation(onActivate) {
    return {
        onPointerDown: (event) => {
            if (event.button === 0)
                onActivate?.(event);
        },
        onClick: (event) => {
            if (event.detail === 0)
                onActivate?.(event);
        },
        draggable: false,
        onDragStart: (event) => event.preventDefault(),
    };
}
