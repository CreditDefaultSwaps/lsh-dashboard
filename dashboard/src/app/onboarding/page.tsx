'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Building2, MapPin, Phone, Link2, ArrowRight, CheckCircle } from 'lucide-react';

const SERVICE_TYPES = [
  { id: 'plumbing', label: 'Plumbing', emoji: '🔧' },
  { id: 'hvac', label: 'HVAC', emoji: '❄️' },
  { id: 'roofing', label: 'Roofing', emoji: '🏠' },
  { id: 'electrical', label: 'Electrical', emoji: '⚡' },
  { id: 'landscaping', label: 'Landscaping', emoji: '🌿' },
  { id: 'handyman', label: 'Handyman', emoji: '🛠️' },
  { id: 'painting', label: 'Painting', emoji: '🎨' },
  { id: 'cleaning', label: 'Cleaning', emoji: '✨' },
];

const STEPS = [
  { id: 1, label: 'Business Info' },
  { id: 2, label: 'Service Area' },
  { id: 3, label: 'Contact Setup' },
  { id: 4, label: 'Sources' },
];

const DEFAULT_KEYWORDS = {
  plumbing: ['plumber', 'plumbing', 'leak', 'water heater', 'clogged drain', 'pipe burst'],
  hvac: ['HVAC', 'air conditioning', 'AC repair', 'furnace', 'heating', 'cooling'],
  roofing: ['roofer', 'roof repair', 'roof leak', 'siding', 'gutter', 'shingles'],
  electrical: ['electrician', 'electrical', 'outlet', 'wiring', 'breaker', 'panel'],
  landscaping: ['landscaper', 'lawn', 'tree removal', 'sprinkler', 'mowing', 'landscaping'],
  handyman: ['handyman', 'repair', 'fix', 'install', 'assembly'],
  painting: ['painter', 'painting', 'interior painting', 'exterior painting'],
  cleaning: ['cleaner', 'cleaning', 'house cleaning', 'maid', 'janitorial'],
};

