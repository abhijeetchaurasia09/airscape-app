import { ArrowUpRight, Send } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import type { ChatMessage, CurrentAqiResponse, PredictionResponse } from '../types/aqi';

interface MinimalAssistantDockProps {
  liveData: CurrentAqiResponse;
  prediction?: PredictionResponse | null;
  onOpenFullAssistant: () => void;
}

const QUICK_PROMPTS = [
  'Is it safe to go outside today?',
  'Can I go jogging right now?',
  'Why is the air quality like this?',
  'Which nearby area has cleaner air?',
];

export function MinimalAssistantDock({
  liveData,
  prediction,
  onOpenFullAssistant,
}: MinimalAssistantDockProps) {
  const forecastHorizonHours =
    prediction?.available ? prediction.points.filter((p) => p.isEstimate).length || 24 : 24;
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setMessages([]);
    setError(null);
  }, [liveData.city]);

  async function askQuestion(text: string) {
    const trimmed = text.trim();
    if (!trimmed || sending) return;

    setError(null);
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
      timestamp: new Date().toISOString(),
    };

    const next = [...messages, userMsg];
    setMessages(next);
    setInput('');
    setSending(true);

    try {
      const res = await fetch('/api/assistant/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          history: next.slice(-6).map((m) => ({ role: m.role, content: m.content })),
          city: liveData.city,
          lat: liveData.latitude,
          lon: liveData.longitude,
        }),
      });

      const payload = (await res.json()) as { reply?: string; error?: string };
      if (!res.ok || !payload.reply) {
        throw new Error(payload.error || 'Unable to generate assistant response.');
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: payload.reply!,
          timestamp: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    askQuestion(input);
  }

  return (
    <section className="rounded-2xl border border-[#E2DFF0] bg-white p-6 dark:border-[#303044] dark:bg-[#191927] sm:p-7">
      <div className="grid gap-8 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-4">
          <div className="text-[11px] font-semibold tracking-wider uppercase text-[#7C3AED] dark:text-[#A78BFA]">
            Atmospheric AI Advisor
          </div>
          <h3 className="font-display text-xl font-bold text-[#181826] dark:text-[#F5F3FF]">
            Ask AIRSCAPE about {liveData.city}
          </h3>
          <p className="text-sm leading-relaxed text-[#5E5E75] dark:text-[#A1A1B5]">
            Answers are grounded in available{' '}
            {liveData.dataKind === 'station_observation' ? 'physical station readings' : 'modeled atmospheric estimates'}{' '}
            (US AQI {liveData.aqi ?? 'N/A'}) and the {forecastHorizonHours}-hour statistical Random Forest forecast (90% interval) in IST.
          </p>
          <button
            type="button"
            onClick={onOpenFullAssistant}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#7C3AED] hover:underline dark:text-[#A78BFA]"
          >
            <span>Open full AI Assistant workspace</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="space-y-4 lg:col-span-8">
          <div className="flex flex-wrap gap-2">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                type="button"
                disabled={sending}
                onClick={() => askQuestion(q)}
                className="rounded-lg border border-[#E2DFF0] bg-[#F7F7FC] px-3 py-1.5 text-xs font-medium text-[#181826] transition-colors hover:border-[#8B5CF6] hover:text-[#7C3AED] disabled:opacity-50 dark:border-[#303044] dark:bg-[#202033] dark:text-[#F5F3FF] dark:hover:border-[#8B5CF6] dark:hover:text-[#A78BFA]"
              >
                {q}
              </button>
            ))}
          </div>

          {(messages.length > 0 || sending || error) && (
            <div className="max-h-72 space-y-3 overflow-y-auto rounded-xl border border-[#E2DFF0] bg-[#F7F7FC] p-4 dark:border-[#303044] dark:bg-[#101019]">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-[13px] leading-relaxed whitespace-pre-line ${
                      msg.role === 'user'
                        ? 'bg-[#8B5CF6] text-white shadow-[0_0_18px_rgba(139,92,246,0.22)]'
                        : 'border border-[#E2DFF0] bg-white text-[#181826] dark:border-[#303044] dark:bg-[#202033] dark:text-[#F5F3FF]'
                    }`}
                  >
                    {msg.content}
                  </div>
                </div>
              ))}
              {sending && (
                <div className="text-xs text-[#5E5E75] dark:text-[#A1A1B5]">
                  Analyzing {liveData.city} air quality context...
                </div>
              )}
              {error && <div className="text-xs text-red-500">{error}</div>}
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex items-center gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={sending}
              placeholder={`Ask about outdoor safety, jogging, or pollutants in ${liveData.city}...`}
              className="h-10 flex-1 rounded-lg border border-[#E2DFF0] bg-[#F7F7FC] px-3.5 text-sm text-[#181826] placeholder:text-[#5E5E75] focus:border-[#8B5CF6] focus:outline-none dark:border-[#303044] dark:bg-[#202033] dark:text-[#F5F3FF] dark:placeholder:text-[#A1A1B5]"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="flex h-10 items-center gap-1.5 rounded-lg bg-[#8B5CF6] px-4 text-xs font-semibold text-white shadow-[0_0_18px_rgba(139,92,246,0.25)] transition-colors hover:bg-[#7C3AED] disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              <span>Ask</span>
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}
