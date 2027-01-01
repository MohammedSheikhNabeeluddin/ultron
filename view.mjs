#!/usr/bin/env node
// Opens a video URL in N browser "bots" and keeps each one on the page for a while.
//
// Modes:
//   - Default: one Chromium process, one isolated context (own cookies) per bot.
//     This is the low-memory mode.
//   - --profiles=true: one full Chromium process + saved profile per bot (heavier).
//   - --cdp=http://localhost:9222: connect to your own Chrome (started with
//     --remote-debugging-port=9222). Each bot gets its own context inside it.
//
// Loop mode: --hours=12 --gap=10 runs round after round (bots watch, close, wait, repeat).

import { chromium } from 'playwright';
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const raw = {};
for (const a of process.argv.slice(2)) {
  const m = a.match(/^--([^=]+)(?:=(.*))?$/);
  if (m) raw[m[1]] = m[2] ?? 'true';
}

const num = (v, d) => (v === undefined || v === '' ? d : Number(v));
const bool = (v, d) => (v === undefined ? d : !(v === 'false' || v === '0'));

const cfg = {
  url: raw.url,
  bots: Math.max(1, num(raw.bots, 1)),
  seconds: num(raw.seconds, 60),
  stagger: num(raw.stagger, 3000),
  gap: num(raw.gap, 10),
  hours: num(raw.hours, 0),
  cycles: num(raw.cycles, 0),
  headless: bool(raw.headless, true),
  profiles: bool(raw.profiles, false),
  blockImages: bool(raw['block-images'], true),
  cdp: raw.cdp,
  proxy: raw.proxy,
  proxies: raw.proxies,
  check: bool(raw.check, false),
  checkUrl: raw['check-url'] || 'https://api.ipify.org?format=json',
};

// Parse one proxy line: [scheme://][user:pass@]host:port  (scheme defaults to http)
function parseProxy(text) {
  const m = String(text)
    .trim()
    .match(/^(?:(\w+):\/\/)?(?:([^:@/]+):([^@/]+)@)?([^:/]+):(\d+)$/);
  if (!m) return null;
  const scheme = m[1] || 'http';
  return {
    server: `${scheme}://${m[4]}:${m[5]}`,
    username: m[2] ? decodeURIComponent(m[2]) : undefined,
    password: m[3] ? decodeURIComponent(m[3]) : undefined,
  };
}

