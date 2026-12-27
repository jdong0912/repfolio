// Make file:// tools from local sources. Native ES modules keep each painter's
// private names in scope. The import map points only at build-time source bytes.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const asData = (data) => JSON.stringify(data).replaceAll('<', '\\u003c');
function modules(entryFile) {
  const imports = {};
  const dirs = [new URL('./', import.meta.url), new URL('../../scripts/hiit/', import.meta.url)];
  function add(url) {
    const root = dirs.find((d) => url.href.startsWith(d.href));
    assert(root && /\.[cm]?js$/.test(url.pathname), 'Only local painter and studio modules');
    const key = 'repfolio/' + dirs.indexOf(root) + '/' + url.href.slice(root.href.length);
    if (!Object.hasOwn(imports, key)) {
      imports[key] = null;
      // Import specifiers inside a data: module need a base. Replace only
      // static relative specifiers, leaving named imports and exports intact.
      const source = read(url).replace(
        /(\bfrom\s+)(['"])(\.\.?\/[^'"]+)\2/g,
        (_, from, quote, path) => from + JSON.stringify(add(new URL(path, url))),
      );
      imports[key] = 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
    }
    return key;
  }
  const entry = add(new URL(entryFile, import.meta.url));
  return (
    '<script type="importmap">' +
    asData({ imports }) +
    '</script>\n<script type="module">import ' +
    JSON.stringify(entry) +
    '</script>'
  );
}
export function pages(roster, parts, poses) {
  const common = parts.filter((p) => p.owner === 'common').length;
  const unique = parts.filter((p) => p.owner === 'kou').length;
  assert.equal(parts.length, 2 * unique + common);
  const total = roster.reduce((count, [, , study, roles]) => count + (study ? 0 : roles.length), 0);
  function tool(template, style, entry) {
    return read('studio/' + template + '.html')
      .replace(
        '<!-- STYLE -->',
        () => '<style>' + read('studio/tile.css') + '\n' + read('studio/' + style + '.css') + '</style>',
      )
      .replace(
        '<!-- CODE -->',
        () =>
          '<script type="application/json" id="roster">' +
          asData(roster) +
          '</script>\n' +
          modules('./studio/' + entry + '.js'),
      );
  }
  return {
    'Parts.html': read('parts/template.html')
      .replace('/*STYLE*/', () => read('parts/style.css'))
      .replace('/*DATA*/', () => asData({ parts, poses }))
      .replace('/*SCRIPT*/', () => read('parts/controller.js'))
      .replace('{{count}}', parts.length)
      .replace('{{available}}', unique + common)
      .replace('{{unique}}', unique)
      .replace('{{common}}', common),
    'Pose.html': tool('template', 'studio', 'interface').replace('{{count}}', total),
    'Review.html': tool('review', 'review', 'review'),
  };
}
