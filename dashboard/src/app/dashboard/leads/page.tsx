'use client';
import { useEffect, useState } from 'react';
import { Activity, TrendingUp, MessageSquare, Calendar, ExternalLink, ChevronDown, ChevronUp, Filter, RefreshCw } from 'lucide-react';

type Lead = {
  id: string;
  platform: string;
  author_name: string;
  post_content: string;
  intent_score: number;
  intent_category: string;
  extracted_services: string[];
  urgency_signals: string[];
  status: string;
  ai_response_sent: string;
  response_sent_at: string;
  external_url: string;
  created_at: string;
  follow_up_count: number;
};

type Stats = {
  totalLeads: number;
  responded: number;
  booked: number;
  avgScore: number;
};

const STATUS_COLORS: Record<string, string> = {
  new: 'text-blue-400 bg-blue-400/10',
  responded: 'text-emerald-400 bg-emerald-400/10',
  engaged: 'text-yellow-400 bg-yellow-400/10',
  booked: 'text-purple-400 bg-purple-400/10',
  lost: 'text-zinc-400 bg-zinc-400/10',
  nurture: 'text-orange-400 bg-orange-400/10',
};

const PLATFORM_EMOJI: Record<string, string> = {
  nextdoor: '🏘️',
  facebook: '📘',
  reddit: '🤖',
};

function ScoreBadge({ score }: { score: number }) {
  const color = score >= 80 ? 'text-red-400 bg-red-400/10 border-red-400/20'
    : score >= 60 ? 'text-yellow-400 bg-yellow-400/10 border-yellow-400/20'
    : 'text-zinc-400 bg-zinc-400/10 border-zinc-400/20';
  return (
    <span className={`px-2 py-0.5 rounded-full text-xs font-bold border ${color}`}>
      {score}/100
    </span>
  );
}

function StatCard({ label, value, icon: Icon, color }: { label: string; value: string | number; icon: React.ComponentType<{className?: string}>; color: string }) {
  return (
    <div className="bg-[#18181b] border border-[#27272a] rounded-2xl p-5">
      <div className="flex items-center justify-between mb-3">
        <p className="text-xs text-zinc-500 uppercase tracking-wider">{label}</p>
        <Icon className={`w-4 h-4 ${color}`} />
      </div>
      <p className="text-3xl font-bold">{value}</p>
    </div>
  );
}

