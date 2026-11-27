import { fakeEditor, piModel } from "@sometimes/binder";
import { type ChatModel, createModel, type ModelUsage } from "@sometimes/composer";
import type { Preset } from "@sometimes/presets";

/** The editor model for binding: the scripted fake editor, or a real model via SOMETIMES_LLM_*. */
export async function editorModel(
  env: Record<string, string | undefined>,
  presets: Preset[],
  onUsage?: (u: ModelUsage) => void,
): Promise<{ model: ChatModel; name: string }> {
  const api = env.SOMETIMES_LLM_API || "fake";
  if (api === "fake") return { model: fakeEditor(presets), name: "fake" };
  const model = api === "pi" ? await piModel(env, onUsage) : createModel(env, onUsage);
  return { model, name: `${api}/${env.SOMETIMES_LLM_MODEL}` };
}
