# WhatsApp Integration Skill

## Overview

Sends WhatsApp notifications to business owners for new leads, weekly reports, and system alerts using the WhatsApp Business API.

## Prerequisites

### 1. Meta Business Account
- Create at [business.facebook.com](https://business.facebook.com)
- Verify your business

### 2. WhatsApp Business API
- Go to [developers.facebook.com](https://developers.facebook.com)
- Create app → Business → WhatsApp
- Connect your phone number

### 3. Get Credentials
- **Phone Number ID**: From WhatsApp → API Setup
- **Access Token**: Generate in System Users or App Dashboard

### 4. Environment Variables

```bash
export WHATSAPP_PHONE_NUMBER_ID="your_phone_number_id"
export WHATSAPP_ACCESS_TOKEN="your_access_token"
```

## Usage

### Test Configuration

```bash
node skills/whatsapp-skill.js test "+15551234567"
```

### Send New Lead Alert

```bash
node skills/whatsapp-skill.js alert <business_id> <lead_id>
```

### Send Weekly Report

```bash
node skills/whatsapp-skill.js report <business_id> <report_id>
```

### Send Response Confirmation

```bash
node skills/whatsapp-skill.js confirm <business_id> <lead_id>
```

## Message Types

### 1. New Lead Alert

🚨 *New Lead — Score: 85/100*

*Platform:* nextdoor
*Intent:* emergency

*Post:*
"Water heater burst at 2am..."

*Matched Keywords:* plumber, leak, emergency

*AI Response Sent:* ✅

### 2. Weekly Report

📊 *Weekly Report — Mar 1 to Mar 7*

*Leads Captured:* 23
*Responded:* 18
*Consultations Booked:* 4

*Top Source:* Nextdoor Houston Heights

### 3. System Alert

⚠️ *Scraper Error*

Facebook scraper failed for Houston Homeowners group. Retrying in 15 minutes.

## Phone Number Formatting

The skill automatically formats numbers:
- `+1 (555) 123-4567` → `15551234567`
- `555-123-4567` → `15551234567` (assumes US)
- `+44 7700 900123` → `447700900123`

## Limitations

### WhatsApp Business API Constraints
- **Templates required** for first contact (24h window rule)
- **Session messages** only after customer replies
- **Rate limits**: 80 messages/second per number
- **Approval required** for business verification

### Workarounds

**First Contact Issue:**
- Use Twilio WhatsApp (no 24h rule)
- Or: Ask customers to message you first
- Or: Use SMS fallback for cold outreach

## Alternative: Twilio WhatsApp

If Meta Business API is too complex:

```javascript
const twilio = require('twilio');
const client = twilio(accountSid, authToken);

await client.messages.create({
  from: 'whatsapp:+14155238886',
  to: 'whatsapp:+15551234567',
  body: 'Your message here'
});
```

Twilio WhatsApp:
- ✅ No 24h window restriction
- ✅ Easier setup
- ✅ Sandbox for testing
- ❌ Higher per-message cost ($0.005 vs $0.003)

## Cost

| Provider | Per Message | Setup |
|----------|-------------|-------|
| Meta Business API | ~$0.003 | Complex |
| Twilio WhatsApp | $0.005 | Easy |

## Testing

Use the test command before going live:

```bash
node skills/whatsapp-skill.js test "your_phone_number"
```

Expected: Receive test message within 10 seconds.

## Troubleshooting

**Error: "Credentials not configured"**
- Check env vars are set
- Verify tokens haven't expired

**Error: "Invalid phone number"**
- Ensure number includes country code
- Number must be registered with WhatsApp

**Error: "Message failed to send"**
- Check rate limits (80/sec)
- Verify 24h window (for non-template)
- Check phone number ID is correct

## Changelog

- **2026-03-02** — Initial MVP with Meta Business API support
