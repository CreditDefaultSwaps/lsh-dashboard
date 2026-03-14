/**
 * Conversation Thread Tracker for Local Service Lead Harvester
 * 
 * Tracks the full lifecycle of a lead conversation:
 * - Records all inbound/outbound messages
 * - Manages follow-up scheduling
 * - Detects engagement signals (replies, clicks)
 * - Updates lead status based on conversation state
 * 
 * Usage: node skills/conversation-tracker.js <command> [args]
 */

const { createClient } = require('@supabase/supabase-js');

const supabase = createClient(
  process.env.SUPABASE_URL || 'https://suyjiwbqnciegxxojlmq.supabase.co',
  process.env.SUPABASE_SERVICE_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InN1eWppd2JxbmNpZWd4eG9qbG1xIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3MDk5MjY5MywiZXhwIjoyMDg2NTY4NjkzfQ.qjnoyeEU7CjUq5EU_MMWJ5uPnME3Lu9ClPY8Ipcp6XE'
);

const Anthropic = require('@anthropic-ai/sdk');
const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

/**
 * Status machine for leads
 */
const LEAD_STATUS = {
  NEW: 'new',
  RESPONDED: 'responded',
  ENGAGED: 'engaged',       // They replied to our message
  BOOKED: 'booked',         // Consultation scheduled
  NURTURE: 'nurture',       // Low intent, add to drip
  LOST: 'lost',             // Chose competitor or no response
  CLOSED: 'closed'          // Won the job
};

/**
 * Follow-up timing based on status
 */
const FOLLOWUP_TIMING = {
  responded: 24 * 60,      // 24 hours after initial response
  engaged: 48 * 60,        // 48 hours if they replied but didn't book
  nurture: 7 * 24 * 60,    // 1 week for low-intent
  lost: null                // No follow-up
};

/**
 * Record a message in the conversation
 */
async function recordMessage(leadId, content, type, platform, sentBy = 'ai') {
  const { data, error } = await supabase
    .from('conversations')
    .insert({
      lead_id: leadId,
      message_content: content,
      message_type: type,
      platform,
      sent_by: sentBy
    })
    .select()
    .single();

  if (error) {
    throw new Error(`Failed to record message: ${error.message}`);
  }

  // Update lead's last_reply_at
  await supabase
    .from('leads')
    .update({ last_reply_at: new Date().toISOString() })
    .eq('id', leadId);

  return data;
}

/**
 * Process an inbound reply from a lead
 * Called when we detect a reply to our post
 */
async function processInboundReply(leadId, replyContent, platform) {
  console.log(`📥 Processing inbound reply for lead ${leadId}`);

  // Record the message
  await recordMessage(leadId, replyContent, 'inbound', platform, 'lead');

  // Update lead status to engaged
  const { data: lead } = await supabase
    .from('leads')
    .select('*, businesses(*)')
    .eq('id', leadId)
    .single();

  if (!lead) throw new Error(`Lead not found: ${leadId}`);

  // Classify the reply intent
  const replyClassification = await classifyReply(replyContent, lead);

  // Update lead status
  let newStatus = LEAD_STATUS.ENGAGED;
  let nextFollowUpAt = null;

  if (replyClassification.isBookingRequest) {
    newStatus = LEAD_STATUS.BOOKED;
    console.log('🎉 Booking detected!');
  } else if (replyClassification.isNegative) {
    newStatus = LEAD_STATUS.LOST;
    console.log('❌ Negative response, marking as lost');
  } else {
    // Schedule follow-up
    const followUpMinutes = FOLLOWUP_TIMING.engaged;
    nextFollowUpAt = new Date(Date.now() + followUpMinutes * 60 * 1000).toISOString();
  }

  await supabase
    .from('leads')
    .update({
      status: newStatus,
      next_follow_up_at: nextFollowUpAt
    })
    .eq('id', leadId);

  // Generate and send follow-up response if engaged
  if (newStatus === LEAD_STATUS.ENGAGED && replyClassification.needsResponse) {
    const followUpResponse = await generateFollowUpResponse(lead, replyContent, replyClassification);

    await recordMessage(leadId, followUpResponse, 'outbound', platform, 'ai');

    // Update lead with response
    await supabase
      .from('leads')
      .update({ ai_response_sent: followUpResponse })
      .eq('id', leadId);

    return {
      action: 'responded',
      response: followUpResponse,
      newStatus
    };
  }

  return {
    action: 'status_updated',
    newStatus
  };
}

