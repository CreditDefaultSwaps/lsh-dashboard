# Intent Classifier Skill

## Overview

Uses Claude AI to analyze social media posts and classify purchase intent on a 0-100 scale. Determines if/when/how to respond to leads.

## Installation

```bash
npm install @anthropic-ai/sdk
```

Set environment variable:
```bash
export ANTHROPIC_API_KEY=your_key_here
```

## Usage

### Classify Single Lead

```bash
node skills/intent-classifier.js classify <lead_id>
```

### Batch Classify

```bash
node skills/intent-classifier.js batch <lead_id1,lead_id2,lead_id3>
```

### Auto-Classify Business

```bash
# Classify all unclassified leads (default: 50 max)
node skills/intent-classifier.js auto <business_id>

# Custom limit
node skills/intent-classifier.js auto <business_id> 100
```

### Get Leads Ready for Response

```bash
# Get high-intent leads ready for auto-response (default: score ≥70)
node skills/intent-classifier.js ready <business_id>

# Custom threshold
node skills/intent-classifier.js ready <business_id> 85
```

## Intent Scoring System

| Score | Category | Response Strategy |
|-------|----------|-------------------|
| 90-100 | Emergency | Immediate (5 min), premium pricing OK |
| 70-89 | High Intent | Fast (1 hour), offer consultation |
| 50-69 | Planning | Standard (24h), provide quote |
| 30-49 | Low Intent | Nurture sequence, follow up in 1 week |
| 0-29 | No Intent | Ignore or very soft touch |

## Intent Categories

- **emergency**: Immediate need (burst pipe, no heat, roof leaking)
- **planning**: Research phase (renovating next month, getting quotes)
- **price_shopping**: Comparing options ("how much does X cost?")
- **question**: Seeking advice ("can I DIY this?")
- **referral_request**: Asking for recommendations ("who do you use?")
- **complaint**: Negative experience with competitor
- **spam**: Promotional or irrelevant

## Classification Output

For each post, Claude returns:

```json
{
  "intent_score": 85,
  "intent_category": "emergency",
  "services_needed": ["water heater repair", "leak detection"],
  "urgency_signals": ["flooding", "asap", "tonight"],
  "budget_indicators": "not_price_sensitive",
  "competitive_situation": "open_field",
  "response_strategy": "immediate",
  "response_tone": "empathetic",
  "personalization_hooks": ["mention flooding", "offer 24/7 service"],
  "objections_to_address": ["response time", "cost concerns"]
}
```

## How It Works

1. **Fetch Lead** — Gets post content from Supabase
2. **Build Prompt** — Injects post into classification template
3. **Claude Analysis** — AI evaluates intent signals
4. **Parse JSON** — Extracts structured classification
5. **Update Database** — Saves score and category to lead record
6. **Queue Response** — High scores trigger auto-response

## Prompt Engineering

The classification prompt includes:
- **Context**: Platform, content, found keywords
- **Scoring criteria**: What makes a 90 vs 50
- **Categories**: Clear definitions with examples
- **Output format**: Strict JSON schema
- **Business context**: Service type considerations

## Cost

- ~$0.002 per classification (Claude 3.5 Sonnet)
- 1000 leads = ~$2
- Much cheaper than manual review

## Integration with Response Generator

The classifier feeds directly into response generation:

```javascript
const classification = await classifyLead(leadId);

if (classification.intent_score >= 70) {
  await generateResponse(leadId, classification);
}
```

## Testing

Test with sample posts:

```bash
# Create test lead first
# Then classify
node skills/intent-classifier.js classify <test_lead_id>
```

## Performance Tips

- **Batch processing**: Classify 10-20 leads at once
- **Rate limiting**: 500ms delay between API calls
- **Caching**: Don't re-classify same lead
- **Async**: Run classification in background job

## Changelog

- **2026-03-02** — Initial MVP with 10-point classification schema
