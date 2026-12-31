import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { cx, useElementSize, useHoverControl } from "@uniac/view-system";
const TICK_CH = 7.25;
export function BarChart({ points, format, axisFormat = format, max: pinnedMax, tickEvery, height = 170, className, }) {
    const hover = useHoverControl();
    const { ref: frame, width: W } = useElementSize();
    const max = Math.max(1e-9, pinnedMax ?? 0, ...points.map((p) => p.value));
    const yTicks = [0.5, 1].map((f) => ({ y: max * f, text: axisFormat(max * f) }));
    const H = height;
    const PAD_L = 8 + Math.max(48, Math.ceil(TICK_CH * Math.max(...yTicks.map((t) => t.text.length))));
    const PAD_R = 24;
    const PAD_T = 20;
    const PAD_B = 22;
    const innerW = Math.max(0, W - PAD_L - PAD_R);
    const innerH = H - PAD_T - PAD_B;
    const baseline = PAD_T + innerH;
    const yOf = (value) => PAD_T + innerH * (1 - value / max);
    const n = Math.max(1, points.length);
    const slot = innerW / n;
    const barW = Math.max(2, Math.min(28, slot * 0.7));
    const baseStride = tickEvery ?? Math.max(1, Math.ceil(n / 6));
    const labelW = 8 + TICK_CH * Math.max(0, ...points.map((p) => p.label.length));
    const stride = baseStride * Math.max(1, Math.ceil(labelW / (slot * baseStride || 1)));
    const hovered = hover.index !== null ? points[hover.index] : undefined;
    return (_jsxs("div", { ref: frame, className: cx("ui-chart", className), children: [_jsx("div", { className: "ui-chart__readout", children: hovered ? `${hovered.label} · ${format(hovered.value)}` : " " }), _jsxs("svg", { height: H, role: "img", className: "ui-chart__svg", ...hover.leave, children: [yTicks.map(({ y, text }) => (_jsxs("g", { children: [_jsx("line", { className: "ui-chart__grid", x1: PAD_L, y1: yOf(y), x2: W - PAD_R, y2: yOf(y) }), _jsx("text", { className: "ui-chart__tick", x: PAD_L - 8, y: yOf(y) + 4, textAnchor: "end", children: text })] }, y))), points.map((point, i) => {
                        const x = PAD_L + i * slot + (slot - barW) / 2;
                        const y = yOf(point.value);
                        return (_jsxs("g", { children: [point.value > 0 && (_jsx("rect", { className: cx("ui-chart__bar", hover.index === i && "ui-chart__bar--hover"), x: x, y: y, width: barW, height: baseline - y, strokeWidth: Math.min(1.5, barW / 4) })), _jsx("rect", { className: "ui-chart__hit", x: PAD_L + i * slot, y: PAD_T, width: slot, height: innerH, ...hover.enter(i) }), i % stride === 0 && (_jsx("text", { className: "ui-chart__tick", x: PAD_L + i * slot + slot / 2, y: H - 6, textAnchor: "middle", children: point.label }))] }, point.key));
                    }), _jsx("line", { className: "ui-chart__axis", x1: PAD_L, y1: baseline, x2: W - PAD_R, y2: baseline })] })] }));
}
