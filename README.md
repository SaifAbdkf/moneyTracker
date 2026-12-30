# moneyTracker

## Requirements

| What | Version | Why |
| --- | --- | --- |
| [Node.js](https://nodejs.org/) | 22 LTS or newer (developed on 24) | Runs everything: scraper, API server, web app |
| npm | comes with Node (10+) | Installs the workspace packages |
| Chromium for Playwright | installed by the command below | Only for RBC scraping (Settings → Data sources); not needed to import statements |
| Git | any recent | Cloning the repo |

Optional: Google Chrome. Set `BROWSER_CHANNEL=chrome` in `.env` to scrape with it instead of Playwright's Chromium.

## Install

```sh
npm install                       # all packages (npm workspaces)
npx playwright install chromium   # browser for the scraper (skip if you only import statements)
```

## Configure

Only for scraping: create a `.env` file at the repo root with your RBC login (it is git-ignored):

```sh
RBC_USERNAME=your-client-card-or-username
RBC_PASSWORD=your-password
# BROWSER_CHANNEL=chrome   # optional
```
