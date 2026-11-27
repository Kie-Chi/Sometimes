import OpenAI from "openai";

/** Optional sampling temperature from SOMETIMES_LLM_TEMPERATURE; unset or empty means the provider default. */
export const temperatureOf = (env: Record<string, string | undefined>) =>
  env.SOMETIMES_LLM_TEMPERATURE ? Number(env.SOMETIMES_LLM_TEMPERATURE) : undefined;

/** Minimal OpenAI-compatible chat types; the loop only needs this subset. */
export interface ToolCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
}
export type ContentPart = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };
export type ChatMessage =
  | { role: "system" | "user"; content: string | ContentPart[] }
  | { role: "assistant"; content: string | null; tool_calls?: ToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };
export type AssistantMessage = Extract<ChatMessage, { role: "assistant" }>;
export interface ToolDef {
  type: "function";
  function: { name: string; description: string; parameters: unknown };
}
export interface ChatRequest {
  messages: ChatMessage[];
  tools?: ToolDef[];
  /** Ask for a JSON object reply (headline step). */
  json?: boolean;
}
export type ChatModel = (req: ChatRequest) => Promise<AssistantMessage>;

/**
 * Model behind an OpenAI-compatible Chat Completions endpoint. Configured by SOMETIMES_LLM_BASE_URL,
 * SOMETIMES_LLM_API_KEY and SOMETIMES_LLM_MODEL so models can be swapped without code changes.
 */
export interface ModelUsage {
  ms: number;
  promptTokens?: number;
  completionTokens?: number;
}

export function openaiModel(
  env: Record<string, string | undefined> = process.env,
  onUsage?: (u: ModelUsage) => void,
): ChatModel {
  const model = env.SOMETIMES_LLM_MODEL;
  if (!model || !env.SOMETIMES_LLM_API_KEY)
    throw new Error("SOMETIMES_LLM_MODEL and SOMETIMES_LLM_API_KEY are required");
  const client = new OpenAI({ apiKey: env.SOMETIMES_LLM_API_KEY, baseURL: env.SOMETIMES_LLM_BASE_URL });
  return async (req) => {
    const t0 = Date.now();
    const res = await client.chat.completions.create({
      model,
      ...(temperatureOf(env) === undefined ? {} : { temperature: temperatureOf(env) }),
      messages: req.messages as never,
      ...(req.tools ? { tools: req.tools as never } : {}),
      ...(req.json ? { response_format: { type: "json_object" as const } } : {}),
    });
    onUsage?.({
      ms: Date.now() - t0,
      ...(res.usage
        ? { promptTokens: res.usage.prompt_tokens, completionTokens: res.usage.completion_tokens }
        : {}),
    });
    const m = res.choices[0]?.message;
    return {
      role: "assistant",
      content: m?.content ?? null,
      ...(m?.tool_calls?.length ? { tool_calls: m.tool_calls as ToolCall[] } : {}),
    };
  };
}

export type ScriptStep = AssistantMessage | ((req: ChatRequest) => AssistantMessage);

/** A fake model that replies from a script, for tests and simulation. Records every request. */
export function scriptedModel(script: ScriptStep[]): ChatModel & { requests: ChatRequest[] } {
  let i = 0;
  const requests: ChatRequest[] = [];
  const fn = async (req: ChatRequest) => {
    requests.push(structuredClone(req));
    const step = script[i++];
    if (!step) throw new Error("scripted model: script exhausted");
    return typeof step === "function" ? step(req) : step;
  };
  return Object.assign(fn, { requests });
}

let callNo = 0;
/** An assistant message that calls one tool. */
export function call(name: string, args: unknown = {}): AssistantMessage {
  return {
    role: "assistant",
    content: null,
    tool_calls: [
      { id: `call_${++callNo}`, type: "function", function: { name, arguments: JSON.stringify(args) } },
    ],
  };
}

/** An assistant message with plain text (ends the loop when no tool is called). */
export const say = (content: string): AssistantMessage => ({ role: "assistant", content });
