// A phone and a site: getting one screen of a design canvas onto a phone, in Chrome.
//
// The site is the real Node host (`packages/host`) on a free port, reached by a made-up private name
// (`http://oa.lan:<port>`, content at `http://<id>.oa-content.lan:<port>`, which Chrome maps to this computer), as a
// phone would reach it: at `localhost` a phone could not open anything, and the panel offers no QR code. It has one
// imported canvas with a 390 × 844 screen that links to a second artboard, its viewer and commenter links on.
//
// The site's own Share panel: with the screen shown on its own and Can view picked, the QR code opens the viewer
// invitation at the screen's preview, as Copy preview link does; with Can comment, the commenter invitation at the
// screen as it plays; under it, "Scan with a phone" with no word of this network. #212.
//
// Screenshots go to `OA_E2E_SHOTS` when it is set.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createServer } from 'node:net';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { findChrome, launch, screenshots } from './lib/browser.mjs';
import { clickOn } from './lib/host-page.mjs';
import { until } from './lib/http.mjs';
import { browserOff, copyFixture, removeTmp, repoRoot, tmpDir } from './lib/target.mjs';

const T = { timeout: 180000 };
const MAIN = path.join(repoRoot, 'packages', 'host', 'src', 'node', 'main.ts');
const IGNORE = [/favicon\.ico/];
const SHARE_BUTTON = `document.querySelector('header button[aria-label="Share"]')`;
const shots = screenshots();
const J = JSON.stringify;
const sleep = ms => new Promise(r => setTimeout(r, ms));

