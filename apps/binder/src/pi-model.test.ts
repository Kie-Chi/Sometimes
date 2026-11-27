import type { Api, Model } from "@earendil-works/pi-ai";
import { type ChatMessage, call } from "@sometimes/composer";
import { describe, expect, it } from "vitest";
import { fromPi, pickModel, toPiContext } from "./pi-model";

const model = { id: "m", provider: "p", api: "openai-responses" } as Model<Api>;
const tc = call("try_layout", { doc: { a: 1 } });
const id = tc.tool_calls![0]!.id;

describe("pi relay adapter", () => {
  it("maps system, tool calls, tool results and images", () => {
    const history: ChatMessage[] = [
      { role: "system", content: "sys" },
      { ...tc, content: "trying" },
      { role: "tool", tool_call_id: id, content: "{}" },
      { role: "user", content: [{ type: "image_url", image_url: { url: "data:image/jpeg;base64,AAAA" } }] },
    ];
    const ctx = toPiContext(history, model, true);
    expect(ctx.systemPrompt).toContain("sys");
    expect(ctx.systemPrompt).toContain("JSON");
    expect(ctx.messages.map((m) => m.role)).toEqual(["assistant", "toolResult", "user"]);
    expect(ctx.messages[0]).toMatchObject({
      content: [
        { type: "text", text: "trying" },
        { type: "toolCall", id, name: "try_layout", arguments: { doc: { a: 1 } } },
      ],
      provider: "p",
      stopReason: "toolUse",
    });
    expect(ctx.messages[1]).toMatchObject({ toolCallId: id, toolName: "try_layout" });
    expect(ctx.messages[2]).toMatchObject({
      content: [{ type: "image", mimeType: "image/jpeg", data: "AAAA" }],
    });
  });

  it("reads text and tool calls, dropping thinking", () => {
    const m = fromPi({
      content: [
        { type: "thinking", thinking: "x" },
        { type: "toolCall", id: "c1", name: "submit", arguments: {} },
      ],
    } as never);
    expect(m).toEqual({
      role: "assistant",
      content: null,
      tool_calls: [{ id: "c1", type: "function", function: { name: "submit", arguments: "{}" } }],
    });
  });
  it("picks listed models and reuses a provider's endpoint for unlisted ones", () => {
    const m = (provider: string, id: string) => ({ provider, id, name: id, baseUrl: `https://${provider}` });
    const all = [m("relay", "gpt-6-astra"), m("openai", "gpt-6-astra"), m("openai", "gpt-5.6-sol")];
    expect(pickModel(all, "openai/gpt-5.6-sol")).toBe(all[2]);
    expect(pickModel(all, "gpt-5.6-sol")).toBe(all[2]);
    expect(() => pickModel(all, "gpt-6-astra")).toThrow(/several/);
    expect(pickModel(all, "relay/gpt-5.6-sol")).toEqual({
      ...all[0],
      id: "gpt-5.6-sol",
      name: "gpt-5.6-sol",
    });
    expect(() => pickModel(all, "nobody/x")).toThrow(/no available/);
  });
});
