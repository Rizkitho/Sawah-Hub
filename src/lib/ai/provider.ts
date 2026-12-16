import Anthropic from '@anthropic-ai/sdk';
import { GoogleGenAI, type Content, type Part } from '@google/genai';
import type { AiClient } from './analyze';

// One place that decides which AI service the app talks to.
// The AI features are written against a small Anthropic-style interface
// (`messages.create` with text, tool_use and tool_result blocks). When only a
// Gemini key is set, `geminiClient` translates that interface to Gemini's
// generateContent API, so the features work unchanged on either service.
//
//   ANTHROPIC_API_KEY set  -> Anthropic (takes priority)
//   GEMINI_API_KEY set     -> Google Gemini
//   neither                -> AI features are off
//
// Gemini model names can be changed without code edits:
//   GEMINI_MODEL       main model (analysis, assistant, report briefing)
//   GEMINI_FAST_MODEL  lighter model (Arabic translation)

export type AiProvider = 'anthropic' | 'gemini';
export type ModelTier = 'main' | 'fast';

const GEMINI_DEFAULTS: Record<ModelTier, string> = { main: 'gemini-flash-latest', fast: 'gemini-flash-lite-latest' };
const ANTHROPIC_MODELS: Record<ModelTier, string> = { main: 'claude-sonnet-4-6', fast: 'claude-haiku-4-5' };

export function aiProvider(env: Record<string, string | undefined> = process.env): AiProvider | null {
  if (env.ANTHROPIC_API_KEY) return 'anthropic';
  if (env.GEMINI_API_KEY) return 'gemini';
  return null;
}

export function modelFor(tier: ModelTier, env: Record<string, string | undefined> = process.env): string {
  if (aiProvider(env) === 'gemini') return (tier === 'main' ? env.GEMINI_MODEL : env.GEMINI_FAST_MODEL) || `gemini-auto-${tier}`;
  return ANTHROPIC_MODELS[tier];
}

export const AI_KEY_MISSING = 'AI is off: set GEMINI_API_KEY (or ANTHROPIC_API_KEY) on the server.';
export const providerLabel = (p: AiProvider | null = aiProvider()) => (p === 'gemini' ? 'Gemini' : p === 'anthropic' ? 'Claude' : 'AI');

/** The client for whichever service is configured, or null when AI is off. */
export function aiClient(): AiClient | null {
  const p = aiProvider();
  if (p === 'anthropic') return new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  if (p === 'gemini') return geminiClient(new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY }));
  return null;
}

/** True when the error means the API key itself was rejected. */
export function isKeyError(e: any): boolean {
  const s = Number(e?.status ?? e?.code);
  return s === 401 || s === 403 || /API key not valid|API_KEY_INVALID|PERMISSION_DENIED/i.test(String(e?.message ?? ''));
}
export const keyErrorText = () => `The ${providerLabel()} API key was rejected.`;
/** True when the service is rate limiting us (Gemini's free tier has per-minute and per-day limits). */
export function isRateLimit(e: any): boolean {
  return Number(e?.status ?? e?.code) === 429 || /RESOURCE_EXHAUSTED|rate limit|quota/i.test(String(e?.message ?? ''));
}
export const RATE_LIMIT_TEXT = 'The AI service is busy or its free daily limit is used up. Try again in a minute, or tomorrow.';
export let RETRY_MS = 1500;
export const setRetryMs = (ms: number) => { RETRY_MS = ms; };
/** Longest wait for one Gemini reply in interactive (fast) mode. A model that hangs is abandoned and the next one tried. */
export const ATTEMPT_MS = { value: 14_000 };
/** In fast mode, how long to wait before also asking the next model (first answer wins). */
export const HEDGE_MS = { value: 4_000 };
/** Up to three different models to race: the best one, the best Flash-Lite, and the best of an older generation. */
export function hedgeOrder(ranked: string[]): string[] {
  const gen = (id: string) => id.match(/^gemini-(\d+)/)?.[1] ?? '';
  const out = [ranked[0]]; const lite = ranked.find((m) => /flash-lite/.test(m) && !out.includes(m)); if (lite) out.push(lite);
  const older = ranked.find((m) => gen(m) !== gen(ranked[0]) && !/flash-lite/.test(m) && !out.includes(m)) ?? ranked.find((m) => !out.includes(m)); if (older) out.push(older);
  return out.filter(Boolean).slice(0, 3);
}
/** Short-lived server errors worth retrying (Gemini's "model overloaded" is a 503). */
export function isTransient(e: any): boolean {
  const s = Number(e?.status ?? e?.code);
  return s === 500 || s === 502 || s === 503 || s === 504 || /UNAVAILABLE|overloaded|INTERNAL/i.test(String(e?.message ?? ''));
}
/** A short, safe description of what went wrong, shown after the friendly message so problems can be diagnosed. */
export function aiErrorDetail(e: any): string {
  const status = e?.status ?? e?.code; const msg = String(e?.message ?? '').replace(/\s+/g, ' ').replace(/key=[^&\s]+/gi, 'key=…').slice(0, 160);
  return ` (${providerLabel()}${status ? ` ${status}` : ''}${msg ? `: ${msg}` : ''})`;
}

