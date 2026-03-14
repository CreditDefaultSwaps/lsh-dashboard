/**
 * Email Fallback Skill for Local Service Lead Harvester
 * 
 * Sends email notifications via Resend when WhatsApp + SMS fail
 * Also handles weekly reports and onboarding emails
 * 
 * Usage: node skills/email-skill.js <command> [args]
 */

const { createClient } = require('@supabase/supabase-js');

const supabase = createClient(
  process.env.SUPABASE_URL || 'https://suyjiwbqnciegxxojlmq.supabase.co',
  process.env.SUPABASE_SERVICE_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCV9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InN1eWppd2JxbmNpZWd4eG9qbG1xIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3MDk5MjY5MywiZXhwIjoyMDg2NTY4NjkzfQ.qjnoyeEU7CjUq5EU_MMWJ5uPnME3Lu9ClPY8Ipcp6XE'
);

const RESEND_API_KEY = process.env.RESEND_API_KEY;
const FROM_EMAIL = process.env.LSH_FROM_EMAIL || 'alerts@localserviceharvester.com';

/**
 * Send email via Resend API
 */
async function sendEmail(to, subject, html, text = null) {
  if (!RESEND_API_KEY) {
    console.error('❌ RESEND_API_KEY not configured');
    return { success: false, error: 'Credentials not configured' };
  }

  const fetch = (await import('node-fetch')).default;

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${RESEND_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from: FROM_EMAIL,
        to: Array.isArray(to) ? to : [to],
        subject,
        html,
        text: text || html.replace(/<[^>]+>/g, '')
      })
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || 'Resend API error');
    }

    console.log(`✅ Email sent to ${to} (ID: ${data.id})`);
    return { success: true, id: data.id };

  } catch (error) {
    console.error(`❌ Email failed:`, error.message);
    return { success: false, error: error.message };
  }
}

/**
 * Lead alert email template
 */
function buildLeadAlertHTML(lead, business) {
  const score = lead.intent_score || 0;
  const scoreColor = score >= 80 ? '#ef4444' : score >= 60 ? '#f59e0b' : '#6b7280';
  const preview = lead.post_content.substring(0, 500);
  const responded = !!lead.ai_response_sent;

  return `
<!DOCTYPE html>
<html>
<head><style>
  body { font-family: -apple-system, sans-serif; background: #f9fafb; margin: 0; padding: 20px; }
  .container { max-width: 600px; margin: 0 auto; background: white; border-radius: 12px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.1); }
  .header { background: #111827; color: white; padding: 24px; }
  .header h1 { margin: 0; font-size: 20px; }
  .score-badge { display: inline-block; background: ${scoreColor}; color: white; padding: 4px 12px; border-radius: 20px; font-weight: bold; }
  .body { padding: 24px; }
  .meta { background: #f3f4f6; border-radius: 8px; padding: 16px; margin-bottom: 20px; }
  .meta-row { display: flex; justify-content: space-between; margin-bottom: 8px; font-size: 14px; }
  .label { color: #6b7280; }
  .value { font-weight: 600; color: #111827; }
  .post { background: #fafafa; border-left: 4px solid #3b82f6; padding: 16px; border-radius: 0 8px 8px 0; margin-bottom: 20px; font-size: 14px; color: #374151; line-height: 1.6; }
  .response-sent { background: #d1fae5; border-radius: 8px; padding: 12px 16px; color: #065f46; font-size: 14px; margin-bottom: 20px; }
  .cta { text-align: center; margin-top: 24px; }
  .btn { display: inline-block; background: #3b82f6; color: white; padding: 12px 24px; border-radius: 8px; text-decoration: none; font-weight: 600; }
  .footer { background: #f9fafb; padding: 16px 24px; font-size: 12px; color: #9ca3af; text-align: center; }
</style></head>
<body>
<div class="container">
  <div class="header">
    <h1>🔔 New Lead Alert</h1>
    <p style="margin: 8px 0 0; opacity: 0.8; font-size: 14px;">${business.name} — ${new Date().toLocaleDateString()}</p>
  </div>
  <div class="body">
    <div class="meta">
      <div class="meta-row"><span class="label">Intent Score</span><span class="score-badge">${score}/100</span></div>
      <div class="meta-row"><span class="label">Category</span><span class="value">${lead.intent_category || 'Unknown'}</span></div>
      <div class="meta-row"><span class="label">Platform</span><span class="value">${lead.platform}</span></div>
      <div class="meta-row"><span class="label">Author</span><span class="value">${lead.author_name || 'Unknown'}</span></div>
      <div class="meta-row"><span class="label">Services</span><span class="value">${(lead.extracted_services || []).join(', ') || 'Not specified'}</span></div>
    </div>

    <p style="font-weight: 600; margin-bottom: 8px;">Original Post:</p>
    <div class="post">"${preview}${preview.length < lead.post_content.length ? '...' : ''}"</div>

    ${responded ? `
    <div class="response-sent">
      ✅ AI Response Sent — Lead has been contacted automatically.
      <br><small style="opacity: 0.8;">Response: "${lead.ai_response_sent?.substring(0, 100)}..."</small>
    </div>
    ` : ''}

    <div class="cta">
      <a href="https://app.localserviceharvester.com/leads/${lead.id}" class="btn">View Full Lead →</a>
    </div>
  </div>
  <div class="footer">
    Local Service Lead Harvester • <a href="https://app.localserviceharvester.com/settings">Manage Alerts</a>
  </div>
</div>
</body>
</html>`;
}

