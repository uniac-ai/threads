// Builds what the browser runs into built/.
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';

process.chdir(import.meta.dirname);

// The kit is drawn for dashboards. Here all its sizes and gaps are a tenth smaller, but not what a finger needs, and the
// letters of a phone's fields, since the phone zooms in on any that are smaller. Its shadows and grey lines are a
// quarter thinner, and so is a line along one side of something. What frames something keeps the kit's width.
const thinner = (css) => css
  .replace(/(border-(?:top|right|bottom|left)|width|height): var\(--border-w\)/g, '$1: var(--side-w)')
  .replace(/(?:--(?:border-w-bold|line|shadow|press-depth|table-edge)[\w-]*|(?<!-)border[\w-]*|box-shadow):[^;]+/g, (line) => line.replace(/(\d+(?:\.\d+)?)px/g, (all, size) => (size < 4 ? `${Math.round(1.5 * size) / 2}px` : all)));
const smaller = {
  name: 'smaller',
  setup: ({ onLoad }) => onLoad({ filter: /uniac-ui-neo.*\.css$/ }, ({ path }) => ({
    loader: 'css', contents: thinner(readFileSync(path, 'utf8')).replace(/@media[^{]+|--tap:[^;]+|font-size: 16px|(?<![\w.#])(?<![\w-]-)(\d+(?:\.\d+)?)px/g, (all, size) => (size >= 4 ? `${size >= 20 ? Math.round(0.9 * size) : Math.round(1.8 * size) / 2}px` : all)),
  })),
};

rmSync('built', { recursive: true, force: true });
const { metafile } = await build({ metafile: true, plugins: [smaller], absWorkingDir: import.meta.dirname, entryPoints: ['page.tsx'], outdir: 'built', bundle: true, minify: true, format: 'esm', splitting: true, target: 'es2022', tsconfig: 'tsconfig.json', entryNames: '[name]-[hash]', assetNames: '[name]-[hash]', loader: { '.woff2': 'file', '.png': 'file', '.woff': 'empty' }, define: { 'process.env.NODE_ENV': '"production"' } });
// What others made and stands in the page, each with its license.
const folders = new Set(Object.keys(metafile.inputs).map((path) => /^.*node_modules\/(?:@[^/]+\/)?[^/]+\//.exec(path)?.[0]).filter(Boolean));
writeFileSync('built/licenses.txt', [...folders].sort().map((folder) => {
  const { name, version, license } = JSON.parse(readFileSync(`${folder}package.json`, 'utf8'));
  const text = readdirSync(folder).find((file) => /^licen[cs]e/i.test(file));
  if (!text) throw new Error(`${name} brings no text of its license.`);
  return `${name} ${version}, ${license}\n\n${readFileSync(folder + text, 'utf8').trim()}\n`;
}).join(`\n${'-'.repeat(72)}\n\n`));
// A browser fetches a page's icons without the sign-in, which this address asks
// for, so they stand in the page itself. The rest it keeps, by a name that changes with what is in it.
const named = (type) => readdirSync('built').find((name) => new RegExp(`^page-\\w+\\.${type}$`).test(name));
writeFileSync('built/index.html', readFileSync('index.html', 'utf8').replace(/page\.(js|css)/g, (_, type) => named(type)).replace(/icon-\d+\.png/g, (icon) => `data:image/png;base64,${readFileSync(icon, 'base64')}`));
