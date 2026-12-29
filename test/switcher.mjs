// Alt+Tab overlay. "ui": made-up windows, no keyboard. "live": real Alt+Tab between two windows opened by this test.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn } from 'node:child_process'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright-core';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), shots = path.join(root, 'test', 'shots-switcher'); fs.mkdirSync(shots, { recursive: true });
const live = process.argv[2] === 'live', sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0; const errors = []; const check = (n, ok, x) => { if (!ok) failed++; console.log((ok ? '  ok  ' : ' FAIL ') + n + (x ? ' — ' + x : '')); };
const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'lumen-sw-'));
fs.writeFileSync(path.join(ud, 'settings.json'), JSON.stringify({ general: { language: 'ru' }, wallpaper: { desktopLive: false } }));
const kids = [];
const app = await electron.launch({ args: [root], cwd: root, env: { ...process.env, LUMEN_TEST: '1', LUMEN_FAKE_MEDIA: '1', LUMEN_USER_DATA: ud, LUMEN_TEST_SHOW: '1', LUMEN_TEST_SWITCHER: live ? 'live' : '' } });
try {
  await app.firstWindow(); let sw; for (let i = 0; i < 60 && !sw; i++) { sw = app.windows().find((p) => p.url().includes('switcher.html')); await sleep(250); }
  sw.on('pageerror', (e) => errors.push(String(e.stack))); sw.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await sleep(2500);
  const st = () => sw.evaluate(() => window.__switcher());
  const visible = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.getTitle() === 'Lumen Switcher').isVisible());
  const stats = (f) => { const a = f.slice(2).sort((x, y) => x - y); return { n: a.length, median: +a[a.length >> 1]?.toFixed(1), p95: +a[Math.floor(a.length * .95)]?.toFixed(1), max: +a.at(-1)?.toFixed(1) }; };
  if (!live) {
    const line = (l) => app.evaluate(({ ipcMain }, x) => x.forEach((q) => ipcMain.emit('switcher:test-line', null, q)), [].concat(l));
    const mon = await app.evaluate(({ screen }) => { const d = screen.getPrimaryDisplay(); return screen.dipToScreenRect(null, d.bounds); });
    const pics = [0, 1, 2, 3].map((i) => fs.readFileSync(path.join(root, 'test', 'fixtures', 'win' + i + '.jpg')).toString('base64'));
    const exes = ['C:\\Windows\\explorer.exe', 'C:\\Windows\\System32\\notepad.exe', 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Windows\\System32\\mspaint.exe'];
    const open = async (n, dir = 1, quick = false) => {
      const L = [`OPEN ${dir}|${mon.x},${mon.y},${mon.width},${mon.height}`];
      for (let i = 0; i < n; i++) { const r = i % 3 === 1 ? [300, 120, 1410, 1000] : i % 3 === 2 ? [900, 200, 640, 900] : [0, 0, mon.width, mon.height - 80]; L.push(`W|${9000 + i}|${exes[i % 4]}|${i === 4 ? 1 : 0}|${i ? 0 : 1}|${r}|Окно номер ${i + 1} с | чертой`); }
      if (quick) { await line(L.concat('LIST', 'COMMIT')); return; }
      await line(L.concat('LIST', 'SHOT ' + pics[0]));
      for (let k = 0; k < n; k += 9) { await line(L.slice(1 + k, 10 + k).map((_, j) => k + j).filter((i) => i !== 4).map((i) => `T ${9000 + i} ${pics[i % 4]}`)); }
    };
    const base = () => sw.evaluate(() => new Promise((r) => { const f = []; let l = 0; const t = (n) => { if (l) f.push(n - l); l = n; f.length < 60 ? requestAnimationFrame(t) : r(f); }; requestAnimationFrame(t); }));
    await open(8, 1, true); await sleep(200);
    check('quick tap switches without showing the overlay', !(await visible()) && (await st()).n === 0);
    await open(8); await sleep(1500); let s = await st();
    check('opens on the previous window', s.open && s.n === 8 && s.index === 1 && s.resting && await visible(), JSON.stringify({ i: s.index, pos: s.pos }));
    console.log('      idle frames', JSON.stringify(stats(await base()))); await sw.screenshot({ path: path.join(shots, 'carousel.png') }); console.log('      open frames', JSON.stringify(stats(s.frames)));
    const f0 = s.frames.length; for (let i = 0; i < 5; i++) { await line('STEP 1'); await sleep(230); } await sleep(1100); s = await st();
    check('steps with the keyboard, spring settles exactly', s.index === 6 && s.pos === 6 && s.resting, s.pos); console.log('      step frames', JSON.stringify(stats(s.frames.slice(f0))));
    check('title with a | is intact', (await sw.locator('.cap .t').last().textContent()) === 'Окно номер 7 с | чертой');
    await line('STEP 1'); await line('STEP 1'); await sleep(1400); check('goes round from last to first', (await st()).index === 0 && (await st()).pos === 0);
    await line('COMMIT'); await sleep(230); await sw.screenshot({ path: path.join(shots, 'closing.png') }); await sleep(500); check('hides after the choice', !(await visible()) && !(await st()).open);
    await open(34, -1); await sleep(1500); s = await st(); check('34 windows, Shift goes backwards', s.index === 33 && s.pos === 33, s.pos); await sw.screenshot({ path: path.join(shots, 'many.png') });
    const f1 = s.frames.length; await line('STEP 1'); await sleep(1300); s = await st(); check('ring takes the short way', s.index === 0 && s.pos === 34, s.index + ' ' + s.pos); console.log('      34 windows frames', JSON.stringify(stats(s.frames.slice(f1))));
    const over = await sw.evaluate(() => { const r = document.querySelector('#strip').getBoundingClientRect(); return [r.left, innerWidth - r.right, innerHeight - r.bottom]; }); check('icon strip fits the screen', over.every((v) => v >= 0), over.map(Math.round).join());
    await line('CANCEL'); await line('COMMIT'); await sleep(600); check('Esc closes it', !(await visible()));
    await open(1); await sleep(700); check('one window', (await st()).index === 0); await line('CANCEL'); await sleep(500);
    await open(2); await sleep(900); check('two windows', (await st()).index === 1); await sw.screenshot({ path: path.join(shots, 'two.png') });
    await sw.mouse.click(5, 5); await sleep(600); check('click outside closes', !(await visible()));
    const studio = app.windows().find((p) => p.url().includes('studio.html'));
    await studio.evaluate(() => window.lumen.settings.update({ effects: { altTab: false } })); await sleep(500); check('switch off removes the overlay window', !app.windows().some((p) => p.url().includes('switcher.html')));
  } else {
    const exe = createRequire(import.meta.url)('electron'), main = path.join(ud, 'two.cjs');
    fs.writeFileSync(main, `const {app,BrowserWindow}=require('electron');app.setPath('userData',${JSON.stringify(path.join(ud, 'two'))});app.whenReady().then(()=>{for(const [t,c,x] of [['Lumen test A','#7a5cff',200],['Lumen test B','#18b6d8',700]]){const w=new BrowserWindow({title:t,width:900,height:600,x,y:200,backgroundColor:c});w.loadURL('data:text/html,<title>'+t+'</title>');console.log('H '+t.slice(-1)+' '+w.getNativeWindowHandle().readUInt32LE(0));}});`);
    const two = spawn(exe, [main]); kids.push(two); const H = {}; two.stdout.on('data', (d) => { for (const m of String(d).matchAll(/H (\w) (\d+)/g)) H[m[1]] = m[2]; });
    const go = spawn(path.join(root, 'build', 'NativeHelper.exe'), ['switcher', '--no-hook']); kids.push(go); let said = ''; go.stdout.on('data', (d) => { said += d; });
    const ps = spawn('powershell', ['-NoProfile', '-Command', '-']); kids.push(ps); let psOut = ''; ps.stdout.on('data', (d) => { psOut += d; });
    ps.stdin.write(`Add-Type -Name K -Namespace W -MemberDefinition '[DllImport("user32.dll")] public static extern void keybd_event(byte v,byte s,uint f,System.UIntPtr e);[DllImport("user32.dll")] public static extern System.IntPtr GetForegroundWindow();[DllImport("user32.dll")] public static extern short GetAsyncKeyState(int v);'\n"RDY"\n`);
    const key = (v, up) => ps.stdin.write(`[W.K]::keybd_event(${v},0,${up ? 2 : 0},[UIntPtr]::Zero)\n`);
    const ask = async (e) => { const id = 'q' + Math.random().toString(36).slice(2); ps.stdin.write(`"${id}=$(${e})="\n`); for (let i = 0; i < 80; i++) { const m = psOut.match(new RegExp(id + '=(.*?)=')); if (m) return m[1]; await sleep(40); } return ''; };
    const fg = () => ask('[W.K]::GetForegroundWindow()');
    for (let i = 0; i < 60 && !(H.A && H.B && psOut.includes('RDY')); i++) await sleep(200);
    go.stdin.write(`go ${H.A}\n`); await sleep(500); go.stdin.write(`go ${H.B}\n`); await sleep(500);
    check('own windows are in front', await fg() === H.B, said.trim().replace(/\s+/g, ' '));
    if (await fg() === H.B) {
      key(18); key(9); key(9, true); key(18, true); await sleep(700);
      check('quick Alt+Tab switches to the other window', await fg() === H.A, await fg());
      const t0 = Date.now(); key(18); key(9); key(9, true); let t = 0; for (let i = 0; i < 60; i++) { if (await visible()) { t = Date.now() - t0; break; } await sleep(8); }
      await sleep(900); let s = await st(); check('held Alt+Tab shows the overlay', t > 0 && s.open && s.index === 1, `~${t} ms, windows: ${s.n}`); console.log('      live frames', JSON.stringify(stats(s.frames)));
      check('focus did not move while choosing', await fg() === H.A);
      key(9); key(9, true); await sleep(300); key(16); key(9); key(9, true); key(16, true); await sleep(600); s = await st(); check('Tab forward, Shift+Tab back', s.index === 1, s.index);
      key(18, true); await sleep(900); check('releasing Alt switches', await fg() === H.B && !(await visible()), await fg());
      key(18); key(9); key(9, true); await sleep(500); key(27); key(27, true); await sleep(500); key(18, true); await sleep(400);
      check('Esc keeps the current window', await fg() === H.B && !(await visible()), await fg());
      check('no key is stuck', (await ask('([W.K]::GetAsyncKeyState(18) -band 0x8000) + ([W.K]::GetAsyncKeyState(9) -band 0x8000) + ([W.K]::GetAsyncKeyState(16) -band 0x8000)')) === '0');
    }
    for (const v of [9, 16, 18]) key(v, true); await sleep(200);
  }
} catch (e) { failed++; console.log(' CRASH', e.stack); }
finally { for (const k of kids) { try { k.stdin.end(); } catch {} k.kill(); } await app.close().catch(() => {}); }
console.log('errors:', errors.length, errors.slice(0, 5).join('\n')); console.log(failed + ' failed'); process.exit(failed || errors.length ? 1 : 0);
