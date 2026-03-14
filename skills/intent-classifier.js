/**
 * Intent Classifier Skill for Local Service Lead Harvester
 * 
 * Uses Claude API to classify lead intent and score from 0-100
 * Determines if/when/how to respond
 * 
 * Usage: node skills/intent-classifier.js <lead_id>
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
 * Intent classification categories
 */
const INTENT_CATEGORIES = {
  EMERGENCY: 'emergency',      // Immediate need, willing to pay premium
  PLANNING: 'planning',        // Research phase, 1-4 weeks out
  PRICE_SHOPPING: 'price_shopping', // Comparing quotes, price sensitive
  QUESTION: 'question',        // Seeking advice, not ready to buy
  REFERRAL_REQUEST: 'referral_request', // Asking for recommendations
  COMPLAINT: 'complaint',      // Negative experience, avoid
  SPAM: 'spam'                 // Irrelevant or promotional
};

/**
 * Classification prompt for Claude
 */
const CLASSIFICATION_PROMPT = `You are an expert sales intelligence analyst for local service businesses (plumbing, HVAC, roofing, electrical, landscaping).

Your task: Analyze a social media post and classify the author's intent to purchase services.

## Post to Analyze
Platform: {{platform}}
Content: "{{content}}"
Keywords Found: {{keywords}}

## Classification Task

Respond with a JSON object containing:

1. **intent_score** (0-100): Likelihood this person will hire a service provider within 30 days
   - 90-100: Emergency, ready to buy NOW
   - 70-89: High intent, actively seeking quotes
   - 50-69: Medium intent, planning ahead
   - 30-49: Low intent, just browsing/asking
   - 0-29: No commercial intent

2. **intent_category**: One of [emergency, planning, price_shopping, question, referral_request, complaint, spam]

3. **services_needed**: Array of specific services mentioned (e.g., ["water heater repair", "drain cleaning"])

4. **urgency_signals**: Array of urgency indicators found (e.g., ["asap", "flooding", "tonight"])

5. **budget_indicators**: What does their language suggest about budget?
   - "premium", "best", "quality" = not price sensitive
   - "cheap", "affordable", "estimate" = price conscious
   - "emergency", "broken" = willing to pay more

6. **competitive_situation**: Are they talking to competitors?
   - "already called", "waiting on quote", "comparing" = competitive
   - "anyone know", "looking for" = open field

7. **response_strategy**: Recommended action
   - "immediate": Respond within 5 minutes, offer emergency service
   - "fast": Respond within 1 hour, offer consultation
   - "standard": Respond within 24 hours, provide quote
   - "nurture": Add to nurture sequence, follow up in 1 week
   - "ignore": Low quality, don't respond

8. **response_tone**: What tone should the response have?
   - "empathetic": They're stressed (emergency)
   - "professional": They're researching (planning)
   - "helpful": They need advice (question)
   - "confident": They're comparing (price shopping)

9. **personalization_hooks**: Specific details to mention in response (names, specific problems, etc.)

10. **objections_to_address**: What concerns might they have?

## Response Format
Return ONLY valid JSON. No markdown, no explanation.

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
}`;

/**
 * Classify a single lead
 */
