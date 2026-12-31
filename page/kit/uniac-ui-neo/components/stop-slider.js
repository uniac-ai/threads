import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { cx } from "@uniac/view-system";
export function StopSlider({ label, icon, stops, value, onChange, format, caption, changed = false, disabled = false, className, }) {
    const last = Math.max(stops.length - 1, 1);
    const index = Math.max(0, stops.indexOf(value));
    const at = (i) => ({ ["--at"]: `${i / last}` });
    return (_jsxs("div", { className: cx("ui-stops", disabled && "ui-stops--disabled", className), children: [_jsxs("div", { className: "ui-stops__head", children: [icon && _jsx("span", { className: "ui-stops__icon", "aria-hidden": "true", children: icon }), _jsx("span", { className: cx("ui-stops__readout", changed && "ui-stops__readout--changed"), children: format(value) })] }), _jsxs("div", { className: "ui-stops__rail", style: at(index), children: [_jsx("span", { className: "ui-stops__track", "aria-hidden": "true", children: _jsx("span", { className: "ui-stops__fill" }) }), stops.map((stop, i) => (_jsx("span", { "aria-hidden": "true", className: cx("ui-stops__tick", i <= index && "ui-stops__tick--on"), style: at(i) }, stop))), _jsx("input", { type: "range", min: 0, max: stops.length - 1, step: 1, value: index, disabled: disabled || stops.length < 2, "aria-label": label, "aria-valuetext": format(value), onChange: (event) => onChange(stops[Number(event.target.value)]), className: "ui-stops__input" })] }), caption && (_jsx("div", { className: "ui-stops__captions", "aria-hidden": "true", children: stops.map((stop, i) => {
                    const text = caption(stop, i);
                    return text === null ? null : (_jsx("span", { className: cx("ui-stops__caption", i === 0 && "ui-stops__caption--first", i === stops.length - 1 && i > 0 && "ui-stops__caption--last"), style: at(i), children: text }, stop));
                }) }))] }));
}