export default function DashboardPage() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [stats, setStats] = useState<Stats>({ totalLeads: 0, responded: 0, booked: 0, avgScore: 0 });
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [filter, setFilter] = useState('all');
  const [refreshing, setRefreshing] = useState(false);

  const fetchLeads = async () => {
    try {
      const res = await fetch('/api/leads');
      const { data } = await res.json();
      setLeads(data || []);

      const total = data?.length || 0;
      const responded = data?.filter((l: Lead) => l.ai_response_sent).length || 0;
      const booked = data?.filter((l: Lead) => l.status === 'booked').length || 0;
      const scores = data?.filter((l: Lead) => l.intent_score).map((l: Lead) => l.intent_score) || [];
      const avgScore = scores.length ? Math.round(scores.reduce((a: number, b: number) => a + b) / scores.length) : 0;

      setStats({ totalLeads: total, responded, booked, avgScore });
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => { fetchLeads(); }, []);

  const refresh = async () => {
    setRefreshing(true);
    await fetchLeads();
  };

  const filteredLeads = filter === 'all' ? leads
    : leads.filter(l => filter === 'high' ? l.intent_score >= 70
    : filter === 'new' ? l.status === 'new'
    : l.status === filter);

  if (loading) return (
    <div className="flex items-center justify-center h-screen bg-[#0a0a0f]">
      <div className="w-8 h-8 border-2 border-emerald-500/30 border-t-emerald-500 rounded-full animate-spin" />
    </div>
  );

  return (
    <div className="min-h-screen bg-[#0a0a0f] text-white p-6">
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-2xl font-bold">Lead Dashboard</h1>
            <p className="text-zinc-400 text-sm mt-1">Autonomous monitoring active 24/7</p>
          </div>
          <button
            onClick={refresh}
            disabled={refreshing}
            className="flex items-center gap-2 px-4 py-2 bg-[#18181b] border border-[#27272a] rounded-xl text-sm text-zinc-400 hover:text-white transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          <StatCard label="Total Leads" value={stats.totalLeads} icon={Activity} color="text-blue-400" />
          <StatCard label="Responded" value={stats.responded} icon={MessageSquare} color="text-emerald-400" />
          <StatCard label="Consultations" value={stats.booked} icon={Calendar} color="text-purple-400" />
          <StatCard label="Avg Score" value={`${stats.avgScore}/100`} icon={TrendingUp} color="text-yellow-400" />
        </div>

        {/* Filters */}
        <div className="flex gap-2 mb-6 overflow-x-auto pb-2">
          {['all', 'high', 'new', 'responded', 'engaged', 'booked'].map(f => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-4 py-2 rounded-xl text-sm whitespace-nowrap transition-colors ${
                filter === f
                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                  : 'bg-[#18181b] border border-[#27272a] text-zinc-400 hover:text-white'
              }`}
            >
              {f === 'high' ? '🔥 High Intent' : f.charAt(0).toUpperCase() + f.slice(1)}
            </button>
          ))}
        </div>

        {/* Leads List */}
        <div className="space-y-3">
          {filteredLeads.length === 0 ? (
            <div className="bg-[#18181b] border border-[#27272a] rounded-2xl p-12 text-center">
              <p className="text-zinc-500">No leads match this filter yet.</p>
              <p className="text-zinc-600 text-sm mt-2">Scrapers run every 15 minutes.</p>
            </div>
          ) : filteredLeads.map(lead => (
            <div key={lead.id} className="bg-[#18181b] border border-[#27272a] rounded-2xl overflow-hidden">
              <div
                className="p-5 cursor-pointer hover:bg-white/[0.02] transition-colors"
                onClick={() => setExpanded(expanded === lead.id ? null : lead.id)}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-2 flex-wrap">
                      <span className="text-lg">{PLATFORM_EMOJI[lead.platform] || '📌'}</span>
                      <span className="text-sm text-zinc-400 capitalize">{lead.platform}</span>
                      {lead.intent_score && <ScoreBadge score={lead.intent_score} />}
                      <span className={`px-2 py-0.5 rounded-full text-xs capitalize ${STATUS_COLORS[lead.status] || 'text-zinc-400 bg-zinc-400/10'}`}>
                        {lead.status}
                      </span>
                      {(lead.urgency_signals?.length || 0) > 0 && (
                        <span className="text-xs text-red-400">🚨 Urgent</span>
                      )}
                    </div>
                    <p className="text-sm text-zinc-300 line-clamp-2">
                      {lead.post_content}
                    </p>
                    <div className="flex items-center gap-4 mt-2 text-xs text-zinc-500">
                      <span>{lead.author_name || 'Unknown'}</span>
                      <span>{new Date(lead.created_at).toLocaleString()}</span>
                      {lead.follow_up_count > 0 && <span>{lead.follow_up_count} follow-up(s)</span>}
                    </div>
                  </div>
                  {expanded === lead.id ? <ChevronUp className="w-4 h-4 text-zinc-500 flex-shrink-0" /> : <ChevronDown className="w-4 h-4 text-zinc-500 flex-shrink-0" />}
                </div>
              </div>

              {/* Expanded details */}
              {expanded === lead.id && (
                <div className="border-t border-[#27272a] p-5 space-y-4">
                  <div>
                    <p className="text-xs text-zinc-500 uppercase tracking-wider mb-2">Full Post</p>
                    <p className="text-sm text-zinc-300 bg-[#09090b] rounded-xl p-4 leading-relaxed">{lead.post_content}</p>
                  </div>

                  {lead.extracted_services?.length > 0 && (
                    <div>
                      <p className="text-xs text-zinc-500 uppercase tracking-wider mb-2">Services Mentioned</p>
                      <div className="flex gap-2 flex-wrap">
                        {lead.extracted_services.map(s => (
                          <span key={s} className="px-2 py-1 bg-zinc-800 text-zinc-300 rounded-lg text-xs">{s}</span>
                        ))}
                      </div>
                    </div>
                  )}

                  {lead.ai_response_sent && (
                    <div>
                      <p className="text-xs text-zinc-500 uppercase tracking-wider mb-2">AI Response Sent</p>
                      <p className="text-sm text-emerald-300 bg-emerald-500/5 border border-emerald-500/20 rounded-xl p-4 leading-relaxed">{lead.ai_response_sent}</p>
                    </div>
                  )}

                  <div className="flex gap-2">
                    {lead.external_url && (
                      <a href={lead.external_url} target="_blank" rel="noopener noreferrer"
                        className="flex items-center gap-2 px-4 py-2 bg-zinc-800 hover:bg-zinc-700 rounded-xl text-sm transition-colors"
                      >
                        <ExternalLink className="w-3 h-3" /> View Original
                      </a>
                    )}
                    {lead.status === 'new' && !lead.ai_response_sent && (
                      <button
                        onClick={async () => {
                          await fetch(`/api/leads/${lead.id}/respond`, { method: 'POST' });
                          refresh();
                        }}
                        className="flex items-center gap-2 px-4 py-2 bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500/30 rounded-xl text-sm transition-colors"
                      >
                        <MessageSquare className="w-3 h-3" /> Generate Response
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
