import { useState, type FormEvent } from 'react';
import { Bot, Send, Sparkles, ShieldCheck, RefreshCw } from 'lucide-react';
import { apiRequest } from '../../services/api';

type ChatMessage = { role: 'user' | 'assistant'; content: string };
type AssistantResponse = {
  answer: string;
  usage: { usedToday: number; dailyLimit: number; remainingToday: number };
  contextScope: string;
};

const SUGGESTIONS = [
  'আমার গত ৭ দিনের sales summary দাও।',
  'কোন inventory item restock করা দরকার?',
  'Bugichugi POS-এ purchase order কীভাবে manage করব?',
  'How can I improve my daily business operations?',
];

export function AIAssistantPage() {
  const [messages, setMessages] = useState<ChatMessage[]>([
    { role: 'assistant', content: 'হ্যালো! আমি Bugichugi POS AI Assistant। আপনার business-এর aggregate sales ও inventory insights বুঝতে এবং POS ব্যবহার নিয়ে সাহায্য করতে পারি। কী জানতে চান?' },
  ]);
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [usage, setUsage] = useState<AssistantResponse['usage'] | null>(null);

  const sendQuestion = async (event?: FormEvent, suggested?: string) => {
    event?.preventDefault();
    const message = (suggested ?? question).trim();
    if (!message || loading) return;
    setQuestion('');
    setError('');
    setMessages((current) => [...current, { role: 'user', content: message }]);
    setLoading(true);
    try {
      const result = await apiRequest<AssistantResponse>('/ai/assistant', {
        method: 'POST',
        body: JSON.stringify({ message }),
      });
      setMessages((current) => [...current, { role: 'assistant', content: result.answer }]);
      setUsage(result.usage);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'AI Assistant is temporarily unavailable.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 p-4 sm:p-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-violet-200 bg-violet-50 px-3 py-1 text-xs font-semibold text-violet-700 dark:border-violet-900 dark:bg-violet-950/40 dark:text-violet-300">
            <Sparkles className="h-3.5 w-3.5" /> AI-powered business insights
          </div>
          <h1 className="text-2xl font-bold tracking-tight">AI Assistant</h1>
          <p className="mt-1 max-w-2xl text-sm text-neutral-500 dark:text-neutral-400">
            Ask about sales, inventory and how to use Bugichugi POS. Replies use your current workspace's aggregate metrics.
          </p>
        </div>
        <div className="rounded-xl border border-neutral-200 bg-white px-4 py-3 text-xs text-neutral-600 shadow-sm dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300">
          <div className="font-semibold text-neutral-900 dark:text-white">Free daily usage</div>
          <div className="mt-1">{usage ? usage.remainingToday : 10} of 10 questions remaining today</div>
          {usage && <div className="mt-2 h-1.5 w-36 overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800"><div className="h-full rounded-full bg-violet-600" style={{ width: ((usage.usedToday / usage.dailyLimit) * 100) + '%' }} /></div>}
        </div>
      </header>

      <section className="flex min-h-[420px] flex-col rounded-2xl border border-neutral-200 bg-white shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
        <div className="flex items-center gap-3 border-b border-neutral-100 px-5 py-4 dark:border-neutral-800">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300"><Bot className="h-5 w-5" /></div>
          <div><div className="text-sm font-semibold">Bugichugi AI Assistant</div><div className="text-xs text-emerald-600 dark:text-emerald-400">Read-only · Workspace protected</div></div>
        </div>
        <div className="flex-1 space-y-4 p-4 sm:p-5">
          {messages.map((item, index) => (
            <div key={index} className={item.role === 'user' ? 'flex justify-end' : 'flex justify-start'}>
              <div className={item.role === 'user' ? 'max-w-[88%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-violet-600 px-4 py-3 text-sm text-white' : 'max-w-[92%] whitespace-pre-wrap rounded-2xl rounded-bl-md bg-neutral-100 px-4 py-3 text-sm leading-6 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-100'}>
                {item.content}
              </div>
            </div>
          ))}
          {loading && <div className="flex items-center gap-2 text-xs text-neutral-500"><RefreshCw className="h-3.5 w-3.5 animate-spin" /> Thinking…</div>}
          {error && <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">{error}</div>}
        </div>
        <div className="border-t border-neutral-100 p-4 dark:border-neutral-800">
          {messages.length <= 1 && <div className="mb-3 flex flex-wrap gap-2">{SUGGESTIONS.map((item) => <button key={item} type="button" disabled={loading} onClick={() => void sendQuestion(undefined, item)} className="rounded-full border border-neutral-200 px-3 py-2 text-left text-xs text-neutral-600 transition hover:border-violet-300 hover:text-violet-700 disabled:opacity-50 dark:border-neutral-700 dark:text-neutral-300">{item}</button>)}</div>}
          <form onSubmit={(event) => void sendQuestion(event)} className="flex items-end gap-2">
            <label className="sr-only" htmlFor="ai-assistant-question">Ask a question</label>
            <textarea id="ai-assistant-question" rows={2} maxLength={1000} value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Ask about sales, stock or POS usage…" className="min-h-12 flex-1 resize-y rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-3 text-sm outline-none transition focus:border-violet-400 focus:ring-2 focus:ring-violet-100 dark:border-neutral-700 dark:bg-neutral-950 dark:focus:ring-violet-950" />
            <button type="submit" disabled={loading || !question.trim()} aria-label="Send question" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-violet-600 text-white transition hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-40"><Send className="h-4 w-4" /></button>
          </form>
          <p className="mt-3 flex items-start gap-2 text-[11px] leading-5 text-neutral-500"><ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" /> AI responses are guidance, not accounting advice. The assistant cannot edit sales, payments, inventory or other POS records. Verify important decisions in your reports.</p>
        </div>
      </section>
    </div>
  );
}
