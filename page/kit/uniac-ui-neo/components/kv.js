import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { cx } from "@uniac/view-system";
export function KeyValue({ rows, className }) {
    return (_jsx("div", { className: cx("ui-kv", className), children: rows.map((row) => (_jsxs("div", { className: "ui-kv__row", children: [_jsx("span", { className: "ui-kv__key", children: row.key }), _jsx("span", { className: "ui-kv__value", children: row.value })] }, row.key))) }));
}