function skip() {
  if (browserOff || !findChrome()) return 'no browser (E2E_BROWSER=0 or no Chrome)';
  const built = ['dist/daemon/shell/index.html', 'dist/daemon/home/index.html', 'dist/server/editors/design/index.html', 'dist/server/support.js'];
  const missing = built.filter(f => !fs.existsSync(path.join(repoRoot, f)));
  return missing.length ? `the host's pages are not built (npm run build): no ${missing.join(', ')}` : false;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

/** The design fixture with a phone screen, Checkout, that links to its Main artboard. */
function checkoutCanvas(root) {
  copyFixture('design', root);
  const file = path.join(root, 'project', 'canvas.json');
  const canvas = JSON.parse(fs.readFileSync(file, 'utf8'));
  canvas.boards['Phone.dc.html'] = { x: 960, y: 0, w: 390, h: 844, radius: 40, is_interactive: true };
  canvas.order.push('Phone.dc.html');
  fs.writeFileSync(file, JSON.stringify(canvas));
  const source = fs.readFileSync(path.join(root, 'project', 'Main.dc.html'), 'utf8');
  fs.writeFileSync(path.join(root, 'project', 'Phone.dc.html'), source.replace('>Smoke canvas</h1>', '>Checkout</h1><a href="Main.dc.html">Pay now</a>'));
}

describe('one screen of a canvas on a phone, from a site', { skip: skip() }, () => {
  const ctx = {};

  before(async () => {
    const tmp = tmpDir('host-phone');
    const root = path.join(tmp, 'canvas');
    fs.mkdirSync(root, { recursive: true });
    checkoutCanvas(root);
    const port = await freePort();
    ctx.app = `http://oa.lan:${port}`;
    const env = { ...process.env, OA_DATA_DIR: path.join(tmp, 'data'), OA_PORT: String(port), OA_BIND: '127.0.0.1', OA_APP_ORIGIN: ctx.app, OA_CONTENT_ORIGIN: `http://{id}.oa-content.lan:${port}` };
    for (const name of ['OA_OWNER_KEY', 'OA_SIGNING_KEYS', 'OA_CONTENT_SAME_SITE', 'OA_GUESTS', 'OA_PUBLIC_ACCESS']) delete env[name];
    const imported = spawnSync(process.execPath, [MAIN, 'import', root], { env, encoding: 'utf8', timeout: 60000 });
    assert.equal(imported.status, 0, `import failed: ${imported.stderr}`);
    ctx.id = /as (art_[0-9a-z]+)/.exec(imported.stdout)?.[1];
    assert.ok(ctx.id, imported.stdout);
    let log = '';
    ctx.host = spawn(process.execPath, [MAIN, 'serve'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    ctx.host.stdout.on('data', chunk => (log += chunk));
    ctx.host.stderr.on('data', chunk => (log += chunk));
    ctx.stopHost = () => ctx.host.exitCode === null && ctx.host.kill('SIGKILL');
    process.on('exit', ctx.stopHost);
    const signIn = () => /(http:\/\/\S+\/auth\/sign-in#key=\S+)/.exec(log)?.[1];
    await until(signIn, 30000);
    assert.ok(signIn(), `the host printed no sign-in address:\n${log}`);
    ctx.browser = await launch({ width: 1280, height: 900, args: ['--host-resolver-rules=MAP *.lan 127.0.0.1'] });
    // The owner signs in and turns the links on.
    const home = await ctx.browser.load(signIn(), { ready: "document.getElementById('key')?.value.length > 0", ignore: IGNORE });
    await clickOn(home, "document.querySelector('form[action=\"/auth/owner-key\"] button[type=submit]')", 'Sign in');
    assert.ok(await home.waitFor(`location.href === ${J(`${ctx.app}/`)}`, 20000), 'did not land on the home page');
    const shared = await home.evaluate(`fetch('/api/open-artifacts.artifact.share', { method: 'POST', headers: { 'content-type': 'application/json' }, body: ${J(J({ id: ctx.id, access: 'link', links: { viewer: true, commenter: true } }))} }).then(r => r.json())`);
    ctx.links = { viewer: shared.links?.viewer?.url, commenter: shared.links?.commenter?.url };
    assert.ok(ctx.links.viewer?.startsWith(`${ctx.app}/s/`) && ctx.links.commenter?.startsWith(`${ctx.app}/s/`), J(shared));
    await home.close();
  });

  after(async () => {
    await ctx.browser?.close();
    if (ctx.host) {
      const exited = new Promise(resolve => (ctx.host.exitCode !== null ? resolve() : ctx.host.once('exit', resolve)));
      ctx.host.kill('SIGTERM');
      await Promise.race([exited, sleep(5000)]);
      ctx.stopHost();
      process.off('exit', ctx.stopHost);
    }
    removeTmp();
  });

  it('the site’s own Share panel has a QR code: a viewer’s opens the preview of the screen shown, a commenter’s the screen', T, async () => {
    const page = await ctx.browser.load(`${ctx.app}/a/${ctx.id}#play-phone`, { ready: SHARE_BUTTON, ignore: IGNORE });
    try {
      assert.ok(await page.waitFor(`document.querySelector('[data-play-control="back"]')`, 20000), 'the address plays the screen');
      await clickOn(page, SHARE_BUTTON, 'Share');
      const items = `[...document.querySelectorAll('[data-share-menu] [data-share-item]')].map(e => e.dataset.shareItem)`;
      const more = `document.querySelector('[data-share-copy-more]')`;
      const pick = async key => {
        await clickOn(page, `document.querySelector('[data-share-menu] [data-share-item=${key}]')`, key);
        // Asked of the Shell alone: `waitFor` takes any frame's answer, and the editor's frame never has the menu.
        assert.ok(await until(() => page.evaluate(`!document.querySelector('[data-share-menu]')`)), `the menu stays after ${key}`);
      };
      const code = role => `document.querySelector('[data-share-qr=${role}] svg')?.dataset.shareQrCode`;
      assert.ok(await page.waitFor(`document.querySelector('[data-share-role]')?.dataset.shareRole === 'viewer'`, 15000), 'the role picker starts at Can view');
      await clickOn(page, more, 'More');
      assert.ok(await page.waitFor(`${items}.includes('preview') && ${items}.includes('qr')`), `a preview link and a QR code: ${await page.evaluate(items)}`);
      await pick('qr');
      assert.ok(await page.waitFor(`${code('viewer')} === ${J(`${ctx.links.viewer}#preview-phone`)}`), `the QR code opens the preview: ${await page.evaluate(code('viewer'))}`);
      const words = await page.evaluate(`document.querySelector('[data-share-qr=viewer]').textContent`);
      assert.match(words, /Scan with a phone to open it there\./);
      assert.doesNotMatch(words, /network/);
      if (shots.dir) {
        await page.evaluate(`document.querySelector('[data-share-qr=viewer]').scrollIntoView({ block: 'end' })`);
        await sleep(300);
        await shots(page, 'site-panel-qr.png');
      }
      await clickOn(page, `document.querySelector('[data-share-role]')`, 'the role picker');
      await pick('commenter');
      assert.ok(await page.waitFor(`${code('commenter')} === ${J(`${ctx.links.commenter}#play-phone`)}`), `a commenter's opens the screen as it plays: ${await page.evaluate(code('commenter'))}`);
      assert.deepEqual(page.problems, []);
    } finally {
      await page.close();
    }
  });
});
