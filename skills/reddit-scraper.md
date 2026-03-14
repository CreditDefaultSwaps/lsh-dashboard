# Reddit Scraper Skill

## Overview

Monitors subreddits for service-related posts using Reddit's JSON API (no auth required) or PRAW (Python) for authenticated access.

## Installation

```bash
# Node dependencies (included)
npm install node-fetch

# Optional: Python/PRAW for authenticated access
pip3 install praw
```

## Usage

### Command Line

```bash
node skills/reddit-scraper.js <business_id> <subreddit> [keywords...]
```

### Examples

```bash
# Monitor r/houston for plumbing leads
node skills/reddit-scraper.js \
  "550e8400-e29b-41d4-a716-446655440000" \
  houston \
  plumber leak "water heater" recommendation

# Full URL works too
node skills/reddit-scraper.js \
  "550e8400-e29b-41d4-a716-446655440000" \
  "https://reddit.com/r/houston" \
  HVAC electrician
```

## How It Works

1. **Dual Mode** — Tries PRAW first (Python), falls back to Node.js JSON API
2. **Fetch Posts** — Gets 50 most recent posts from subreddit
3. **Keyword Filter** — Matches title + content against keywords
4. **Deduplication** — Checks `external_post_id` before saving
5. **Storage** — Saves to Supabase leads table

## Authentication Options

### Option 1: Public API (Default)
No authentication required. Works for all public subreddits.

**Limitations:**
- 30 requests/minute rate limit
- No access to private subreddits
- Limited post history (50 most recent)

### Option 2: PRAW (Authenticated)
For higher rate limits and private subreddits.

**Setup:**
1. Create Reddit app: https://www.reddit.com/prefs/apps
2. Get Client ID and Secret
3. Set environment variables:

```bash
export REDDIT_CLIENT_ID=your_client_id
export REDDIT_CLIENT_SECRET=your_client_secret
```

## Data Extracted

| Field | Description |
|-------|-------------|
| `externalPostId` | Reddit post ID (t3_xxxx) |
| `externalUrl` | Full permalink |
| `platform` | Always "reddit" |
| `authorName` | Reddit username |
| `authorProfileUrl` | Link to user profile |
| `postContent` | Title + selftext |
| `postedAt` | ISO timestamp |
| `extractedKeywords` | Matched keywords |
| `score` | Upvote count |
| `numComments` | Comment count |

## Best Subreddits for Local Services

### By City
- r/houston, r/dallas, r/austin, r/chicago, r/nyc, r/LosAngeles
- r/HomeImprovement (national but high intent)

### By Service
- r/Plumbing, r/HVAC, r/Roofing, r/Landscaping
- r/HomeImprovement
- r/DIY (for handyman services)

### Strategy
- **Primary:** Your city subreddit (e.g., r/houston)
- **Secondary:** r/HomeImprovement (broader reach)
- **Avoid:** Niche hobby subs (low commercial intent)

## Rate Limiting

| Method | Limit | Best For |
|--------|-------|----------|
| Public API | 30/min | Most users |
| PRAW (OAuth) | 60/min | High volume |
| PRAW (Script) | 100/min | Enterprise |

## Advantages Over Facebook/Nextdoor

- ✅ **No authentication** needed for public subs
- ✅ **Stable API** (Reddit's JSON API rarely changes)
- ✅ **Structured data** (consistent format)
- ✅ **Searchable history** (can backfill)
- ✅ **Less competitive** (fewer businesses monitoring)

## Limitations

- ❌ Smaller user base than Facebook
- ❌ City subreddits vary in activity
- ❌ More discussion, fewer direct requests
- ❌ Users may be less "ready to buy"

## Cron Setup

Run every 30 minutes:

```bash
*/30 * * * * cd /path/to/lsh && node skills/reddit-scraper.js <business_id> <subreddit>
```

## Troubleshooting

**Issue:** "Reddit API error: 429"
- Rate limit hit
- Wait 10 minutes and retry
- Consider PRAW with authentication

**Issue:** No posts found
- Check subreddit exists and is public
- Verify keywords aren't too specific
- Try broader terms like "recommendation"

**Issue:** Python/PRAW not found
- Falls back to Node.js automatically
- Install Python 3 and pip for PRAW option

## Changelog

- **2026-03-02** — Initial MVP with dual-mode (PRAW + Node.js)
