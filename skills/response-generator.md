# Response Generator Skill

## Overview

Generates personalized AI responses to leads using Claude API. Creates context-aware, tone-matched responses based on intent classification and business voice settings.

## Installation

```bash
# Already included
npm install @anthropic-ai/sdk
```

## Usage

### Generate Response for Lead

```bash
node skills/response-generator.js generate <lead_id>
```

### Preview Response (Don't Save)

```bash
node skills/response-generator.js preview <lead_id>
```

### Preview Multiple for Business

```bash
# Preview 5 responses
node skills/response-generator.js preview-business <business_id>

# Preview 10 responses
node skills/response-generator.js preview-business <business_id> 10
```

### Auto-Respond to All High-Intent Leads

```bash
# Respond to leads with score ≥70 (default)
node skills/response-generator.js auto <business_id>

# Custom threshold and limit
node skills/response-generator.js auto <business_id> 85 50
```

## Voice/Tone Options

Configure in `businesses.response_tone`:

| Tone | Style | Best For |
|------|-------|----------|
| **professional** | Formal, courteous, no contractions | Commercial clients, luxury services |
| **friendly** | Warm, conversational, contractions | Residential, family-oriented |
| **direct** | Short, efficient, minimal fluff | Emergency services, busy professionals |

## Response Structure

Every response follows this 5-part structure:

1. **Acknowledgment** — "That sounds stressful..."
2. **Validation** — "Burst pipes are unfortunately common..."
3. **Helpful Info** — One piece of actionable advice
4. **Soft Offer** — "We'd be happy to help..."
5. **CTA** — "Can you tell me your location?"

## Examples by Intent

### Emergency (Score 90+)
**Input:** "Water heater burst at 2am, flooding my garage! Need emergency plumber ASAP in The Heights!"

**Response (Friendly):**
> Oh no! That sounds incredibly stressful. For burst water heaters, the first step is shutting off your main water valve—usually near the front of the house.
>
> We specialize in emergency repairs and have a team available 24/7. Most burst heater situations can be contained within an hour, and we'd be happy to come assess the damage today.
>
> Can you tell me roughly where you're located in The Heights? We can have someone there within the hour. — Acme Plumbing

### Planning (Score 60-70)
**Input:** "Thinking about getting my roof replaced this spring. Any recommendations for good roofers in Houston?"

**Response (Professional):**
> Hello! Spring is an excellent time for roof replacement in Houston before the summer heat.
>
> The cost typically depends on your roof size, material choice, and any underlying damage. Most homeowners invest between $8,000-$15,000 for a complete replacement with quality materials.
>
> We'd be happy to provide a detailed, no-pressure inspection and quote. We've been serving Houston for 15 years and have over 200 five-star reviews.
>
> Would you like to schedule a free 30-minute consultation? You can book here: [link] — Summit Roofing

### Referral Request (Score 50-60)
**Input:** "Who do you guys use for HVAC? My AC is making weird noises."

**Response (Direct):**
> Hi! Weird noises usually mean the system is working harder than it should—often a sign it's time for service before it breaks completely.
>
> We handle AC repairs and maintenance across Houston. Common culprits are loose belts, failing motors, or refrigerant issues.
>
> We can diagnose it for $89 (waived if you choose us for repairs). Available this week?
>
> Book: [link] or call (555) 123-4567 — CoolAir HVAC

## Platform Character Limits

| Platform | Limit |
|----------|-------|
| Nextdoor | 2,000 |
| Facebook | 2,000 |
| Reddit | 10,000 |
| WhatsApp | 4,096 |
| SMS | 1,600 |
| Email | 10,000 |

Responses are automatically truncated if they exceed platform limits.

## Personalization

The generator automatically includes:
- **Customer name** (from post author)
- **Specific problem** (extracted services)
- **Location** (city from business profile)
- **Urgency language** (if emergency detected)
- **Booking link** (from business profile)

## Cost

- ~$0.003 per response (Claude 3.5 Sonnet)
- 100 responses = ~$0.30
- Much cheaper than human writers

## Integration Flow

```
Scraper → Intent Classifier → Response Generator → Delivery Skill
                                           ↓
                                    Saved to DB
                                           ↓
                                    Sent to Lead
```

## Testing

Always preview before auto-sending:

```bash
# Preview first
node skills/response-generator.js preview-business <business_id> 10

# If quality looks good, auto-send
node skills/response-generator.js auto <business_id>
```

## Changelog

- **2026-03-02** — Initial MVP with 3 voice profiles
