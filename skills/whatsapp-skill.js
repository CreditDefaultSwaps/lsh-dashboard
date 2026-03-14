/**
 * WhatsApp Integration Skill for Local Service Lead Harvester
 * 
 * Sends WhatsApp notifications to business owners for:
 * - New high-intent leads
 * - Response confirmations
 * - Weekly reports
 * - System alerts
 * 
 * Usage: node skills/whatsapp-skill.js <command> [args]
 */

const { createClient } = require('@supabase/supabase-js');

const supabase = createClient(
  process.env.SUPABASE_URL || 'https://suyjiwbqnciegxxojlmq.supabase.co',
  process.env.SUPABASE_SERVICE_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InN1eWppd2JxbmNpZWd4eG9qbG1xIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3MDk5MjY5MywiZXhwIjoyMDg2NTY4NjkzfQ.qjnoyeEU7CjUq5EU_MMWJ5uPnME3Lu9ClPY8Ipcp6XE'
);

// WhatsApp Business API configuration
const WHATSAPP_API_VERSION = 'v17.0';
const WHATSAPP_PHONE_NUMBER_ID = process.env.WHATSAPP_PHONE_NUMBER_ID;
const WHATSAPP_ACCESS_TOKEN = process.env.WHATSAPP_ACCESS_TOKEN;

/**
 * Send WhatsApp message via Business API
 */
async function sendWhatsAppMessage(to, message, templateName = null) {
  if (!WHATSAPP_ACCESS_TOKEN || !WHATSAPP_PHONE_NUMBER_ID) {
    console.error('❌ WhatsApp credentials not configured');
    console.error('Set WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID env vars');
    return { success: false, error: 'Credentials not configured' };
  }

  // Format phone number (remove non-digits, ensure country code)
  const formattedPhone = formatPhoneNumber(to);

  const url = `https://graph.facebook.com/${WHATSAPP_API_VERSION}/${WHATSAPP_PHONE_NUMBER_ID}/messages`;

  let payload;
  if (templateName) {
    // Use template message (required for first contact)
    payload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: formattedPhone,
      type: 'template',
      template: {
        name: templateName,
        language: { code: 'en_US' }
      }
    };
  } else {
    // Use text message (for ongoing conversations)
    payload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: formattedPhone,
      type: 'text',
      text: {
        body: message,
        preview_url: false
      }
    };
  }

  try {
    const fetch = (await import('node-fetch')).default;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${WHATSAPP_ACCESS_TOKEN}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error?.message || 'WhatsApp API error');
    }

    console.log(`✅ WhatsApp sent to ${formattedPhone}`);
    return { success: true, messageId: data.messages?.[0]?.id };

  } catch (error) {
    console.error(`❌ WhatsApp failed:`, error.message);
    return { success: false, error: error.message };
  }
}

/**
 * Format phone number for WhatsApp
 */
function formatPhoneNumber(phone) {
  // Remove all non-digits
  let cleaned = phone.replace(/\D/g, '');
  
  // Ensure it has country code
  if (cleaned.length === 10) {
    cleaned = '1' + cleaned; // Assume US if no country code
  }
  
  return cleaned;
}

/**
 * Send new lead alert to business owner
 */
async function sendLeadAlert(businessId, leadId) {
  // Fetch lead and business
  const { data: lead, error } = await supabase
    .from('leads')
    .select('*, businesses(name, whatsapp_number)')
    .eq('id', leadId)
    .single();

  if (error || !lead) {
    throw new Error(`Lead not found: ${leadId}`);
  }

  const business = lead.businesses;
  if (!business.whatsapp_number) {
    console.log('⚠️  Business has no WhatsApp number configured');
    return null;
  }

  // Build alert message
  const urgencyEmoji = lead.intent_score >= 80 ? '🚨' : lead.intent_score >= 60 ? '🔔' : '📌';
  
  const message = `${urgencyEmoji} *New Lead — Score: ${lead.intent_score}/100*

*Platform:* ${lead.platform}
*Intent:* ${lead.intent_category}

*Post:*
"${lead.post_content.substring(0, 200)}${lead.post_content.length > 200 ? '...' : ''}"

*Matched Keywords:* ${(lead.extracted_services || []).join(', ')}

${lead.ai_response_sent ? '*AI Response Sent:* ✅' : '*Status:* Pending response'}

_View lead: https://app.localserviceharvester.com/leads/${lead.id}_`;

  const result = await sendWhatsAppMessage(business.whatsapp_number, message);

  if (result.success) {
    // Log notification
    await supabase.from('conversations').insert({
      lead_id: leadId,
      message_content: `[WhatsApp alert sent to business owner]`,
      message_type: 'system',
      platform: 'whatsapp',
      sent_by: 'system'
    });
  }

  return result;
}

