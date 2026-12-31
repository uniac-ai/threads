import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { cx } from "@uniac/view-system";
import { Mark } from "./mark";
function staysInSight(frame) {
    const { visualViewport: sight, document: { documentElement: page } } = window;
    if (!frame || !sight)
        return;
    const whole = navigator.standalone ? "100lvh" : "";
    const fit = () => {
        if (sight.scale > 1.01)
            return;
        const typing = page.clientHeight - sight.height > 100;
        const height = typing ? `${sight.height}px` : whole;
        const isNew = height !== frame.style.getPropertyValue("--sight");
        frame.toggleAttribute("data-typing", typing);
        frame.style.setProperty("--sight", height);
        if (!typing)
            return;
        scrollTo(0, 0);
        const field = isNew && frame.querySelector(":focus");
        if (!field)
            return;
        field.closest(".ui-editor")?.scrollIntoView({ block: "nearest" });
        field.scrollIntoView({ block: "nearest" });
    };
    fit();
    const listening = new AbortController();
    for (const change of ["resize", "scroll"])
        sight.addEventListener(change, fit, listening);
    return () => listening.abort();
}
export function MenuLayout({ menu, over, children }) {
    return (_jsxs("div", { ref: staysInSight, className: cx("ui-menu-layout", over && "ui-menu-layout--over"), children: [menu, _jsx("main", { className: "ui-menu-layout__content", children: children })] }));
}
export function SideMenu({ brand, name, end, items, children }) {
    return (_jsxs("div", { className: "ui-menu", children: [_jsxs("div", { className: "ui-menu__head", children: [_jsx("span", { className: "ui-menu__brand", children: brand }), _jsx("span", { className: "ui-menu__name", children: name }), end && _jsx("span", { className: "ui-menu__end", children: end })] }), _jsx("nav", { className: "ui-menu__nav", "aria-label": name, children: items.map(({ key, href, label, icon, count, isNew, active, on }) => (_jsxs("a", { href: href, "aria-current": active ? "page" : undefined, className: cx("ui-menu__item", active && "ui-menu__item--active", on && `ui-menu__item--${on}`), children: [icon, _jsxs("span", { className: "ui-menu__label", children: [label, count ? _jsx(Mark, { tone: "count", children: count }) : isNew && _jsx(Mark, { tone: "dot", children: "new" })] })] }, key))) }), children] }));
}
export function SideMenuList({ title, action, children }) {
    return (_jsxs("section", { className: "ui-menu__list", "aria-label": title, children: [_jsxs("div", { className: "ui-menu__list-head", children: [_jsx("h2", { className: "ui-menu__list-title", children: title }), action] }), _jsx("ul", { className: "ui-menu__entries", children: children })] }));
}
export function SideMenuEntry({ href, code, title, mark, active }) {
    return (_jsx("li", { children: _jsxs("a", { href: href, "aria-current": active ? "page" : undefined, className: cx("ui-menu__entry", active && "ui-menu__entry--active"), children: [_jsxs("span", { className: "ui-menu__entry-head", children: [_jsx("span", { className: "ui-menu__code", children: code }), mark] }), _jsx("span", { className: "ui-menu__entry-title", children: title })] }) }));
}
