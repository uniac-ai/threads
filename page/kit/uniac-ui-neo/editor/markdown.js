import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFromMarkdown, gfmToMarkdown } from "mdast-util-gfm";
import { toMarkdown } from "mdast-util-to-markdown";
import { gfm } from "micromark-extension-gfm";
function escaped(token) {
    const words = this.stack.pop();
    const value = this.sliceSerialize(token);
    words.value += value === "@" ? "\\@" : value;
    words.position.end = { line: token.end.line, column: token.end.column, offset: token.end.offset };
}
const LANGUAGE = {
    extensions: [
        { disable: { null: ["htmlFlow", "htmlText", "labelStartImage", "characterReference", "gfmFootnoteDefinition", "gfmFootnoteCall", "gfmPotentialFootnoteCall"] } },
        gfm({ singleTilde: false }),
    ],
    mdastExtensions: [gfmFromMarkdown(), { exit: { characterEscapeValue: escaped } }],
};
const isSource = (node) => node.type === "list" ? node.children.some(({ checked }) => checked != null) : !["paragraph", "heading", "blockquote", "thematicBreak", "code"].includes(node.type);
const FORMATS = { strong: "bold", emphasis: "italic", delete: "strike" };
const WRITTEN = { bold: "strong", italic: "emphasis", strike: "delete" };
const isSame = (one, other) => JSON.stringify(one) === JSON.stringify(other);
const has = ({ marks }, mark) => marks.some((other) => isSame(other, mark));
const isCode = ({ marks }) => marks.some(({ type }) => type === "code");
const isSpace = (one) => !isCode(one) && one.text.trim() === "";
const SPACE = / +$/;
const lastParagraph = (node) => (!node || node.type === "paragraph" ? node : lastParagraph(node.content?.at(-1)));
export function read(text) {
    const source = ({ position }) => {
        const { start, end } = position;
        return text.slice(start.offset, end.offset).replace(new RegExp(`\\n[ >]{0,${start.column - 1}}`, "g"), "\n");
    };
    const words = (value, marks) => value.split("\n").flatMap((line, i) => [
        ...(i ? [{ type: "hardBreak" }] : []),
        ...(line ? [{ type: "text", text: line, ...(marks.length && { marks }) }] : []),
    ]);
    const inline = (nodes, marks = []) => nodes.flatMap((node) => {
        switch (node.type) {
            case "text":
                return words(node.value, marks);
            case "break":
                return [{ type: "hardBreak" }];
            case "strong":
            case "emphasis":
            case "delete":
                return inline(node.children, [...marks, { type: FORMATS[node.type] }]);
            case "inlineCode":
                return words(node.value, [...marks, { type: "code" }]);
            case "link":
                if (!node.title)
                    return inline(node.children, [...marks, { type: "link", attrs: { href: node.url } }]);
        }
        return words(source(node), marks);
    });
    const several = (nodes) => (nodes.length ? nodes.map(block) : [{ type: "paragraph" }]);
    const block = (node) => {
        if (isSource(node))
            return { type: "paragraph", content: words(source(node), []) };
        switch (node.type) {
            case "heading":
                return { type: "heading", attrs: { level: node.depth }, content: inline(node.children) };
            case "blockquote":
                return { type: "blockquote", content: several(node.children) };
            case "thematicBreak":
                return { type: "horizontalRule" };
            case "code":
                return {
                    type: "codeBlock",
                    attrs: { language: [node.lang, node.meta].filter(Boolean).join(" ") || null },
                    content: node.value ? [{ type: "text", text: node.value }] : [],
                };
            case "list":
                return {
                    type: node.ordered ? "orderedList" : "bulletList",
                    attrs: { ...(node.ordered && { start: node.start }), wide: !!node.spread },
                    content: node.children.map((item) => ({ type: "listItem", attrs: { wide: !!item.spread }, content: several(item.children) })),
                };
        }
        return { type: "paragraph", content: inline(node.children) };
    };
    const doc = { type: "doc", content: several(fromMarkdown(text, LANGUAGE).children) };
    const [space] = SPACE.exec(text) ?? [];
    if (space)
        lastParagraph(doc)?.content?.push({ type: "text", text: space });
    return doc;
}
function wordsOf(content = []) {
    const all = content.flatMap(({ type, text = "", marks = [] }) => {
        if (type === "hardBreak")
            return [{ text: "\n", marks: [] }];
        const kept = marks.filter(({ type, attrs }) => type !== "link" || ![text, `http://${text}`, `mailto:${text}`].includes(attrs.href));
        if (kept.length < marks.length)
            return [{ text, marks: kept, isAddress: !text.includes("`") }];
        const parts = isCode({ marks: kept }) ? [text] : text.split(/(\s+)/).filter(Boolean);
        return parts.map((part) => ({ text: part, marks: kept }));
    });
    const ends = (one) => !one || one.text === "\n";
    return all.filter((one, i) => ends(one) || !isSpace(one) || !(ends(all[i - 1]) || ends(all[i + 1])));
}
const asIs = (value) => ({ type: "asIs", value });
function phrasing(words) {
    const out = [];
    for (let from = 0; from < words.length;) {
        const { text, marks, isAddress } = words[from];
        const [outer] = marks
            .filter(({ type }) => type !== "code")
            .map((mark) => {
            const after = words.findIndex((one, i) => i > from && !has(one, mark));
            return { mark, to: after < 0 ? words.length : after };
        })
            .sort((one, other) => other.to - one.to);
        if (!outer || isSpace(words[from])) {
            const last = out.at(-1);
            if (isCode({ marks }))
                out.push({ type: "inlineCode", value: text });
            else if (isAddress)
                out.push(asIs(text));
            else if (last?.type === "text")
                last.value += text;
            else
                out.push({ type: "text", value: text });
            from += 1;
            continue;
        }
        const { mark } = outer;
        let { to } = outer;
        while (isSpace(words[to - 1]))
            to -= 1;
        const children = phrasing(words.slice(from, to).map((one) => ({ ...one, marks: one.marks.filter((other) => !isSame(other, mark)) })));
        out.push(mark.type === "link" ? { type: "link", url: mark.attrs.href, children } : { type: WRITTEN[mark.type], children });
        from = to;
    }
    return out;
}
function sourceOf(content) {
    if (content.some(({ marks }) => marks?.length))
        return;
    const text = content.map(({ type, text }) => (type === "hardBreak" ? "\n" : text)).join("");
    const [only, ...more] = fromMarkdown(text, LANGUAGE).children;
    return only && isSource(only) && !more.length ? text : undefined;
}
function parted(node) {
    const { type, content = [] } = node;
    if (type !== "paragraph")
        return [{ ...node, content: content.flatMap(parted) }];
    if (sourceOf(content))
        return [node];
    const isEnd = (one) => !one || one.type === "hardBreak";
    const parts = content
        .reduce((all, one, i) => (isEnd(one) && (isEnd(content[i - 1]) || isEnd(content[i + 1])) ? [...all, []] : [...all.slice(0, -1), [...all.at(-1), one]]), [[]])
        .filter(({ length }) => length);
    return (parts.length ? parts : [[]]).map((content) => ({ type, content }));
}
function block({ type, attrs, content = [] }) {
    switch (type) {
        case "heading":
            return { type: "heading", depth: attrs.level, children: phrasing(wordsOf(content)) };
        case "blockquote":
            return { type: "blockquote", children: content.map(block) };
        case "horizontalRule":
            return { type: "thematicBreak" };
        case "codeBlock":
            return { type: "code", lang: attrs?.language, value: content.map(({ text }) => text).join("") };
        case "bulletList":
        case "orderedList":
            return {
                type: "list",
                ordered: type === "orderedList",
                start: attrs?.start,
                spread: attrs?.wide,
                children: content.map((item) => ({ type: "listItem", spread: item.attrs?.wide, children: item.content.map(block) })),
            };
    }
    const text = sourceOf(content);
    if (text)
        return asIs(text);
    return { type: "paragraph", children: phrasing(wordsOf(content)) };
}
const sense = (content) => wordsOf(content).reduce((all, one) => {
    const last = all.at(-1);
    const marks = isSpace(one) ? [] : one.marks;
    if (last && isSame(last.marks, marks))
        last.text += one.text;
    else
        all.push({ text: one.text, marks });
    return all;
}, []);
function meaning({ type, attrs, content = [] }) {
    if (type === "paragraph" || type === "heading")
        return [type, attrs?.level, sense(content)];
    if (type === "codeBlock")
        return [type, attrs?.language || null, content.map(({ text }) => text).join("")];
    return [type, type === "orderedList" ? attrs?.start : null, !!attrs?.wide, content.map(meaning)];
}
const plainly = {
    text: (node) => node.value,
    link: (node, _, state, info) => `[${state.containerPhrasing(node, { ...info, before: "[", after: "]" })}](${/[\s()<>]/.test(node.url) ? `<${node.url}>` : node.url})`,
};
const GFM = gfmToMarkdown().extensions.filter(({ unsafe }) => !unsafe?.some(({ character }) => character === "@"));
function unused(text) {
    let code = 0x2190;
    while (text.includes(String.fromCharCode(code)))
        code += 1;
    return String.fromCharCode(code);
}
function put(node, handlers) {
    const source = JSON.stringify(node);
    const own = `&${unused(source)}`;
    const unnamed = `&${unused(source + own)}`;
    const text = toMarkdown({ type: "root", children: [block(JSON.parse(source.replaceAll("&", own).replaceAll("\\\\@", unnamed)))] }, {
        extensions: GFM,
        bullet: "-",
        rule: "-",
        listItemIndent: "one",
        fence: /"language":"(\\.|[^"\\])*`/.test(source) ? "~" : "`",
        handlers: { ...handlers, asIs: ({ value }) => value },
    });
    return text.replace(/&#x([0-9A-F]+);/g, (_, code) => (code === "A" ? " " : String.fromCharCode(parseInt(code, 16)))).replaceAll(own, "&").replaceAll(unnamed, "\\@").trim();
}
function written(node) {
    const plain = put(node, plainly);
    return isSame(read(plain).content.map(meaning), [meaning(node)]) ? plain : put(node);
}
const ACTS = /^\/[^\s/]+(?:[^\S\n].*)?$/gm;
export function write(doc, stays = () => false) {
    const { text = "", marks = [] } = lastParagraph(doc)?.content?.at(-1) ?? {};
    const said = doc.content.flatMap(parted).map((node) => (["paragraph", "heading"].includes(node.type) ? written(node).replace(ACTS, (line) => (stays(line) ? line : `\\${line}`)) : written(node))).filter(Boolean).join("\n\n");
    return said && !isCode({ marks: marks }) ? said + (SPACE.exec(text)?.[0] ?? "") : said;
}
