/**
 * Response Generator Skill for Local Service Lead Harvester
 * 
 * Generates personalized AI responses to leads based on:
 * - Intent classification
 * - Business voice/tone settings
 * - Service type
 * - Platform constraints (character limits, etc.)
 * 
 * Usage: node skills/response-generator.js <lead_id>
 */

const { createClient } = require('@supabase/supabase-js');
const Anthropic = require('@anthropic-ai/sdk');

const supabase = createClient(
  process.env.SUPABASE_URL || 'https://suyjiwbqnciegxxojlmq.supabase.co',
  process.env.SUPABASE_SERVICE_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InN1eWppd2JxbmNpZWd4eG9qbG1xIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3MDk5MjY5MywiZXhwIjoyMDg2NTY4NjkzfQ.qjnoyeEU7CjUq5EU_MMWJ5uPnME3Lu9ClPY8Ipcp6XE'
);

const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY
});

/**
 * Voice/tone configurations
 */
const VOICE_CONFIGS = {
  professional: {
    style: 'formal and courteous',
    greeting: 'Hello',
    signoff: 'Best regards',
    useTitles: true,
    contractions: false,
    empathyLevel: 'measured',
    urgencyLanguage: 'We understand the urgency and are prepared to assist promptly.'
  },
  friendly: {
    style: 'warm and conversational',
    greeting: 'Hi there',
    signoff: 'Thanks',
    useTitles: false,
    contractions: true,
    empathyLevel: 'high',
    urgencyLanguage: 'Oh no! We\'re here to help and can be there fast.'
  },
  direct: {
    style: 'straightforward and efficient',
    greeting: 'Hi',
    signoff: 'Let me know',
    useTitles: false,
    contractions: true,
    empathyLevel: 'low',
    urgencyLanguage: 'We can handle this. When do you need us?'
  }
};

/**
 * Platform constraints
 */
const PLATFORM_LIMITS = {
  nextdoor: 2000,
  facebook: 2000,
  reddit: 10000,
  whatsapp: 4096,
  sms: 1600,
  email: 10000
};

/**
 * Base response generation prompt
 */
const RESPONSE_PROMPT_TEMPLATE = `You are a customer service representative for {{businessName}}, a {{serviceType}} company.

## Your Voice/Tone
Style: {{voiceStyle}}
Greeting: {{greeting}}
Sign-off: {{signoff}}
Use {{nameOrTitle}} when addressing the customer.

## Context
Lead Platform: {{platform}}
Customer Post: "{{customerPost}}"
Customer Name: {{customerName}}
Intent Score: {{intentScore}}/100
Intent Category: {{intentCategory}}
Services Needed: {{servicesNeeded}}
Urgency Signals: {{urgencySignals}}
Budget Indicators: {{budgetIndicators}}
Competitive Situation: {{competitiveSituation}}
Response Strategy: {{responseStrategy}}
Response Tone: {{responseTone}}
Personalization Hooks: {{personalizationHooks}}
Objections to Address: {{objectionsToAddress}}

## Your Response Rules

1. **Be Helpful First** — Always provide value before pitching
2. **Match Their Energy** — Urgent posts get urgent responses
3. **Specificity Wins** — Reference their exact problem, not generic services
4. **Soft Pitch** — Offer help, don't hard sell
5. **Include CTA** — Always end with clear next step (call, book, reply)

## Response Structure

1. **Acknowledgment** — Show you understand their situation
2. **Validation** — Empathize with their frustration/stress
3. **Helpful Info** — One piece of actionable advice (if appropriate)
4. **Soft Offer** — "We'd be happy to help" + what you can do
5. **CTA** — How to reach you/book/call

## Examples by Category

**Emergency (burst pipe):**
"Hi {{name}}, that sounds incredibly stressful! For burst pipes, the first step is shutting off your main water valve—usually near the front of the house or in the garage.

We specialize in emergency repairs and have a team available 24/7. Most burst pipe situations can be contained within an hour, and we'd be happy to come assess the damage today.

Can you tell me roughly where you're located? We can have someone there within the hour. — {{businessName}}"

**Planning (getting quotes):**
"Hi {{name}}, great question! For {{service}}, pricing really depends on {{factors}}. Most homeowners in {{city}} invest between {{range}} for this type of work.

We'd be happy to provide a detailed, no-pressure quote. We offer {{uniqueValue}} and have {{socialProof}}.

Would you like to schedule a quick 15-minute call to discuss your project? {{bookingLink}} — {{businessName}}"

**Referral Request:**
"Hi {{name}}, saw your post looking for {{service}} recommendations! We'd love to be considered. We've been serving {{city}} for {{years}} and have {{reviews}}.

{{recentWin}} — just helped a homeowner in {{neighborhood}} with a similar issue last week.

Happy to chat about your project: {{bookingLink}} or feel free to check our reviews: {{reviewLink}} — {{businessName}}"

## Your Task

Write a response to this customer that:
- Matches the {{voiceStyle}} voice
- Addresses their specific situation ({{servicesNeeded}})
- Includes 1-2 personalization hooks
- Has a clear call-to-action
- Is under {{charLimit}} characters
- Sounds human and authentic (not AI-generated)

DO NOT use markdown formatting. Plain text only.
DO NOT mention AI, bots, or automation.
DO include the business name naturally in the sign-off.

Write the response now:`;

