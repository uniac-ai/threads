import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { cx } from "@uniac/view-system";
export function Progress({ state, label, className }) {
    return (_jsxs("div", { className: cx("ui-progress", `ui-progress--${state}`, className), role: "status", "aria-live": "polite", children: [_jsxs("svg", { className: "ui-progress__mark", viewBox: "0 0 48 48", "aria-hidden": "true", children: [_jsx("circle", { className: "ui-progress__ring", cx: "24", cy: "24", r: "20" }), _jsx("path", { className: "ui-progress__check", d: "M15 25 L21.5 31.5 L34 18" }), _jsx("path", { className: "ui-progress__cross", d: "M17 17 L31 31 M31 17 L17 31" })] }), label && _jsx("div", { className: "ui-progress__label", children: label })] }));
}
