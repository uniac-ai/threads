import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { cx } from "@uniac/view-system";
export function Choices({ label, choices, several, onChoose }) {
    return (_jsx("div", { className: "ui-choices", role: "group", "aria-label": label, children: choices.map(({ words, pressed = false, by }) => (_jsxs("button", { type: "button", className: cx("ui-choice", !onChoose && !by && "ui-choice--faint"), disabled: !onChoose, "aria-pressed": onChoose && pressed, onClick: () => onChoose?.(words), children: [several && onChoose && _jsx("span", { className: "ui-choice__tick" }), words, by && _jsx("span", { className: "ui-choice__by", children: by })] }, words))) }));
}
