# Facebook Group Scraper Skill

## Overview

Monitors Facebook groups for service-related posts using Playwright with stealth mode for bot detection evasion.

## Installation

```bash
# Already included in main project
npm install playwright
npx playwright install chromium
```

## Usage

### Command Line

```bash
node skills/facebook-scraper.js <business_id> <group_url> [keywords...]
```

### Example

```bash
node skills/facebook-scraper.js \
  "550e8400-e29b-41d4-a716-446655440000" \
  "https://facebook.com/groups/houstonhomeowners" \
  plumber leak HVAC "recommendation"
```

## How It Works

1. **Stealth Launch** — Starts Chromium with anti-detection flags
2. **Human Behavior** — Random scroll delays, viewport sizing
3. **Content Extraction** — Parses Facebook's dynamic DOM structure
4. **Time Parsing** — Converts "2 hrs" to ISO timestamps
5. **Filtering** — Matches keywords, detects urgency
6. **Storage** — Saves to Supabase with duplicate checking

## Authentication

### Public Groups
No authentication required. Limited to publicly visible posts.

### Private Groups
Requires Facebook session cookies:

```javascript
const cookies = [
  {
    name: 'c_user',
    value: 'YOUR_USER_ID',
    domain: '.facebook.com'
  },
  {
    name: 'xs',
    value: 'YOUR_SESSION_TOKEN',
    domain: '.facebook.com'
  }
];

await scrapeFacebookGroup(url, keywords, since, cookies);
```

**Getting Cookies:**
1. Log into Facebook in Chrome
2. Open DevTools → Application → Cookies
3. Copy `c_user` and `xs` values

## Data Extracted

| Field | Description |
|-------|-------------|
| `externalPostId` | Facebook post ID |
| `externalUrl` | Direct link to post |
| `platform` | Always "facebook" |
| `authorName` | Post author's display name |
| `postContent` | Full post text |
| `postedAt` | ISO timestamp (parsed from relative time) |
| `extractedKeywords` | Keywords found |
| `urgencySignals` | Urgency words detected |

## Anti-Detection Measures

- Randomized User-Agent
- Realistic viewport (1920x1080)
- Random scroll delays (2-3 seconds)
- Accept-Language headers
- Timezone spoofing

## Rate Limiting

Facebook aggressively rate-limits scrapers. Best practices:

- **Frequency:** Max once per hour per group
- **Volume:** Scrape max 25 posts per run
- **Delays:** Built-in 2-3 second delays between scrolls
- **Rotation:** Use different IPs if scaling

## Limitations

- **Public Content Only** (unless authenticated)
- **Dynamic Classes** — Selectors may break if Facebook updates
- **Rate Limits** — Aggressive scraping triggers blocks
- **CAPTCHA** — May require manual intervention

## Error Handling

With `DEBUG=true`, the scraper saves screenshots:

```bash
DEBUG=true node skills/facebook-scraper.js <business_id> <url>
```

## Cron Setup

Run hourly (conservative):

```bash
0 * * * * cd /path/to/lsh && node skills/facebook-scraper.js <business_id> <url>
```

## Troubleshooting

**Issue:** "Login wall detected"
- Group is private or requires login
- Provide session cookies for access

**Issue:** No posts found
- Check group URL is correct
- Verify group has recent public activity
- Increase scroll iterations

**Issue:** Rate limited
- Increase delay between runs
- Use proxy/VPN
- Reduce posts per scrape

## Changelog

- **2026-03-02** — Initial MVP with stealth mode
