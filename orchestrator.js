/**
 * Orchestrator for Local Service Lead Harvester
 * 
 * Master cron runner that coordinates all skills:
 * - Runs scrapers on schedule
 * - Classifies new leads
 * - Sends responses
 * - Processes follow-ups
 * - Generates weekly reports
 * - Sends notifications
 * 
 * Usage:
 *   node orchestrator.js run <business_id>     # Full pipeline run
 *   node orchestrator.js scrape <business_id>  # Scrapers only
 *   node orchestrator.js followups             # Process all follow-ups
 *   node orchestrator.js report <business_id>  # Generate weekly report
 *   node orchestrator.js cron                  # Run scheduled jobs (every 15 min)
 */

const { createClient } = require('@supabase/supabase-js');
const { autoClassifyBusiness } = require('./skills/intent-classifier');
const { autoRespond } = require('./skills/response-generator');
const { processScheduledFollowUps } = require('./skills/conversation-tracker');
const { deliverNotification } = require('./skills/email-skill');
const { scrapeNextdoor } = require('./skills/nextdoor-scraper');
const { scrapeFacebookGroup } = require('./skills/facebook-scraper');
const { scrapeRedditNode } = require('./skills/reddit-scraper');

const supabase = createClient(
  process.env.SUPABASE_URL || 'https://suyjiwbqnciegxxojlmq.supabase.co',
  process.env.SUPABASE_SERVICE_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InN1eWppd2JxbmNpZWd4eG9qbG1xIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3MDk5MjY5MywiZXhwIjoyMDg2NTY4NjkzfQ.qjnoyeEU7CjUq5EU_MMWJ5uPnME3Lu9ClPY8Ipcp6XE'
);

const Anthropic = require('@anthropic-ai/sdk');
const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

/**
 * Run all scrapers for a business
 */
