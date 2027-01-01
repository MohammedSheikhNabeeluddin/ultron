# view.README.md — how to run the bot script

The bot script is **`view.mjs`**, in the top folder of this repo.

```
ultron/
  view.mjs            <- the bot script
  README.md           <- full docs and all flags
  view.README.md      <- this file: short run steps
  package.json
  proxies.txt.example <- copy to proxies.txt and add your proxies
```

## Run it in 5 steps

Open a terminal in the repo folder (the folder that has `view.mjs`).

**1. Install once**
```bash
npm install
npx playwright install chromium
```

**2. (Optional) Add proxies so each bot has its own IP**

Copy `proxies.txt.example` to `proxies.txt` and put one proxy per line:
```
http://user:pass@gate.provider.com:8080
http://user:pass@gate.provider.com:8081
```

**3. (Optional) Check the proxies**
```bash
node view.mjs --check --bots=5 --proxies=proxies.txt
```
You want to see `Every bot has its own IP.`

**4. Start the bots**

Put your video link in `--url`. Put the loop time in `--hours`.
```bash
node view.mjs --url="https://www.youtube.com/watch?v=YOUR_ID" --bots=5 --seconds=60 --gap=10 --hours=12 --proxies=proxies.txt
```
Leave the terminal open. It runs round after round and stops by itself after 12 hours.

Short single run (one round, then stop):
```bash
node view.mjs --url="https://www.youtube.com/watch?v=YOUR_ID" --bots=5 --seconds=60
```

**5. Stop early**

Press `Ctrl+C` in the terminal.

## Flags you will use

| Flag | What it does | Example |
| --- | --- | --- |
| `--url` | Video page to open. Required every time you start. | `--url="https://..."` |
| `--bots` | How many bots start in each round | `--bots=5` |
| `--seconds` | How long each bot stays on the video | `--seconds=60` |
| `--gap` | Seconds to wait between rounds | `--gap=10` |
| `--hours` | Loop for this many hours, then stop | `--hours=12` |
| `--proxies` | File with one proxy per line | `--proxies=proxies.txt` |
| `--check` | Print the IP of each bot and exit | `--check` |
| `--headless=false` | Show the browser windows (do not use with many bots) | `--headless=false` |

All flags and notes: see `README.md`.

## Common problems

- **`Cannot find package 'playwright'`** — run `npm install` in the repo folder.
- **`Executable doesn't exist ...`** — run `npx playwright install chromium`.
- **Bot opens the site but the proxy fails** — test with `--check`, and check that proxy line by line.
- **Bot count is bigger than the proxy lines** — IPs repeat, because bot 6 uses proxy 1 again.
- **Nothing counts** — a view is not promised. Check the view number before and after a small run.
