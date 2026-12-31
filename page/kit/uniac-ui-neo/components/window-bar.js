import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { X } from "lucide-react";
import { cx, pressActivation } from "@uniac/view-system";
export function WindowBar({ title, icon, onClose, closeLabel = "Close", className, }) {
    return (_jsxs("div", { className: cx("ui-winbar", className), children: [icon && _jsx("span", { className: "ui-winbar__icon", children: icon }), _jsx("p", { className: "ui-winbar__title", children: title }), _jsx("button", { type: "button", "aria-label": closeLabel, ...pressActivation(onClose), className: "ui-winbar__close", children: _jsx(X, {}) })] }));
}
