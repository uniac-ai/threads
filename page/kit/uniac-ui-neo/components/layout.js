import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { createContext, useContext } from "react";
import { cx } from "@uniac/view-system";
const StripEnd = createContext(null);
export function Layout({ side, corner, stripEnd, children }) {
    return (_jsxs("div", { className: "ui-layout", children: [(side || corner) && (_jsxs("div", { className: "ui-layout__left", children: [_jsx("aside", { className: "ui-layout__side", children: side }), corner && _jsx("div", { className: "ui-layout__corner", children: corner })] })), _jsx("main", { className: "ui-layout__content", children: _jsx(StripEnd.Provider, { value: stripEnd, children: children }) })] }));
}
export function Strip({ className, children, }) {
    const end = useContext(StripEnd);
    return (_jsxs("div", { className: cx("ui-strip", className), children: [children, end && _jsx("div", { className: "ui-strip__end", children: end })] }));
}
