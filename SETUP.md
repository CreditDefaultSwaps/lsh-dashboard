# Setup Guide — Local Service Lead Harvester

## Prerequisites

- Node.js 18+
- Python 3.7+ (optional, for Reddit PRAW)
- Supabase account
- Anthropic API key
- WhatsApp Business API (or Twilio for SMS)

---

## Quick Start

### 1. Clone and Install

```bash
cd local-service-harvester
npm install
npx playwright install chromium
```

### 2. Configure Environment

```bash
cp .env.example .env
```

Edit `.env` with your credentials:

```bash
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_KEY=your-service-role-key
ANTHROPIC_API_KEY=sk-ant-your-key
WHATSAPP_PHONE_NUMBER_ID=your-id
WHATSAPP_ACCESS_TOKEN=your-token
```

### 3. Apply Database Schema

```bash
# Via Supabase Dashboard SQL Editor:
# Copy contents of schema.sql and run
```

Or via script (requires exec_sql function):

```bash
node apply-schema.js
```

### 4. Create Your First Business

```bash
# Via dashboard onboarding at /onboarding
# Or via API:
curl -X POST http://localhost:3000/api/onboarding \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Acme Plumbing",
    "service_type": "plumbing",
    "location_city": "Houston",
    "location_state": "TX",
    "whatsapp_number": "+15551234567",
    "response_tone": "professional",
    "sources": [
      { "type": "reddit", "url": "https://reddit.com/r/houston", "name": "r/houston" }
    ]
  }'
```

### 5. Run a Test Scrape

```bash
# Replace with your actual business_id from step 4
node orchestrator.js run <business_id>
```

### 6. Test Notifications

```bash
node skills/whatsapp-skill.js test "+15551234567"
node skills/sms-skill.js test "+15551234567"
node skills/email-skill.js test "you@example.com"
```

---

## Production Deployment

### Dashboard (Vercel)

```bash
cd dashboard
npm install
npx vercel deploy --yes
```

Add environment variables in Vercel dashboard.

### Cron Runner (Railway or cron job)

**Option A: Railway**

1. Create new Railway project
2. Point to `local-service-harvester/`
3. Set start command: `node orchestrator.js cron`
4. Add environment variables
5. Deploy

**Option B: Server Cron**

```bash
# Add to crontab (crontab -e)
*/15 * * * * cd /path/to/lsh && node orchestrator.js cron >> /var/log/lsh.log 2>&1
```

**Option C: OpenClaw Cron (Recommended)**

Add to OpenClaw cron schedule:
```
every 15 minutes: node /path/to/lsh/orchestrator.js cron
```

---

## WhatsApp Business API Setup

1. **Create Meta App**: developers.facebook.com → Create App → Business
2. **Add WhatsApp**: App Dashboard → Add Product → WhatsApp
3. **Verify Phone**: Add and verify your business phone number
4. **Get Credentials**:
   - Phone Number ID: WhatsApp → API Setup
   - Access Token: System Users or temporary token
5. **Test**: `node skills/whatsapp-skill.js test "+15551234567"`

**Approval Note**: Meta requires business verification for production access.

---

## Twilio SMS Setup (Fallback)

1. Create account: twilio.com
2. Buy a phone number ($1/month)
3. Get Account SID and Auth Token from Console
4. Add to `.env`:

```bash
TWILIO_ACCOUNT_SID=ACxxxxxxxx
TWILIO_AUTH_TOKEN=your_token
TWILIO_PHONE_NUMBER=+15551234567
```

---

## Resend Email Setup (Fallback)

1. Create account: resend.com
2. Verify your domain
3. Create API key
4. Add to `.env`:

```bash
RESEND_API_KEY=re_xxxxx
LSH_FROM_EMAIL=alerts@yourdomain.com
```

---

## Reddit API Setup (Optional)

For authenticated access (higher rate limits):

1. Go to: reddit.com/prefs/apps
2. Create "script" type app
3. Note Client ID and Secret
4. Add to `.env`:

```bash
REDDIT_CLIENT_ID=your_id
REDDIT_CLIENT_SECRET=your_secret
```

---

## Monitoring & Debugging

### Check Scraping Logs

```sql
-- In Supabase SQL Editor
SELECT platform, posts_checked, posts_new, error_message, started_at
FROM scraping_logs
ORDER BY started_at DESC
LIMIT 20;
```

### Check Lead Flow

```sql
SELECT status, count(*), avg(intent_score)
FROM leads
GROUP BY status;
```

### Manual Lead Processing

```bash
# Classify a specific lead
node skills/intent-classifier.js classify <lead_id>

# Generate response for lead
node skills/response-generator.js preview <lead_id>

# Check conversations
node skills/conversation-tracker.js summary <lead_id>
```

---

## Troubleshooting

| Issue | Fix |
|-------|-----|
| No leads found | Check keywords, increase scroll iterations |
| WhatsApp blocked | Verify phone number ID, check rate limits |
| Claude errors | Check API key, verify sufficient credits |
| Scraper timeout | Increase `timeout` in browser launch |
| Duplicate leads | Check `external_post_id` uniqueness |
