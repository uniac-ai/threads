import { jsx as _jsx } from "react/jsx-runtime";
import { cx, pressActivation } from "@uniac/view-system";
export function Table({ className, ...props }) {
    return (_jsx("div", { className: "ui-table-wrap", children: _jsx("table", { className: cx("ui-table", className), ...props }) }));
}
export function TableHeader(props) {
    return _jsx("thead", { ...props });
}
export function TableBody(props) {
    return _jsx("tbody", { ...props });
}
export function TableRow({ className, onClick, ...props }) {
    return (_jsx("tr", { ...(onClick ? pressActivation(onClick) : {}), className: cx(onClick && "ui-table__row--pressable", className), ...props }));
}
export function TableHead(props) {
    return _jsx("th", { ...props });
}
export function TableCell(props) {
    return _jsx("td", { ...props });
}
