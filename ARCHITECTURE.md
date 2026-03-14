# Architecture — Local Service Lead Harvester

## System Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                    LOCAL SERVICE LEAD HARVESTER                  │
├─────────────────────────────────────────────────────────────────┤
│                                                                  │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐          │
│  │  NEXTDOOR    │  │  FACEBOOK    │  │   REDDIT     │ Scrapers  │
│  │  SCRAPER     │  │  SCRAPER     │  │   SCRAPER    │           │
│  │ (Playwright) │  │ (Playwright) │  │  (JSON API)  │           │
│  └──────┬───────┘  └──────┬───────┘  └──────┬───────┘          │
│         └──────────────────┼──────────────────┘                  │
│                            ▼                                     │
│              ┌─────────────────────────┐                        │
│              │     INTENT CLASSIFIER    │  Claude 3.5 Sonnet    │
│              │   score: 0-100          │                        │
│              │   category + strategy   │                        │
│              └────────────┬────────────┘                        │
│                           │                                      │
│                    score ≥ 70?                                   │
│                     yes  │  no                                   │
│                     ▼    ▼                                       │
│         ┌──────────────┐  ┌──────────────┐                      │
│         │   RESPONSE   │  │   NURTURE    │                      │
│         │  GENERATOR   │  │   QUEUE      │                      │
│         │   (Claude)   │  │  (7-day drip)│                      │
│         └──────┬───────┘  └──────────────┘                      │
│                │                                                 │
│                ▼                                                 │
│  ┌─────────────────────────────────────┐                        │
│  │         DELIVERY CHAIN              │                        │
│  │  WhatsApp → SMS → Email             │                        │
│  └────────────────────────────────────┘                         │
│                                                                  │
│  ┌─────────────────────────────────────┐                        │
│  │       CONVERSATION TRACKER          │                        │
│  │  Records all messages               │                        │
│  │  Detects inbound replies            │                        │
│  │  Schedules follow-ups               │                        │
│  └─────────────────────────────────────┘                        │
│                                                                  │
│  ┌─────────────────────────────────────┐                        │
│  │         ORCHESTRATOR                 │                        │
│  │  Runs every 15 min (cron)            │                        │
│  │  Weekly reports every Monday 9am     │                        │
│  └─────────────────────────────────────┘                        │
│                                                                  │
├─────────────────────────────────────────────────────────────────┤
│                         DATA LAYER                               │
│                                                                  │
│  Supabase (PostgreSQL)                                           │
│  ┌──────────┐ ┌──────────────────┐ ┌───────────┐ ┌────────────┐│
│  │businesses│ │monitored_sources │ │  leads    │ │conversations││
│  └──────────┘ └──────────────────┘ └───────────┘ └────────────┘│
│  ┌─────────────────┐  ┌──────────────────┐                      │
│  │  weekly_reports │  │  scraping_logs   │                      │
│  └─────────────────┘  └──────────────────┘                      │
│                                                                  │
├─────────────────────────────────────────────────────────────────┤
│                       EXTERNAL SERVICES                          │
│                                                                  │
│  Claude API    → Intent classification + response generation     │
│  WhatsApp API  → Primary owner notifications                     │
│  Twilio SMS    → Fallback notifications                          │
│  Resend Email  → Final fallback                                  │
│  Calendly      → Consultation booking                            │
│  Vercel        → Dashboard hosting                               │
└─────────────────────────────────────────────────────────────────┘
```

## Data Flow

### Lead Discovery (Every 15 min)
1. `orchestrator.js cron` triggers
2. Calls `runScrapers(businessId)` for each active business
3. Each scraper runs against its configured sources
4. New posts saved to `leads` table with `status: 'new'`

### Lead Processing (Every 15 min, after scraping)
1. `autoClassifyBusiness()` sends all unclassified leads to Claude
2. Claude scores each lead 0-100 and returns classification JSON
3. High-intent leads (≥70) sent to `autoRespond()`
4. `generateResponse()` creates context-aware reply
5. Response saved to `leads.ai_response_sent`
6. Business owner notified via WhatsApp → SMS → Email

### Conversation Threading (Ongoing)
1. Scrapers detect replies to our posts
2. `processInboundReply()` classifies the reply intent
3. If engaged: Claude generates follow-up response
4. If booked: lead status updated to 'booked'
5. If negative: lead status updated to 'lost'

### Follow-up Cadence
- **24h**: Initial follow-up if no response
- **7 days**: Final check-in
- **After 2 follow-ups**: Auto-mark as lost

### Weekly Reports (Monday 9am)
1. Aggregate all leads from past 7 days
2. Calculate stats (leads, responses, bookings, avg response time)
3. Claude generates 2-3 actionable insights
4. Report saved to `weekly_reports` table
5. Delivered via WhatsApp/Email

## File Structure

```
local-service-harvester/
├── orchestrator.js          # Master cron runner
├── schema.sql               # Database schema
├── apply-schema.js          # Schema deployment
├── package.json             # Dependencies + scripts
├── .env.example             # Environment variables template
├── README.md                # Developer docs
├── PRODUCT.md               # User-facing docs
├── ARCHITECTURE.md          # This file
├── SETUP.md                 # Setup guide
│
├── skills/
│   ├── nextdoor-scraper.js  # Nextdoor monitoring
│   ├── facebook-scraper.js  # Facebook group monitoring
│   ├── reddit-scraper.js    # Reddit monitoring
│   ├── intent-classifier.js # Claude-based intent scoring
│   ├── response-generator.js # AI response creation
│   ├── whatsapp-skill.js    # WhatsApp notifications
│   ├── sms-skill.js         # SMS fallback
│   ├── email-skill.js       # Email fallback + reports
│   └── conversation-tracker.js # Thread tracking + follow-ups
│
└── dashboard/               # Next.js web app
    └── src/
        ├── app/
        │   ├── dashboard/
        │   │   └── leads/   # Leads list + detail
        │   ├── onboarding/  # 4-step setup wizard
        │   └── api/
        │       ├── leads/   # Lead CRUD
        │       └── onboarding/ # Business creation
        └── components/      # Shared UI components
```

## Technology Choices

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Scraping | Playwright | Handles JS-heavy sites (FB, Nextdoor) |
| Reddit | JSON API | No auth needed for public subreddits |
| Classification | Claude 3.5 Sonnet | Best accuracy for nuanced intent |
| Follow-ups | Claude 3.5 Haiku | Cheaper for simpler generation |
| Primary notifications | WhatsApp Business | Business owners already use it |
| Fallback | Twilio → Resend | Reliable alternatives |
| Database | Supabase | Easy setup, realtime, RLS |
| Dashboard | Next.js | Familiar stack, easy Vercel deploy |

## Cron Schedule

```
# Run full pipeline every 15 minutes
*/15 * * * * node /path/to/lsh/orchestrator.js cron

# Or use OpenClaw cron for managed execution
```

## Cost Model (Per Business/Month)

| Item | Cost |
|------|------|
| Claude API (5000 classifications) | ~$10 |
| Claude API (500 responses) | ~$1.50 |
| WhatsApp API (500 messages) | ~$1.50 |
| Supabase (Free tier) | $0 |
| Vercel (Free tier) | $0 |
| **Total infra cost** | **~$13/month** |

**Revenue**: $199-$999/month per customer  
**Margin**: 90%+
