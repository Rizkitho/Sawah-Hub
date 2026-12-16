import assert from 'node:assert/strict';
import { ATTEMPT_MS, HEDGE_MS, hedgeOrder, aiErrorDetail, aiProvider, pickModel, resetModelCache, fromGeminiResponse, isTransient, setRetryMs, geminiClient, isKeyError, isRateLimit, modelFor, toGeminiContents } from '../src/lib/ai/provider';
import { runAssistant, TOOLS } from '../src/lib/ai/assistant';
import { translateEgyptian } from '../src/lib/ai/translate';
import { analyzeSnapshot } from '../src/lib/ai/analyze';

let n = 0; const t = (name: string, f: () => unknown) => Promise.resolve().then(f).then(() => { n++; console.log('PASS', name); }).catch((e) => { console.log('FAIL', name, '\n  ', e.message); process.exitCode = 1; });

// A fake Gemini that records each generateContent request and replies from a script.
const fakeGemini = (replies: any[]) => { const seen: any[] = []; return { seen, ai: { models: { generateContent: async (p: any) => { seen.push(structuredClone(p)); return replies[seen.length - 1]; } } } }; };
const reply = (parts: any[], finishReason = 'STOP') => ({ candidates: [{ content: { role: 'model', parts }, finishReason }] });
const sb = { from() { const q: any = { select: () => q, eq: () => q, gte: () => q, lte: () => q, order: () => q, limit: () => q, maybeSingle: async () => ({ data: null }), then: (r: any) => r({ data: [] }) }; return q; }, rpc: async () => ({ data: [] }) };