/**
 * Weekly report email template
 */
function buildWeeklyReportHTML(report, business) {
  return `
<!DOCTYPE html>
<html>
<head><style>
  body { font-family: -apple-system, sans-serif; background: #f9fafb; margin: 0; padding: 20px; }
  .container { max-width: 600px; margin: 0 auto; background: white; border-radius: 12px; overflow: hidden; }
  .header { background: #111827; color: white; padding: 24px; }
  .stat-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; padding: 24px; }
  .stat { background: #f3f4f6; border-radius: 8px; padding: 16px; text-align: center; }
  .stat-num { font-size: 36px; font-weight: bold; color: #111827; }
  .stat-label { font-size: 12px; color: #6b7280; margin-top: 4px; }
  .insights { padding: 0 24px 24px; }
  .footer { background: #f9fafb; padding: 16px 24px; font-size: 12px; color: #9ca3af; text-align: center; }
</style></head>
<body>
<div class="container">
  <div class="header">
    <h1 style="margin: 0;">📊 Weekly Report</h1>
    <p style="margin: 8px 0 0; opacity: 0.8; font-size: 14px;">${report.week_start} → ${report.week_end}</p>
  </div>
  <div class="stat-grid">
    <div class="stat"><div class="stat-num">${report.leads_captured}</div><div class="stat-label">Leads Captured</div></div>
    <div class="stat"><div class="stat-num">${report.leads_responded}</div><div class="stat-label">AI Responses Sent</div></div>
    <div class="stat"><div class="stat-num">${report.consultations_booked}</div><div class="stat-label">Consultations Booked</div></div>
    <div class="stat"><div class="stat-num">${report.avg_response_time_minutes || '--'}<small>min</small></div><div class="stat-label">Avg Response Time</div></div>
  </div>
  ${report.insights ? `<div class="insights"><h3 style="margin: 0 0 12px;">Insights</h3><p style="color: #374151; line-height: 1.6;">${report.insights}</p></div>` : ''}
  <div class="footer">
    <a href="https://app.localserviceharvester.com/reports/${report.id}">View Full Report</a> •
    <a href="https://app.localserviceharvester.com/settings">Manage Alerts</a>
  </div>
</div>
</body>
</html>`;
}

/**
 * Send lead alert email
 */
async function sendLeadAlertEmail(businessId, leadId) {
  const { data: lead } = await supabase
    .from('leads')
    .select('*, businesses(name, email_address)')
    .eq('id', leadId)
    .single();

  if (!lead?.businesses?.email_address) {
    console.log('⚠️  No email address configured');
    return null;
  }

  const scoreLabel = lead.intent_score >= 80 ? '🚨 High' : lead.intent_score >= 60 ? '🔔 Medium' : '📌 Low';
  const subject = `${scoreLabel} Intent Lead — Score ${lead.intent_score}/100 (${lead.platform})`;

  const html = buildLeadAlertHTML(lead, lead.businesses);
  const result = await sendEmail(lead.businesses.email_address, subject, html);

  if (result.success) {
    await supabase.from('conversations').insert({
      lead_id: leadId,
      message_content: '[Email alert sent to business owner]',
      message_type: 'system',
      platform: 'email',
      sent_by: 'system'
    });
  }

  return result;
}

/**
 * Send weekly report email
 */
async function sendWeeklyReportEmail(businessId, reportId) {
  const { data: report } = await supabase
    .from('weekly_reports')
    .select('*, businesses(name, email_address)')
    .eq('id', reportId)
    .single();

  if (!report?.businesses?.email_address) return null;

  const subject = `📊 Your Weekly Lead Report — ${report.week_start} to ${report.week_end}`;
  const html = buildWeeklyReportHTML(report, report.businesses);

  return sendEmail(report.businesses.email_address, subject, html);
}

/**
 * Full delivery chain: WhatsApp → SMS → Email
 */
async function deliverNotification(businessId, leadId) {
  const { sendLeadAlert: whatsApp } = require('./whatsapp-skill');
  const { sendLeadAlertSMS: sms } = require('./sms-skill');

  // Try WhatsApp
  try {
    const r = await whatsApp(businessId, leadId);
    if (r?.success) return { channel: 'whatsapp', ...r };
  } catch {}

  // Try SMS
  try {
    const r = await sms(businessId, leadId);
    if (r?.success) return { channel: 'sms', ...r };
  } catch {}

  // Fall back to email
  const r = await sendLeadAlertEmail(businessId, leadId);
  if (r?.success) return { channel: 'email', ...r };

  return { success: false, error: 'All delivery channels failed' };
}

async function main() {
  const command = process.argv[2];
  switch (command) {
    case 'test':
      await sendEmail(process.argv[3], 'LSH Test Email ✅', '<p>Email integration working!</p>');
      break;
    case 'alert':
      await sendLeadAlertEmail(process.argv[3], process.argv[4]);
      break;
    case 'report':
      await sendWeeklyReportEmail(process.argv[3], process.argv[4]);
      break;
    case 'deliver':
      await deliverNotification(process.argv[3], process.argv[4]);
      break;
    default:
      console.log('Usage: node email-skill.js [test|alert|report|deliver] [args]');
  }
}

if (require.main === module) main();
module.exports = { sendEmail, sendLeadAlertEmail, sendWeeklyReportEmail, deliverNotification };
