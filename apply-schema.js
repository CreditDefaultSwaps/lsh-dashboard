// Apply LSH schema to Supabase using direct SQL via REST
const { createClient } = require('@supabase/supabase-js');

const supabase = createClient(
  'https://suyjiwbqnciegxxojlmq.supabase.co',
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InN1eWppd2JxbmNpZWd4eG9qbG1xIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3MDk5MjY5MywiZXhwIjoyMDg2NTY4NjkzfQ.qjnoyeEU7CjUq5EU_MMWJ5uPnME3Lu9ClPY8Ipcp6XE'
);

const statements = [
  // Businesses table
  `CREATE TABLE IF NOT EXISTS businesses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    service_type TEXT NOT NULL,
    location_city TEXT NOT NULL,
    location_state TEXT NOT NULL,
    response_tone TEXT DEFAULT 'professional',
    calendly_link TEXT,
    whatsapp_number TEXT,
    sms_number TEXT,
    email_address TEXT,
    fallback_order TEXT[] DEFAULT ARRAY['whatsapp', 'sms', 'email'],
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
  )`,
  
  // Monitored Sources table
  `CREATE TABLE IF NOT EXISTS monitored_sources (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id UUID REFERENCES businesses(id) ON DELETE CASCADE,
    source_type TEXT NOT NULL,
    source_name TEXT NOT NULL,
    source_url TEXT NOT NULL,
    search_keywords TEXT[],
    is_active BOOLEAN DEFAULT true,
    last_scraped_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
  )`,
  
  // Leads table
  `CREATE TABLE IF NOT EXISTS leads (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id UUID REFERENCES businesses(id) ON DELETE CASCADE,
    source_id UUID REFERENCES monitored_sources(id) ON DELETE SET NULL,
    external_post_id TEXT,
    external_url TEXT,
    platform TEXT NOT NULL,
    author_name TEXT,
    author_profile_url TEXT,
    post_content TEXT NOT NULL,
    intent_score INTEGER CHECK (intent_score >= 0 AND intent_score <= 100),
    intent_category TEXT,
    extracted_services TEXT[],
    urgency_signals TEXT[],
    status TEXT DEFAULT 'new',
    ai_response_sent TEXT,
    response_sent_at TIMESTAMPTZ,
    last_reply_at TIMESTAMPTZ,
    follow_up_count INTEGER DEFAULT 0,
    next_follow_up_at TIMESTAMPTZ,
    calendly_booking_url TEXT,
    revenue_attributed DECIMAL(10,2),
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
  )`,
  
  // Conversations table
  `CREATE TABLE IF NOT EXISTS conversations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lead_id UUID REFERENCES leads(id) ON DELETE CASCADE,
    message_content TEXT NOT NULL,
    message_type TEXT NOT NULL,
    platform TEXT NOT NULL,
    sent_by TEXT,
    external_message_id TEXT,
    is_read BOOLEAN DEFAULT false,
    sent_at TIMESTAMPTZ DEFAULT NOW()
  )`,
  
  // Weekly Reports table
  `CREATE TABLE IF NOT EXISTS weekly_reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id UUID REFERENCES businesses(id) ON DELETE CASCADE,
    week_start DATE NOT NULL,
    week_end DATE NOT NULL,
    leads_captured INTEGER DEFAULT 0,
    leads_responded INTEGER DEFAULT 0,
    avg_response_time_minutes INTEGER,
    consultations_booked INTEGER DEFAULT 0,
    top_performing_source TEXT,
    insights TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
  )`,
  
  // Scraping Logs table
  `CREATE TABLE IF NOT EXISTS scraping_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    source_id UUID REFERENCES monitored_sources(id) ON DELETE SET NULL,
    business_id UUID REFERENCES businesses(id) ON DELETE CASCADE,
    platform TEXT NOT NULL,
    posts_checked INTEGER DEFAULT 0,
    posts_new INTEGER DEFAULT 0,
    posts_qualified INTEGER DEFAULT 0,
    error_message TEXT,
    started_at TIMESTAMPTZ DEFAULT NOW(),
    completed_at TIMESTAMPTZ
  )`
];

