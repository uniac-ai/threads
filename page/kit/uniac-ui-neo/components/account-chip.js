import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { cx, pressActivation } from "@uniac/view-system";
export function AccountChip({ initials, detail, open, onToggle, onClose, items, }) {
    return (_jsxs("span", { className: "ui-account", onBlur: (event) => {
            if (open &&
                !event.currentTarget.contains(event.relatedTarget)) {
                onClose();
            }
        }, children: [_jsx("button", { type: "button", "aria-label": "Account", "aria-expanded": open, ...pressActivation(onToggle), className: cx("ui-account__chip", !open && "pressable"), children: initials }), open && (_jsxs("span", { className: "ui-account__menu", role: "menu", tabIndex: -1, children: [detail && _jsx("span", { className: "ui-account__menu-id", children: detail }), items.map((item) => (_jsx("button", { type: "button", role: "menuitem", ...pressActivation(item.onPress), className: "ui-account__menu-item", children: item.label }, item.key)))] }))] }));
}
