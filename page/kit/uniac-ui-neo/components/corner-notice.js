import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState } from "react";
import { TriangleAlert } from "lucide-react";
import { cx, pressActivation } from "@uniac/view-system";
export function CornerNotice({ label, message }) {
    const [open, setOpen] = useState(false);
    return (_jsxs("span", { className: "ui-notice", onBlur: (event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) {
                setOpen(false);
            }
        }, onKeyDown: (event) => {
            if (event.key === "Escape")
                setOpen(false);
        }, children: [_jsx("button", { type: "button", "aria-label": label, "aria-expanded": open, ...pressActivation(() => setOpen((was) => !was)), className: cx("ui-notice__chip", !open && "pressable"), children: _jsx(TriangleAlert, {}) }), open && (_jsx("span", { className: "ui-notice__pop", role: "status", tabIndex: -1, children: message }))] }));
}
