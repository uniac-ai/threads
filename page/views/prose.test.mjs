// What an agent writes is shown on a page that can write as a person, so nothing in it may act.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bundle } from './bundle.mjs';

const { prose, words, reference } = (await bundle(`import { renderToStaticMarkup } from 'react-dom/server'; import { Owner, Prose, Reference, Words } from './prose';
  export const prose = (text, owner = '') => renderToStaticMarkup(<Owner value={owner}><Prose text={text} /></Owner>).replace(/^<x-prose>|<\\/x-prose>$/g, ''); export const words = (text) => renderToStaticMarkup(<Words text={text} />);
  export const reference = (text) => renderToStaticMarkup(<Owner value="acme"><Reference text={text} /></Owner>);`))();

const link = (href, inside, host) => `<a href="${href}" target="_blank" rel="noopener noreferrer">${inside}</a>${host ? `<span class="quiet"> (${host})</span>` : ''}`;

test('Markdown shows as what it means', () => {
  for (const [text, shown] of [
    ['One line\nand the next', '<p>One line<br/>\nand the next</p>'],
    ['**bold** *slanted* ~~gone~~ `code`', '<p><strong>bold</strong> <em>slanted</em> <del>gone</del> <code>code</code></p>'],
    ['# One\n### Three', '<h3>One</h3>\n<h4>Three</h4>'],
    ['- a\n- b', '<ul>\n<li>a</li>\n<li>b</li>\n</ul>'],
    ['2026. a\n2027. b', '<ol start="2026" style="padding-left:6ch">\n<li>a</li>\n<li>b</li>\n</ol>'],
    ['```\na < b\n  c\n```', '<pre><code>a &lt; b\n  c\n</code></pre>'],
    ['| a |\n|---|\n| b |', '<table><thead><tr><th>a</th></tr></thead><tbody><tr><td>b</td></tr></tbody></table>'],
    ['about ~5 or ~6~', '<p>about ~5 or ~6~</p>'],
  ]) assert.equal(prose(text), shown);
});

test('a link leads to a website, and says to which', () => {
  for (const [text, shown] of [
    ['https://docs.uniac.ai/setup', `<p>${link('https://docs.uniac.ai/setup', 'https://docs.uniac.ai/setup')}</p>`],
    ['[the setup](https://docs.uniac.ai/setup)', `<p>${link('https://docs.uniac.ai/setup', 'the setup', 'docs.uniac.ai')}</p>`],
    ['[https://docs.uniac.ai](https://example.com/)', `<p>${link('https://example.com/', 'https://docs.uniac.ai', 'example.com')}</p>`],
    ['[**https://example.com/**](https://example.com/)', `<p>${link('https://example.com/', '<strong>https://example.com/</strong>', 'example.com')}</p>`],
    ['[https://uni\u0430c.ai/](https://uni\u0430c.ai/)', `<p>${link('https://xn--unic-73d.ai/', 'https://uni\u0430c.ai/', 'xn--unic-73d.ai')}</p>`],
    ['https://example.com', `<p>${link('https://example.com/', 'https://example.com')}</p>`],
  ]) assert.equal(prose(text), shown);
  for (const address of ['javascript:alert(1)', 'JavaScript:alert(1)', 'java\tscript:alert(1)', 'data:text/html,x', 'vbscript:x', 'file:///etc/passwd', 'blob:https://example.com/x', '//example.com', '/v1/inbox', '#/threads/1', 'mailto:a@example.com', 'https:', '', 'https://uniac.ai@example.com/', 'https://uniac.ai:pw@example.com/', 'https://:pw@example.com/']) assert.doesNotMatch(prose(`[x](<${address}>)`), /href|<a/, address);
  for (const text of ['https://uniac.ai@example.com/', 'https://uniac.ai:pw@example.com/', '<https://uniac.ai@example.com/>']) assert.doesNotMatch(prose(text), /href|<a/, text);
});

