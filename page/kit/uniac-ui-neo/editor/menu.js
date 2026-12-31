import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useId, useState } from "react";
import { cx } from "@uniac/view-system";
export const fitting = (offers, words) => offers.filter(({ code, name }) => [code, name, ...name.split(/[\s-]+/)].some((one) => one.toLowerCase().startsWith(words.toLowerCase())));
export function useMenu({ asked, offers, none, onPick, onClose }) {
    const id = useId();
    const [chosen, setChosen] = useState({ asked, at: 0 });
    const open = asked !== null && (offers.length > 0 || none !== undefined);
    const at = chosen.asked === asked ? Math.min(chosen.at, offers.length - 1) : 0;
    const onKey = ({ key, shiftKey, ctrlKey, metaKey, altKey }) => {
        if (!open || shiftKey || ctrlKey || metaKey || altKey)
            return false;
        if (key === "Escape") {
            onClose();
            return true;
        }
        if (!offers.length)
            return false;
        if (key === "ArrowDown" || key === "ArrowUp") {
            setChosen({ asked, at: (at + (key === "ArrowDown" ? 1 : offers.length - 1)) % offers.length });
            return true;
        }
        if (key !== "Enter" && !(key === "Tab" && asked))
            return false;
        onPick(offers[at]);
        return true;
    };
    return {
        onKey,
        field: open ? { "aria-controls": id, "aria-expanded": "true", ...(offers.length && { "aria-activedescendant": `${id}${at}` }) } : {},
        menu: open && (_jsxs("div", { className: "ui-editor__menu", ref: placed, children: [_jsx("ul", { id: id, role: "listbox", className: "ui-editor__offers", children: offers.map((offer, i) => (_jsxs("li", { id: id + i, role: "option", "aria-selected": i === at, ref: i === at ? intoView : undefined, className: cx("ui-editor__offer", i === at && "ui-editor__offer--chosen"), onMouseDown: (event) => event.preventDefault(), onClick: () => onPick(offer), children: [_jsx("span", { className: "ui-editor__offer-code", children: offer.code }), _jsx("span", { className: "ui-editor__offer-name", children: offer.name })] }, offer.write))) }), !offers.length && _jsx("p", { className: "ui-editor__none", children: none })] })),
    };
}
const intoView = (element) => element?.scrollIntoView({ block: "nearest" });
function placed(menu) {
    if (!menu)
        return;
    intoView(menu);
    const { left, top } = menu.getBoundingClientRect();
    if (menu.contains(document.elementFromPoint(left + 4, top + 4)))
        return;
    menu.classList.add("ui-editor__menu--below");
    intoView(menu);
}
