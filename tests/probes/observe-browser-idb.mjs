import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';

// Probe branch only. Alter test observation, never app source, assets, or assertions.
const path = 'tests/browser.js';
let source = readFileSync(path, 'utf8');
function insert(marker, code) {
  assert.equal(source.split(marker).length, 2, 'expected one identical probe anchor');
  source = source.replace(marker, code + marker);
}
insert('let networkDown = false;', `const probeEvents = [];
const probeAt = performance.now();
function probe(label, extra) {
  if (probeEvents.length === 40) probeEvents.shift();
  probeEvents.push([Math.round(performance.now() - probeAt), label, extra ?? null]);
}
browser.on('disconnected', () => probe('source browser disconnected'));
`);
insert("  await p.goto(base);\n  await p.waitForSelector('body[data-offline=ready]');", `  p.on('crash', () => probe('open() page crashed'));
  await p.addInitScript(() => {
    const entries = [];
    Object.defineProperty(window, '__rafIdbFailures', { value: entries });
    const original = IDBFactory.prototype.open;
    const knownErrors = ['UnknownError', 'InvalidStateError', 'SecurityError', 'AbortError',
      'VersionError', 'QuotaExceededError', 'NotReadableError', 'NotAllowedError'];
    IDBFactory.prototype.open = function (...args) {
      const started = performance.now();
      const record = (error, kind) => {
        if (entries.length === 12) entries.shift();
        const message = error?.message || '';
        const category = /connection.+server.+lost|server.+disconnect/i.test(message) ? 'connection-lost'
          : /quota|space/i.test(message) ? 'quota-or-space'
          : /permission|denied|not allowed/i.test(message) ? 'access'
          : /internal|unknown/i.test(message) ? 'internal' : 'other';
        entries.push({
          ms: Math.round(performance.now() - started), error: error
            ? (knownErrors.includes(error.name) ? error.name : 'other') : null, kind, category,
        });
      };
      let request;
      try {
        request = Reflect.apply(original, this, args);
      } catch (error) {
        record(error, 'sync-throw');
        throw error;
      }
      request.addEventListener('error', () => record(request.error, 'request-error'), { once: true });
      request.addEventListener('blocked', () => record(null, 'blocked'), { once: true });
      return request;
    };
  });
`);
insert("  networkDown = false;\n  const peer = await open(context);", `  probe('prior offline lifecycle writes and backup checks complete');
`);
insert("  const fresh = await restoreBrowser.newContext(options);", `  probe('peer open; restore browser launched');
  restoreBrowser.on('disconnected', () => probe('restore browser disconnected'));
  p.on('close', () => probe('source page closed'));
  peer.on('close', () => probe('peer page closed'));
  peer.on('crash', () => probe('peer page crashed'));
`);
insert("  const clean = await open(fresh);\n  await openBackup(clean);\n  assert.equal(await input(clean, '导入 ZIP').isEnabled(), true);\n  await pick(clean, bytes.subarray(0, 125));", `  probe('independent restore context created');
`);
insert("  await disconnect(context);\n  await peer.close();", `  probe('independent restore/export completed; source disconnect requested');
`);
insert("  await observedBrowserStep(p, 'save additional machine after closing same-profile tab', async () => {", `  probe('source origin offline and peer.close resolved');
`);
insert("  } catch (error) {\n    const state = await page.evaluate(() => ({", `    // The source test remains the only assertion and error authority.
`);
insert("    console.error('Browser checkpoint:', step, JSON.stringify(state));", `    const idb = await page.evaluate(() => window.__rafIdbFailures).catch(() => null);
    console.error('Probe events:', JSON.stringify({ idb, events: probeEvents }));
`);
// Track last native page crash or disconnect even for failures before the inner checkpoint.
insert("} finally {\n  await browser.close();\n  server.close();", `} catch (error) {
  console.error('Probe uncaught milestone/events:', JSON.stringify(probeEvents));
  throw error;
`);
writeFileSync(path, source);