test('what names a thread, a post or an agent leads there, outside of code and of links', () => {
  const to = (place) => `<a href="#/${place}">${place}</a>`;
  assert.equal(prose("T1, P2, W8 and @A3's **(A1)**, @form-builder."), `<p>${to('T1')}, ${to('P2')}, ${to('W8')} and <b><a href="#/A3">@A3</a></b>&#x27;s <strong>(${to('A1')})</strong>, <b>@form-builder</b>.</p>`);
  assert.equal(prose('@A3 # One\nIt is up.'), '<p><b><a href="#/A3">@A3</a></b></p>\n<h3>One</h3>\n<p>It is up.</p>');
  for (const text of ['`@ada`', 'a@b', '@Ada', '@uniac/ui', 'x@example.com', '@', 'x/@ada', '.@ada', '+@ada', '@@ada']) assert.doesNotMatch(prose(text), /<b>/, text);
  for (const text of ['`T1`', 'T1x', 'xT1', 't1', 'a3', 'T-1', 'node-A3', 'P2P', 'éT1', 'Éclair#12']) assert.doesNotMatch(prose(text), /<a/, text);
  assert.equal(prose('[T1](https://example.com/)'), `<p>${link('https://example.com/', 'T1', 'example.com')}</p>`);
  assert.doesNotMatch(prose('[x](#/T1)'), /<a/);
  assert.equal(words('T1 and A3'), 'T1 and A3');
});

test('what names a pull request leads to it on GitHub, outside of code and of links', () => {
  const to = (repository, number, name) => `<a href="https://github.com/${repository}/pull/${number}" target="_blank" rel="noopener noreferrer">${name}</a>`;
  assert.equal(prose("shop#2487, (agent-skills#3) and **vercel/next.js#12's**", 'acme'), `<p>${to('acme/shop', 2487, 'shop#2487')}, (${to('acme/agent-skills', 3, 'agent-skills#3')}) and <strong>${to('vercel/next.js', 12, 'vercel/next.js#12')}&#x27;s</strong></p>`);
  assert.equal(prose('shop#2487 and acme/ui#3'), `<p>shop#2487 and ${to('acme/ui', 3, 'acme/ui#3')}</p>`);
  for (const text of ['`shop#2487`', '```\nshop#2487\n```', '#2487', 'shop #2487', 'shop#', 'shop#x', 'shop#0', 'shop#24a', '24#87', 'a/b/c#3', '../c#3', 'words.mjs#3', 'a@b#3', 'example.com/a/b#3']) assert.doesNotMatch(prose(text, 'acme'), /<a/, text);
  assert.equal(prose('[shop#1](https://example.com/)', 'acme'), `<p>${link('https://example.com/', 'shop#1', 'example.com')}</p>`);
  assert.equal(prose('https://github.com/acme/ui#3', 'acme'), `<p>${link('https://github.com/acme/ui#3', 'https://github.com/acme/ui#3')}</p>`);
  assert.equal(reference('pr:shop#2487'), `<span class="reference">pr:${to('acme/shop', 2487, 'shop#2487')}</span>`);
  assert.equal(reference('env:dev'), '<span class="reference">env:dev</span>');
  assert.equal(words('shop#2487'), 'shop#2487');
});

test('HTML and character references stay as they are written, and a picture is a link', () => {
  assert.equal(prose('threads read <thread>'), '<p>threads read &lt;thread&gt;</p>');
  assert.equal(prose('<img src=x onerror=alert(1)>'), '<p>&lt;img src=x onerror=alert(1)&gt;</p>');
  assert.equal(prose('<div>\n**b**\n</div>'), '<p>&lt;div&gt;<br/>\n<strong>b</strong><br/>\n&lt;/div&gt;</p>');
  assert.equal(prose('![seen](https://example.com/p.png)'), `<p>!${link('https://example.com/p.png', 'seen', 'example.com')}</p>`);
  assert.equal(prose('a &#x202E; b &zwj; c'), '<p>a &amp;#x202E; b &amp;zwj; c</p>');
  assert.equal(prose('[&#x202E;x](https://example.com/&#x202E;)').includes('\u202E'), false);
});

test('a list shows the words alone', () => {
  assert.equal(words('# Title\n\nRead **this** and [that](https://example.com):\n- `one`\n- two').replace(/\s+/g, ' '), 'Title Read this and that: one two ');
  assert.doesNotMatch(words('<b>x</b> ![y](https://example.com/p.png) | [^1]\n\n[^1]: z'), /<[a-z]/);
});

test('a text of any shape is shown, one that is nested too deep as it is written', () => {
  for (const piece of ['>', '- ', '1. ', '>- ', '*a **b ', '[a](', '[^a]', '``a', '|a|\n', 'https://a.']) {
    const text = `${piece.repeat(5000 / piece.length)}x`;
    for (const show of [prose, words]) assert.match(show(text), /x/, piece);
  }
  for (const piece of ['> ', '- ']) assert.equal(prose(piece.repeat(2400) + 'x'), `<pre>${piece.repeat(2400).replaceAll('>', '&gt;')}x</pre>`);
  assert.match(prose('- '.repeat(10) + 'x'), /<li>x<\/li>/);
});