// ---- Gemini adapter -------------------------------------------------------

export const isNotFound = (e: any) => Number(e?.status ?? e?.code) === 404 || /NOT_FOUND|is not found/i.test(String(e?.message ?? ''));

/** Picks the model for a tier from the names Google lists for this key: generateContent-capable text Flash models,
 *  stable before preview, newest version first. "fast" prefers Flash-Lite. */
export function pickModel(models: { name?: string; supportedActions?: string[] }[], tier: ModelTier): string | null {
  return rankModels(models, tier)[0] ?? null;
}
/** All usable models for a tier, best first: the first is used, the rest are fallbacks when it is overloaded. */
export function rankModels(models: { name?: string; supportedActions?: string[] }[], tier: ModelTier): string[] {
  const ok = models.map((m) => ({ id: String(m.name ?? '').replace(/^models\//, ''), acts: m.supportedActions }))
    .filter((m) => /^gemini-/.test(m.id) && /flash/.test(m.id) && (!m.acts || m.acts.includes('generateContent'))
      && !/(tts|image|live|audio|embed|vision|native|robotics|computer|exp-|thinking|nano|banana)/.test(m.id));
  const ver = (id: string) => { const v = id.match(/^gemini-(\d+(?:\.\d+)?)/); return v ? Number(v[1]) : 0; };
  const unstable = (id: string) => /(preview|exp|latest)/.test(id) ? 1 : 0;
  const lite = (id: string) => /flash-lite/.test(id);
  const pool = ok.filter((m) => (tier === 'fast' ? lite(m.id) : !lite(m.id)));
  const sort = (xs: typeof ok) => [...xs].sort((a, b) => unstable(a.id) - unstable(b.id) || ver(b.id) - ver(a.id) || a.id.length - b.id.length);
  const first = sort(pool.length ? pool : ok), rest = sort(ok.filter((m) => !first.includes(m)));
  return [...first, ...rest].map((m) => m.id);
}
const resolved = new Map<ModelTier, Promise<string[]>>();
export const resetModelCache = () => resolved.clear();
function resolveModels(models: GenModels, tier: ModelTier): Promise<string[]> {
  if (!resolved.has(tier)) {
    const p = (async () => {
      if (!models.list) return [GEMINI_DEFAULTS[tier]];
      const all: any[] = []; for await (const m of await models.list({ config: { pageSize: 200 } })) all.push(m);
      const ranked = rankModels(all, tier); if (!ranked.length) throw new Error('No Gemini text model is available for this API key.');
      return ranked;
    })();
    p.catch(() => resolved.delete(tier)); resolved.set(tier, p);
  }
  return resolved.get(tier)!;
}

type GenModels = { generateContent: (p: any) => Promise<any>; list?: (p?: any) => Promise<AsyncIterable<any>> };
const REFUSAL = new Set(['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII', 'RECITATION', 'IMAGE_SAFETY']);

function toText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return content.map((b: any) => (typeof b === 'string' ? b : b?.text ?? '')).join('');
  return String(content ?? '');
}

/** Anthropic-style messages -> Gemini contents. Raw Gemini parts kept on blocks (`_part`) are sent back unchanged, which preserves Gemini's thought signatures across tool calls. */
export function toGeminiContents(messages: any[]): Content[] {
  const calls = new Map<string, { name: string; gid?: string }>();
  return messages.map((m): Content => {
    const role = m.role === 'assistant' ? 'model' : 'user';
    if (typeof m.content === 'string') return { role, parts: [{ text: m.content }] };
    const parts: Part[] = (m.content as any[]).map((b): Part => {
      if (b.type === 'tool_use') calls.set(b.id, { name: b.name, gid: b._part ? b._part.functionCall?.id : b.id });
      if (b._part) return b._part;
      if (b.type === 'text') return { text: b.text };
      if (b.type === 'tool_use') return { functionCall: { id: b.id, name: b.name, args: b.input ?? {} } };
      if (b.type === 'tool_result') { const c = calls.get(b.tool_use_id); return { functionResponse: { ...(c?.gid ? { id: c.gid } : {}), name: c?.name ?? 'tool', response: { output: toText(b.content) } } }; }
      return { text: toText(b) };
    });
    return { role, parts };
  });
}

/** Gemini response -> Anthropic-style { content, stop_reason }. */
export function fromGeminiResponse(res: any): { content: any[]; stop_reason: string } {
  const cand = res?.candidates?.[0];
  if (!cand) return { content: [], stop_reason: res?.promptFeedback?.blockReason ? 'refusal' : 'end_turn' };
  const content: any[] = []; let calls = 0;
  (cand.content?.parts ?? []).forEach((p: Part, i: number) => {
    if (p.functionCall) { calls++; content.push({ type: 'tool_use', id: p.functionCall.id || `call_${i}_${p.functionCall.name}`, name: p.functionCall.name, input: p.functionCall.args ?? {}, _part: p }); }
    else if (typeof p.text === 'string' && !p.thought) content.push({ type: 'text', text: p.text, _part: p });
    else content.push({ type: 'other', _part: p }); // thoughts etc.: kept so they can be sent back
  });
  const fr = String(cand.finishReason ?? '');
  const stop_reason = calls ? 'tool_use' : REFUSAL.has(fr) ? 'refusal' : fr === 'MAX_TOKENS' ? 'max_tokens' : 'end_turn';
  return { content, stop_reason };
}

export function geminiClient(ai: { models: GenModels }, env: Record<string, string | undefined> = process.env): AiClient {
  return {
    messages: {
      async create(p: any) {
        // Callers pass the model they would use on Anthropic; map it to the matching Gemini tier.
        const tier: ModelTier = p.model === ANTHROPIC_MODELS.fast ? 'fast' : 'main';
        const override = (tier === 'main' ? env.GEMINI_MODEL : env.GEMINI_FAST_MODEL) || null;
        const config: any = {
          systemInstruction: p.system,
          // Gemini counts its internal reasoning against this limit, so give it more room than the visible answer needs.
          maxOutputTokens: Math.max(8192, (p.max_tokens ?? 1024) * 4),
        };
        if (p.tools?.length) config.tools = [{ functionDeclarations: p.tools.map((t: any) => ({ name: t.name, description: t.description, parametersJsonSchema: t.input_schema })) }];
        if (p.tool_choice?.type === 'none') config.toolConfig = { functionCallingConfig: { mode: 'NONE' } };
        const contents = toGeminiContents(p.messages);
        const run = async (model: string, tries = 3, stop?: AbortSignal) => {
          // Fast mode for interactive features: keep Gemini's hidden reasoning short so answers come back quickly.
          const cfg = p.fast_thinking ? { ...config, thinkingConfig: /^gemini-3/.test(model) ? { thinkingLevel: 'LOW' } : /^gemini-2\.5-pro/.test(model) ? { thinkingBudget: 512 } : { thinkingBudget: 0 } } : config;
          // Gemini often answers 500/503 ("model overloaded") for a moment; retry before giving up.
          for (let attempt = 0; ; attempt++) {
            try {
              if (!p.fast_thinking) return await ai.models.generateContent({ model, contents, config: cfg });
              const ctl = new AbortController(); let timer: ReturnType<typeof setTimeout> | undefined; stop?.addEventListener('abort', () => ctl.abort());
              const slow = new Promise<never>((_, rej) => { timer = setTimeout(() => { ctl.abort(); rej(Object.assign(new Error(`${model} did not answer within ${ATTEMPT_MS.value / 1000} s`), { status: 504, timedOut: true })); }, ATTEMPT_MS.value); });
              try { return await Promise.race([ai.models.generateContent({ model, contents, config: { ...cfg, abortSignal: ctl.signal } }), slow]); } finally { clearTimeout(timer); }
            }
            catch (e: any) { if (e?.timedOut || attempt >= tries - 1 || !isTransient(e)) throw e; await new Promise((r) => setTimeout(r, RETRY_MS * (attempt + 1))); }
          }
        };
        if (override) return fromGeminiResponse(await run(override));
        // No model configured: use the best one this key can call. If it is overloaded or retired, move on to the next
        // best (at most three models, one retry each), so a busy model does not make the feature fail.
        let models = await resolveModels(ai.models, tier); let lastErr: any; let relisted = false;
        if (p.fast_thinking && models.length > 1) {
          // Interactive: start the best model, then bring in the others one by one if it is slow. First answer wins.
          const order = hedgeOrder(models); const stop = new AbortController(); const timers: ReturnType<typeof setTimeout>[] = [];
          try {
            return await new Promise<any>((resolve, reject) => {
              let failed = 0; let first: any; let started = 0;
              const start = (k: number) => { started++; run(order[k], 1, stop.signal).then((r) => resolve(fromGeminiResponse(r)), (e) => {
                console.log('gemini fallback', order[k], String(e?.status ?? ''), String(e?.message ?? '').slice(0, 120)); first ??= e; failed++;
                if (k + 1 < order.length && started === k + 1) { clearTimeout(timers[k + 1]); start(k + 1); }   // failed fast: bring the next one in now
                else if (failed === order.length) reject(first); }); };
              start(0); for (let k = 1; k < order.length; k++) timers[k] = setTimeout(() => { if (started === k) start(k); }, HEDGE_MS.value * k);
            });
          } finally { timers.forEach(clearTimeout); stop.abort(); }
        }
        for (let i = 0; i < Math.min(models.length, 3); i++) {
          try { return fromGeminiResponse(await run(models[i], models.length > 1 ? 2 : 3)); }
          catch (e: any) {
            lastErr = e; console.log('gemini fallback', models[i], String(e?.status ?? ''), String(e?.message ?? '').slice(0, 120));
            if (isNotFound(e) && ai.models.list && !relisted) { relisted = true; resolved.delete(tier); models = await resolveModels(ai.models, tier); i = -1; continue; }
            if (!isTransient(e) && !isRateLimit(e)) throw e;
          }
        }
        throw lastErr;
      },
    },
  };
}
