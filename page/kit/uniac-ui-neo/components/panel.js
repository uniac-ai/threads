import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { cx, pressActivation } from "@uniac/view-system";
export function Panel({ title, icon, action, raised, alert, flush, onClick, className, children, }) {
    const classes = cx("ui-panel", raised && "ui-panel--raised", alert && "ui-panel--alert", flush && "ui-panel--flush", onClick && "ui-panel--pressable", className);
    const header = title !== undefined ? (_jsxs("header", { className: "ui-panel__header", children: [icon && _jsx("span", { className: "ui-panel__icon", children: icon }), _jsx("h3", { className: "ui-panel__title", children: title }), action && _jsx("div", { className: "ui-panel__actions", children: action })] })) : null;
    const body = _jsx("div", { className: "ui-panel__body", children: children });
    if (onClick) {
        return (_jsxs("button", { type: "button", ...pressActivation(onClick), className: classes, children: [header, body] }));
    }
    return (_jsxs("section", { className: classes, children: [header, body] }));
}