/**
 * Send weekly report via WhatsApp
 */
async function sendWeeklyReport(businessId, reportId) {
  const { data: report, error } = await supabase
    .from('weekly_reports')
    .select('*, businesses(name, whatsapp_number)')
    .eq('id', reportId)
    .single();

  if (error || !report) {
    throw new Error(`Report not found: ${reportId}`);
  }

  const business = report.businesses;
  if (!business.whatsapp_number) return null;

  const message = `📊 *Weekly Report — ${report.week_start} to ${report.week_end}*

*Leads Captured:* ${report.leads_captured}
*Responded:* ${report.leads_responded}
*Consultations Booked:* ${report.consultations_booked}

*Top Source:* ${report.top_performing_source || 'N/A'}

${report.insights ? `*Insights:*\n${report.insights}` : ''}

_Full report: https://app.localserviceharvester.com/reports/${report.id}_`;

  return sendWhatsAppMessage(business.whatsapp_number, message);
}

/**
 * Send system alert (errors, warnings)
 */
async function sendSystemAlert(businessId, title, message, severity = 'info') {
  const { data: business } = await supabase
    .from('businesses')
    .select('whatsapp_number')
    .eq('id', businessId)
    .single();

  if (!business?.whatsapp_number) return null;

  const emoji = severity === 'error' ? '❌' : severity === 'warning' ? '⚠️' : 'ℹ️';
  
  const alertMessage = `${emoji} *${title}*

${message}

_This is an automated alert from Local Service Harvester_`;

  return sendWhatsAppMessage(business.whatsapp_number, alertMessage);
}

/**
 * Test WhatsApp configuration
 */
async function testConfig(phoneNumber) {
  const message = `👋 *Test Message*

Your WhatsApp integration is working correctly!

_This is a test from Local Service Harvester_`;

  return sendWhatsAppMessage(phoneNumber, message);
}

/**
 * Send response confirmation
 */
async function sendResponseConfirmation(businessId, leadId) {
  const { data: lead } = await supabase
    .from('leads')
    .select('ai_response_sent, businesses(whatsapp_number)')
    .eq('id', leadId)
    .single();

  if (!lead?.businesses?.whatsapp_number) return null;

  const message = `✅ *Response Sent*

We've automatically responded to a high-intent lead.

*Preview:*
"${lead.ai_response_sent?.substring(0, 150)}..."

_You can view the full conversation in your dashboard._`;

  return sendWhatsAppMessage(lead.businesses.whatsapp_number, message);
}

/**
 * Main execution
 */
async function main() {
  const command = process.argv[2];

  if (!command) {
    console.log('Usage:');
    console.log('  node whatsapp-skill.js test <phone_number>');
    console.log('  node whatsapp-skill.js alert <business_id> <lead_id>');
    console.log('  node whatsapp-skill.js report <business_id> <report_id>');
    console.log('  node whatsapp-skill.js confirm <business_id> <lead_id>');
    process.exit(1);
  }

  try {
    switch (command) {
      case 'test':
        const phone = process.argv[3];
        if (!phone) throw new Error('Phone number required');
        await testConfig(phone);
        break;

      case 'alert':
        const businessId = process.argv[3];
        const leadId = process.argv[4];
        if (!businessId || !leadId) throw new Error('Business ID and Lead ID required');
        await sendLeadAlert(businessId, leadId);
        break;

      case 'report':
        const bId = process.argv[3];
        const reportId = process.argv[4];
        if (!bId || !reportId) throw new Error('Business ID and Report ID required');
        await sendWeeklyReport(bId, reportId);
        break;

      case 'confirm':
        const bid = process.argv[3];
        const lid = process.argv[4];
        if (!bid || !lid) throw new Error('Business ID and Lead ID required');
        await sendResponseConfirmation(bid, lid);
        break;

      default:
        console.error('Unknown command:', command);
        process.exit(1);
    }
  } catch (error) {
    console.error('❌ Error:', error.message);
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  sendWhatsAppMessage,
  sendLeadAlert,
  sendWeeklyReport,
  sendSystemAlert,
  sendResponseConfirmation,
  testConfig
};
