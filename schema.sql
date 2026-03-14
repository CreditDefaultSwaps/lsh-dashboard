-- Local Service Lead Harvester - Database Schema
-- Creates all tables for the LSH MVP

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Businesses (one per customer)
CREATE TABLE IF NOT EXISTS businesses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  service_type TEXT NOT NULL, -- 'plumbing', 'hvac', 'roofing', 'electrical', 'landscaping', etc.
  location_city TEXT NOT NULL,
  location_state TEXT NOT NULL,
  response_tone TEXT DEFAULT 'professional', -- 'professional', 'friendly', 'direct'
  calendly_link TEXT,
  whatsapp_number TEXT,
  sms_number TEXT,
  email_address TEXT,
  fallback_order TEXT[] DEFAULT ARRAY['whatsapp', 'sms', 'email'], -- Priority order
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Monitored Sources (per business)
CREATE TABLE IF NOT EXISTS monitored_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID REFERENCES businesses(id) ON DELETE CASCADE,
  source_type TEXT NOT NULL, -- 'nextdoor', 'facebook', 'reddit'
  source_name TEXT NOT NULL, -- e.g., "Houston Homeowners", "r/houston"
  source_url TEXT NOT NULL, -- Group URL, subreddit, etc.
  search_keywords TEXT[], -- Keywords to filter for (e.g., ['plumber', 'leak', 'water heater'])
  is_active BOOLEAN DEFAULT true,
  last_scraped_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Leads (captured opportunities)
CREATE TABLE IF NOT EXISTS leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID REFERENCES businesses(id) ON DELETE CASCADE,
  source_id UUID REFERENCES monitored_sources(id) ON DELETE SET NULL,
  external_post_id TEXT, -- Platform's post ID
  external_url TEXT, -- Link to original post
  platform TEXT NOT NULL, -- 'nextdoor', 'facebook', 'reddit'
  author_name TEXT,
  author_profile_url TEXT,
  post_content TEXT NOT NULL,
  intent_score INTEGER CHECK (intent_score >= 0 AND intent_score <= 100),
  intent_category TEXT, -- 'emergency', 'planning', 'question', 'referral_request'
  extracted_services TEXT[], -- ['water heater', 'leak repair']
  urgency_signals TEXT[], -- ['asap', 'emergency', 'urgent', 'today']
  status TEXT DEFAULT 'new', -- 'new', 'responded', 'engaged', 'booked', 'lost', 'nurture'
  ai_response_sent TEXT,
  response_sent_at TIMESTAMPTZ,
  last_reply_at TIMESTAMPTZ,
  follow_up_count INTEGER DEFAULT 0,
  next_follow_up_at TIMESTAMPTZ,
  calendly_booking_url TEXT,
  revenue_attributed DECIMAL(10,2), -- Skipped for MVP but schema ready
  notes TEXT, -- Internal notes
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Conversations (thread tracking)
CREATE TABLE IF NOT EXISTS conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id UUID REFERENCES leads(id) ON DELETE CASCADE,
  message_content TEXT NOT NULL,
  message_type TEXT NOT NULL, -- 'inbound', 'outbound', 'follow_up', 'system'
  platform TEXT NOT NULL, -- 'nextdoor', 'facebook', 'reddit', 'whatsapp', 'sms', 'email'
  sent_by TEXT, -- 'ai', 'business_owner', 'lead'
  external_message_id TEXT, -- Platform's message ID for threading
  is_read BOOLEAN DEFAULT false,
  sent_at TIMESTAMPTZ DEFAULT NOW()
);

-- Weekly Reports (generated every Monday)
CREATE TABLE IF NOT EXISTS weekly_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID REFERENCES businesses(id) ON DELETE CASCADE,
  week_start DATE NOT NULL,
  week_end DATE NOT NULL,
  leads_captured INTEGER DEFAULT 0,
  leads_responded INTEGER DEFAULT 0,
  avg_response_time_minutes INTEGER,
  consultations_booked INTEGER DEFAULT 0,
  top_performing_source TEXT,
  insights TEXT, -- AI-generated summary
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Scraping Logs (for debugging and monitoring)
CREATE TABLE IF NOT EXISTS scraping_logs (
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
);

-- Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_leads_business_id ON leads(business_id);
CREATE INDEX IF NOT EXISTS idx_leads_status ON leads(status);
CREATE INDEX IF NOT EXISTS idx_leads_intent_score ON leads(intent_score DESC);
CREATE INDEX IF NOT EXISTS idx_leads_created_at ON leads(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_conversations_lead_id ON conversations(lead_id);
CREATE INDEX IF NOT EXISTS idx_monitored_sources_business_id ON monitored_sources(business_id);
CREATE INDEX IF NOT EXISTS idx_monitored_sources_active ON monitored_sources(is_active);
CREATE INDEX IF NOT EXISTS idx_weekly_reports_business_id ON weekly_reports(business_id);

-- Enable Row Level Security
ALTER TABLE businesses ENABLE ROW LEVEL SECURITY;
ALTER TABLE monitored_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE weekly_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE scraping_logs ENABLE ROW LEVEL SECURITY;

-- RLS Policies
-- Businesses: Users can only see their own business
CREATE POLICY "Users can only access their own business"
  ON businesses FOR ALL
  USING (id = current_setting('app.current_business_id')::UUID);

-- Monitored Sources: Cascade from business policy
CREATE POLICY "Cascade from business"
  ON monitored_sources FOR ALL
  USING (business_id = current_setting('app.current_business_id')::UUID);

-- Leads: Cascade from business policy
CREATE POLICY "Cascade from business"
  ON leads FOR ALL
  USING (business_id = current_setting('app.current_business_id')::UUID);

-- Conversations: Cascade from leads
CREATE POLICY "Cascade from leads"
  ON conversations FOR ALL
  USING (lead_id IN (
    SELECT id FROM leads WHERE business_id = current_setting('app.current_business_id')::UUID
  ));

-- Weekly Reports: Cascade from business
CREATE POLICY "Cascade from business"
  ON weekly_reports FOR ALL
  USING (business_id = current_setting('app.current_business_id')::UUID);

-- Scraping Logs: Cascade from business
CREATE POLICY "Cascade from business"
  ON scraping_logs FOR ALL
  USING (business_id = current_setting('app.current_business_id')::UUID);

-- Create function to update updated_at timestamp
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ language 'plpgsql';

-- Create triggers for updated_at
CREATE TRIGGER update_businesses_updated_at BEFORE UPDATE ON businesses
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_leads_updated_at BEFORE UPDATE ON leads
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_monitored_sources_updated_at BEFORE UPDATE ON monitored_sources
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Insert sample data for testing
INSERT INTO businesses (name, service_type, location_city, location_state, response_tone, calendly_link, whatsapp_number)
VALUES (
  'Acme Plumbing',
  'plumbing',
  'Houston',
  'TX',
  'professional',
  'https://calendly.com/acme-plumbing',
  '+15551234567'
) ON CONFLICT DO NOTHING;

-- Insert sample monitored sources
INSERT INTO monitored_sources (business_id, source_type, source_name, source_url, search_keywords)
SELECT 
  id,
  'nextdoor',
  'Houston - The Heights',
  'https://nextdoor.com/feed/',
  ARRAY['plumber', 'leak', 'water heater', 'clogged drain', 'emergency plumbing']
FROM businesses WHERE name = 'Acme Plumbing'
ON CONFLICT DO NOTHING;

INSERT INTO monitored_sources (business_id, source_type, source_name, source_url, search_keywords)
SELECT 
  id,
  'facebook',
  'Houston Homeowners Group',
  'https://facebook.com/groups/houstonhomeowners',
  ARRAY['plumber', 'plumbing', 'water leak', 'pipe burst']
FROM businesses WHERE name = 'Acme Plumbing'
ON CONFLICT DO NOTHING;

INSERT INTO monitored_sources (business_id, source_type, source_name, source_url, search_keywords)
SELECT 
  id,
  'reddit',
  'r/houston',
  'https://reddit.com/r/houston',
  ARRAY['plumber', 'plumbing service', 'recommendation']
FROM businesses WHERE name = 'Acme Plumbing'
ON CONFLICT DO NOTHING;
