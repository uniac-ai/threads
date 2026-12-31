import { jsx as _jsx } from "react/jsx-runtime";
import { Check, Copy } from "lucide-react";
import { cx, useClipboardControl } from "@uniac/view-system";
export function CopyButton({ text, className }) {
    const control = useClipboardControl(text);
    return (_jsx("button", { type: "button", "aria-label": "Copy", title: "Copy", ...control.activation, className: cx("ui-copy", control.copied && "ui-copy--copied", className), children: control.copied ? _jsx(Check, {}) : _jsx(Copy, {}) }));
}