/**
 * Classify what a reply is saying
 */
async function classifyReply(replyContent, lead) {
  const prompt = `Analyze this reply from a potential customer to a local service business outreach message.

Original Lead Post: "${lead.post_content?.substring(0, 200)}"
Customer Reply: "${replyContent}"

Classify the reply:
{
  "isBookingRequest": true/false (did they book or ask to schedule?),
  "isNegative": true/false (did they decline, say no, or go with someone else?),
  "needsResponse": true/false (does this require a follow-up reply?),
  "hasQuestion": true/false (are they asking something specific?),
  "question": "the question if any",
  "sentiment": "positive/neutral/negative",
  "nextAction": "book|answer_question|provide_info|close|ignore"
}

Return ONLY valid JSON.`;

  const response = await anthropic.messages.create({
    model: 'claude-3-5-haiku-20241022',
    max_tokens: 200,
    temperature: 0,
    messages: [{ role: 'user', content: prompt }]
  });

  try {
    const jsonMatch = response.content[0].text.match(/\{[\s\S]*\}/);
    return JSON.parse(jsonMatch ? jsonMatch[0] : '{}');
  } catch {
    return { isBookingRequest: false, isNegative: false, needsResponse: true };
  }
}

/**
 * Generate a follow-up response to a lead's reply
 */
async function generateFollowUpResponse(lead, replyContent, classification) {
  const business = lead.businesses;

  const prompt = `You are a customer service rep for ${business?.name}, a ${business?.service_type} company.

A potential customer replied to your initial outreach. Generate a natural follow-up response.

Your Initial Outreach: "${lead.ai_response_sent?.substring(0, 300)}"
Their Reply: "${replyContent}"
Analysis: ${JSON.stringify(classification)}

Rules:
- Keep it SHORT (max 150 words)
- Answer any question they asked directly
- If they're interested, push for the booking
- Include the Calendly link if appropriate: ${business?.calendly_link || 'our website'}
- Sound human, not robotic
- Match ${business?.response_tone || 'professional'} tone

Write ONLY the response text, no preamble.`;

  const response = await anthropic.messages.create({
    model: 'claude-3-5-sonnet-20241022',
    max_tokens: 300,
    temperature: 0.7,
    messages: [{ role: 'user', content: prompt }]
  });

  return response.content[0].text.trim();
}

/**
 * Schedule and send follow-ups
 * Run this on a cron job every 15 minutes
 */
