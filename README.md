# Local Service Lead Harvester (LSH)

## Product Overview

**Local Service Lead Harvester** is an autonomous AI agent that finds high-intent local customers for service businesses (plumbers, HVAC, roofers, electricians, landscapers) in Facebook groups, Nextdoor, and Reddit.

### Value Proposition
"Your sales rep that never sleeps — finds high-intent local customers, responds instantly with helpful advice, and books consultations directly into your calendar."

---

## Target Buyer

**Local service business owners:**
- Plumbers, HVAC, roofers, electricians, landscapers
- $500K-$2M annual revenue
- 2-10 employees
- No dedicated sales/marketing person
- Currently get leads through word-of-mouth or expensive lead gen services (Angi, HomeAdvisor)

---

## MVP Features

| Feature | Description |
|---------|-------------|
| **Source Monitoring** | Watch 3 sources: Nextdoor, local Facebook groups, Reddit |
| **Intent Detection** | NLP filter: "my water heater broke" = high intent |
| **Auto-Response** | Reply within 5 mins with helpful advice + soft pitch |
| **Conversation Threading** | Track replies, follow up if no response in 24h |
| **Calendar Booking** | Qualified leads book directly via Calendly link |
| **Weekly Report** | Leads captured, response rate, revenue attributed |

---

## Tech Stack

| Layer | Tool |
|-------|------|
| **Agent Runtime** | OpenClaw |
| **Database** | Supabase (PostgreSQL + realtime) |
| **Scraping** | Playwright (FB/Nextdoor), PRAW (Reddit) |
| **NLP** | Claude 3.5 Sonnet for intent classification |
| **Messaging** | WhatsApp Business API, Telegram Bot API, Twilio SMS |
| **Scheduling** | Calendly API |
| **Hosting** | Vercel (dashboard), Railway (scrapers) |

---

## Database Schema

### businesses
Core business profile with contact preferences.

### monitored_sources
Sources to monitor per business (Nextdoor, Facebook, Reddit).

### leads
Captured opportunities with intent scores and status tracking.

### conversations
Thread tracking for all messages.

### weekly_reports
Automated weekly performance summaries.

### scraping_logs
Debugging and monitoring for scraper health.

---

## Pricing

| Tier | Price | Includes |
|------|-------|----------|
| **Starter** | $199/mo | 1 location, 5 sources, 50 leads/mo |
| **Growth** | $399/mo | 1 location, 10 sources, 150 leads/mo, auto-responses |
| **Agency** | $999/mo | 5 locations, unlimited sources, white-label |

---

## Build Tasks

See `active-tasks.md` for full kanban with LSH-001 through LSH-016.

---

## Documentation Standards

As per product requirements:
- All code is documented inline
- Architecture decisions are logged
- API endpoints are documented
- Setup instructions are maintained
- This README is updated as features ship

---

## Getting Started (For Developers)

```bash
# Clone and setup
cd local-service-harvester
npm install

# Environment variables
cp .env.example .env
# Edit .env with your Supabase, OpenAI, and WhatsApp credentials

# Run scraper locally
npm run dev:scraper

# Run dashboard
npm run dev:dashboard
```

---

## Architecture

See `ARCHITECTURE.md` for detailed system diagrams and sub-agent coordination.

---

*Last updated: 2026-03-02*
