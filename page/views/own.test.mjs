// What does something in a text stands in its writer's own words, and the page shows it so: never in a quote or in code.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { own } from '../../service/own.mjs';
import { bundle } from './bundle.mjs';

const { prose } = (await bundle(`import { renderToStaticMarkup } from 'react-dom/server'; import { Prose } from './prose'; export const prose = (text) => renderToStaticMarkup(<Prose text={text} />);`))();

test('what acts is shown as words of the writer, and what is shown as a quote or code does nothing', () => {
  for (const [acts, text] of [
    [false, '````\n```\n/close @A1\n```\n````'], [false, '```js\n/close @A1\n```'], [false, '```\n/close @A1'], [false, '~~~\n/close @A1\n```\n~~~'], [true, '~~~\na\n~~~\n/close @A1'], [true, '``` a ```\n/close @A1'],
    [false, '> a\n/close @A1'], [true, '> a\n\n/close @A1'], [false, '- > a\n/close @A1'], [true, '> # a\n/close @A1'], [false, '    /close @A1'], [false, 'a `b\n/close @A1`'], [true, 'a `b\n/close @A1'],
    [true, '- a\n/close @A1'], [true, '| a |\n|---|\n/close @A1'], [true, '[^1]: > a\n/close @A1'], [true, 'a[^1]\n\n[^1]: b\n/close @A1'],
  ]) {
    const shown = prose(text).replace(/<(blockquote|pre|code)>[^]*?<\/\1>/g, '');
    for (const word of ['/close', '@A1']) assert.deepEqual([own(text).includes(word), shown.replace(/<[^>]*>/g, '').includes(word)], [acts, acts], text);
  }
});
