import { describe, expect, it } from "vitest";
import type { ChatMessage } from "./model";
import { call } from "./model";
import { fromAnthropicContent, fromResponsesOutput, toAnthropic, toResponsesInput } from "./providers";

const img = "data:image/jpeg;base64,AAAA";
const tc = call("try_layout", { doc: { a: 1 }, preview: true });
const history: ChatMessage[] = [
  { role: "system", content: "sys" },
  { role: "user", content: "go" },
  { ...tc, content: "trying" },
  { role: "tool", tool_call_id: tc.tool_calls![0]!.id, content: '{"ok":false}' },
  {
    role: "user",
    content: [
      { type: "text", text: "preview" },
      { type: "image_url", image_url: { url: img } },
    ],
  },
];
const id = tc.tool_calls![0]!.id;

describe("responses adapter", () => {
  it("maps tool calls, results and images to input items", () => {
    expect(toResponsesInput(history)).toEqual([
      { role: "system", content: "sys" },
      { role: "user", content: "go" },
      { role: "assistant", content: "trying" },
      {
        type: "function_call",
        call_id: id,
        name: "try_layout",
        arguments: tc.tool_calls![0]!.function.arguments,
      },
      { type: "function_call_output", call_id: id, output: '{"ok":false}' },
      {
        role: "user",
        content: [
          { type: "input_text", text: "preview" },
          { type: "input_image", image_url: img, detail: "auto" },
        ],
      },
    ]);
  });

  it("reads text and function calls, skipping reasoning items", () => {
    const m = fromResponsesOutput([
      { type: "reasoning" },
      { type: "message", content: [{ type: "output_text", text: "ok" }] },
      { type: "function_call", call_id: "c1", name: "submit", arguments: "{}" },
    ]);
    expect(m).toEqual({
      role: "assistant",
      content: "ok",
      tool_calls: [{ id: "c1", type: "function", function: { name: "submit", arguments: "{}" } }],
    });
  });
});

describe("anthropic adapter", () => {
  it("moves system out and merges tool results with the preview turn", () => {
    const { system, messages } = toAnthropic(history);
    expect(system).toBe("sys");
    expect(messages.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
    expect(messages[1]!.content).toEqual([
      { type: "text", text: "trying" },
      { type: "tool_use", id, name: "try_layout", input: { doc: { a: 1 }, preview: true } },
    ]);
    expect(messages[2]!.content).toEqual([
      { type: "tool_result", tool_use_id: id, content: '{"ok":false}' },
      { type: "text", text: "preview" },
      { type: "image", source: { type: "base64", media_type: "image/jpeg", data: "AAAA" } },
    ]);
  });

  it("reads text and tool_use blocks", () => {
    expect(
      fromAnthropicContent([
        { type: "thinking" },
        { type: "tool_use", id: "t1", name: "get_brief", input: {} },
      ]),
    ).toEqual({
      role: "assistant",
      content: null,
      tool_calls: [{ id: "t1", type: "function", function: { name: "get_brief", arguments: "{}" } }],
    });
  });
});
