import { ArrowUpRight, RotateCcw, Send, Sparkles, X } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { ChatMessage, CurrentAqiResponse } from '../types/aqi';
import { formatTimestamp, getAqiHexColor } from '../utils/aqiTheme';

interface AssistantPageProps {
  liveData: CurrentAqiResponse | null;
  selectedCity: string;
}

const SUGGESTED_QUESTIONS = [
  'Is it safe to go outside today?',
  'Can I go jogging right now?',
  'Should I cycle or walk outdoors today?',
  'What are the health risks of the dominant pollutant?',
  'What precautions should I take?',
  'Which nearby area has cleaner air?',
];

function renderFormattedText(text: string) {
  const lines = text.split('\n');
  return (
    <div className="space-y-1.5 text-sm leading-relaxed">
      {lines.map((line, lineIdx) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={lineIdx} className="h-1" />;

        const parts = trimmed.split(/(\*\*[^*]+\*\*)/g);
        return (
          <p key={lineIdx}>
            {parts.map((part, pIdx) => {
              if (part.startsWith('**') && part.endsWith('**')) {
                return (
                  <strong key={pIdx} className="font-semibold">
                    {part.slice(2, -2)}
                  </strong>
                );
              }
              return <span key={pIdx}>{part}</span>;
            })}
          </p>
        );
      })}
    </div>
  );
}

