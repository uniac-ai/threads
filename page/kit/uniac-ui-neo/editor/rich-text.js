import { jsx as _jsx, Fragment as _Fragment, jsxs as _jsxs } from "react/jsx-runtime";
import { InputRule, Mark, markInputRule, mergeAttributes, nodeInputRule } from "@tiptap/core";
import { Blockquote } from "@tiptap/extension-blockquote";
import { Bold } from "@tiptap/extension-bold";
import { Code } from "@tiptap/extension-code";
import { CodeBlock } from "@tiptap/extension-code-block";
import { Document } from "@tiptap/extension-document";
import { HardBreak } from "@tiptap/extension-hard-break";
import { Heading } from "@tiptap/extension-heading";
import { HorizontalRule } from "@tiptap/extension-horizontal-rule";
import { Italic } from "@tiptap/extension-italic";
import { BulletList, ListItem, ListKeymap, OrderedList } from "@tiptap/extension-list";
import { Paragraph } from "@tiptap/extension-paragraph";
import { Strike } from "@tiptap/extension-strike";
import { Text } from "@tiptap/extension-text";
import { UndoRedo } from "@tiptap/extensions";
import { Slice } from "@tiptap/pm/model";
import { EditorState, Selection } from "@tiptap/pm/state";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { useCallback, useRef, useState } from "react";
import { read, write } from "./markdown";
import { fitting, useMenu } from "./menu";
const ADDRESS = "https?:\\/\\/[^\\s()<>]+";
const Link = Mark.create({
    name: "link",
    inclusive: false,
    addAttributes: () => ({ href: { default: null } }),
    parseHTML: () => [{ tag: "a[href]", getAttrs: (link) => new RegExp(`^${ADDRESS}$`).test(link.getAttribute("href")) && null }],
    renderHTML: ({ mark, HTMLAttributes: { href: _, ...others } }) => ["a", mergeAttributes(others, { title: mark.attrs.href }), 0],
    addInputRules() {
        return [
            new InputRule({
                find: new RegExp(`\\[([^\\[\\]]+)\\]\\((${ADDRESS})\\)$`),
                handler: ({ state, range, match: [, words, href] }) => {
                    state.tr.replaceWith(range.from, range.to, state.schema.text(words, [this.type.create({ href })]));
                },
            }),
            new InputRule({
                find: new RegExp(`(?<!\\S)(${ADDRESS}(?<![.,:;!?]))[.,:;!?]*\\s$`),
                handler: ({ range: { from }, match: [, href] }) => {
                    this.editor.view.dispatch(this.editor.state.tr.addMark(from, from + href.length, this.type.create({ href })));
                    return null;
                },
            }),
        ];
    },
});
const around = (sign) => {
    const [one] = sign;
    const [written, other] = [sign.replaceAll("*", "\\*"), `[^\\s${one}]`];
    return new RegExp(`(?<![^\\s(])(${written}(${other}(?:[^${one}]*${other})?)${written})$`);
};
function goesOn(editor, typed) {
    const { state } = editor;
    const rule = state.plugins.map((plugin) => plugin.spec.isInputRules && plugin.getState(state)).find(Boolean);
    if (rule?.text !== "_" || !/^[\p{L}\p{N}]/u.test(typed))
        return false;
    return editor.chain().undoInputRule().command(({ tr }) => !!tr.insertText(typed, rule.to)).run();
}
const wide = { wide: { default: false, rendered: false } };
const extensions = [
    Document, Text, Paragraph, Code, CodeBlock, Blockquote, ListKeymap, UndoRedo, Link,
    Bold.extend({ addInputRules() { return ["**", "__"].map((sign) => markInputRule({ find: around(sign), type: this.type })); } }),
    Italic.extend({ addInputRules() { return ["*", "_"].map((sign) => markInputRule({ find: around(sign), type: this.type })); } }),
    Strike.extend({ addInputRules() { return [markInputRule({ find: around("~~"), type: this.type })]; } }),
    HorizontalRule.extend({ addInputRules() { return [nodeInputRule({ find: /^(?:---|___|\*\*\*)\n$/, type: this.type })]; } }),
    BulletList.extend({ addAttributes: () => wide }),
    OrderedList.extend({ addAttributes() { return { ...this.parent?.(), ...wide }; } }),
    ListItem.extend({ addAttributes: () => wide }),
    Heading.extend({ renderHTML: ({ node, HTMLAttributes }) => [node.attrs.level < 3 ? "h3" : "h4", HTMLAttributes, 0] }),
    HardBreak.extend({ addKeyboardShortcuts() { return { "Shift-Enter": () => this.editor.commands.setHardBreak() }; } }),
];
const isOwn = ($at) => $at.depth === 1 && $at.parent.type.name === "paragraph";
const beginsLine = ({ nodeBefore }) => !nodeBefore || nodeBefore.type.name === "hardBreak";
function asks({ selection: { empty, $from } }, closed = null) {
    if (!empty || $from.parent.type.spec.code || $from.marks().some(({ type }) => type.name === "code"))
        return null;
    const before = $from.parent.textBetween(0, $from.parentOffset, undefined, "\n");
    const [, behind] = (isOwn($from) && /(?:^|\n)\/(\w+) [\w.-]*$/.exec(before)) || [];
    const [, sign, words] = (behind ? /( )(\S*)$/ : /(?<=^|[\s(])([/@])([\w.-]*)$/).exec(before) ?? [];
    const from = $from.pos - (words?.length ?? 0) - 1;
    return sign === undefined || from === closed ? null : { sign, words: words, from, behind, acts: sign === "/" && isOwn($from) && beginsLine($from.doc.resolve(from)) };
}
const CURSOR = "\uE000";
function placed(editor, text, left) {
    let found;
    const at = text.length - left;
    editor.schema.nodeFromJSON(read(text.slice(0, at) + CURSOR + text.slice(at))).descendants((node, pos) => {
        if (node.isText && node.text.includes(CURSOR))
            found = pos + node.text.indexOf(CURSOR);
    });
    return found;
}
const isFormatted = (html) => /<(strong|b|em|i|s|del|ul|ol|h[1-6]|pre|code|blockquote|a)[\s>]/i.test(html);
export function RichText({ text, turn, left, focuses, onChange, onLeave, label, placeholder, actions, taken, onTake, onOption, names }) {
    const [closed, setClosed] = useState(null);
    const chosen = useRef({});
    const begins = useRef(1);
    const slice = (editor, words) => Slice.maxOpen(editor.schema.nodeFromJSON(read(words)).content);
    const staying = (name) => actions.find(({ write, stays }) => stays && write === name)?.stays;
    const say = (closed) => {
        const { doc, tr } = editor.state;
        const asked = asks(editor.state, closed);
        onChange(write((asked?.acts ? tr.insertText(CURSOR, asked.from).doc : doc).toJSON(), (line) => !!staying(/^\/(\w+) \S+$/.exec(line)?.[1])).replace(CURSOR, ""));
    };
    const takes = (name, from) => {
        const found = taken(`/${name}`);
        if (!found)
            return false;
        editor.view.dispatch(editor.state.tr.delete(from, editor.state.selection.to).setMeta("addToHistory", false));
        begins.current = from;
        onTake(found.acts);
        return true;
    };
    const editor = useEditor({
        extensions,
        injectCSS: false,
        enablePasteRules: false,
        onSelectionUpdate: ({ editor }) => {
            left.current = editor.state.selection.to <= 1 ? Infinity : 0;
        },
        onUpdate: ({ editor }) => {
            if (!asks(editor.state))
                setClosed(null);
            const { doc, tr, selection: { from: at, $from } } = editor.state;
            const from = begins.current;
            if (from < at && from >= $from.start() && onOption(doc.textBetween(from, at)))
                editor.view.dispatch(tr.delete(from, at).setMeta("addToHistory", false));
            else
                say(closed);
        },
        editorProps: {
            attributes: () => ({ class: "ui-prose ui-editor__text", role: "textbox", "aria-multiline": "true", "aria-label": label, "aria-placeholder": placeholder, ...chosen.current }),
            handleTextInput: (_view, _from, _to, typed) => {
                const asked = typed === " " ? asks(editor.state, closed) : null;
                return (asked?.acts && takes(asked.words, asked.from)) || goesOn(editor, typed);
            },
            clipboardTextParser: (words) => slice(editor, words),
            handlePaste: (_, event) => {
                const html = event.clipboardData?.getData("text/html");
                const words = event.clipboardData?.getData("text/plain");
                const { $from } = editor.state.selection;
                if (!words || (html && isFormatted(html)) || $from.parent.type.spec.code)
                    return false;
                const [first] = words.split("\n", 1);
                const plain = !beginsLine($from) && taken(first) ? words.slice(0, first.length + 1) : "";
                const found = isOwn($from) ? taken(words.slice(plain.length)) : undefined;
                editor.view.dispatch(editor.state.tr.replaceSelection(slice(editor, found ? plain + found.text : words)).scrollIntoView());
                if (found)
                    onTake(found.acts);
                return true;
            },
            handleKeyDown: (_, event) => {
                if (event.isComposing)
                    return false;
                if (event.key === "Enter" && (event.metaKey || event.ctrlKey))
                    return true;
                const { empty, $from } = editor.state.selection;
                if (event.key === "Backspace" && empty && $from.pos === 1 && $from.parent.type.name === "paragraph")
                    return onLeave(event);
                return menu.onKey(event);
            },
        },
    });
    const asked = useEditorState({ editor, selector: ({ editor }) => asks(editor.state, closed) });
    const menu = useMenu({
        asked: asked && asked.sign + asked.words,
        offers: asked?.sign === "/" ? actions.filter(({ code }) => code.startsWith(`/${asked.words}`)) : fitting((asked?.behind ? staying(asked.behind) : names) ?? [], asked?.words ?? ""),
        onPick: ({ write }) => {
            const { sign, from, behind } = asked;
            if (sign === "/" && !staying(write))
                return void takes(write, from);
            editor.view.dispatch(editor.state.tr.insertText(`${sign}${write}${behind ? "" : " "}`, from, editor.state.selection.to));
            if (behind)
                editor.commands.splitBlock();
        },
        onClose: () => {
            setClosed(asked.from);
            say(asked.from);
        },
    });
    chosen.current = menu.field;
    const begin = useCallback((field) => {
        if (!field)
            return;
        begins.current = 1;
        editor.view.updateState(EditorState.create({ doc: editor.schema.nodeFromJSON(read(text)), plugins: editor.state.plugins }));
        const { tr } = editor.state;
        const at = left.current > text.length ? 0 : placed(editor, text, left.current);
        editor.view.dispatch(tr.setSelection(at === undefined ? Selection.atEnd(tr.doc) : Selection.near(tr.doc.resolve(at))).scrollIntoView());
        if (focuses(field))
            editor.view.focus();
    }, [turn]);
    return (_jsxs(_Fragment, { children: [menu.menu, _jsx("div", { ref: begin, children: _jsx(EditorContent, { editor: editor, className: "ui-editor__rich" }) })] }));
}
