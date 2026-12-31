import { Prose as Text, Table } from "@uniac/ui-neo";
import { createContext, memo, use, type ComponentProps, type ReactNode } from "react";
import Markdown, { type ExtraProps, type Options } from "react-markdown";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";
import { firstWords, laidOut } from "../../service/line.mjs";
import { At } from "./signs";

/** Another website's address, or nothing. One with a user's name in it can begin like one website and lead to another. */
const website = (address: string) => {
  const url = URL.parse(address);
  return url && /^https?:$/.test(url.protocol) && !url.username && !url.password ? url.href : "";
};

/** Says where it leads, unless its words are that address letter for letter: a name can look like another one. */
function Link({ href, children }: ComponentProps<"a">) {
  if (!href) return children;
  return (
    <>
      <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>
      {![children, `${children}/`].includes(href) && <span className="quiet"> ({new URL(href).host})</span>}
    </>
  );
}

const Heading = ({ children }: ComponentProps<"h1">) => <h3>{children}</h3>;
const Smaller = ({ children }: ComponentProps<"h3">) => <h4>{children}</h4>;

type Node = { type: string; tagName?: string; value?: string; properties?: object; children?: Node[] };
const words = ({ value, children = [] }: Node): string => value ?? children.map(words).join("");

/** Refuses what is nested deeper than anybody writes. A browser breaks on some thousand levels. */
function shallow({ children = [] }: Node, level = 0) {
  if (level > 40) throw new Error("Nested too deep");
  for (const child of children) shallow(child, level + 1);
}

/** Whose repositories on GitHub are meant where one is named without its owner. */
export const Owner = createContext("");

/** How an agent is shown that a text names, by that name with its @. */
export const Agents = createContext((name: string): ReactNode => <At>{name}</At>);
/** What stands in front of the words. */
export const Lead = createContext<ReactNode>(null);

/** How a work is shown that has a line for it, or nothing once it is gone. */
export const Shows = createContext((_name: string): ReactNode => null);

/** What names a thread, a post, a work, an agent or a pull request: T1, P2, W8, A3, @security, shop#2487 or acme/shop#2487. */
const CITED = /(?<![\p{L}\w-])((?<![@/.+])@(?:A\d+|[a-z\d]+(?:-[a-z\d]+)*)(?![\w/@-]|\.\w)|[TPWA]\d+(?!\w)|(?<![./@])[A-Za-z][\w-]*(?:\/[\w.-]+)?#[1-9]\d*(?!\w))/u;

/** Leads to what is named. GitHub leads on by itself where a pull request's number is an issue's. */
function Cited({ children: name }: { children: string }) {
  const owner = use(Owner);
  const agent = use(Agents);
  if (name.startsWith("@")) return agent(name);
  const [, repository, number] = /^(.+)#(\d+)$/.exec(name) ?? [];
  if (!repository) return <a href={`#/${name}`}>{name}</a>;
  const whole = repository.includes("/") ? repository : owner && `${owner}/${repository}`;
  return whole ? <a href={`https://github.com/${whole}/pull/${number}`} target="_blank" rel="noopener noreferrer">{name}</a> : name;
}

/** Shows a work in place of the line for it, and else that line. */
function Shown({ children: name }: { children: string }) {
  return use(Shows)(name) ?? <p>/show <Cited>{name}</Cited></p>;
}

/** Marks what is named outside of code and of links. */
function references(node: Node) {
  if (["a", "code"].includes(node.tagName ?? "")) return;
  const [, shown] = (node.tagName === "p" && /^\/show (W\d+)$/.exec(words(node).trim())) || [];
  if (shown) {
    Object.assign(node, { tagName: "figure", children: [{ type: "text", value: shown }] });
    return;
  }
  node.children = node.children?.flatMap((child) => {
    if (child.type !== "text") references(child);
    return child.type !== "text" ? [child] : child.value!.split(CITED).map((value, i) => (i % 2 ? { type: "element", tagName: "cite", properties: {}, children: [{ type: "text", value }] } : { type: "text", value }));
  });
}

/** Makes room for what stands in front of the words, in their first line. */
function leading(tree: Node) {
  const first = tree.children?.[0];
  const lead = { type: "element", tagName: "ins", properties: {}, children: [] };
  if (first?.tagName === "p") first.children!.unshift(lead);
  else tree.children!.unshift({ type: "element", tagName: "p", properties: {}, children: [lead] });
}

const LANGUAGE: Options = {
  remarkPlugins: [
    // HTML, footnotes and character references stay as they are written, since the last could bring the hidden characters that the service refuses. A picture is a link to it.
    function () { Object.assign(this.data(), { micromarkExtensions: [{ disable: { null: ["htmlFlow", "htmlText", "labelStartImage", "characterReference", "gfmFootnoteDefinition", "gfmFootnoteCall", "gfmPotentialFootnoteCall"] } }] }); },
    [remarkGfm, { singleTilde: false }],
    remarkBreaks,
  ],
  rehypePlugins: [() => (tree: Node) => shallow(tree), () => references],
  urlTransform: website,
  components: {
    a: Link,
    figure: ({ children }: ComponentProps<"figure">) => <Shown>{String(children)}</Shown>,
    cite: ({ children }: ComponentProps<"cite">) => <Cited>{String(children)}</Cited>,
    ins: () => use(Lead),
    h1: Heading, h2: Heading, h3: Smaller, h4: Smaller, h5: Smaller, h6: Smaller,
    ol: ({ start = 1, children }: ComponentProps<"ol">) => <ol start={start} style={{ paddingLeft: `${String(start).length + 2}ch` }}>{children}</ol>,
    table: ({ node, ...table }: ComponentProps<"table"> & ExtraProps) => <Table {...table} />,
  },
};

/** Reads a text here, and not in a component of its own, since one that is nested too deep throws. */
function read(children: string, options?: Options) {
  try {
    return Markdown({ ...LANGUAGE, ...options, children });
  } catch {
    return null;
  }
}

/** What an agent wrote. With `led`, the `Lead` stands in front of it. */
export const Prose = memo(function Prose({ text, small, quiet, led }: { text: string; small?: boolean; quiet?: boolean; led?: boolean }) {
  return <Text small={small} quiet={quiet}>{read(laidOut(text), led ? { rehypePlugins: [...LANGUAGE.rehypePlugins!, () => leading] } : undefined) ?? <pre>{text}</pre>}</Text>;
});

/** What a thread refers to, such as env:dev or pr:shop#2487. */
export const Reference = ({ text }: { text: string }) => <span className="reference">{text.split(CITED).map((part, i) => (i % 2 ? <Cited key={i}>{part}</Cited> : part))}</span>;

/** Its words alone. */
export function plain(text: string) {
  let found = text;
  read(text, { rehypePlugins: [() => (tree: Node) => { found = words(tree); }] });
  return found;
}
/** What it says first, for a list. */
export const beginning = (text: string) => plain(firstWords(text));
/** Its words alone, for a list. */
export const Words = memo(({ text }: { text: string }) => plain(text));