let proxyList = [];
try {
  if (cfg.proxies) {
    proxyList = readFileSync(cfg.proxies, 'utf8')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'))
      .map(parseProxy)
      .filter(Boolean);
    if (!proxyList.length) throw new Error(`No valid proxy lines in ${cfg.proxies}`);
  } else if (cfg.proxy) {
    const p = parseProxy(cfg.proxy);
    if (!p) throw new Error(`Bad --proxy value: ${cfg.proxy}`);
    proxyList = [p];
  }
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

function pickProxy(i) {
  return proxyList.length ? proxyList[(i - 1) % proxyList.length] : undefined;
}

if ((!cfg.url && !cfg.check) || [cfg.bots, cfg.seconds, cfg.gap, cfg.hours, cfg.stagger].some(Number.isNaN)) {
  console.error(
    'Usage: node view.mjs --url=<video url> [--bots=5] [--seconds=90] [--gap=10] [--hours=12] ' +
      '[--cycles=N] [--stagger=3000] [--headless=false] [--profiles=true] ' +
      '[--block-images=false] [--proxy=http://user:pass@host:port] [--proxies=proxies.txt] ' +
      '[--cdp=http://localhost:9222]\n' +
      '       node view.mjs --check [--bots=5] [--proxies=proxies.txt] [--check-url=https://api.ipify.org?format=json]'
  );
  process.exit(1);
}

const USER_AGENTS = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (round, i, msg) => console.log(`[round ${round} | bot ${i}] ${msg}`);

let cdpBrowser = null;
let ownBrowser = null;

async function getOwnBrowser() {
  if (!ownBrowser) {
    ownBrowser = await chromium.launch({
      headless: cfg.headless,
      channel: 'chromium',
      args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', '--disable-gpu'],
    });
  }
  return ownBrowser;
}

async function openContext(i, round) {
  const userAgent = USER_AGENTS[(i - 1) % USER_AGENTS.length];
  const viewport = { width: 1280, height: 720 };
  const proxy = cfg.cdp ? undefined : pickProxy(i);
  const opts = { userAgent, viewport };
  if (proxy) opts.proxy = proxy;

  let context;
  let close;

  if (cfg.cdp) {
    context = await cdpBrowser.newContext(opts);
    close = () => context.close();
  } else if (cfg.profiles) {
    const dir = resolve(`.profiles/bot-${i}`);
    mkdirSync(dir, { recursive: true });
    context = await chromium.launchPersistentContext(dir, {
      headless: cfg.headless,
      channel: 'chromium',
      ...opts,
      args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', '--disable-gpu'],
    });
    close = () => context.close();
  } else {
    const browser = await getOwnBrowser();
    context = await browser.newContext(opts);
    close = () => context.close();
  }

  // Blocking images and fonts is the biggest memory saving per bot.
  if (cfg.blockImages) {
    await context.route('**/*', (route) => {
      const type = route.request().resourceType();
      if (type === 'image' || type === 'font') return route.abort();
      return route.continue();
    });
  }

  return { context, close };
}

async function runBot(i, round) {
  let session;
  try {
    session = await openContext(i, round);
    const page = session.context.pages()[0] ?? (await session.context.newPage());
    log(round, i, 'opening page');
    await page.goto(cfg.url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await sleep(3000 + Math.floor(Math.random() * 2000));

    // Start playback muted if the page has a <video> (works on YouTube and most players).
    await page
      .evaluate(() => {
        const v = document.querySelector('video');
        if (v) {
          v.muted = true;
          v.play().catch(() => {});
        }
      })
      .catch(() => {});

    log(round, i, `watching for ${cfg.seconds}s`);
    await sleep(cfg.seconds * 1000);
    log(round, i, 'done');
    return true;
  } catch (err) {
    log(round, i, `failed: ${err.message}`);
    return false;
  } finally {
    if (session) await session.close().catch(() => {});
  }
}

// Check mode: open a page in every bot and print the IP it goes out with.
async function runCheck() {
  console.log(`Checking ${cfg.bots} bot(s) against ${cfg.checkUrl}\n`);
  const results = await Promise.all(
    Array.from({ length: cfg.bots }, (_, k) =>
      (async () => {
        await sleep(k * cfg.stagger);
        const i = k + 1;
        const proxy = pickProxy(i);
        const label = proxy ? proxy.server : '(no proxy, direct)';
        let session;
        try {
          session = await openContext(i, 'check');
          const page = session.context.pages()[0] ?? (await session.context.newPage());
          await page.goto(cfg.checkUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
          const text = (await page.locator('body').innerText()).trim();
          let ip = text;
          try {
            const j = JSON.parse(text);
            ip = j.ip ?? j.origin ?? text;
          } catch {
            // plain text response, e.g. "1.2.3.4"
          }
          console.log(`[bot ${i}] proxy ${label} -> IP ${ip}`);
          return { ok: true, ip };
        } catch (err) {
          console.log(`[bot ${i}] proxy ${label} -> FAILED: ${err.message.split('\n')[0]}`);
          return { ok: false };
        } finally {
          if (session) await session.close().catch(() => {});
        }
      })()
    )
  );

  const ok = results.filter((r) => r.ok);
  const unique = new Set(ok.map((r) => r.ip));
  console.log(`\nResult: ${ok.length}/${cfg.bots} bot(s) answered, ${unique.size} different IP(s).`);
  if (ok.length < cfg.bots) {
    console.log('Some bots could not reach the check URL. Test those proxies again.');
    return false;
  }
  if (unique.size < ok.length) {
    console.log('WARNING: some bots share the same IP. Use one sticky proxy line per bot, not a rotating gateway.');
    return false;
  }
  console.log('Every bot has its own IP.');
  return true;
}

let totalRuns = 0;
let totalOk = 0;

async function runRound(round) {
  console.log(`\n=== Round ${round}: ${cfg.bots} bot(s) on ${cfg.url} ===`);
  const results = await Promise.all(
    Array.from({ length: cfg.bots }, (_, k) =>
      (async () => {
        await sleep(k * cfg.stagger);
        return runBot(k + 1, round);
      })()
    )
  );
  const ok = results.filter(Boolean).length;
  totalRuns += cfg.bots;
  totalOk += ok;
  return ok;
}

async function main() {
  if (cfg.cdp) {
    cdpBrowser = await chromium.connectOverCDP(cfg.cdp);
    console.log(`Connected to your browser at ${cfg.cdp}`);
    if (proxyList.length) console.log('Note: --proxy/--proxies is ignored in --cdp mode. Proxies need the own-browser mode.');
  } else if (!cfg.profiles) {
    await getOwnBrowser();
  }

  if (proxyList.length) {
    console.log(`Proxy list: ${proxyList.length} proxy(ies). Bot i uses proxy i (wraps around when bots > proxies).`);
  }

  if (cfg.check) {
    const good = await runCheck();
    if (ownBrowser) await ownBrowser.close().catch(() => {});
    process.exit(good ? 0 : 1);
  }

  const deadline = cfg.hours > 0 ? Date.now() + cfg.hours * 3600_000 : Infinity;
  if (deadline !== Infinity) {
    console.log(`Loop mode: up to ${cfg.hours} hour(s), ${cfg.gap}s gap between rounds`);
  }

  // No --hours and no --cycles means one round only.
  const maxCycles = cfg.cycles > 0 ? cfg.cycles : cfg.hours > 0 ? 0 : 1;

  let round = 0;
  while (Date.now() < deadline) {
    round++;
    await runRound(round);
    if (maxCycles > 0 && round >= maxCycles) break;
    if (Date.now() >= deadline) break;
    const waitMs = Math.min(cfg.gap * 1000, deadline - Date.now());
    if (waitMs > 0) {
      console.log(`Waiting ${Math.ceil(waitMs / 1000)}s before the next round`);
      await sleep(waitMs);
    }
  }

  console.log(`\nFinished: ${totalRuns} bot run(s), ${totalOk} completed.`);
  process.exit(totalOk === totalRuns ? 0 : 1);
}

process.on('SIGINT', async () => {
  console.log('\nStopping...');
  if (ownBrowser) await ownBrowser.close().catch(() => {});
  process.exit(130);
});

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
