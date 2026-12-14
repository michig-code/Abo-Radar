import type Anthropic from '@anthropic-ai/sdk';
import type { CategoryId, Cycle } from '../types';

/**
 * KI-Suche: findet zu einem Abo-Namen (z. B. „chess.com Diamond“) per Websuche
 * den aktuellen Preis, den Abrechnungszeitraum und die Kategorie.
 * Der Browser ruft den gewählten Anbieter direkt mit dem Schlüssel des Nutzers auf.
 */

export type ProviderId = 'anthropic' | 'openai' | 'gemini' | 'openrouter' | 'perplexity';

export const PROVIDERS: { id: ProviderId; label: string; model: string; keyHint: string; keyUrl: string }[] = [
  { id: 'anthropic', label: 'Anthropic (Claude)', model: 'claude-opus-5-5', keyHint: 'sk-ant-…', keyUrl: 'https://platform.claude.com/settings/keys' },
  { id: 'openai', label: 'OpenAI (ChatGPT)', model: 'gpt-5-mini', keyHint: 'sk-…', keyUrl: 'https://platform.openai.com/api-keys' },
  { id: 'gemini', label: 'Google Gemini', model: 'gemini-2.5-flash', keyHint: 'AIza…', keyUrl: 'https://aistudio.google.com/apikey' },
  { id: 'openrouter', label: 'OpenRouter', model: 'openai/gpt-5-mini', keyHint: 'sk-or-…', keyUrl: 'https://openrouter.ai/keys' },
  { id: 'perplexity', label: 'Perplexity', model: 'sonar', keyHint: 'pplx-…', keyUrl: 'https://www.perplexity.ai/settings/api' },
];

export interface AiSettings {
  provider: ProviderId;
  keys: Partial<Record<ProviderId, string>>;
  models: Partial<Record<ProviderId, string>>;
}

export interface AiResult {
  name: string;
  amount: number;
  cycle: Cycle;
  category: CategoryId;
  note: string;
  sources: string[];
  confidence: 'hoch' | 'mittel' | 'niedrig';
}

const CYCLES: Cycle[] = ['week', 'month', 'quarter', 'half', 'year'];
const CATS: CategoryId[] = ['streaming', 'musik', 'software', 'gaming', 'sport', 'telekom', 'lesen', 'versicherung', 'sonstiges'];

const prompt = (q: string) => `Recherchiere im Web den aktuellen Preis des Abos „${q}“ für Kundinnen und Kunden in Deutschland.

Wenn es mehrere Laufzeiten gibt, nimm die günstigste regelmäßige Abrechnung, die eine Privatperson typischerweise wählt, und nenne die anderen Optionen in "note". Rechne Preise in US-Dollar grob in Euro um, wenn es keinen Euro-Preis gibt, und erwähne das in "note".

Antworte am Ende mit genau einem JSON-Objekt in einem \`\`\`json-Codeblock, ohne weiteren Text danach:
{
  "name": "offizieller Name inkl. Tarif",
  "amount": Preis pro Abrechnung in Euro als Zahl,
  "cycle": "week" | "month" | "quarter" | "half" | "year",
  "category": ${CATS.map((c) => `"${c}"`).join(' | ')},
  "note": "kurzer deutscher Hinweis, z. B. Jahrespreis 99,99 € statt monatlich",
  "sources": ["https://…"],
  "confidence": "hoch" | "mittel" | "niedrig"
}`;

function parseResult(text: string, extraSources: string[]): AiResult {
  const block = text.match(/```json\s*([\s\S]*?)```/i)?.[1] ?? text.match(/\{[\s\S]*\}/)?.[0];
  if (!block) throw new Error('Die KI hat kein verwertbares Ergebnis geliefert.');
  let j: Record<string, unknown>;
  try {
    j = JSON.parse(block);
  } catch {
    throw new Error('Die Antwort der KI war kein gültiges JSON.');
  }
  const amount = typeof j.amount === 'number' ? j.amount : Number(String(j.amount).replace(',', '.'));
  if (!isFinite(amount) || amount <= 0) throw new Error('Kein Preis gefunden. Versuche einen genaueren Namen.');
  const sources = [...(Array.isArray(j.sources) ? j.sources : []), ...extraSources]
    .map(String)
    .filter((u) => /^https:\/\//.test(u));
  return {
    name: String(j.name || '').slice(0, 80),
    amount: Math.round(amount * 100) / 100,
    cycle: CYCLES.includes(j.cycle as Cycle) ? (j.cycle as Cycle) : 'month',
    category: CATS.includes(j.category as CategoryId) ? (j.category as CategoryId) : 'sonstiges',
    note: String(j.note || '').slice(0, 300),
    sources: [...new Set(sources)].slice(0, 4),
    confidence: (['hoch', 'mittel', 'niedrig'] as const).find((c) => c === j.confidence) ?? 'mittel',
  };
}

async function postJson(url: string, body: unknown, headers: Record<string, string>) {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = data?.error?.message || data?.error || r.statusText;
    if (r.status === 401 || r.status === 403) throw new Error(`Schlüssel abgelehnt (${r.status}). Bitte in den Einstellungen prüfen.`);
    if (r.status === 429) {
      const detail = typeof msg === 'string' ? msg : JSON.stringify(msg);
      const noCredit = /quota|credit|billing|balance|insufficient|exceeded your current/i.test(detail);
      throw new Error(
        noCredit
          ? `Kein Guthaben bzw. Kontingent beim Anbieter aufgeladen (429). Bitte im Konto des Anbieters Guthaben hinzufügen. Meldung: ${detail}`
          : `Zu viele Anfragen in kurzer Zeit (429). Kurz warten und erneut versuchen. Meldung: ${detail}`,
      );
    }
    throw new Error(`Fehler ${r.status}: ${typeof msg === 'string' ? msg : JSON.stringify(msg)}`);
  }
  return data;
}

