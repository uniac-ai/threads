import { jsx as _jsx } from "react/jsx-runtime";
export function Mark({ tone, children }) {
    return _jsx("span", { className: `ui-mark ui-mark--${tone}`, children: children });
}
