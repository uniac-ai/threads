import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { cx } from "@uniac/view-system";
import { Strip } from "./layout";
export function Page({ title, description, actions, nav, tools, width = "full", overlay, children, }) {
    return (_jsxs("div", { className: cx("ui-page", width === "narrow" && "ui-page--narrow"), children: [_jsxs("header", { className: "ui-page__bar", children: [_jsxs(Strip, { children: [_jsx("h1", { className: "ui-page__title", children: title }), nav && _jsx("nav", { className: "ui-page__nav", children: nav }), tools && _jsx("div", { className: "ui-page__tools", children: tools })] }), (description || actions) && (_jsxs("div", { className: "ui-page__sub", children: [description && (_jsx("p", { className: "ui-page__description", children: description })), actions && _jsx("div", { className: "ui-page__actions", children: actions })] }))] }), _jsxs("div", { className: "ui-page__main", children: [_jsx("div", { className: "ui-page__body", children: children }), overlay && _jsx("div", { className: "ui-page__overlay", children: overlay })] })] }));
}