export default function OnboardingPage() {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({
    name: '',
    service_type: '',
    location_city: '',
    location_state: '',
    whatsapp_number: '',
    sms_number: '',
    email_address: '',
    calendly_link: '',
    response_tone: 'professional',
    sources: [
      { type: 'nextdoor', url: '', name: '', keywords: [] },
      { type: 'facebook', url: '', name: '', keywords: [] },
      { type: 'reddit', url: '', name: '', keywords: [] },
    ]
  });

  const update = (field, value) => setForm(f => ({ ...f, [field]: value }));

  const handleServiceType = (type) => {
    update('service_type', type);
    // Auto-populate keywords for sources
    const kws = DEFAULT_KEYWORDS[type] || [];
    setForm(f => ({
      ...f,
      service_type: type,
      sources: f.sources.map(s => ({ ...s, keywords: kws }))
    }));
  };

  const handleSubmit = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form)
      });
      if (res.ok) {
        const { businessId } = await res.json();
        router.push(`/dashboard?business=${businessId}`);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0a0a0f] text-white flex flex-col items-center justify-center px-4 py-12">
      {/* Header */}
      <div className="text-center mb-10">
        <div className="w-12 h-12 bg-emerald-500 rounded-2xl flex items-center justify-center mx-auto mb-4">
          <Building2 className="w-6 h-6 text-white" />
        </div>
        <h1 className="text-3xl font-bold mb-2">Local Service Lead Harvester</h1>
        <p className="text-zinc-400">Set up your autonomous lead generation in 4 steps</p>
      </div>

      {/* Progress */}
      <div className="flex items-center gap-2 mb-10">
        {STEPS.map((s, i) => (
          <div key={s.id} className="flex items-center gap-2">
            <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium transition-colors ${
              step > s.id ? 'bg-emerald-500 text-white' :
              step === s.id ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/50' :
              'bg-zinc-800 text-zinc-500'
            }`}>
              {step > s.id ? <CheckCircle className="w-4 h-4" /> : s.id}
            </div>
            {i < STEPS.length - 1 && (
              <div className={`w-12 h-0.5 ${step > s.id ? 'bg-emerald-500' : 'bg-zinc-700'}`} />
            )}
          </div>
        ))}
      </div>

      {/* Step Content */}
      <div className="w-full max-w-lg bg-[#18181b] border border-[#27272a] rounded-2xl p-8">

        {/* Step 1: Business Info */}
        {step === 1 && (
          <div className="space-y-6">
            <h2 className="text-xl font-semibold">Tell us about your business</h2>

            <div>
              <label className="block text-sm text-zinc-400 mb-2">Business Name</label>
              <input
                value={form.name}
                onChange={e => update('name', e.target.value)}
                placeholder="Acme Plumbing"
                className="w-full bg-[#09090b] border border-[#27272a] rounded-xl px-4 py-3 text-white focus:outline-none focus:border-emerald-500/50"
              />
            </div>

            <div>
              <label className="block text-sm text-zinc-400 mb-3">Service Type</label>
              <div className="grid grid-cols-4 gap-2">
                {SERVICE_TYPES.map(s => (
                  <button
                    key={s.id}
                    onClick={() => handleServiceType(s.id)}
                    className={`p-3 rounded-xl border text-center transition-all ${
                      form.service_type === s.id
                        ? 'border-emerald-500 bg-emerald-500/10 text-emerald-400'
                        : 'border-[#27272a] text-zinc-400 hover:border-zinc-600'
                    }`}
                  >
                    <div className="text-xl mb-1">{s.emoji}</div>
                    <div className="text-xs">{s.label}</div>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-sm text-zinc-400 mb-2">Response Tone</label>
              <div className="grid grid-cols-3 gap-2">
                {['professional', 'friendly', 'direct'].map(tone => (
                  <button
                    key={tone}
                    onClick={() => update('response_tone', tone)}
                    className={`p-3 rounded-xl border text-sm capitalize transition-all ${
                      form.response_tone === tone
                        ? 'border-emerald-500 bg-emerald-500/10 text-emerald-400'
                        : 'border-[#27272a] text-zinc-400 hover:border-zinc-600'
                    }`}
                  >
                    {tone}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Step 2: Service Area */}
        {step === 2 && (
          <div className="space-y-6">
            <h2 className="text-xl font-semibold">Where do you operate?</h2>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm text-zinc-400 mb-2">City</label>
                <input
                  value={form.location_city}
                  onChange={e => update('location_city', e.target.value)}
                  placeholder="Houston"
                  className="w-full bg-[#09090b] border border-[#27272a] rounded-xl px-4 py-3 text-white focus:outline-none focus:border-emerald-500/50"
                />
              </div>
              <div>
                <label className="block text-sm text-zinc-400 mb-2">State</label>
                <input
                  value={form.location_state}
                  onChange={e => update('location_state', e.target.value)}
                  placeholder="TX"
                  maxLength={2}
                  className="w-full bg-[#09090b] border border-[#27272a] rounded-xl px-4 py-3 text-white focus:outline-none focus:border-emerald-500/50"
                />
              </div>
            </div>
            <div>
              <label className="block text-sm text-zinc-400 mb-2">Calendly Link (for booking)</label>
              <input
                value={form.calendly_link}
                onChange={e => update('calendly_link', e.target.value)}
                placeholder="https://calendly.com/your-link"
                className="w-full bg-[#09090b] border border-[#27272a] rounded-xl px-4 py-3 text-white focus:outline-none focus:border-emerald-500/50"
              />
            </div>
          </div>
        )}

        {/* Step 3: Contact Setup */}
        {step === 3 && (
          <div className="space-y-5">
            <h2 className="text-xl font-semibold">How should we reach you?</h2>
            <p className="text-sm text-zinc-400">We'll alert you about new leads. Priority order: WhatsApp → SMS → Email.</p>

            <div>
              <label className="block text-sm text-zinc-400 mb-2">WhatsApp Number (primary)</label>
              <input
                value={form.whatsapp_number}
                onChange={e => update('whatsapp_number', e.target.value)}
                placeholder="+1 (555) 123-4567"
                className="w-full bg-[#09090b] border border-[#27272a] rounded-xl px-4 py-3 text-white focus:outline-none focus:border-emerald-500/50"
              />
            </div>

            <div>
              <label className="block text-sm text-zinc-400 mb-2">SMS Number (fallback)</label>
              <input
                value={form.sms_number}
                onChange={e => update('sms_number', e.target.value)}
                placeholder="+1 (555) 123-4567"
                className="w-full bg-[#09090b] border border-[#27272a] rounded-xl px-4 py-3 text-white focus:outline-none focus:border-emerald-500/50"
              />
            </div>

            <div>
              <label className="block text-sm text-zinc-400 mb-2">Email (fallback)</label>
              <input
                type="email"
                value={form.email_address}
                onChange={e => update('email_address', e.target.value)}
                placeholder="you@example.com"
                className="w-full bg-[#09090b] border border-[#27272a] rounded-xl px-4 py-3 text-white focus:outline-none focus:border-emerald-500/50"
              />
            </div>
          </div>
        )}

        {/* Step 4: Sources */}
        {step === 4 && (
          <div className="space-y-5">
            <h2 className="text-xl font-semibold">Connect your sources</h2>
            <p className="text-sm text-zinc-400">Add the groups and communities you want to monitor.</p>

            {form.sources.map((source, i) => (
              <div key={source.type} className="border border-[#27272a] rounded-xl p-4">
                <div className="flex items-center gap-2 mb-3">
                  <span className="text-lg">{source.type === 'nextdoor' ? '🏘️' : source.type === 'facebook' ? '📘' : '🤖'}</span>
                  <span className="font-medium capitalize">{source.type}</span>
                </div>
                <div className="space-y-2">
                  <input
                    value={source.name}
                    onChange={e => {
                      const updated = [...form.sources];
                      updated[i].name = e.target.value;
                      setForm(f => ({ ...f, sources: updated }));
                    }}
                    placeholder={source.type === 'reddit' ? 'r/houston' : 'Group name'}
                    className="w-full bg-[#09090b] border border-[#27272a] rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-emerald-500/50"
                  />
                  <input
                    value={source.url}
                    onChange={e => {
                      const updated = [...form.sources];
                      updated[i].url = e.target.value;
                      setForm(f => ({ ...f, sources: updated }));
                    }}
                    placeholder={source.type === 'reddit' ? 'https://reddit.com/r/houston' : 'Group URL'}
                    className="w-full bg-[#09090b] border border-[#27272a] rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-emerald-500/50"
                  />
                  <p className="text-xs text-zinc-500">Keywords: {source.keywords.join(', ') || '(using defaults)'}</p>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Navigation */}
        <div className="flex justify-between mt-8">
          {step > 1 ? (
            <button
              onClick={() => setStep(s => s - 1)}
              className="px-5 py-2.5 border border-[#27272a] text-zinc-400 rounded-xl hover:border-zinc-600 transition-colors"
            >
              Back
            </button>
          ) : <div />}

          {step < 4 ? (
            <button
              onClick={() => setStep(s => s + 1)}
              disabled={step === 1 && (!form.name || !form.service_type)}
              className="flex items-center gap-2 px-6 py-2.5 bg-emerald-500 hover:bg-emerald-400 disabled:bg-zinc-700 disabled:text-zinc-500 text-white font-medium rounded-xl transition-colors"
            >
              Continue <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              onClick={handleSubmit}
              disabled={loading}
              className="flex items-center gap-2 px-6 py-2.5 bg-emerald-500 hover:bg-emerald-400 disabled:bg-zinc-700 text-white font-medium rounded-xl transition-colors"
            >
              {loading ? 'Setting up...' : 'Launch'} <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
