# Nextdoor Scraper Skill

## Overview

Monitors Nextdoor neighborhood feeds for service-related posts using Playwright browser automation.

## Installation

```bash
cd local-service-harvester
npm install playwright
npx playwright install chromium
```

## Usage

### Command Line

```bash
node skills/nextdoor-scraper.js <business_id> <neighborhood_url> [keywords...]
```

### Example

```bash
node skills/nextdoor-scraper.js \
  "550e8400-e29b-41d4-a716-446655440000" \
  "https://nextdoor.com/feed/" \
  plumber leak "water heater"
```

### As a Module

```javascript
const { scrapeNextdoor } = require('./skills/nextdoor-scraper');

const posts = await scrapeNextdoor(
  'https://nextdoor.com/feed/',
  ['plumber', 'leak', 'HVAC'],
  new Date(Date.now() - 24 * 60 * 60 * 1000) // Since yesterday
);
```

## How It Works

1. **Browser Launch** — Starts headless Chromium
2. **Navigation** — Loads Nextdoor feed URL
3. **Scroll** — Simulates user scrolling to load more posts
4. **Extraction** — Parses post content, author, timestamp
5. **Filtering** — Matches against keywords
6. **Saving** — Stores new leads in Supabase

## Data Extracted

| Field | Description |
|-------|-------------|
| `externalPostId` | Nextdoor post ID |
| `externalUrl` | Direct link to post |
| `platform` | Always "nextdoor" |
| `authorName` | Post author's name |
| `postContent` | Full post text |
| `postedAt` | ISO timestamp |
| `extractedKeywords` | Keywords found in post |
| `urgencySignals` | Words like "ASAP", "emergency" |

## Configuration

### Environment Variables

```bash
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_KEY=your-service-role-key
```

### Default Keywords

The skill searches for:
- Plumbing: plumber, plumbing, leak, water heater, clogged drain
- HVAC: HVAC, air conditioning, AC repair, furnace, heating
- Roofing: roofer, roof repair, roof leak, siding, gutter
- Electrical: electrician, electrical, outlet, wiring, breaker
- Landscaping: landscaper, lawn, tree removal, sprinkler
- General: handyman, repair, fix, emergency, ASAP, urgent

## Limitations

- **Authentication:** Public feeds only (or pre-authenticated sessions)
- **Rate Limiting:** Add delays between requests
- **Selector Fragility:** Nextdoor changes DOM frequently
- **Privacy:** Respects Nextdoor's robots.txt and ToS

## Error Handling

The skill handles:
- Network timeouts (30s default)
- Missing elements (graceful skip)
- Duplicate posts (checks DB before insert)
- Browser crashes (process exit with error)

## Cron Setup

Run every 15 minutes:

```bash
*/15 * * * * cd /path/to/lsh && node skills/nextdoor-scraper.js <business_id> <url>
```

## Testing

```bash
# Test with dry run (no DB writes)
DRY_RUN=true node skills/nextdoor-scraper.js <business_id> <url>

# Test specific keywords
node skills/nextdoor-scraper.js <business_id> <url> "emergency plumber" "burst pipe"
```

## Troubleshooting

**Issue:** No posts found
- Check URL is accessible
- Verify keywords match actual post content
- Increase scroll iterations

**Issue:** Timeout errors
- Check internet connection
- Verify Nextdoor isn't blocking IP
- Increase timeout values

**Issue:** Duplicate posts
- Verify `last_scraped_at` is updating
- Check `external_post_id` uniqueness

## Changelog

- **2026-03-02** — Initial MVP version
