import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { cx, pressActivation } from "@uniac/view-system";
export function Timeline({ children }) {
    return _jsx("ol", { className: "ui-timeline", children: children });
}
export function TimelineEntry({ tile, call, ref, children }) {
    return (_jsxs("li", { ref: ref, className: "ui-timeline__entry", children: [tile, _jsx("div", { className: cx("ui-timeline__card", call && "ui-timeline__card--call"), children: children })] }));
}
export function TimelineNote({ note, onOpen, open = false, ref, children }) {
    return (_jsxs("li", { ref: ref, className: "ui-timeline__note", children: [onOpen ? (_jsx("button", { type: "button", "aria-expanded": open, ...pressActivation(() => onOpen(!open)), className: "ui-timeline__note-line", children: note })) : (_jsx("span", { className: "ui-timeline__note-line", children: note })), open && _jsx("div", { className: "ui-timeline__card", children: children })] }));
}
export function TimelineDay({ children }) {
    return _jsx("li", { className: "ui-timeline__day", children: children });
}
export function TimelineNew({ children }) {
    return _jsx("li", { className: "ui-timeline__new", children: children });
}
