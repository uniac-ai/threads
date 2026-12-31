import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Bell as BellIcon } from "lucide-react";
import { cx, pressActivation, useReturnFocus } from "@uniac/view-system";
export function Bell({ label, count, open, onToggle, onClose, children }) {
    const panel = useReturnFocus(open ? label : null);
    return (_jsxs("span", { className: "ui-bell", onBlur: (event) => {
            if (!open || event.currentTarget.contains(event.relatedTarget))
                return;
            if (event.target.disabled)
                panel.current?.focus();
            else
                onClose();
        }, onKeyDown: (event) => {
            if (open && event.key === "Escape")
                onClose();
        }, children: [_jsxs("button", { type: "button", "aria-label": count ? `${label} (${count})` : label, "aria-expanded": open, ...pressActivation((event) => {
                    event.currentTarget.focus();
                    onToggle();
                }), className: cx("ui-bell__button", open && "ui-bell__button--open"), children: [_jsx(BellIcon, {}), count && _jsx("span", { className: "ui-bell__count", children: count })] }), open && (_jsx("div", { ref: panel, className: "ui-bell__panel", role: "dialog", "aria-label": label, tabIndex: -1, children: children }))] }));
}