(async () => {
  await t('provider: Anthropic wins when both keys are set; Gemini otherwise; off with none', () => {
    assert.equal(aiProvider({ ANTHROPIC_API_KEY: 'a', GEMINI_API_KEY: 'g' }), 'anthropic');
    assert.equal(aiProvider({ GEMINI_API_KEY: 'g' }), 'gemini');
    assert.equal(aiProvider({}), null);
  });
  await t('provider: model names per service, Gemini overridable by env', () => {
    assert.equal(modelFor('main', { ANTHROPIC_API_KEY: 'a' }), 'claude-sonnet-4-6');
    assert.equal(modelFor('fast', { ANTHROPIC_API_KEY: 'a' }), 'claude-haiku-4-5');
    assert.equal(modelFor('main', { GEMINI_API_KEY: 'g' }), 'gemini-auto-main');
    assert.equal(modelFor('fast', { GEMINI_API_KEY: 'g' }), 'gemini-auto-fast');
    assert.equal(modelFor('main', { GEMINI_API_KEY: 'g', GEMINI_MODEL: 'gemini-x' }), 'gemini-x');
  });
  await t('gemini: system prompt, tools and roles are translated; translator uses the fast model', async () => {
    const g = fakeGemini([reply([{ text: '# فرنسا' }])]);
    const out = await translateEgyptian(geminiClient(g.ai, { GEMINI_API_KEY: 'g' }), 'France');
    assert.equal(out, '# فرنسا'); const req = g.seen[0];
    assert.equal(req.model, 'gemini-flash-lite-latest'); assert.match(req.config.systemInstruction, /Modern Standard Arabic/);
    assert.deepEqual(req.contents, [{ role: 'user', parts: [{ text: '<content>\nFrance\n</content>' }] }]);
    assert.ok(req.config.maxOutputTokens >= 8192); assert.equal(req.config.tools, undefined);
  });
  await t('gemini: analysis uses the main model and parses the JSON answer', async () => {
    const g = fakeGemini([reply([{ text: '{"summary":"ok","top_performers":[],"needs_attention":[],"team_trends":[],"immediate_actions":[]}' }])]);
    const r = await analyzeSnapshot(geminiClient(g.ai, { GEMINI_API_KEY: 'g' }), { a: 1 });
    assert.equal(r.summary, 'ok'); assert.equal(g.seen[0].model, 'gemini-flash-latest');
  });
  await t('gemini: full assistant tool loop, with thought signatures sent back unchanged', async () => {
    const call = { functionCall: { id: 'fc1', name: 'get_current_roster', args: {} }, thoughtSignature: 'SIG123' };
    const g = fakeGemini([reply([{ text: 'thinking', thought: true }, call]), reply([{ text: 'Nobody is on shift.' }])]);
    const r = await runAssistant(geminiClient(g.ai, { GEMINI_API_KEY: 'g' }), sb, [{ role: 'user', content: 'Who is on shift?' }], '2026-12-15');
    assert.equal(r.answer, 'Nobody is on shift.'); assert.deepEqual(r.tools, ['get_current_roster']);
    const first = g.seen[0].config.tools[0].functionDeclarations; assert.equal(first.length, TOOLS.length);
    assert.deepEqual(first.find((d: any) => d.name === 'get_roster_at').parametersJsonSchema.required, ['local_datetime']);
    const second = g.seen[1].contents; assert.equal(second.length, 3);
    assert.deepEqual(second[1], { role: 'model', parts: [{ text: 'thinking', thought: true }, call] });
    const fr = second[2].parts[0].functionResponse; assert.equal(second[2].role, 'user');
    assert.equal(fr.id, 'fc1'); assert.equal(fr.name, 'get_current_roster'); assert.equal(typeof fr.response.output, 'string');
  });
  await t('gemini: thoughts are hidden from answers; safety blocks become refusals; MAX_TOKENS kept', async () => {
    assert.deepEqual(fromGeminiResponse(reply([{ text: 'x', thought: true }, { text: 'y' }])).content.filter((b) => b.type === 'text').map((b) => b.text), ['y']);
    assert.equal(fromGeminiResponse(reply([], 'SAFETY')).stop_reason, 'refusal');
    assert.equal(fromGeminiResponse({ promptFeedback: { blockReason: 'SAFETY' } }).stop_reason, 'refusal');
    assert.equal(fromGeminiResponse(reply([{ text: 'part' }], 'MAX_TOKENS')).stop_reason, 'max_tokens');
    const g = fakeGemini([reply([], 'SAFETY')]);
    await assert.rejects(translateEgyptian(geminiClient(g.ai, {}), 'x'), (e: any) => e.code === 'refusal');
  });
  await t('gemini: plain string history and missing call ids still round-trip', () => {
    const res = fromGeminiResponse(reply([{ functionCall: { name: 'get_inquiries', args: { status: 'open' } } }]));
    assert.equal(res.stop_reason, 'tool_use'); const id = res.content[0].id; assert.ok(id);
    const c = toGeminiContents([{ role: 'user', content: 'hi' }, { role: 'assistant', content: res.content }, { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: '[]' }] }]);
    assert.equal(c[2].parts![0].functionResponse!.name, 'get_inquiries'); assert.equal(c[2].parts![0].functionResponse!.id, undefined);
  });
  await t('errors: key and rate-limit errors are recognised for both services', () => {
    assert.ok(isKeyError({ status: 401 })); assert.ok(isKeyError({ message: 'API key not valid. Please pass a valid API key.' }));
    assert.ok(isRateLimit({ status: 429 })); assert.ok(isRateLimit({ message: 'RESOURCE_EXHAUSTED: quota exceeded' }));
    assert.ok(!isKeyError({ status: 500 })); assert.ok(!isRateLimit({ status: 500 }));
  });
  await t('gemini: overloaded (503) is retried; other errors are not; detail is short and hides keys', async () => {
    setRetryMs(0); let calls = 0;
    const flaky = { models: { generateContent: async () => { calls++; if (calls < 3) throw Object.assign(new Error('The model is overloaded.'), { status: 503 }); return reply([{ text: 'ok' }]); } } };
    assert.equal(await translateEgyptian(geminiClient(flaky, {}), 'x'), 'ok'); assert.equal(calls, 3);
    let bad = 0; const fatal = { models: { generateContent: async () => { bad++; throw Object.assign(new Error('models/x is not found'), { status: 404 }); } } };
    await assert.rejects(translateEgyptian(geminiClient(fatal, {}), 'x')); assert.equal(bad, 1);
    assert.ok(isTransient({ status: 503 })); assert.ok(!isTransient({ status: 404 }));
    assert.doesNotMatch(aiErrorDetail({ status: 400, message: 'bad url ?key=SECRET123 here' }), /SECRET123/);
  });
  await t('model picking: newest stable text Flash; Flash-Lite for the fast tier', () => {
    const m = ['models/gemini-2.5-flash', 'models/gemini-3.8-flash', 'models/gemini-3.8-flash-lite', 'models/gemini-4-flash-preview', 'models/gemini-3.8-flash-tts', 'models/gemini-3.8-flash-image', 'models/text-embedding-004', 'models/gemini-3.5-pro']
      .map((name) => ({ name, supportedActions: ['generateContent'] }));
    assert.equal(pickModel(m, 'main'), 'gemini-3.8-flash'); assert.equal(pickModel(m, 'fast'), 'gemini-3.8-flash-lite');
    assert.equal(pickModel([{ name: 'models/gemini-3.8-flash', supportedActions: ['generateContent'] }], 'fast'), 'gemini-3.8-flash');
    assert.equal(pickModel([{ name: 'models/gemini-3.8-flash', supportedActions: ['embedContent'] }], 'main'), null);
  });
  await t('gemini: uses the listed model, and re-picks once when a model is retired', async () => {
    resetModelCache(); let listed = 0; const used: string[] = []; let gone = 'gemini-3.8-flash-lite';
    const ai = { models: {
      list: async () => { listed++; const names = listed === 1 ? ['gemini-3.8-flash-lite', 'gemini-3.5-flash-lite'] : ['gemini-3.5-flash-lite'];
        return (async function* () { for (const n of names) yield { name: `models/${n}`, supportedActions: ['generateContent'] }; })(); },
      generateContent: async (p: any) => { used.push(p.model); if (p.model === gone) throw Object.assign(new Error(`models/${gone} is not found`), { status: 404 }); return reply([{ text: 'ok' }]); } } };
    assert.equal(await translateEgyptian(geminiClient(ai, { GEMINI_API_KEY: 'g' }), 'x'), 'ok');
    assert.deepEqual(used, ['gemini-3.8-flash-lite', 'gemini-3.5-flash-lite']); assert.equal(listed, 2);
    gone = ''; await translateEgyptian(geminiClient(ai, { GEMINI_API_KEY: 'g' }), 'y'); assert.equal(listed, 2); // cached
    resetModelCache();
  });
  await t('gemini: an overloaded model falls back to the next best one; fast thinking is short', async () => {
    resetModelCache(); setRetryMs(0); const used: string[] = []; const cfgs: any[] = [];
    const ai = { models: {
      list: async () => (async function* () { for (const n of ['gemini-3.8-flash', 'gemini-2.5-flash', 'gemini-3.8-flash-lite']) yield { name: `models/${n}`, supportedActions: ['generateContent'] }; })(),
      generateContent: async (p: any) => { used.push(p.model); cfgs.push(p.config); if (p.model === 'gemini-3.8-flash') throw Object.assign(new Error('This model is currently experiencing high demand.'), { status: 503 }); return reply([{ text: 'ok' }]); } } };
    const res = await geminiClient(ai, { GEMINI_API_KEY: 'g' }).messages.create({ model: 'claude-sonnet-4-6', fast_thinking: true, messages: [{ role: 'user', content: 'x' }] });
    assert.equal(res.content[0].text, 'ok'); assert.deepEqual(used, ['gemini-3.8-flash', 'gemini-3.8-flash-lite']);   // overloaded: hand over at once
    assert.deepEqual(cfgs[0].thinkingConfig, { thinkingLevel: 'LOW' }); assert.deepEqual(cfgs[1].thinkingConfig, { thinkingLevel: 'LOW' });
    const slow = await geminiClient(ai, { GEMINI_API_KEY: 'g' }).messages.create({ model: 'claude-sonnet-4-6', messages: [{ role: 'user', content: 'x' }] });   // not interactive: one by one
    assert.equal(slow.content[0].text, 'ok'); assert.deepEqual(used.slice(2), ['gemini-3.8-flash', 'gemini-3.8-flash', 'gemini-2.5-flash']); assert.equal(cfgs[4].thinkingConfig, undefined);
    resetModelCache();
  });
  await t('gemini: a model that hangs is abandoned after the time limit and the next one answers', async () => {
    resetModelCache(); setRetryMs(0); ATTEMPT_MS.value = 30; const used: string[] = []; let aborted = false;
    const ai = { models: {
      list: async () => (async function* () { for (const n of ['gemini-3.8-flash', 'gemini-2.5-flash']) yield { name: `models/${n}`, supportedActions: ['generateContent'] }; })(),
      generateContent: (p: any) => { used.push(p.model); if (p.model === 'gemini-3.8-flash') { p.config.abortSignal.addEventListener('abort', () => { aborted = true; }); return new Promise(() => {}); } return Promise.resolve(reply([{ text: 'ok' }])); } } };
    const res = await geminiClient(ai, { GEMINI_API_KEY: 'g' }).messages.create({ model: 'claude-sonnet-4-6', fast_thinking: true, messages: [{ role: 'user', content: 'x' }] });
    assert.equal(res.content[0].text, 'ok'); assert.deepEqual(used, ['gemini-3.8-flash', 'gemini-2.5-flash']); assert.ok(aborted);
    ATTEMPT_MS.value = 14_000; resetModelCache();
  });
  await t('gemini: in fast mode a slow model is raced by the next ones and the first answer wins', async () => {
    assert.deepEqual(hedgeOrder(['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-2.5-flash', 'gemini-3.8-flash-lite']), ['gemini-3.8-flash', 'gemini-3.8-flash-lite', 'gemini-2.5-flash']);
    resetModelCache(); setRetryMs(0); HEDGE_MS.value = 20; const started: string[] = []; let aborted = 0;
    const ai = { models: {
      list: async () => (async function* () { for (const n of ['gemini-3.8-flash', 'gemini-2.5-flash', 'gemini-3.8-flash-lite']) yield { name: `models/${n}`, supportedActions: ['generateContent'] }; })(),
      generateContent: (p: any) => { started.push(p.model); p.config.abortSignal.addEventListener('abort', () => { aborted++; });
        return p.model === 'gemini-2.5-flash' ? Promise.resolve(reply([{ text: 'fast' }])) : new Promise(() => {}); } } };
    const res = await geminiClient(ai, { GEMINI_API_KEY: 'g' }).messages.create({ model: 'claude-sonnet-4-6', fast_thinking: true, messages: [{ role: 'user', content: 'x' }] });
    assert.equal(res.content[0].text, 'fast'); assert.deepEqual(started, ['gemini-3.8-flash', 'gemini-3.8-flash-lite', 'gemini-2.5-flash']); assert.ok(aborted >= 2);   // losers cancelled
    HEDGE_MS.value = 4_000; resetModelCache();
  });
  console.log(`\n${n} AI provider tests passed`);
})();
