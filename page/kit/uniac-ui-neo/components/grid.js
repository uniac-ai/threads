import { jsx as _jsx } from "react/jsx-runtime";
import { cx } from "@uniac/view-system";
export function Grid({ variant = "cards", children }) {
    return (_jsx("div", { className: cx("ui-grid", `ui-grid--${variant}`), children: children }));
}
