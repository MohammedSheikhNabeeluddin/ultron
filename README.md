# ultron

Bot runners that open a video URL in a browser and watch it for a set time.

Each bot gets its own isolated browser context (own cookies), so it looks like a separate visitor.
A loop mode can repeat the round for hours.

> Heads up: fake views break the terms of YouTube and most video sites. The video or channel can be removed. Views from one IP and from server IPs usually **do not count**. Run it on your own computer and your own internet line for the best chance that a view registers. The script cannot check if a view was counted.

## Install

```bash
npm install
npx playwright install chromium
```

## Quick run

```bash
node view.mjs --url="https://www.youtube.com/watch?v=YOUR_ID" --bots=5 --seconds=60
```

## Loop for hours

```bash
node view.mjs --url="https://www.youtube.com/watch?v=YOUR_ID" --bots=5 --seconds=60 --gap=10 --hours=12
```

This starts 5 bots. Each one opens the video and watches for 60 s. Then all close, the script waits 10 s, and the round starts again. It stops after 12 hours. A round takes about `seconds + gap` (70 s here), so 12 hours is about 600 rounds and about 3000 bot runs. Not 3000 views: most will not count, and sites start to block after many hits from one IP.

Use `--cycles=10` to run a fixed number of rounds instead of hours. Press Ctrl+C to stop.

## Low memory

The default mode starts **one** Chromium process and opens one light tab (context) per bot, and blocks images and fonts. That costs a lot less memory than one full browser per bot.

- `--block-images=false` lets images load again (uses more memory).
- `--profiles=true` gives every bot a full browser with a saved profile in `.profiles/` (heavier, but cookies survive between runs).
- Add `--headless=false` to watch the windows (slower and heavier; use small `--bots`).

## Mode: bots use your own Chrome (your IP, your logins)

Close all Chrome windows. Start Chrome with a remote debugging port:

```bash
# Windows
"C:\Program Files\Google\Chrome\Application\chrome.exe" --remote-debugging-port=9222

# macOS
/Applications/Google\ Chrome.app/Contents/MacOS/Google\ Chrome --remote-debugging-port=9222

# Linux
google-chrome --remote-debugging-port=9222
```

Then run the bots against it:

```bash
node view.mjs --cdp=http://localhost:9222 --url="https://www.youtube.com/watch?v=YOUR_ID" --bots=3 --seconds=60 --gap=10 --hours=12
```

Each bot gets its own isolated context inside that Chrome, so cookies stay apart. All traffic goes out through your computer. The script does not close your Chrome when it ends.

## Options

| Flag | Default | Meaning |
| --- | --- | --- |
| `--url` | required | Video page to open |
| `--bots` | `1` | Bots per round |
| `--seconds` | `60` | How long each bot stays on the page |
| `--gap` | `10` | Seconds to wait between rounds |
| `--hours` | `0` | Loop for this many hours (`0` = one round only) |
| `--cycles` | `0` | Stop after this many rounds (`0` = no limit) |
| `--stagger` | `3000` | Delay in ms between bot starts inside a round |
| `--headless` | `true` | Set to `false` to show the windows |
| `--profiles` | `false` | One full saved browser profile per bot (heavy) |
| `--block-images` | `true` | Block images and fonts to save memory |
| `--proxies` | none | File with one proxy per line, bot i uses line i |
| `--proxy` | none | One proxy for all bots |
| `--check` | `false` | Check mode: open the test page in each bot and print its IP |
| `--check-url` | `https://api.ipify.org?format=json` | Page used by `--check` |
| `--cdp` | none | Connect to your own Chrome, e.g. `http://localhost:9222` |

## Different IP per bot (proxies)

In the default mode each bot can use its own proxy, so each tab goes out on a different IP.

Create `proxies.txt`: one proxy per line, no spaces:

```
# http proxy with login
http://user:pass@gate.provider.com:8080
# socks5 proxy
socks5://user:pass@1.2.3.4:1080
# proxy without login
http://5.6.7.8:3128
```

Run with the list:

```bash
node view.mjs --url="https://www.youtube.com/watch?v=YOUR_ID" --bots=5 --seconds=60 --gap=10 --hours=12 --proxies=proxies.txt
```

Bot 1 uses line 1, bot 2 uses line 2, and so on. When bots > lines, it starts again from line 1. Running in loop mode reuses the same list every round. `--proxy=http://user:pass@host:8080` sets one proxy for all bots. `proxies.txt` is in `.gitignore`, so your logins are not committed.

Proxies do not work with `--cdp` (your own Chrome), because Chrome sets the proxy for the whole browser, not per tab.

### Check that every bot has its own IP

Before a long run, test the list. This opens `api.ipify.org` in every bot (with its proxy) and prints the IP each bot went out with:

```bash
node view.mjs --check --bots=5 --proxies=proxies.txt
```

Output looks like:

```
[bot 1] proxy http://gate.provider.com:8080 -> IP 185.22.10.4
[bot 2] proxy http://gate.provider.com:8081 -> IP 91.14.3.77
...
Result: 5/5 bot(s) answered, 5 different IP(s).
Every bot has its own IP.
```

It exits with code 0 when every bot answered and every IP is different. Else it prints a warning or lists the bots that failed. Flags: `--check-url` changes the test page (default `https://api.ipify.org?format=json`). No `--url` is needed in check mode. In `--cdp` mode the check shows your own IP, because per-tab proxies do not work there.

**What a proxy does not fix**:

- Free proxies and datacenter proxies are usually already on block lists. Paid residential or mobile proxies cost money (per GB) and work better.
- The site still sees a fresh browser: no history, no login, no watch history, near-zero mouse movement. That is the bigger bot signal.
- Sites count a limited number of views per IP and per day, and they throttle or captcha after many hits.
- A rotating gateway (one address, new IP on each request) is often blocked from video sites, because the IP changes inside the same video session. A list of sticky IPs (one IP held for the whole watch) fits this script better: one line per bot.
- Different IPs do not make separate accounts look unrelated. Platforms link accounts by browser fingerprint, cookies, login times, watch history, and the same actions. Each account on its own proxy is still one operator in their eyes.

## Why not Rust?

The language does not matter here. The bot script only sends a few commands. The memory and speed come from the browser. A Rust version (for example with `chromiumoxide`) would save maybe 30–50 MB of script memory, while each browser already uses hundreds of MB. Node + Playwright is the same speed in practice. Keep Node unless you have another reason.

## Limits of this browser

Bots cannot drive the Freebuff preview browser. This cloud machine also has a server IP, which video sites usually flag. Copy the repo to your own computer and run it there.
