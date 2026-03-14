import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_KEY!
);

// POST /api/onboarding — create business + sources
export async function POST(req: NextRequest) {
  const body = await req.json();
  const { name, service_type, location_city, location_state, response_tone, whatsapp_number, sms_number, email_address, calendly_link, sources } = body;

  // Create business
  const { data: business, error: bizError } = await supabase
    .from('businesses')
    .insert({
      name,
      service_type,
      location_city,
      location_state,
      response_tone: response_tone || 'professional',
      whatsapp_number,
      sms_number,
      email_address,
      calendly_link
    })
    .select()
    .single();

  if (bizError) {
    return NextResponse.json({ error: bizError.message }, { status: 500 });
  }

  // Create monitored sources (skip empty ones)
  const validSources = (sources || []).filter((s: { url: string }) => s.url);
  for (const source of validSources) {
    await supabase.from('monitored_sources').insert({
      business_id: business.id,
      source_type: source.type,
      source_name: source.name || source.url,
      source_url: source.url,
      search_keywords: source.keywords || []
    });
  }

  return NextResponse.json({ businessId: business.id });
}
