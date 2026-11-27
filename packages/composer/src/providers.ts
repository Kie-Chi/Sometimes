import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import type {
  AssistantMessage,
  ChatMessage,
  ChatModel,
  ContentPart,
  ModelUsage,
  ToolCall,
  ToolDef,
} from "./model";
import { openaiModel, temperatureOf } from "./model";

type Env = Record<string, string | undefined>;

function required(env: Env) {
  const model = env.SOMETIMES_LLM_MODEL;
  const apiKey = env.SOMETIMES_LLM_API_KEY;
  if (!model || !apiKey) throw new Error("SOMETIMES_LLM_MODEL and SOMETIMES_LLM_API_KEY are required");
  return { model, apiKey };
}

const parseArgs = (s: string): Record<string, unknown> => {
  try {
    const v = JSON.parse(s || "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
};

// ---------- OpenAI Responses API ----------

/** Chat history as Responses API input items (stateless: no stored responses or reasoning items). */
export function toResponsesInput(messages: ChatMessage[]): unknown[] {
  const items: unknown[] = [];
  for (const m of messages) {
    if (m.role === "system" || m.role === "user")
      items.push({
        role: m.role,
        content:
          typeof m.content === "string"
            ? m.content
            : m.content.map((p) =>
                p.type === "text"
                  ? { type: "input_text", text: p.text }
                  : { type: "input_image", image_url: p.image_url.url, detail: "auto" },
              ),
      });
    else if (m.role === "assistant") {
      if (m.content) items.push({ role: "assistant", content: m.content });
      for (const tc of m.tool_calls ?? [])
        items.push({
          type: "function_call",
          call_id: tc.id,
          name: tc.function.name,
          arguments: tc.function.arguments,
        });
    } else if (m.role === "tool")
      items.push({ type: "function_call_output", call_id: m.tool_call_id, output: m.content });
  }
  return items;
}

type ResponsesOutput = {
  type: string;
  content?: { type: string; text?: string }[];
  call_id?: string;
  name?: string;
  arguments?: string;
}[];

export function fromResponsesOutput(output: ResponsesOutput): AssistantMessage {
  const text = output
    .filter((o) => o.type === "message")
    .flatMap((o) => o.content ?? [])
    .filter((c) => c.type === "output_text")
    .map((c) => c.text ?? "")
    .join("");
  const tool_calls: ToolCall[] = output
    .filter((o) => o.type === "function_call")
    .map((o) => ({
      id: o.call_id!,
      type: "function",
      function: { name: o.name!, arguments: o.arguments ?? "{}" },
    }));
  return { role: "assistant", content: text || null, ...(tool_calls.length ? { tool_calls } : {}) };
}

/** Model behind the OpenAI Responses API (needed by models that only take tools there). */
export function responsesModel(env: Env = process.env, onUsage?: (u: ModelUsage) => void): ChatModel {
  const { model, apiKey } = required(env);
  const client = new OpenAI({ apiKey, baseURL: env.SOMETIMES_LLM_BASE_URL });
  const temperature = temperatureOf(env);
  return async (req) => {
    const t0 = Date.now();
    const res = await client.responses.create({
      model,
      store: false,
      input: toResponsesInput(req.messages) as never,
      ...(temperature === undefined ? {} : { temperature }),
      ...(req.tools
        ? {
            tools: req.tools.map((t: ToolDef) => ({
              type: "function" as const,
              name: t.function.name,
              description: t.function.description,
              parameters: t.function.parameters as Record<string, unknown>,
              strict: false,
            })),
          }
        : {}),
      ...(req.json ? { text: { format: { type: "json_object" as const } } } : {}),
    });
    onUsage?.({
      ms: Date.now() - t0,
      ...(res.usage
        ? { promptTokens: res.usage.input_tokens, completionTokens: res.usage.output_tokens }
        : {}),
    });
    return fromResponsesOutput(res.output as ResponsesOutput);
  };
}

// ---------- Anthropic Messages API ----------

type AnthropicBlock =
  | { type: "text"; text: string }
  | { type: "image"; source: { type: "base64"; media_type: string; data: string } }
  | { type: "tool_use"; id: string; name: string; input: Record<string, unknown> }
  | { type: "tool_result"; tool_use_id: string; content: string };

function anthropicPart(p: ContentPart): AnthropicBlock {
  if (p.type === "text") return { type: "text", text: p.text };
  const m = /^data:([^;]+);base64,(.*)$/s.exec(p.image_url.url);
  if (!m) throw new Error("Anthropic images must be base64 data URLs");
  return { type: "image", source: { type: "base64", media_type: m[1]!, data: m[2]! } };
}

/**
 * Chat history as Anthropic messages: system prompts move to `system`, tool results become
 * tool_result blocks, and consecutive turns of the same role are merged (tool results first).
 */
export function toAnthropic(messages: ChatMessage[]): {
  system: string;
  messages: { role: "user" | "assistant"; content: AnthropicBlock[] }[];
} {
  const system: string[] = [];
  const out: { role: "user" | "assistant"; content: AnthropicBlock[] }[] = [];
  const push = (role: "user" | "assistant", blocks: AnthropicBlock[]) => {
    const last = out.at(-1);
    if (last?.role === role) last.content.push(...blocks);
    else out.push({ role, content: blocks });
  };
  for (const m of messages) {
    if (m.role === "system")
      system.push(
        typeof m.content === "string"
          ? m.content
          : m.content.map((p) => ("text" in p ? p.text : "")).join(""),
      );
    else if (m.role === "user")
      push(
        "user",
        typeof m.content === "string" ? [{ type: "text", text: m.content }] : m.content.map(anthropicPart),
      );
    else if (m.role === "tool")
      push("user", [{ type: "tool_result", tool_use_id: m.tool_call_id, content: m.content }]);
    else if (m.role === "assistant") {
      const blocks: AnthropicBlock[] = [];
      if (m.content) blocks.push({ type: "text", text: m.content });
      for (const tc of m.tool_calls ?? [])
        blocks.push({
          type: "tool_use",
          id: tc.id,
          name: tc.function.name,
          input: parseArgs(tc.function.arguments),
        });
      push("assistant", blocks.length ? blocks : [{ type: "text", text: "（空）" }]);
    }
  }
  return { system: system.join("\n\n"), messages: out };
}

export function fromAnthropicContent(
  content: { type: string; text?: string; id?: string; name?: string; input?: unknown }[],
): AssistantMessage {
  const text = content
    .filter((b) => b.type === "text")
    .map((b) => b.text ?? "")
    .join("");
  const tool_calls: ToolCall[] = content
    .filter((b) => b.type === "tool_use")
    .map((b) => ({
      id: b.id!,
      type: "function",
      function: { name: b.name!, arguments: JSON.stringify(b.input ?? {}) },
    }));
  return { role: "assistant", content: text || null, ...(tool_calls.length ? { tool_calls } : {}) };
}

/**
 * Model behind the Anthropic Messages API. Uses SOMETIMES_LLM_ANTHROPIC_BASE_URL when set (gateways
 * often serve both protocols at different paths), else SOMETIMES_LLM_BASE_URL.
 */
export function anthropicModel(env: Env = process.env, onUsage?: (u: ModelUsage) => void): ChatModel {
  const { model, apiKey } = required(env);
  const client = new Anthropic({
    apiKey,
    baseURL: env.SOMETIMES_LLM_ANTHROPIC_BASE_URL ?? env.SOMETIMES_LLM_BASE_URL,
  });
  const temperature = temperatureOf(env);
  return async (req) => {
    const t0 = Date.now();
    const { system, messages } = toAnthropic(req.messages);
    const res = await client.messages.create({
      model,
      max_tokens: 16000,
      system: req.json ? `${system}\n\n只输出一个 JSON 对象，不要其他文字。` : system,
      messages: messages as never,
      ...(temperature === undefined ? {} : { temperature }),
      ...(req.tools
        ? {
            tools: req.tools.map((t) => ({
              name: t.function.name,
              description: t.function.description,
              input_schema: t.function.parameters as never,
            })),
          }
        : {}),
    });
    onUsage?.({
      ms: Date.now() - t0,
      promptTokens:
        res.usage.input_tokens +
        (res.usage.cache_read_input_tokens ?? 0) +
        (res.usage.cache_creation_input_tokens ?? 0),
      completionTokens: res.usage.output_tokens,
    });
    return fromAnthropicContent(res.content as never);
  };
}

export type ModelApi = "chat" | "responses" | "anthropic";

/** The configured model: SOMETIMES_LLM_API picks the protocol (chat by default). */
export function createModel(env: Env = process.env, onUsage?: (u: ModelUsage) => void): ChatModel {
  const api = (env.SOMETIMES_LLM_API || "chat") as ModelApi;
  if (api === "chat") return openaiModel(env, onUsage);
  if (api === "responses") return responsesModel(env, onUsage);
  if (api === "anthropic") return anthropicModel(env, onUsage);
  throw new Error(`unknown SOMETIMES_LLM_API "${api}" (chat, responses or anthropic)`);
}
