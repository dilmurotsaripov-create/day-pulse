// Снимает скриншоты основных экранов через Chrome DevTools Protocol (без доп. зависимостей).
// Запуск: сначала `npm run dev`, затем `node scripts/screenshots.mjs "<путь к chrome.exe или msedge.exe>"`.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const browserPath = process.argv[2];
const APP = process.env.APP_URL ?? 'http://localhost:5173';
const OUT = new URL('../docs/screenshots/', import.meta.url);
mkdirSync(OUT, { recursive: true });

const port = 9333;
const profile = mkdtempSync(join(tmpdir(), 'daypulse-shots-'));
const proc = spawn(browserPath, [
  '--headless=new',
  `--remote-debugging-port=${port}`,
  `--user-data-dir=${profile}`,
  '--no-first-run',
  '--hide-scrollbars',
  'about:blank',
]);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function connect() {
  for (let i = 0; i < 50; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      const page = list.find((t) => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch {}
    await sleep(200);
  }
  throw new Error('Браузер не запустился');
}

const ws = new WebSocket(await connect());
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let seq = 0;
const pending = new Map();
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
  }
});
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, (m) => (m.error ? reject(new Error(m.error.message)) : resolve(m.result)));
    ws.send(JSON.stringify({ id, method, params }));
  });
const evaluate = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;

async function viewport(width, height, mobile = false) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile });
}

async function shot(name, fullPage = true) {
  let clip;
  if (fullPage) {
    const { cssContentSize } = await send('Page.getLayoutMetrics');
    clip = { x: 0, y: 0, width: cssContentSize.width, height: cssContentSize.height, scale: 1 };
  }
  const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: fullPage, ...(clip ? { clip } : {}) });
  writeFileSync(new URL(name, OUT), Buffer.from(data, 'base64'));
  console.log('saved', name);
}

async function go(url, wait = 1500) {
  await send('Page.navigate', { url });
  await sleep(wait);
}

const clickText = (text, nth = 0) =>
  evaluate(`(() => { const b = [...document.querySelectorAll('button')].filter(x => x.textContent.includes(${JSON.stringify(text)}))[${nth}]; if (!b) return false; b.click(); return true; })()`);

await send('Page.enable');
await send('Runtime.enable');
await viewport(1440, 900);

// 1. Онбординг
await go(APP);
await evaluate('localStorage.clear()');
await go(APP, 1200);
await shot('01-onboarding.png', false);

// 2. Главный экран на демо-данных + несколько сигналов
await go(`${APP}/?demo`, 9000);
await clickText('Интересно', 1);
await sleep(300);
await clickText('Скрыть', 4);
await sleep(300);
await clickText('Интересно', 5);
await sleep(300);
await clickText('Почему здесь', 0);
await sleep(600);
await evaluate(`document.querySelector('.toast')?.remove()`);
await shot('02-today.png');

// 3. Адаптация
await clickText('Адаптация');
await sleep(600);
await shot('03-adaptation.png');

// 4. Мобильная версия
await viewport(390, 844, true);
await clickText('Сегодня');
await sleep(800);
await shot('04-mobile.png', false);

ws.close();
proc.kill();
