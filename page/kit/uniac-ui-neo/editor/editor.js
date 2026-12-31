import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useCallback, useRef, useState, useSyncExternalStore } from "react";
import { cx } from "@uniac/view-system";
import { fitting, useMenu } from "./menu";
const richText = {
    part: undefined,
    waiting: new Set(),
    subscribe: (tell) => {
        richText.waiting.add(tell);
        if (!richText.part) {
            import("./rich-text").then(({ RichText }) => {
                richText.part = RichText;
                richText.waiting.forEach((one) => one());
            }, () => undefined);
        }
        return () => richText.waiting.delete(tell);
    },
};
export function Editor({ draft, onChange, onSend, actions, names, read, label, placeholder, focus = false, note, children }) {
    const RichText = useSyncExternalStore(richText.subscribe, () => richText.part);
    const [composing, setComposing] = useState(false);
    const [typed, setTyped] = useState({ text: draft.text, turn: 0 });
    if (typed.text !== draft.text)
        setTyped({ text: draft.text, turn: typed.turn + 1 });
    const box = useRef(null);
    const focused = useRef(focus);
    const left = useRef(0);
    const chosen = useRef(undefined);
    const actionOf = ({ action }) => actions.find(({ name }) => name === action) ?? { name: action, label: action, help: "", fields: [] };
    const aloneIn = (acts) => acts.map((act) => actionOf(act).alone).find(Boolean);
    const alone = aloneIn(draft.acts);
    const missing = draft.acts.flatMap((act) => actionOf(act).fields.filter(({ name, kind, needed }) => needed && kind !== "flag" && !act.fields[name]?.trim()).map((field) => ({ act, field })))[0];
    const own = useRef(draft);
    own.current = draft;
    const change = (to) => {
        const before = own.current;
        const next = to(before);
        own.current = next;
        onChange((since) => {
            if (since === before)
                return next;
            const others = since.text.endsWith(before.text) ? since.text.slice(0, since.text.length - before.text.length).trimEnd() : since.text;
            return { acts: [...since.acts.slice(0, Math.max(0, since.acts.length - before.acts.length)), ...next.acts], text: [others, next.text].filter(Boolean).join("\n\n") };
        });
    };
    const say = (text) => {
        setTyped(({ turn }) => ({ text, turn }));
        change((now) => ({ ...now, text }));
    };
    const renew = (to) => {
        change(to);
        const { text } = own.current;
        setTyped(({ turn }) => ({ text, turn: turn + 1 }));
    };
    const fill = (at, name, value) => ({ acts, ...now }) => ({ ...now, acts: acts.map((act, i) => (i === at ? { ...act, fields: { ...act.fields, [name]: value } } : act)) });
    const takesOption = (typed, at) => {
        const option = /^(\S+)\s$/.exec(typed)?.[1];
        const fieldOf = (act) => actionOf(act).fields.find((field) => field.option && field.option === option);
        const to = draft.acts.map((act, i) => (at ?? i) === i && !!fieldOf(act)).lastIndexOf(true);
        const field = to >= 0 && fieldOf(draft.acts[to]);
        if (!field)
            return false;
        if (field.kind === "flag")
            change(fill(to, field.name, "yes"));
        else
            box.current.querySelectorAll(".ui-editor__act")[to].querySelector(`[name="${field.name}"]`).focus();
        return true;
    };
    const leave = (at) => {
        const act = draft.acts[at];
        const lines = actionOf(act).fields.flatMap(({ name, kind }) => ((kind === "line" || kind === "pieces") && act.fields[name]?.replace(/, $/, "")) || []);
        left.current = draft.text.length;
        renew(({ acts, text }) => ({ acts: acts.filter((_, i) => i !== at), text: [...lines, text].filter(Boolean).join("\n") }));
        return true;
    };
    const text = {
        text: draft.text, turn: typed.turn, onChange: say, label, placeholder, names, left,
        focuses: (field) => focused.current && (field.contains(document.activeElement) || !field.closest(".ui-editor").contains(document.activeElement)),
        actions: actions.filter((action) => !action.unlisted && (action.stays || (!alone && (!action.alone || !draft.acts.length)))).map(({ name, help, stays }) => ({ code: `/${name}`, name: help, write: name, stays })),
        taken: (words) => {
            const found = read(words);
            return found.acts.length && !alone && !(draft.acts.length && aloneIn(found.acts)) ? found : undefined;
        },
        onTake: (acts, text) => {
            chosen.current = acts.at(-1);
            if (text === undefined)
                change((now) => ({ ...now, acts: [...now.acts, ...acts] }));
            else
                renew((now) => ({ acts: [...now.acts, ...acts], text }));
        },
        onOption: takesOption,
        onLeave: ({ repeat }) => draft.acts.length > 0 && (repeat || leave(draft.acts.length - 1)),
    };
    return (_jsxs("div", { ref: box, className: cx("ui-editor", !draft.acts.length && !draft.text && "ui-editor--empty"), onFocus: () => { focused.current = true; }, onBlur: ({ currentTarget, relatedTarget }) => { focused.current = currentTarget.contains(relatedTarget); }, onKeyDown: (event) => {
            if (event.key !== "Enter" || !(event.metaKey || event.ctrlKey) || event.nativeEvent.isComposing)
                return;
            event.preventDefault();
            onSend();
        }, children: [draft.acts.length > 0 && (_jsx("div", { className: "ui-editor__head", children: draft.acts.map((act, at) => {
                    const { label, fields } = actionOf(act);
                    const first = act === chosen.current ? fields.find(({ kind, option }) => kind !== "flag" && !option) : undefined;
                    return (_jsxs("div", { className: "ui-editor__act", children: [_jsx("button", { type: "button", className: "ui-editor__action", autoFocus: alone && !alone.text && !missing, "aria-label": `${label}. Take it back`, onClick: () => leave(at), children: label }), fields.map((field, i) => {
                                const Part = field.kind === "pieces" ? Pieces : Field;
                                return _jsx(Part, { field: field, names: field.offers ?? names, options: fields.flatMap(({ option }) => option ?? []), value: act.fields[field.name] ?? "", autoFocus: field === first || (act === missing?.act && field === missing.field), onChange: (value) => change(fill(at, field.name, value)), onType: (typed) => takesOption(typed, at), onLeave: i === 0 ? ({ repeat }) => repeat || leave(at) : undefined }, field.name);
                            })] }, at + act.action));
                }) })), (!alone || alone.text || draft.text) && (_jsx("div", { className: "ui-editor__body", onCompositionStart: () => setComposing(!RichText), onCompositionEnd: () => setComposing(false), children: RichText && !composing ? _jsx(RichText, { ...text }) : _jsx(PlainText, { ...text }) })), _jsxs("div", { className: "ui-editor__foot", children: [_jsx("span", { className: "ui-editor__note", children: note }), _jsx("span", { className: "ui-editor__buttons", children: children })] })] }));
}
function PlainText({ text, turn, onChange, onOption, taken, onTake, onLeave, focuses, left, label, placeholder }) {
    const begin = useCallback((field) => {
        if (!field || !focuses(field))
            return;
        field.focus();
        const at = Math.max(0, field.value.length - left.current);
        field.setSelectionRange(at, at);
    }, [turn]);
    return (_jsx("textarea", { ref: begin, className: "ui-editor__text ui-editor__text--plain", rows: 1, "aria-label": label, placeholder: placeholder, value: text, onSelect: ({ currentTarget }) => { left.current = currentTarget.value.length - currentTarget.selectionEnd; }, onChange: ({ target: { value, selectionEnd }, nativeEvent }) => {
            if (onOption(value))
                return onChange("");
            const isWhole = nativeEvent.inputType === "insertFromPaste" || /^\/\S+ $/m.test(value.slice(value.lastIndexOf("\n", selectionEnd - 1) + 1, selectionEnd));
            const found = isWhole ? taken(value) : undefined;
            if (!found)
                return onChange(value);
            left.current = value.length - selectionEnd;
            onTake(found.acts, found.text);
        }, onKeyDown: (event) => {
            if (event.key === "Backspace" && !event.currentTarget.selectionEnd && onLeave(event))
                event.preventDefault();
        } }));
}
function goOn(field) {
    const places = field.closest(".ui-editor").querySelectorAll("input[required], textarea, [contenteditable=true]");
    [...places].find((place) => place !== field && !(place instanceof HTMLInputElement && place.value.trim()))?.focus();
}
function Field({ field: { name, kind, label, hint, needed, says }, names, options, autoFocus, value, onChange, onType, onLeave }) {
    const [asking, setAsking] = useState(false);
    const words = value.split(/[\s,]+/);
    const last = words.pop();
    const isName = (word) => names.some(({ code, write }) => word === code || word === write);
    const fits = kind === "names" ? fitting(names, last) : [];
    const stranger = words.find((word) => word && !isName(word)) ?? (fits.length ? undefined : last);
    const menu = useMenu({
        asked: asking && !(value && options.some((option) => option.startsWith(value))) ? last : null,
        offers: kind === "names" && stranger === undefined ? fits : [],
        none: kind === "names" ? `There is no name ${stranger} here` : undefined,
        onPick: ({ write }) => {
            onChange(value.slice(0, value.length - last.length) + write);
            setAsking(false);
        },
        onClose: () => setAsking(false),
    });
    const onKeyDown = (event) => {
        if (event.nativeEvent.isComposing)
            return;
        if (menu.onKey(event))
            event.preventDefault();
        else if (event.key === "Enter" && !event.metaKey && !event.ctrlKey) {
            event.preventDefault();
            goOn(event.currentTarget);
        }
        else if (event.key === "Backspace" && !value && onLeave?.(event))
            event.preventDefault();
    };
    if (kind === "flag") {
        return _jsxs("label", { className: "ui-editor__field", children: [_jsx("input", { type: "checkbox", checked: !!value, onChange: ({ target }) => onChange(target.checked ? "yes" : "") }), label] });
    }
    return (_jsxs("label", { className: cx("ui-editor__field", kind === "line" && "ui-editor__field--line"), children: [_jsx("span", { className: "ui-editor__field-name", children: label }), _jsx("input", { className: "ui-editor__input", name: name, autoFocus: autoFocus, required: needed, placeholder: hint, value: value, autoComplete: "off", onKeyDown: onKeyDown, ...(kind === "names" && { role: "combobox", "aria-autocomplete": "list", "aria-expanded": "false", ...menu.field, onFocus: () => setAsking(true), onBlur: () => setAsking(false) }), onChange: ({ target }) => {
                    if (onType(target.value))
                        return onChange("");
                    const word = /([^\s,]+)\s$/.exec(target.value)?.[1];
                    const ends = !!word && kind !== "line" && (kind !== "names" || isName(word));
                    setAsking(!ends);
                    onChange(ends ? target.value.trimEnd() : target.value);
                    if (ends)
                        goOn(target);
                } }), says?.(value) && _jsx("span", { className: "ui-editor__field-name", children: says(value) }), menu.menu] }));
}
function Pieces({ field: { name, label, hint, needed }, autoFocus, value, onChange, onType, onLeave }) {
    const input = useRef(null);
    const pieces = value.split(", ");
    const typed = pieces.pop();
    const say = (before, words = "") => {
        const all = words.split(",");
        const rest = all.pop().trimStart();
        onChange([...before, ...all.map((piece) => piece.trim()).filter(Boolean), rest].join(", "));
    };
    const onKeyDown = (event) => {
        const { key, repeat, metaKey, ctrlKey, nativeEvent } = event;
        if (nativeEvent.isComposing || metaKey || ctrlKey || (key !== "Enter" && (key !== "Backspace" || typed)))
            return;
        if (key === "Enter") {
            if (typed)
                say(pieces, `${typed},`);
            else
                goOn(event.currentTarget);
        }
        else if (pieces.length) {
            if (!repeat)
                say(pieces.slice(0, -1));
        }
        else if (!onLeave?.(event))
            return;
        event.preventDefault();
    };
    return (_jsxs(_Fragment, { children: [pieces.map((piece, at) => (_jsxs("span", { className: "ui-editor__piece", children: [_jsx("span", { className: "ui-editor__piece-words", title: piece, children: piece }), _jsx("button", { type: "button", className: "ui-editor__piece-off", "aria-label": `Take out ${piece}`, onClick: () => {
                            say(pieces.filter((_, i) => i !== at), typed);
                            input.current.focus();
                        }, children: "\u00D7" })] }, at + piece))), _jsxs("label", { className: "ui-editor__field", children: [_jsx("span", { className: "ui-editor__field-name", children: label }), _jsx("input", { ref: input, className: "ui-editor__input", name: name, autoFocus: autoFocus, required: needed && !pieces.length, placeholder: hint, value: typed, autoComplete: "off", onKeyDown: onKeyDown, onChange: ({ target }) => say(pieces, onType(target.value) ? "" : target.value) })] })] }));
}
