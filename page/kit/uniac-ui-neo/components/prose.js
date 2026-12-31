import { jsx as _jsx } from "react/jsx-runtime";
import { cx } from "@uniac/view-system";
export function Prose({ small, quiet, children }) {
    return _jsx("div", { className: cx("ui-prose", small && "ui-prose--small", quiet && "ui-prose--quiet"), children: children });
}
