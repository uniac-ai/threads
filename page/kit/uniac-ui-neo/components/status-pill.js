import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { cx } from "@uniac/view-system";
const TEXT = {
    healthy: "Healthy",
    degraded: "Degraded",
    down: "Down",
    maintenance: "Maintenance",
};
export function StatusPill({ status, label, className }) {
    return (_jsxs("span", { className: cx("ui-pill", `ui-pill--${status}`, className), children: [_jsx("span", { className: "ui-pill__dot" }), label ?? TEXT[status]] }));
}
