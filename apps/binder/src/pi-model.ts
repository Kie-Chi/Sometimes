import type {
  Api,
  Context,
  Message,
  Model,
  AssistantMessage as PiAssistant,
  ThinkingLevel,
} from "@earendil-works/pi-ai";
import { ModelRuntime } from "@earendil-works/pi-coding-agent";
import type { AssistantMessage, ChatMessage, ChatModel, ModelUsage } from "@sometimes/composer";
import { temperatureOf } from "@sometimes/composer";

type Env = Record<string, string | undefined>;

const image = (url: string) => {
  const m = /^data:([^;]+);base64,(.*)$/s.exec(url);
  if (!m) throw new Error("pi relay images must be base64 data URLs");
  return { type: "image" as const, mimeType: m[1]!, data: m[2]! };
};

/** Our OpenAI-style history as pi-ai messages (stateless: no thinking blocks are replayed). */
export function toPiContext(messages: ChatMessage[], model: Model<Api>, json = false): Context {
  const system: string[] = [];
  const out: Message[] = [];
  const names = new Map<string, string>();
  const at = Date.now();
  for (const m of messages) {
    if (m.role === "system")
      system.push(
        typeof m.content === "string"
          ? m.content
          : m.content.map((p) => ("text" in p ? p.text : "")).join(""),
      );
    else if (m.role === "user")
      out.push({
        role: "user",
        timestamp: at,
        content:
          typeof m.content === "string"
            ? m.content
            : m.content.map((p) =>
                p.type === "text" ? { type: "text" as const, text: p.text } : image(p.image_url.url),
              ),
      });
    else if (m.role === "assistant") {
      const content: PiAssistant["content"] = [];
      if (m.content) content.push({ type: "text", text: m.content });
      for (const tc of m.tool_calls ?? []) {
        names.set(tc.id, tc.function.name);
        let args = {};
        try {
          args = JSON.parse(tc.function.arguments || "{}");
        } catch {}
        content.push({ type: "toolCall", id: tc.id, name: tc.function.name, arguments: args });
      }
      out.push({
        role: "assistant",
        content,
        api: model.api,
        provider: model.provider,
        model: model.id,
        usage: {
          input: 0,
          output: 0,
          cacheRead: 0,
          cacheWrite: 0,
          totalTokens: 0,
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
        },
        stopReason: m.tool_calls?.length ? "toolUse" : "stop",
        timestamp: at,
      } as PiAssistant);
    } else if (m.role === "tool")
      out.push({
        role: "toolResult",
        toolCallId: m.tool_call_id,
        toolName: names.get(m.tool_call_id) ?? "tool",
        content: [{ type: "text", text: m.content }],
        isError: false,
        timestamp: at,
      } as Message);
  }
  if (json) system.push("只输出一个 JSON 对象，不要其他文字。");
  return { systemPrompt: system.join("\n\n"), messages: out };
}

export function fromPi(msg: PiAssistant): AssistantMessage {
  const text = msg.content
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("");
  const tool_calls = msg.content
    .filter((b) => b.type === "toolCall")
    .map((b) => ({
      id: b.id,
      type: "function" as const,
      function: { name: b.name, arguments: JSON.stringify(b.arguments) },
    }));
  return { role: "assistant", content: text || null, ...(tool_calls.length ? { tool_calls } : {}) };
}

/**
 * Choose the pi model for "provider/model" or a bare id offered by one provider. A relay may serve
 * models its pi config doesn't list, so an unlisted "provider/model" reuses a sibling's endpoint and
 * protocol with the requested id.
 */
export function pickModel<M extends { provider: string; id: string; name: string }>(
  available: readonly M[],
  wanted: string,
): M {
  const matches = available.filter((m) => `${m.provider}/${m.id}` === wanted || m.id === wanted);
  const exact = matches.filter((m) => `${m.provider}/${m.id}` === wanted);
  const [provider, id] = wanted.includes("/")
    ? [wanted.slice(0, wanted.indexOf("/")), wanted.slice(wanted.indexOf("/") + 1)]
    : [];
  const sibling = available.find((m) => m.provider === provider);
  const model =
    exact[0] ??
    (matches.length === 1 ? matches[0] : undefined) ??
    (!matches.length && sibling && id ? { ...sibling, id, name: id } : undefined);
  if (!model)
    throw new Error(
      matches.length
        ? `"${wanted}" is offered by several pi providers; use one of: ${matches.map((m) => `${m.provider}/${m.id}`).join(", ")}`
        : `no available pi model "${wanted}"`,
    );
  return model;
}

/**
 * Relay through pi's model runtime: reuses the providers, endpoints and credentials already set up for
 * pi (~/.pi/agent), so models that need a harness-specific protocol work without project keys.
 * SOMETIMES_LLM_MODEL is picked by `pickModel`;
 * SOMETIMES_LLM_REASONING sets the thinking level (reasoning models default to low).
 */
export async function piModel(env: Env = process.env, onUsage?: (u: ModelUsage) => void): Promise<ChatModel> {
  const wanted = env.SOMETIMES_LLM_MODEL;
  if (!wanted) throw new Error("SOMETIMES_LLM_MODEL is required");
  const runtime = await ModelRuntime.create({});
  const available = await runtime.getAvailable();
  const model = pickModel(available, wanted);
  const temperature = temperatureOf(env);
  // Some reasoning models reject "no reasoning", so reasoning models default to "low".
  const reasoning = (env.SOMETIMES_LLM_REASONING || (model.reasoning ? "low" : undefined)) as
    | ThinkingLevel
    | undefined;
  return async (req) => {
    const t0 = Date.now();
    const context = toPiContext(req.messages, model, req.json);
    if (req.tools)
      context.tools = req.tools.map((t) => ({
        name: t.function.name,
        description: t.function.description ?? "",
        parameters: t.function.parameters as object,
      }));
    const res = await runtime.completeSimple(model, context, {
      maxTokens: 16000,
      ...(temperature === undefined ? {} : { temperature }),
      ...(reasoning ? { reasoning } : {}),
    });
    if (res.stopReason === "error" || res.stopReason === "aborted")
      throw new Error(`pi relay ${model.provider}/${model.id}: ${res.errorMessage ?? res.stopReason}`);
    onUsage?.({
      ms: Date.now() - t0,
      promptTokens: res.usage.input + res.usage.cacheRead + res.usage.cacheWrite,
      completionTokens: res.usage.output,
    });
    return fromPi(res);
  };
}
