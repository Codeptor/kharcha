// Display-only identity: one row per model, filed under the company that makes it.
// Stored rows keep the service that ran them; only the dashboard merges.

const TIER_SUFFIXES = /(?:-abliterated(?:-fast)?|-free|-contributor)+$/

const DEEPSEEK_FLASH = /^deepseek-(v4(\.1)?-)?flash/

const MAKERS: [RegExp, string][] = [
  [/^claude/, "anthropic"],
  [/^(gpt|codex|o[134])/, "openai"],
  [/^(gemini|gemma)/, "google"],
  [/^deepseek/, "deepseek"],
  [/^kimi/, "moonshotai"],
  [/^qwen/, "alibaba"],
  [/^glm/, "zai"],
  [/^minimax/, "minimax"],
  [/^muse/, "meta"],
  [/^grok/, "xai"],
  [/^mimo/, "xiaomi"],
  [/^(hy\d|hunyuan)/, "tencent"],
  [/^longcat/, "meituan"],
  [/^(fugu|sakana)/, "sakana"],
  [/^beam/, "reflection"],
  [/^subq/, "subquadratic"],
  [/nemotron/, "nvidia"],
]

export function dashboardModel(
  provider: string,
  model: string
): { maker: string; model: string } {
  const id = (model.split("/").pop() ?? model)
    .toLowerCase()
    .replace(TIER_SUFFIXES, "")
  const canonical = DEEPSEEK_FLASH.test(id) ? "deepseek-v4.1-flash" : id
  const maker =
    MAKERS.find(([re]) => re.test(canonical))?.[1] ??
    (provider === "opencode-go" ? "opencode" : provider)
  return { maker, model: canonical }
}
