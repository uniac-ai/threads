import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { cx, pressActivation } from "@uniac/view-system";
import { useTooltip } from "./tooltip";
export function Button({ variant = "primary", size = "md", icon, label, active = false, pressed, expanded, flat = false, plain = false, disabled, type = "button", onClick, className, children, tooltip = true, tooltipSide = "above", tooltipDelayMs = 0, quiet = false, }) {
    const iconOnly = children === undefined;
    const { tooltipHandlers, tooltipNode } = useTooltip(iconOnly && tooltip ? label : undefined, tooltipSide, tooltipDelayMs);
    return (_jsxs(_Fragment, { children: [_jsxs("button", { type: type, disabled: disabled, "aria-label": iconOnly ? label : undefined, "aria-expanded": expanded, "aria-pressed": pressed, ...pressActivation(onClick), ...tooltipHandlers, className: cx("ui-button", `ui-button--${variant}`, `ui-button--${size}`, iconOnly && "ui-button--icon-only", flat && "ui-button--flat", plain && "ui-button--plain", quiet && "ui-button--quiet", active || pressed ? "ui-button--active" : "pressable", className), children: [icon && _jsx("span", { className: "ui-button__icon", children: icon }), children] }), tooltipNode] }));
}
