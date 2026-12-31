import { jsx as _jsx, Fragment as _Fragment, jsxs as _jsxs } from "react/jsx-runtime";
import { cx, pressActivation } from "@uniac/view-system";
import { useTooltip } from "./tooltip";
function RailItem({ item, onPress, }) {
    const { tooltipHandlers, tooltipNode } = useTooltip(item.label, "right");
    return (_jsxs(_Fragment, { children: [_jsx("button", { type: "button", "aria-label": item.label, "aria-current": item.active ? "page" : undefined, ...pressActivation(() => onPress(item.key)), ...tooltipHandlers, className: cx("ui-side__item", item.active && "ui-side__item--active"), children: item.icon }), tooltipNode] }));
}
export function SideBar({ brand, onBrandPress, items, onPress }) {
    return (_jsxs("div", { className: "ui-side", children: [brand && (_jsx("button", { type: "button", "aria-label": "Home", ...pressActivation(onBrandPress), className: "ui-side__brand", children: brand })), _jsx("nav", { className: "ui-side__nav", children: items.map((item) => (_jsx(RailItem, { item: item, onPress: onPress }, item.key))) })] }));
}
