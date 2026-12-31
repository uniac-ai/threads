import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { cx } from "@uniac/view-system";
export function Tag({ label, value, tone = "neutral", className }) {
    return (_jsxs("span", { className: cx("ui-tag", `ui-tag--${tone}`, className), children: [_jsx("span", { className: "ui-tag__label", children: label }), value !== undefined && _jsx("span", { className: "ui-tag__value", children: value })] }));
}
