import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_KEY!
);

// GET /api/leads — fetch all leads for a business
export async function GET(req: NextRequest) {
  const businessId = req.nextUrl.searchParams.get('business_id');
  const status = req.nextUrl.searchParams.get('status');
  const minScore = req.nextUrl.searchParams.get('min_score');
  const limit = parseInt(req.nextUrl.searchParams.get('limit') || '100');

  let query = supabase
    .from('leads')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (businessId) query = query.eq('business_id', businessId);
  if (status) query = query.eq('status', status);
  if (minScore) query = query.gte('intent_score', parseInt(minScore));

  const { data, error } = await query;

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ data });
}