async function classifyLead(leadId) {
  // Fetch lead from database
  const { data: lead, error } = await supabase
    .from('leads')
    .select('*, businesses(service_type, response_tone)')
    .eq('id', leadId)
    .single();

  if (error || !lead) {
    throw new Error(`Lead not found: ${leadId}`);
  }

  console.log(`🔍 Classifying lead: ${lead.id}`);
  console.log(`Content: ${lead.post_content.substring(0, 100)}...`);

  // Build prompt
  const prompt = CLASSIFICATION_PROMPT
    .replace('{{platform}}', lead.platform)
    .replace('{{content}}', lead.post_content.replace(/"/g, '\\"'))
    .replace('{{keywords}}', (lead.extracted_services || []).join(', '));

  // Call Claude
  const response = await anthropic.messages.create({
    model: 'claude-3-5-sonnet-20241022',
    max_tokens: 1000,
    temperature: 0,
    messages: [{ role: 'user', content: prompt }]
  });

  // Parse JSON response
  let classification;
  try {
    const jsonMatch = response.content[0].text.match(/\{[\s\S]*\}/);
    classification = JSON.parse(jsonMatch ? jsonMatch[0] : response.content[0].text);
  } catch (e) {
    console.error('Failed to parse Claude response:', response.content[0].text);
    throw new Error('Invalid classification response');
  }

  // Update lead in database
  const { error: updateError } = await supabase
    .from('leads')
    .update({
      intent_score: classification.intent_score,
      intent_category: classification.intent_category,
      extracted_services: classification.services_needed,
      urgency_signals: classification.urgency_signals,
      classification_data: classification
    })
    .eq('id', leadId);

  if (updateError) {
    throw new Error(`Failed to update lead: ${updateError.message}`);
  }

  console.log(`✅ Classified: Score ${classification.intent_score}/100`);
  console.log(`Category: ${classification.intent_category}`);
  console.log(`Strategy: ${classification.response_strategy}`);

  return classification;
}

/**
 * Batch classify multiple leads
 */
async function batchClassify(leadIds) {
  const results = [];
  
  for (const leadId of leadIds) {
    try {
      const result = await classifyLead(leadId);
      results.push({ leadId, success: true, result });
    } catch (error) {
      console.error(`❌ Failed to classify ${leadId}:`, error.message);
      results.push({ leadId, success: false, error: error.message });
    }
    
    // Rate limiting
    await new Promise(r => setTimeout(r, 500));
  }
  
  return results;
}

/**
 * Auto-classify all unclassified leads for a business
 */
async function autoClassifyBusiness(businessId, limit = 50) {
  const { data: leads, error } = await supabase
    .from('leads')
    .select('id')
    .eq('business_id', businessId)
    .is('intent_score', null)
    .eq('status', 'new')
    .limit(limit);

  if (error) {
    throw new Error(`Failed to fetch leads: ${error.message}`);
  }

  if (leads.length === 0) {
    console.log('No unclassified leads found');
    return [];
  }

  console.log(`🤖 Auto-classifying ${leads.length} leads...`);
  
  const leadIds = leads.map(l => l.id);
  return batchClassify(leadIds);
}

/**
 * Get leads ready for auto-response (high intent)
 */
async function getLeadsForAutoResponse(businessId, minScore = 70) {
  const { data: leads, error } = await supabase
    .from('leads')
    .select('*')
    .eq('business_id', businessId)
    .gte('intent_score', minScore)
    .eq('status', 'new')
    .is('ai_response_sent', null)
    .order('intent_score', { ascending: false })
    .limit(20);

  if (error) {
    throw new Error(`Failed to fetch leads: ${error.message}`);
  }

  return leads;
}

/**
 * Main execution
 */
async function main() {
  const command = process.argv[2];
  const arg = process.argv[3];

  if (!command) {
    console.log('Usage:');
    console.log('  node intent-classifier.js classify <lead_id>');
    console.log('  node intent-classifier.js batch <lead_id1,lead_id2,...>');
    console.log('  node intent-classifier.js auto <business_id> [limit]');
    console.log('  node intent-classifier.js ready <business_id> [min_score]');
    process.exit(1);
  }

  try {
    switch (command) {
      case 'classify':
        if (!arg) throw new Error('Lead ID required');
        const result = await classifyLead(arg);
        console.log('\n📊 Classification Result:');
        console.log(JSON.stringify(result, null, 2));
        break;

      case 'batch':
        if (!arg) throw new Error('Lead IDs required (comma-separated)');
        const ids = arg.split(',');
        const batchResults = await batchClassify(ids);
        console.log(`\n✅ Classified ${batchResults.filter(r => r.success).length}/${batchResults.length} leads`);
        break;

      case 'auto':
        if (!arg) throw new Error('Business ID required');
        const limit = parseInt(process.argv[4]) || 50;
        const autoResults = await autoClassifyBusiness(arg, limit);
        console.log(`\n✅ Auto-classification complete`);
        break;

      case 'ready':
        if (!arg) throw new Error('Business ID required');
        const minScore = parseInt(process.argv[4]) || 70;
        const readyLeads = await getLeadsForAutoResponse(arg, minScore);
        console.log(`\n🎯 Found ${readyLeads.length} leads ready for auto-response`);
        readyLeads.forEach(l => {
          console.log(`  - ${l.id}: Score ${l.intent_score} (${l.intent_category})`);
        });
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
  classifyLead,
  batchClassify,
  autoClassifyBusiness,
  getLeadsForAutoResponse,
  INTENT_CATEGORIES
};
