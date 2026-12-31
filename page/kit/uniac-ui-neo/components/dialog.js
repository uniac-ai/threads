import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { createPortal } from "react-dom";
import { useDialogControl } from "@uniac/view-system";
import { Panel } from "./panel";
export function Dialog(props) {
    const { open, title, footer, children } = props;
    const control = useDialogControl(props);
    if (!open)
        return null;
    return createPortal(_jsx("div", { className: "ui-scrim", ...control.scrim, children: _jsx("div", { role: "dialog", "aria-modal": "true", "aria-label": title, className: "ui-dialog", children: _jsxs(Panel, { title: title, raised: true, children: [children, footer && _jsx("div", { className: "ui-dialog__footer", children: footer })] }) }) }), document.body);
}