export function AssistantPage({ liveData, selectedCity }: AssistantPageProps) {
  const activeCity = liveData?.city ?? selectedCity;

  const createWelcomeMessage = (cityName: string): ChatMessage => ({
    id: 'welcome',
    role: 'assistant',
    content: `Hello. I am the AIRSCAPE Air Quality Assistant, grounded in available atmospheric readings for ${cityName}. Ask about outdoor safety, jogging windows, pollutant sources, or nearby station/grid conditions.`,
    timestamp: new Date().toISOString(),
  });

  const [messages, setMessages] = useState<ChatMessage[]>(() => [createWelcomeMessage(activeCity)]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setError(null);
    setMessages([createWelcomeMessage(selectedCity)]);
  }, [selectedCity]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  async function sendQuestion(questionText: string) {
    const trimmed = questionText.trim();
    if (!trimmed || sending) return;

    setError(null);
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
      timestamp: new Date().toISOString(),
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setSending(true);

    try {
      const res = await fetch('/api/assistant/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          history: nextHistory.slice(-8).map((m) => ({ role: m.role, content: m.content })),
          city: liveData?.city ?? selectedCity,
          lat: liveData?.latitude,
          lon: liveData?.longitude,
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
    sendQuestion(input);
  }

  function handleClearChat() {
    setError(null);
    setMessages([createWelcomeMessage(activeCity)]);
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className="mx-auto max-w-4xl space-y-6"
    >
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider uppercase text-[#7C3AED] dark:text-[#A78BFA]">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>AIRSCAPE Atmospheric Intelligence</span>
          </div>
          <h1 className="mt-1 font-display text-2xl font-bold text-[#181826] dark:text-[#F5F3FF] sm:text-3xl">
            Personal Air Quality Assistant
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {liveData && (
            <div className="flex items-center gap-2.5 rounded-xl border border-[#E2DFF0] bg-white px-3.5 py-2 text-xs dark:border-[#303044] dark:bg-[#191927]">
              <span className="font-semibold text-[#181826] dark:text-[#F5F3FF]">{liveData.city}</span>
              <span aria-hidden="true" className="text-[#5E5E75] dark:text-[#A1A1B5]">·</span>
              <span
                className="font-mono text-sm font-bold tabular-nums"
                style={{ color: getAqiHexColor(liveData.aqi) }}
              >
                AQI {liveData.aqi !== null ? Math.round(liveData.aqi) : '—'}
              </span>
              <span className="text-[#5E5E75] dark:text-[#A1A1B5]">({liveData.category})</span>
            </div>
          )}

          {messages.length > 1 && (
            <button
              type="button"
              onClick={handleClearChat}
              disabled={sending}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E2DFF0] bg-white px-3 text-xs font-semibold text-[#5E5E75] transition-colors hover:border-[#8B5CF6]/50 hover:text-[#181826] disabled:opacity-50 dark:border-[#303044] dark:bg-[#191927] dark:text-[#A1A1B5] dark:hover:text-[#F5F3FF]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Clear Chat</span>
            </button>
          )}
        </div>
      </div>

      {/* Prompt Suggestions */}
      <div className="flex flex-wrap gap-2">
        {SUGGESTED_QUESTIONS.map((q) => (
          <button
            key={q}
            type="button"
            disabled={sending}
            onClick={() => sendQuestion(q)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2DFF0] bg-white px-3 py-1.5 text-xs font-medium text-[#181826] transition-colors hover:border-[#8B5CF6]/60 hover:bg-[#8B5CF6]/10 disabled:opacity-50 dark:border-[#303044] dark:bg-[#191927] dark:text-[#F5F3FF] dark:hover:border-[#8B5CF6]"
          >
            <span>{q}</span>
            <ArrowUpRight className="h-3 w-3 text-[#8B5CF6] dark:text-[#A78BFA]" />
          </button>
        ))}
      </div>

      {/* Conversational Surface */}
      <div className="flex h-[520px] flex-col rounded-2xl border border-[#E2DFF0] bg-white shadow-sm dark:border-[#303044] dark:bg-[#191927] sm:h-[560px]">
        <div className="flex-1 space-y-5 overflow-y-auto p-5 sm:p-6">
          {messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3 sm:max-w-[78%] ${
                    isUser
                      ? 'bg-[#8B5CF6] text-white shadow-[0_0_20px_rgba(139,92,246,0.28)]'
                      : 'border border-[#E2DFF0] bg-[#F7F7FC] text-[#181826] dark:border-[#303044] dark:bg-[#202033] dark:text-[#F5F3FF]'
                  }`}
                >
                  {renderFormattedText(msg.content)}
                </div>
                <div className="mt-1.5 px-1 font-mono text-[10px] text-[#5E5E75] tabular-nums dark:text-[#A1A1B5]">
                  {isUser ? 'You' : 'AIRSCAPE'} · {formatTimestamp(msg.timestamp)}
                </div>
              </div>
            );
          })}

          {sending && (
            <div className="flex items-start">
              <div className="rounded-2xl border border-[#E2DFF0] bg-[#F7F7FC] px-4 py-3 text-xs text-[#5E5E75] dark:border-[#303044] dark:bg-[#202033] dark:text-[#A1A1B5]">
                Analyzing live telemetry for {liveData?.city ?? selectedCity}...
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-600 dark:text-red-300">
              {error}
            </div>
          )}

          <div ref={endRef} />
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex items-center gap-2 border-t border-[#E2DFF0] bg-[#F7F7FC]/70 p-3.5 dark:border-[#303044] dark:bg-[#131320]/70 rounded-b-2xl"
        >
          <div className="relative flex-1">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={`Ask about air quality, exercise, or pollutants in ${liveData?.city ?? selectedCity}...`}
              disabled={sending}
              className="h-10 w-full rounded-xl border border-[#E2DFF0] bg-white pl-3.5 pr-9 text-sm text-[#181826] placeholder:text-[#5E5E75] focus:border-[#8B5CF6] focus:outline-none dark:border-[#303044] dark:bg-[#202033] dark:text-[#F5F3FF] dark:placeholder:text-[#A1A1B5]"
            />
            {input && (
              <button
                type="button"
                onClick={() => setInput('')}
                aria-label="Clear input"
                className="absolute top-2.5 right-2.5 rounded-md p-0.5 text-[#5E5E75] hover:text-[#181826] dark:text-[#A1A1B5] dark:hover:text-[#F5F3FF]"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="flex h-10 items-center gap-1.5 rounded-xl bg-[#8B5CF6] px-4 text-xs font-semibold text-white shadow-[0_0_16px_rgba(139,92,246,0.3)] transition-colors hover:bg-[#7C3AED] disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            <span>Ask</span>
          </button>
        </form>
      </div>
    </motion.div>
  );
}
