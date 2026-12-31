import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { cx } from "@uniac/view-system";
export function Input({ icon, kbd, className, ref, ...props }) {
    return (_jsxs("label", { className: cx("ui-input", className), children: [icon && _jsx("span", { className: "ui-input__icon", children: icon }), _jsx("input", { ref: ref, className: "ui-input__field", ...props }), kbd && _jsx("kbd", { className: "ui-input__kbd", children: kbd })] }));
}
