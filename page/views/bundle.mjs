// Views for a test, outside of a browser. Plain parts stand for the kit, so that a test sees what the page itself says.
import { createRequire } from 'node:module';
import { build } from 'esbuild';

const PARTS = ['Button', 'Choices', 'Input', 'Mark', 'Prose', 'Tile', 'Timeline', 'TimelineDay', 'TimelineEntry', 'TimelineNew', 'TimelineNote', 'Bell'];
const kit = `import { jsx, jsxs } from 'react/jsx-runtime'; export const Table = 'table'; export const Editor = ({ focus, note, children }) => jsxs('x-editor', { className: focus ? 'takes-cursor' : undefined, children: [note, children] }); export const useScrollIntoViewOnMount = () => undefined; export const defineElement = () => undefined; export const useView = () => undefined;
  export const MenuLayout = ({ menu, children }) => jsxs('x-frame', { children: [menu, children] });
  export const SideMenu = ({ end, items, children }) => jsxs('x-menu', { children: [end, items.map(({ key, href, label, count, active, on }) => jsx('a', { href, className: on, 'aria-current': active ? 'page' : undefined, children: label + (count ? ' ' + count : '') }, key)), children] });
  export const SideMenuList = ({ title, action, children }) => jsxs('x-list', { 'aria-label': title, children: [action, children] });
  export const SideMenuEntry = ({ href, code, mark, active }) => jsxs('a', { href, 'aria-current': active ? 'page' : undefined, children: [code, mark] });
  export default 'a.png';
  ${PARTS.map((name) => `export const ${name} = ({ note, variant, label, onChoose, children }) => jsxs('x-${name.toLowerCase()}', { 'aria-label': label, className: variant ?? (onChoose && 'to-choose'), children: [note, children] });`).join('\n')}`;
const plain = { name: 'plain', setup: (made) => {
  made.onResolve({ filter: /^@uniac\/|\.png$/ }, () => ({ path: 'kit', namespace: 'kit' }));
  made.onLoad({ filter: /./, namespace: 'kit' }, () => ({ contents: kit, resolveDir: import.meta.dirname }));
} };

globalThis.matchMedia = () => ({ matches: false });

/** What a source exports that uses the views. Each call runs it anew. */
export async function bundle(source) {
  const { outputFiles: [{ text }] } = await build({ stdin: { contents: source, resolveDir: import.meta.dirname, loader: 'tsx' }, bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', plugins: [plain], define: { 'process.env.NODE_ENV': '"production"' } });
  return () => {
    const made = { exports: {} };
    new Function('module', 'exports', 'require', text)(made, made.exports, createRequire(import.meta.url));
    return made.exports;
  };
}