const indexStatements = [
  'CREATE INDEX IF NOT EXISTS idx_leads_business_id ON leads(business_id)',
  'CREATE INDEX IF NOT EXISTS idx_leads_status ON leads(status)',
  'CREATE INDEX IF NOT EXISTS idx_leads_intent_score ON leads(intent_score DESC)',
  'CREATE INDEX IF NOT EXISTS idx_leads_created_at ON leads(created_at DESC)',
  'CREATE INDEX IF NOT EXISTS idx_conversations_lead_id ON conversations(lead_id)',
  'CREATE INDEX IF NOT EXISTS idx_monitored_sources_business_id ON monitored_sources(business_id)',
  'CREATE INDEX IF NOT EXISTS idx_monitored_sources_active ON monitored_sources(is_active)',
  'CREATE INDEX IF NOT EXISTS idx_weekly_reports_business_id ON weekly_reports(business_id)'
];

async function applySchema() {
  console.log('🚀 Applying LSH Database Schema...\n');
  
  let success = 0;
  let failed = 0;
  
  // Apply table creation statements
  for (const sql of statements) {
    const { error } = await supabase.rpc('exec_sql', { sql });
    
    if (error) {
      // Try alternative: use raw SQL via fetch
      try {
        const response = await fetch('https://suyjiwbqnciegxxojlmq.supabase.co/rest/v1/rpc/exec_sql', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InN1eWppd2JxbmNpZWd4eG9qbG1xIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3MDk5MjY5MywiZXhwIjoyMDg2NTY4NjkzfQ.qjnoyeEU7CjUq5EU_MMWJ5uPnME3Lu9ClPY8Ipcp6XE',
            'apikey': 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InN1eWppd2JxbmNpZWd4eG9qbG1xIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3MDk5MjY5MywiZXhwIjoyMDg2NTY4NjkzfQ.qjnoyeEU7CjUq5EU_MMWJ5uPnME3Lu9ClPY8Ipcp6XE'
          },
          body: JSON.stringify({ sql })
        });
        
        if (!response.ok) {
          const errorText = await response.text();
          console.log(`⚠️  Failed: ${sql.substring(0, 50)}...`);
          console.log(`   Error: ${errorText.substring(0, 100)}\n`);
          failed++;
        } else {
          success++;
        }
      } catch (e) {
        console.log(`⚠️  Failed: ${sql.substring(0, 50)}...`);
        console.log(`   Error: ${e.message}\n`);
        failed++;
      }
    } else {
      success++;
    }
  }
  
  // Apply index statements
  for (const sql of indexStatements) {
    await fetch('https://suyjiwbqnciegxxojlmq.supabase.co/rest/v1/rpc/exec_sql', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InN1eWppd2JxbmNpZWd4eG9qbG1xIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3MDk5MjY5MywiZXhwIjoyMDg2NTY4NjkzfQ.qjnoyeEU7CjUq5EU_MMWJ5uPnME3Lu9ClPY8Ipcp6XE',
        'apikey': 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InN1eWppd2JxbmNpZWd4eG9qbG1xIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3MDk5MjY5MywiZXhwIjoyMDg2NTY4NjkzfQ.qjnoyeEU7CjUq5EU_MMWJ5uPnME3Lu9ClPY8Ipcp6XE'
      },
      body: JSON.stringify({ sql })
    });
  }
  
  console.log(`\n✅ Success: ${success} statements`);
  console.log(`❌ Failed: ${failed} statements`);
  
  // Verify tables
  console.log('\n📋 Verifying tables...');
  const tables = ['businesses', 'monitored_sources', 'leads', 'conversations', 'weekly_reports', 'scraping_logs'];
  
  for (const table of tables) {
    const { data, error } = await supabase.from(table).select('count', { count: 'exact', head: true });
    if (error) {
      console.log(`  ❌ ${table}: ${error.message}`);
    } else {
      console.log(`  ✅ ${table}: exists`);
    }
  }
  
  console.log('\n🎉 Schema application complete!');
}

applySchema().catch(console.error);
