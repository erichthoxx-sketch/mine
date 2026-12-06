// Лачуга: серверный адаптер. Секреты — только в окружении Cloudflare.
export const LACHUGA_BASE = "https://lachuga.shop/api/llm/v1";
export const LACHUGA_MODELS = Object.freeze([
  "gpt-6.2-astra", "gpt-6-astra", "claude-fable-5-2", "claude-fable-5-1",
  "claude-fable-5", "claude-opus-5-5", "deepseek-v4-pro-0813",
  "deepseek-v4.1-flash-1017", "deepseek-v4.1-flash-1017-abliterated",
  "deepseek-v4-flash-0731"
]);
export const LACHUGA_PROVIDER = Object.freeze({
  name: "Lachuga", model: "claude-opus-5-5", secret: "LACHUGA_API_KEY",
  endpoint: LACHUGA_BASE + "/chat/completions"
});
export const LACHUGA_ENDPOINTS = Object.freeze({
  models: LACHUGA_BASE + "/models", account: LACHUGA_BASE + "/me",
  responses: LACHUGA_BASE + "/responses", messages: LACHUGA_BASE + "/messages"
});
export function isLachugaModel(id) {
  return LACHUGA_MODELS.includes(id);
}
export class LachugaError extends Error {
  constructor(code, status = null) {
    super(code);
    this.name = "LachugaError";
    this.status = status;
  }
}
// Каталог и баланс — отдельные бесплатные запросы, без передачи рукописей.
async function read(env, kind, fetcher) {
  if (!env?.LACHUGA_API_KEY) throw new LachugaError("key_not_configured");
  if (kind === "account" && !env.LACHUGA_ORDER_ID) throw new LachugaError("order_not_configured");
  const headers = {Authorization: "Bearer " + env.LACHUGA_API_KEY, Accept: "application/json"};
  if (kind === "account") headers["X-Lachuga-Order"] = env.LACHUGA_ORDER_ID;
  let response;
  try {
    response = await fetcher(LACHUGA_ENDPOINTS[kind], {
      method: "GET", headers, redirect: "manual", signal: AbortSignal.timeout(10000)
    });
  } catch {
    throw new LachugaError("network_error");
  }
  if (!response.ok) throw new LachugaError("upstream_error", response.status);
  try { return await response.json(); }
  catch { throw new LachugaError("invalid_response"); }
}
function modelIds(rows) {
  if (!Array.isArray(rows)) throw new LachugaError("invalid_model_catalog");
  return [...new Set(rows.map(x => typeof x === "string" ? x : x?.id).filter(isLachugaModel))];
}
export async function readLachugaModels(env, fetcher = fetch) {
  const payload = await read(env, "models", fetcher);
  return modelIds(payload?.data);
}
export async function readLachugaAccount(env, fetcher = fetch) {
  const payload = await read(env, "account", fetcher);
  const remainingTokens = payload?.remaining_tokens;
  if (!Number.isSafeInteger(remainingTokens) || remainingTokens < 0)
    throw new LachugaError("invalid_balance");
  return {remainingTokens, models: modelIds(payload.models)};
}
// Известен только коэффициент Opus; остальные не оцениваем до проверки тарифа.
export function estimateLachugaOpusRub(inputTokens, outputTokens) {
  if (![inputTokens, outputTokens].every(x => Number.isSafeInteger(x) && x >= 0))
    return null;
  return (inputTokens + outputTokens) * 4 * 5.10 / 1e6;
}

// Claude uses the provider's documented Anthropic Messages endpoint.
// Never fall back to a second paid request on failure.
export function isLachugaClaude(model) {
  return isLachugaModel(model) && model.startsWith("claude-");
}
export function lachugaClaudeBody(model,messages,maxTokens) {
  if(!isLachugaClaude(model))throw new LachugaError("invalid_model");
  const system=messages.filter(m=>m.role==="system").map(m=>({type:"text",text:m.content}));
  const conversation=[];
  for(const m of messages.filter(m=>m.role!=="system")){
    const block={type:"text",text:m.content};
    if(conversation.at(-1)?.role===m.role)conversation.at(-1).content.push(block);
    else conversation.push({role:m.role,content:[block]});
  }
  return {model,max_tokens:maxTokens,stream:true,...(system.length?{system}:{}),messages:conversation};
}
// Classify provider errors into fixed strings, never expose raw bodies that
// may contain the author's manuscript, secrets, or upstream request contents.
export function lachugaErrorHint(payload) {
  const err=payload?.error;
  const code=typeof err?.code==="string"?err.code:"";
  const type=typeof err?.type==="string"?err.type:"";
  const message=typeof err==="string"?err:typeof err?.message==="string"?err.message:typeof payload?.message==="string"?payload.message:"";
  const detail=[code,type,message].join(" ").slice(0,4000);
  if(/context_length_exceeded|context (?:window|length)|prompt (?:is )?too long|input (?:is )?too long|too many input tokens/i.test(detail))return "Провайдер сообщил о превышении контекста.";
  if(/max_tokens|max_completion_tokens|max.output.tokens|output token limit/i.test(detail))return "Провайдер указал на параметр или лимит выходных токенов.";
  if(/stream_options|unsupported_parameter|unknown (?:field|parameter)|unrecognized (?:field|parameter)/i.test(detail))return "Провайдер сообщил о неподдерживаемом параметре запроса.";
  if(/model_not_found|model_not_allowed|model.*not (?:available|supported|found)/i.test(detail))return "Провайдер сообщил о недоступности модели.";
  if(/insufficient_balance|insufficient credits|budget_exceeded/i.test(detail))return "Провайдер сообщил об ограничении баланса.";
  if(/invalid_request|invalid messages|messages.*(?:role|format|alternat)|system.*(?:role|field|format)/i.test(detail))return "Провайдер сообщил о недопустимом запросе.";
  return "";
}