async function processScheduledFollowUps(businessId = null) {
  const now = new Date().toISOString();

  let query = supabase
    .from('leads')
    .select('*, businesses(*)')
    .lte('next_follow_up_at', now)
    .not('next_follow_up_at', 'is', null)
    .in('status', [LEAD_STATUS.RESPONDED, LEAD_STATUS.ENGAGED, LEAD_STATUS.NURTURE]);

  if (businessId) {
    query = query.eq('business_id', businessId);
  }

  const { data: leads, error } = await query;

  if (error) {
    throw new Error(`Failed to fetch leads for follow-up: ${error.message}`);
  }

  console.log(`⏰ Processing ${leads.length} scheduled follow-ups...`);

  let sent = 0;
  let skipped = 0;

  for (const lead of leads) {
    try {
      const followUpCount = lead.follow_up_count || 0;

      // Max 2 follow-ups per lead
      if (followUpCount >= 2) {
        await supabase
          .from('leads')
          .update({ status: LEAD_STATUS.LOST, next_follow_up_at: null })
          .eq('id', lead.id);
        skipped++;
        continue;
      }

      // Generate follow-up message
      const followUp = await generateFollowUpMessage(lead, followUpCount);

      // Record it
      await recordMessage(lead.id, followUp, 'follow_up', lead.platform, 'ai');

      // Update lead
      const nextFollowUpMinutes = FOLLOWUP_TIMING.nurture;
      await supabase
        .from('leads')
        .update({
          follow_up_count: followUpCount + 1,
          next_follow_up_at: followUpCount < 1
            ? new Date(Date.now() + nextFollowUpMinutes * 60 * 1000).toISOString()
            : null,
          last_reply_at: new Date().toISOString()
        })
        .eq('id', lead.id);

      sent++;
      console.log(`✅ Follow-up ${followUpCount + 1} sent for lead ${lead.id}`);

    } catch (err) {
      console.error(`❌ Failed follow-up for ${lead.id}:`, err.message);
    }

    await new Promise(r => setTimeout(r, 500)); // Rate limiting
  }

  return { sent, skipped };
}

/**
 * Generate follow-up message based on sequence position
 */
async function generateFollowUpMessage(lead, followUpNumber) {
  const business = lead.businesses;
  const templates = {
    0: `Hi ${lead.author_name?.split(' ')[0] || 'there'}, just wanted to check if you still need help with ${(lead.extracted_services || ['your repair'])[0]}? We're still available and happy to help. — ${business?.name}`,
    1: `Last reach out — we have a slot open this week if you still need ${(lead.extracted_services || ['service'])[0]}. No pressure either way! ${business?.calendly_link || ''} — ${business?.name}`
  };

  return templates[followUpNumber] || templates[1];
}

/**
 * Get conversation summary for a lead
 */
async function getConversationSummary(leadId) {
  const { data: conversations } = await supabase
    .from('conversations')
    .select('*')
    .eq('lead_id', leadId)
    .order('sent_at', { ascending: true });

  const { data: lead } = await supabase
    .from('leads')
    .select('*')
    .eq('id', leadId)
    .single();

  return {
    lead,
    messageCount: conversations?.length || 0,
    messages: conversations || [],
    lastActivity: conversations?.[conversations.length - 1]?.sent_at
  };
}

/**
 * Main execution
 */
async function main() {
  const command = process.argv[2];

  switch (command) {
    case 'reply':
      // Process inbound reply: node conversation-tracker.js reply <lead_id> "<reply>" <platform>
      await processInboundReply(process.argv[3], process.argv[4], process.argv[5] || 'nextdoor');
      break;

    case 'followups':
      // Run scheduled follow-ups: node conversation-tracker.js followups [business_id]
      const result = await processScheduledFollowUps(process.argv[3]);
      console.log(`\n✅ Sent: ${result.sent}, Skipped: ${result.skipped}`);
      break;

    case 'summary':
      // Get conversation summary: node conversation-tracker.js summary <lead_id>
      const summary = await getConversationSummary(process.argv[3]);
      console.log('\n📋 Conversation Summary:');
      console.log(`Messages: ${summary.messageCount}`);
      console.log(`Status: ${summary.lead?.status}`);
      summary.messages.forEach(m => {
        console.log(`\n[${m.sent_by}] ${m.message_type}: ${m.message_content.substring(0, 100)}`);
      });
      break;

    default:
      console.log('Usage:');
      console.log('  node conversation-tracker.js reply <lead_id> "<reply>" <platform>');
      console.log('  node conversation-tracker.js followups [business_id]');
      console.log('  node conversation-tracker.js summary <lead_id>');
  }
}

if (require.main === module) main();

module.exports = {
  recordMessage,
  processInboundReply,
  processScheduledFollowUps,
  getConversationSummary,
  LEAD_STATUS
};