// ---------- Anbieter ----------

async function viaAnthropic(q: string, key: string, model: string): Promise<AiResult> {
  // SDK erst bei Bedarf laden, damit die App schnell startet
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  const client = new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true });
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content: prompt(q) }];
  try {
    for (let i = 0; i < 4; i++) {
      const res = await client.beta.messages.create({
        model,
        max_tokens: 16000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: 'low' },
        tools: [{ type: 'web_search_20260318', name: 'web_search', max_uses: 5, user_location: { type: 'approximate', country: 'DE' } }],
        messages,
      });
      if (res.stop_reason === 'pause_turn') {
        // Websuche läuft noch: Antwort anhängen und fortsetzen
        messages.push({ role: 'assistant', content: res.content });
        continue;
      }
      if (res.stop_reason === 'refusal') throw new Error('Die KI hat die Anfrage abgelehnt.');
      const text = res.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('\n');
      const urls = res.content.flatMap((b) =>
        b.type === 'web_search_tool_result' && Array.isArray(b.content) ? b.content.map((r) => r.url) : [],
      );
      return parseResult(text, urls.slice(0, 2));
    }
    throw new Error('Die Suche hat zu lange gedauert.');
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new Error('Anthropic-Schlüssel abgelehnt. Bitte in den Einstellungen prüfen.');
    if (e instanceof Anthropic.RateLimitError) throw new Error('Anthropic: zu viele Anfragen oder Guthaben aufgebraucht.');
    if (e instanceof Anthropic.BadRequestError) throw new Error('Anthropic: ' + e.message);
    if (e instanceof Anthropic.APIError) throw new Error(`Anthropic-Fehler ${e.status ?? ''}: ${e.message}`);
    throw e;
  }
}

async function viaOpenAI(q: string, key: string, model: string): Promise<AiResult> {
  const data = await postJson(
    'https://api.openai.com/v1/responses',
    { model, input: prompt(q), tools: [{ type: 'web_search', user_location: { type: 'approximate', country: 'DE' } }] },
    { authorization: `Bearer ${key}` },
  );
  const parts: string[] = [];
  const urls: string[] = [];
  for (const item of data.output ?? []) {
    if (item.type !== 'message') continue;
    for (const c of item.content ?? []) {
      if (c.type === 'output_text') {
        parts.push(c.text);
        for (const a of c.annotations ?? []) if (a.url) urls.push(a.url);
      }
    }
  }
  return parseResult(data.output_text ?? parts.join('\n'), urls.slice(0, 2));
}

async function viaGemini(q: string, key: string, model: string): Promise<AiResult> {
  const data = await postJson(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    { contents: [{ role: 'user', parts: [{ text: prompt(q) }] }], tools: [{ google_search: {} }] },
    { 'x-goog-api-key': key },
  );
  const cand = data.candidates?.[0];
  const text = (cand?.content?.parts ?? []).map((p: { text?: string }) => p.text || '').join('\n');
  const urls = (cand?.groundingMetadata?.groundingChunks ?? []).map((c: { web?: { uri?: string } }) => c.web?.uri).filter(Boolean);
  return parseResult(text, urls.slice(0, 2));
}

async function viaChatCompletions(url: string, q: string, key: string, model: string, extra: Record<string, unknown>) {
  const data = await postJson(
    url,
    { model, messages: [{ role: 'user', content: prompt(q) }], ...extra },
    { authorization: `Bearer ${key}` },
  );
  const msg = data.choices?.[0]?.message;
  const urls: string[] = [
    ...(data.citations ?? []),
    ...((msg?.annotations ?? []).map((a: { url_citation?: { url?: string } }) => a.url_citation?.url).filter(Boolean)),
  ];
  return parseResult(msg?.content ?? '', urls.slice(0, 2));
}

export async function researchSub(q: string, s: AiSettings): Promise<AiResult> {
  const p = PROVIDERS.find((x) => x.id === s.provider)!;
  const key = s.keys[s.provider]?.trim();
  if (!key) throw new Error(`Für ${p.label} ist noch kein API-Schlüssel hinterlegt.`);
  const model = s.models[s.provider]?.trim() || p.model;
  try {
    switch (s.provider) {
      case 'anthropic':
        return await viaAnthropic(q, key, model);
      case 'openai':
        return await viaOpenAI(q, key, model);
      case 'gemini':
        return await viaGemini(q, key, model);
      case 'openrouter':
        return await viaChatCompletions('https://openrouter.ai/api/v1/chat/completions', q, key, model, {
          plugins: [{ id: 'web', max_results: 5 }],
        });
      case 'perplexity':
        return await viaChatCompletions('https://api.perplexity.ai/chat/completions', q, key, model, {});
    }
  } catch (e) {
    if (e instanceof TypeError && /fetch/i.test(e.message)) {
      throw new Error(
        s.provider === 'perplexity'
          ? 'Perplexity erlaubt keine direkten Aufrufe aus dem Browser. Nutze OpenRouter mit einem Perplexity-Modell (z. B. perplexity/sonar).'
          : 'Keine Verbindung zum Anbieter. Bist du online?',
      );
    }
    throw e;
  }
}