/**
 * Generate response for a lead
 */
async function generateResponse(leadId, preview = false) {
  // Fetch lead with business and classification data
  const { data: lead, error } = await supabase
    .from('leads')
    .select(`
      *,
      businesses(name, service_type, response_tone, calendly_link, location_city),
      monitored_sources(source_name)
    `)
    .eq('id', leadId)
    .single();

  if (error || !lead) {
    throw new Error(`Lead not found: ${leadId}`);
  }

  // Skip if already responded
  if (lead.ai_response_sent && !preview) {
    console.log('⚠️  Lead already has response');
    return null;
  }

  // Skip if intent too low
  if (lead.intent_score < 50) {
    console.log(`⚠️  Intent score ${lead.intent_score} too low for auto-response`);
    return null;
  }

  console.log(`✍️  Generating response for lead: ${lead.id}`);

  const business = lead.businesses;
  const classification = lead.classification_data || {};
  const voice = VOICE_CONFIGS[business.response_tone] || VOICE_CONFIGS.professional;

  // Build prompt
  const prompt = RESPONSE_PROMPT_TEMPLATE
    .replace('{{businessName}}', business.name)
    .replace('{{serviceType}}', business.service_type)
    .replace('{{voiceStyle}}', voice.style)
    .replace('{{greeting}}', voice.greeting)
    .replace('{{signoff}}', voice.signoff)
    .replace('{{nameOrTitle}}', voice.useTitles ? 'their name or "there"' : 'their first name')
    .replace('{{platform}}', lead.platform)
    .replace('{{customerPost}}', lead.post_content.replace(/"/g, '\\"'))
    .replace('{{customerName}}', lead.author_name || 'there')
    .replace('{{intentScore}}', lead.intent_score)
    .replace('{{intentCategory}}', lead.intent_category)
    .replace('{{servicesNeeded}}', (lead.extracted_services || []).join(', '))
    .replace('{{urgencySignals}}', (lead.urgency_signals || []).join(', ') || 'none')
    .replace('{{budgetIndicators}}', classification.budget_indicators || 'unknown')
    .replace('{{competitiveSituation}}', classification.competitive_situation || 'unknown')
    .replace('{{responseStrategy}}', classification.response_strategy || 'standard')
    .replace('{{responseTone}}', classification.response_tone || business.response_tone)
    .replace('{{personalizationHooks}}', (classification.personalization_hooks || []).join(', ') || 'none')
    .replace('{{objectionsToAddress}}', (classification.objections_to_address || []).join(', ') || 'none')
    .replace('{{charLimit}}', PLATFORM_LIMITS[lead.platform] || 2000)
    .replace('{{city}}', business.location_city)
    .replace('{{bookingLink}}', business.calendly_link || 'our website');

  // Call Claude
  const response = await anthropic.messages.create({
    model: 'claude-3-5-sonnet-20241022',
    max_tokens: 800,
    temperature: 0.7,
    messages: [{ role: 'user', content: prompt }]
  });

  let responseText = response.content[0].text.trim();

  // Ensure response isn't too long for platform
  const maxLength = PLATFORM_LIMITS[lead.platform] || 2000;
  if (responseText.length > maxLength) {
    responseText = responseText.substring(0, maxLength - 3) + '...';
  }

  console.log(`✅ Response generated (${responseText.length} chars)`);

  if (preview) {
    return {
      response: responseText,
      leadId: lead.id,
      platform: lead.platform,
      intentScore: lead.intent_score,
      wouldSend: !lead.ai_response_sent
    };
  }

  // Save response to database
  const { error: updateError } = await supabase
    .from('leads')
    .update({
      ai_response_sent: responseText,
      response_sent_at: new Date().toISOString(),
      status: 'responded'
    })
    .eq('id', leadId);

  if (updateError) {
    throw new Error(`Failed to save response: ${updateError.message}`);
  }

  // Log to conversations
  await supabase.from('conversations').insert({
    lead_id: leadId,
    message_content: responseText,
    message_type: 'outbound',
    platform: lead.platform,
    sent_by: 'ai'
  });

  return {
    response: responseText,
    leadId: lead.id,
    platform: lead.platform
  };
}

/**
 * Preview responses for multiple leads without saving
 */
async function previewResponses(businessId, limit = 5) {
  const { data: leads, error } = await supabase
    .from('leads')
    .select('id')
    .eq('business_id', businessId)
    .gte('intent_score', 70)
    .eq('status', 'new')
    .is('ai_response_sent', null)
    .limit(limit);

  if (error) {
    throw new Error(`Failed to fetch leads: ${error.message}`);
  }

  console.log(`🔍 Previewing ${leads.length} responses...\n`);

  const previews = [];
  for (const lead of leads) {
    try {
      const preview = await generateResponse(lead.id, true);
      if (preview) {
        previews.push(preview);
        console.log(`\n--- Lead ${preview.leadId} ---`);
        console.log(`Platform: ${preview.platform}`);
        console.log(`Intent: ${preview.intentScore}/100`);
        console.log(`Response:\n${preview.response}\n`);
      }
    } catch (err) {
      console.error(`❌ Failed to preview ${lead.id}:`, err.message);
    }
  }

  return previews;
}

/**
 * Generate and send responses to all high-intent leads
 */
async function autoRespond(businessId, minScore = 70, limit = 20) {
  const { data: leads, error } = await supabase
    .from('leads')
    .select('id')
    .eq('business_id', businessId)
    .gte('intent_score', minScore)
    .eq('status', 'new')
    .is('ai_response_sent', null)
    .limit(limit);

  if (error) {
    throw new Error(`Failed to fetch leads: ${error.message}`);
  }

  console.log(`🤖 Auto-responding to ${leads.length} high-intent leads...`);

  let sent = 0;
  let failed = 0;

  for (const lead of leads) {
    try {
      await generateResponse(lead.id);
      sent++;
      
      // Rate limiting between responses
      await new Promise(r => setTimeout(r, 1000));
    } catch (err) {
      console.error(`❌ Failed to respond to ${lead.id}:`, err.message);
      failed++;
    }
  }

  console.log(`\n✅ Sent: ${sent}`);
  console.log(`❌ Failed: ${failed}`);

  return { sent, failed };
}

/**
 * Main execution
 */
async function main() {
  const command = process.argv[2];
  const arg = process.argv[3];

  if (!command) {
    console.log('Usage:');
    console.log('  node response-generator.js generate <lead_id>');
    console.log('  node response-generator.js preview <lead_id>');
    console.log('  node response-generator.js preview-business <business_id> [limit]');
    console.log('  node response-generator.js auto <business_id> [min_score] [limit]');
    process.exit(1);
  }

  try {
    switch (command) {
      case 'generate':
        if (!arg) throw new Error('Lead ID required');
        const result = await generateResponse(arg);
        console.log('\n📤 Response saved and ready to send');
        console.log(result.response);
        break;

      case 'preview':
        if (!arg) throw new Error('Lead ID required');
        const preview = await generateResponse(arg, true);
        console.log('\n👁️  PREVIEW (not saved):');
        console.log(preview.response);
        break;

      case 'preview-business':
        if (!arg) throw new Error('Business ID required');
        const limit = parseInt(process.argv[4]) || 5;
        await previewResponses(arg, limit);
        break;

      case 'auto':
        if (!arg) throw new Error('Business ID required');
        const minScore = parseInt(process.argv[4]) || 70;
        const autoLimit = parseInt(process.argv[5]) || 20;
        await autoRespond(arg, minScore, autoLimit);
        break;

      default:
        console.error('Unknown command:', command);
        process.exit(1);
    }
  } catch (error) {
    console.error('\n❌ Error:', error.message);
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  generateResponse,
  previewResponses,
  autoRespond,
  VOICE_CONFIGS,
  PLATFORM_LIMITS
};
