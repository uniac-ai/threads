import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { cx } from "@uniac/view-system";
export function Tabs({ items, active, onChange, variant = "underline", className, }) {
    const framed = variant !== "underline";
    const boxed = variant === "boxed";
    const render = (item) => {
        const isActive = item.id === active;
        return (_jsxs("button", { type: "button", role: "tab", "aria-selected": isActive, onClick: () => onChange(item.id), className: cx("ui-tab", framed && "ui-tab--framed", isActive && "ui-tab--active"), children: [item.label, item.count !== undefined && (_jsx("span", { className: "ui-tab__count", children: item.count })), isActive && !framed && _jsx("span", { className: "ui-tab__bar" })] }, item.id));
    };
    const lead = items.filter((item) => item.align !== "end");
    const trail = items.filter((item) => item.align === "end");
    return (_jsxs("div", { role: "tablist", className: cx("ui-tabs", framed && "ui-tabs--framed", boxed && "ui-tabs--boxed", className), children: [_jsx("div", { className: "ui-tabs__lead", children: lead.map(render) }), trail.length > 0 && (_jsx("div", { className: "ui-tabs__trail", children: trail.map(render) }))] }));
}
