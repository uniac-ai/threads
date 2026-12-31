import { jsx as _jsx } from "react/jsx-runtime";
import { cx } from "@uniac/view-system";
export function Tile({ own, small, children }) {
    return (_jsx("span", { className: cx("ui-tile", own && "ui-tile--own", small && "ui-tile--small"), children: children }));
}
