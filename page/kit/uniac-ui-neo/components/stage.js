import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { cx } from "@uniac/view-system";
export function Stage({ active, first, second, className }) {
    return (_jsxs("div", { className: cx("ui-stage", className), children: [_jsx("div", { className: cx("ui-stage__slot ui-stage__slot--first", active !== "first" && "ui-stage__slot--off"), "aria-hidden": active !== "first", children: _jsx("div", { children: first }) }), _jsx("div", { className: cx("ui-stage__slot ui-stage__slot--second", active !== "second" && "ui-stage__slot--off"), "aria-hidden": active !== "second", children: _jsx("div", { children: second }) })] }));
}
