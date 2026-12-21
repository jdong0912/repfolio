// A new private WebKit context stores IndexedDB in its network process, not on disk.
// Each user-facing scenario represents a distinct installed device. Closing a test
// context closes its whole browser; separate tabs must use the same context.
import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const devices = new Set();
const owners = new WeakMap();
async function launch(device) {
  const context = await device.engine.launchPersistentContext(device.path, {
    ...device.options, executablePath: process.env.BROWSER_PATH || undefined,
  });
  device.context = context;
  owners.set(context, device);
  const pages = context.pages();
  assert(pages.length <= 1 && (!pages.length || pages[0].url() === 'about:blank'));
  // MiniBrowser exits when its last tab closes. Preserve its inert, cross-origin
  // startup blank tab so closing the last *app* page in normal tab-lifecycle
  // scenarios does not implicitly close the device itself. Never visit the app
  // in this tab. Explicit restartInstalledDevice closes the entire browser.
  if (!pages.length) await context.newPage();
  return context;
}
export async function testDevice(browser, options) {
  const engine = browser.browserType();
  if (engine.name() !== 'webkit') return browser.newContext(options);
  const device = { engine, options, path: await mkdtemp(join(tmpdir(), 'repfolio-test-device-')) };
  devices.add(device);
  return launch(device);
}
export async function restartInstalledDevice(context) {
  const device = owners.get(context);
  assert(device && device.context === context);
  const files = (await readdir(device.path, {recursive:true})).filter(f => /(?:^|[/])IndexedDB\.sqlite3$/.test(f));
  assert(files.length && (await Promise.all(files.map(f => stat(join(device.path, f))))).some(s => s.isFile() && s.size > 0),
    'workout database must have been committed to a real IndexedDB file');
  await context.close();
  return launch(device);
}
export async function cleanupDevices() {
  for (const device of devices) {
    try { await device.context?.close(); }
    finally { await rm(device.path, {recursive:true, force:true}); }
  }
}
