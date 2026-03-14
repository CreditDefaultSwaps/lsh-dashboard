/**
 * SMS Fallback Skill for Local Service Lead Harvester
 * 
 * Sends SMS notifications via Twilio when WhatsApp fails
 * Also handles sending AI responses via SMS to business owners
 * 
 * Usage: node skills/sms-skill.js <command> [args]
 */

const { createClient } = require('@supabase/supabase-js');

const supabase = createClient(
  process.env.SUPABASE_URL || 'https://suyjiwbqnciegxxojlmq.supabase.co',
  process.env.SUPABASE_SERVICE_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InN1eWppd2JxbmNpZWd4eG9qbG1xIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3MDk5MjY5MywiZXhwIjoyMDg2NTY4NjkzfQ.qjnoyeEU7CjUq5EU_MMWJ5uPnME3Lu9ClPY8Ipcp6XE'
);

const SMS_CHAR_LIMIT = 1600; // Multi-part SMS limit

/**
 * Send SMS via Twilio
 */
async function sendSMS(to, message) {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const fromNumber = process.env.TWILIO_PHONE_NUMBER;

  if (!accountSid || !authToken || !fromNumber) {
    console.error('❌ Twilio credentials not configured');
    console.error('Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_PHONE_NUMBER');
    return { success: false, error: 'Credentials not configured' };
  }

  const formattedTo = formatPhoneNumber(to);
  const truncatedMsg = message.length > SMS_CHAR_LIMIT
    ? message.substring(0, SMS_CHAR_LIMIT - 3) + '...'
    : message;

  const credentials = Buffer.from(`${accountSid}:${authToken}`).toString('base64');
  const url = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`;

  const body = new URLSearchParams({
    From: fromNumber,
    To: formattedTo,
    Body: truncatedMsg
  });

  try {
    const fetch = (await import('node-fetch')).default;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${credentials}`,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: body.toString()
    });

    const data = await response.json();

    if (!response.ok || data.status === 'failed') {
      throw new Error(data.message || 'Twilio API error');
    }

    console.log(`✅ SMS sent to ${formattedTo} (SID: ${data.sid})`);
    return { success: true, sid: data.sid };

  } catch (error) {
    console.error(`❌ SMS failed:`, error.message);
    return { success: false, error: error.message };
  }
}

function formatPhoneNumber(phone) {
  let cleaned = phone.replace(/\D/g, '');
  if (cleaned.length === 10) cleaned = '1' + cleaned;
  return '+' + cleaned;
}

/**
 * Send lead alert via SMS (truncated for SMS limits)
 */
async function sendLeadAlertSMS(businessId, leadId) {
  const { data: lead } = await supabase
    .from('leads')
    .select('*, businesses(name, sms_number)')
    .eq('id', leadId)
    .single();

  if (!lead?.businesses?.sms_number) {
    console.log('⚠️  No SMS number configured');
    return null;
  }

  const score = lead.intent_score || 0;
  const preview = lead.post_content.substring(0, 160);

  const message = [
    `LSH ALERT - Score ${score}/100`,
    `[${lead.platform.toUpperCase()}] ${lead.author_name || 'Unknown'}`,
    `"${preview}${preview.length < lead.post_content.length ? '...' : ''}"`,
    lead.ai_response_sent ? 'AI responded ✓' : 'Needs response',
    `lsh.app/leads/${lead.id}`
  ].join('\n');

  const result = await sendSMS(lead.businesses.sms_number, message);

  if (result.success) {
    await supabase.from('conversations').insert({
      lead_id: leadId,
      message_content: '[SMS alert sent to business owner]',
      message_type: 'system',
      platform: 'sms',
      sent_by: 'system'
    });
  }

  return result;
}

/**
 * Delivery dispatcher — tries WhatsApp first, falls back to SMS
 */
async function notifyOwner(businessId, leadId) {
  const { sendLeadAlert: sendWhatsApp } = require('./whatsapp-skill');

  // Try WhatsApp first
  try {
    const result = await sendWhatsApp(businessId, leadId);
    if (result?.success) {
      console.log('✅ WhatsApp notification sent');
      return { channel: 'whatsapp', ...result };
    }
  } catch (err) {
    console.log('⚠️  WhatsApp failed, trying SMS...');
  }

  // Fall back to SMS
  const result = await sendLeadAlertSMS(businessId, leadId);
  if (result?.success) {
    console.log('✅ SMS fallback notification sent');
    return { channel: 'sms', ...result };
  }

  console.error('❌ All notification channels failed');
  return { success: false, error: 'All channels failed' };
}

/**
 * Main execution
 */
async function main() {
  const command = process.argv[2];

  switch (command) {
    case 'test':
      await sendSMS(process.argv[3], '✅ LSH SMS integration working!');
      break;
    case 'alert':
      await sendLeadAlertSMS(process.argv[3], process.argv[4]);
      break;
    case 'notify':
      await notifyOwner(process.argv[3], process.argv[4]);
      break;
    default:
      console.log('Usage: node sms-skill.js [test|alert|notify] [args]');
  }
}

if (require.main === module) main();

module.exports = { sendSMS, sendLeadAlertSMS, notifyOwner };