async function runScrapers(businessId) {
  console.log(`\n🔍 Running scrapers for business ${businessId}...`);

  const { data: sources } = await supabase
    .from('monitored_sources')
    .select('*')
    .eq('business_id', businessId)
    .eq('is_active', true);

  if (!sources?.length) {
    console.log('⚠️  No active sources configured');
    return { scraped: 0, newLeads: 0 };
  }

  let totalScraped = 0;
  let totalNew = 0;

  for (const source of sources) {
    console.log(`\n📡 Scraping ${source.source_type}: ${source.source_name}`);

    const since = source.last_scraped_at
      ? new Date(source.last_scraped_at)
      : new Date(Date.now() - 24 * 60 * 60 * 1000);

    const keywords = source.search_keywords || [];

    try {
      let posts = [];

      switch (source.source_type) {
        case 'nextdoor':
          posts = await scrapeNextdoor(source.source_url, keywords, since);
          break;
        case 'facebook':
          posts = await scrapeFacebookGroup(source.source_url, keywords, since);
          break;
        case 'reddit':
          const sub = source.source_url.replace(/.*\/r\//, '').split('/')[0];
          posts = await scrapeRedditNode(sub, keywords, since);
          break;
      }

      // Save posts to leads table
      let newCount = 0;
      for (const post of posts) {
        const { data: existing } = await supabase
          .from('leads')
          .select('id')
          .eq('external_post_id', post.externalPostId)
          .eq('business_id', businessId)
          .single();

        if (!existing) {
          await supabase.from('leads').insert({
            business_id: businessId,
            source_id: source.id,
            external_post_id: post.externalPostId,
            external_url: post.externalUrl,
            platform: post.platform,
            author_name: post.authorName,
            post_content: post.postContent,
            extracted_services: post.extractedKeywords,
            urgency_signals: post.urgencySignals || [],
            status: 'new'
          });
          newCount++;
        }
      }

      // Update last scraped
      await supabase
        .from('monitored_sources')
        .update({ last_scraped_at: new Date().toISOString() })
        .eq('id', source.id);

      console.log(`  ✅ Found ${posts.length} posts, ${newCount} new leads`);
      totalScraped += posts.length;
      totalNew += newCount;

    } catch (err) {
      console.error(`  ❌ ${source.source_type} scraper failed:`, err.message);
    }
  }

  return { scraped: totalScraped, newLeads: totalNew };
}

/**
 * Classify and respond to new leads
 */
async function processNewLeads(businessId) {
  console.log(`\n🤖 Processing new leads...`);

  // Classify all unclassified leads
  const classified = await autoClassifyBusiness(businessId, 50);
  const successCount = classified.filter(r => r.success).length;
  console.log(`  ✅ Classified ${successCount} leads`);

  // Auto-respond to high-intent leads (score ≥70)
  const responded = await autoRespond(businessId, 70, 20);
  console.log(`  ✅ Responded to ${responded.sent} high-intent leads`);

  // Notify business owner about new leads
  const { data: newHighIntent } = await supabase
    .from('leads')
    .select('id')
    .eq('business_id', businessId)
    .gte('intent_score', 70)
    .eq('status', 'responded')
    .gte('created_at', new Date(Date.now() - 15 * 60 * 1000).toISOString()); // Last 15 min

  for (const lead of newHighIntent || []) {
    await deliverNotification(businessId, lead.id);
  }

  return { classified: successCount, responded: responded.sent, notified: newHighIntent?.length || 0 };
}

/**
 * Generate weekly report for a business
 */
async function generateWeeklyReport(businessId) {
  const now = new Date();
  const weekStart = new Date(now);
  weekStart.setDate(now.getDate() - 7);

  const weekStartStr = weekStart.toISOString().split('T')[0];
  const weekEndStr = now.toISOString().split('T')[0];

  console.log(`\n📊 Generating weekly report for ${weekStartStr} → ${weekEndStr}...`);

  // Fetch stats
  const { data: leads } = await supabase
    .from('leads')
    .select('*')
    .eq('business_id', businessId)
    .gte('created_at', weekStart.toISOString());

  const { data: conversations } = await supabase
    .from('conversations')
    .select('lead_id, sent_at')
    .eq('sent_by', 'ai')
    .gte('sent_at', weekStart.toISOString());

  const totalLeads = leads?.length || 0;
  const responded = leads?.filter(l => l.ai_response_sent).length || 0;
  const booked = leads?.filter(l => l.status === 'booked').length || 0;

  // Find top source
  const sourceCounts = {};
  for (const lead of leads || []) {
    const key = `${lead.platform}`;
    sourceCounts[key] = (sourceCounts[key] || 0) + 1;
  }
  const topSource = Object.entries(sourceCounts).sort((a, b) => b[1] - a[1])[0]?.[0];

  // Calculate avg response time
  const responseTimes = [];
  for (const lead of leads?.filter(l => l.response_sent_at) || []) {
    const created = new Date(lead.created_at);
    const responded = new Date(lead.response_sent_at);
    responseTimes.push((responded - created) / 60000);
  }
  const avgResponseTime = responseTimes.length
    ? Math.round(responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length)
    : null;

  // Generate AI insights
  const insightsPrompt = `Generate 2-3 actionable insights for a local service business based on this week's lead generation data:

Total Leads: ${totalLeads}
Responded: ${responded}
Consultations Booked: ${booked}
Top Source: ${topSource || 'N/A'}
Avg Response Time: ${avgResponseTime || 'N/A'} minutes

Write 2-3 short, practical insights (1-2 sentences each). Focus on what's working and what to improve. Plain text only.`;

  let insights = '';
  try {
    const insightResponse = await anthropic.messages.create({
      model: 'claude-3-5-haiku-20241022',
      max_tokens: 200,
      messages: [{ role: 'user', content: insightsPrompt }]
    });
    insights = insightResponse.content[0].text.trim();
  } catch (err) {
    insights = 'Weekly data collected. Keep monitoring your sources for more leads.';
  }

  // Save report
  const { data: report, error } = await supabase
    .from('weekly_reports')
    .insert({
      business_id: businessId,
      week_start: weekStartStr,
      week_end: weekEndStr,
      leads_captured: totalLeads,
      leads_responded: responded,
      avg_response_time_minutes: avgResponseTime,
      consultations_booked: booked,
      top_performing_source: topSource,
      insights
    })
    .select()
    .single();

  if (error) {
    throw new Error(`Failed to save report: ${error.message}`);
  }

  console.log(`  ✅ Report saved: ${report.id}`);
  console.log(`  📈 Leads: ${totalLeads}, Responded: ${responded}, Booked: ${booked}`);

  // Send report to business owner
  const { sendWeeklyReport: waReport } = require('./skills/whatsapp-skill');
  const { sendWeeklyReportEmail } = require('./skills/email-skill');

  try {
    await waReport(businessId, report.id);
  } catch {
    await sendWeeklyReportEmail(businessId, report.id);
  }

  return report;
}

/**
 * Full pipeline run — scrape → classify → respond → follow-ups
 */
async function fullRun(businessId) {
  console.log('='.repeat(60));
  console.log('🚀 LOCAL SERVICE LEAD HARVESTER — Full Pipeline Run');
  console.log(`Business: ${businessId}`);
  console.log(`Time: ${new Date().toLocaleString()}`);
  console.log('='.repeat(60));

  const startTime = Date.now();

  try {
    // 1. Scrape all sources
    const scraperResults = await runScrapers(businessId);

    // 2. Classify + respond to new leads
    const processResults = await processNewLeads(businessId);

    // 3. Process scheduled follow-ups
    const followUpResults = await processScheduledFollowUps(businessId);

    const duration = ((Date.now() - startTime) / 1000).toFixed(1);

    console.log('\n' + '='.repeat(60));
    console.log('✅ PIPELINE COMPLETE');
    console.log('='.repeat(60));
    console.log(`⏱  Duration: ${duration}s`);
    console.log(`📡 Posts scraped: ${scraperResults.scraped}`);
    console.log(`🆕 New leads: ${scraperResults.newLeads}`);
    console.log(`🤖 Classified: ${processResults.classified}`);
    console.log(`📤 Responded: ${processResults.responded}`);
    console.log(`🔔 Notified: ${processResults.notified}`);
    console.log(`⏰ Follow-ups sent: ${followUpResults.sent}`);

    return {
      duration,
      ...scraperResults,
      ...processResults,
      followUpsSent: followUpResults.sent
    };

  } catch (error) {
    console.error('❌ Pipeline failed:', error.message);
    throw error;
  }
}

/**
 * Cron runner — checks what needs to run right now
 */
async function cronRun() {
  const now = new Date();
  const hour = now.getHours();
  const dayOfWeek = now.getDay(); // 0=Sunday, 1=Monday

  console.log(`⏰ Cron check at ${now.toLocaleTimeString()}`);

  // Get all active businesses
  const { data: businesses } = await supabase
    .from('businesses')
    .select('id, name')
    .eq('is_active', true);

  for (const business of businesses || []) {
    console.log(`\n🏢 Processing: ${business.name}`);

    // Every 15 min: follow-ups
    await processScheduledFollowUps(business.id);

    // Every hour: scrape + classify + respond
    await fullRun(business.id);

    // Monday 9am: weekly report
    if (dayOfWeek === 1 && hour === 9) {
      await generateWeeklyReport(business.id);
    }
  }
}

/**
 * Main execution
 */
async function main() {
  const command = process.argv[2];
  const businessId = process.argv[3];

  switch (command) {
    case 'run':
      if (!businessId) throw new Error('Business ID required');
      await fullRun(businessId);
      break;

    case 'scrape':
      if (!businessId) throw new Error('Business ID required');
      await runScrapers(businessId);
      break;

    case 'process':
      if (!businessId) throw new Error('Business ID required');
      await processNewLeads(businessId);
      break;

    case 'followups':
      await processScheduledFollowUps(businessId || undefined);
      break;

    case 'report':
      if (!businessId) throw new Error('Business ID required');
      await generateWeeklyReport(businessId);
      break;

    case 'cron':
      await cronRun();
      break;

    default:
      console.log('Usage:');
      console.log('  node orchestrator.js run <business_id>');
      console.log('  node orchestrator.js scrape <business_id>');
      console.log('  node orchestrator.js process <business_id>');
      console.log('  node orchestrator.js followups [business_id]');
      console.log('  node orchestrator.js report <business_id>');
      console.log('  node orchestrator.js cron');
  }
}

if (require.main === module) {
  main().catch(err => {
    console.error('Fatal error:', err.message);
    process.exit(1);
  });
}

module.exports = { fullRun, runScrapers, processNewLeads, generateWeeklyReport, cronRun };
