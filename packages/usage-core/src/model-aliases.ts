import type { NormalizedModelKey } from "./types"

const WRAPPED_CLAUDE_PROVIDERS = new Set([
  "github-copilot",
  "vercel",
  "opencode",
])

// Second Modal account seen in OpenCode; same catalog and rates as `modal`.
const PROVIDER_ALIASES: Record<string, string> = {
  modal2: "modal",
  // The DeepSeek Harness names DeepSeek's own API `deepseek-official`, while the
  // omp harness records the same API as `deepseek`. One vendor, one provider id.
  "deepseek-official": "deepseek",
  // OpenCode's provider for the Google AI subscription: Google serves its own
  // Gemini models, so the rows sit under Google at Google's list rate.
  "google-ai-plan": "google",
}

// Models served through Alibaba Model Studio's Anthropic-compatible endpoint
// (openCode provider `qwencloud`, or Claude Code via ANTHROPIC_BASE_URL which
// logs them under provider "anthropic"). Keep the `qwencloud` provider label
// on the dashboard; pricing is resolved by mirroring the models.dev `alibaba`
// catalog onto `qwencloud:*` keys (see loadPricingLookup in scripts/sync.ts).
const QWENCLOUD_MODELS = new Set([
  "MiniMax-M2.5",
  "deepseek-v3.2",
  "deepseek-v4-flash",
  "deepseek-v4-flash-0731",
  "deepseek-v4-pro",
  "glm-5",
  "glm-5.1",
  "glm-5.2",
  "kimi-k2.5",
  "kimi-k2.6",
  "kimi-k2.7-code",
  "qwen-image-2.0",
  "qwen-image-2.0-pro",
  "qwen3.6-flash",
  "qwen3.6-plus",
  "qwen3.7-max",
  "qwen3.7-plus",
  "qwen3.8-max",
  "qwen3.8-max-preview",
  "wan2.7-image",
  "wan2.7-image-pro",
])

// Dated QwenCloud snapshots priced as the model they snapshot.
const QWENCLOUD_MODEL_ALIASES: Record<string, string> = {
  "deepseek-v4-pro-0813": "deepseek-v4-pro",
}

// Kimi for Coding plan model ids (OpenCode) priced as the Moonshot model they
// resolve to. The generic `kimi-for-coding` id is resolved by date in the
// OpenCode reader (K2.7 Code, 2026-06-12 to 2026-09-10); outside that window
// the serving model is unknown and the id stays unpriced.
const KIMI_FOR_CODING_MODELS: Record<string, string> = {
  k2p5: "kimi-k2.5",
  k3: "kimi-k3",
  "kimi-k2.7-code": "kimi-k2.7-code",
}

function normalizeAgyModel(model: string): NormalizedModelKey {
  const normalized = model
    .trim()
    .toLowerCase()
    .replace(/\(([^)]+)\)/gu, "-$1")
    .replace(/\s+/gu, "-")
    .replace(/[^a-z0-9.-]/gu, "-")
    .replace(/-+/gu, "-")
    .replace(/^-|-$/gu, "")

  if (normalized.startsWith("claude-")) {
    return {
      provider: "anthropic",
      model: normalized.replace(/-thinking$/u, "").replace(/\.6$/u, "-6"),
    }
  }

  if (normalized === "gemini-3-flash-a") {
    return { provider: "google", model: "gemini-3.5-flash" }
  }

  return {
    provider: "google",
    model: normalized.replace(/-(low|medium|high)$/u, ""),
  }
}

export function normalizeModelKey(
  provider: string,
  model: string
): NormalizedModelKey {
  if (provider === "agy") {
    return normalizeAgyModel(model)
  }

  if (provider === "kimi-for-coding") {
    const kimiModel = KIMI_FOR_CODING_MODELS[model]
    if (kimiModel) {
      return { provider: "moonshotai", model: kimiModel }
    }
  }

  const baseModel = model.includes("/")
    ? (model.split("/").pop() ?? model)
    : model
  if (baseModel.startsWith("muse-spark")) {
    return { provider: "meta", model: baseModel }
  }

  const qwencloudModel = QWENCLOUD_MODEL_ALIASES[baseModel] ?? baseModel
  if (
    (provider === "anthropic" || provider === "qwencloud") &&
    QWENCLOUD_MODELS.has(qwencloudModel)
  ) {
    return { provider: "qwencloud", model: qwencloudModel }
  }

  // Claude Code pointed at MiniMax's Anthropic-compatible endpoint logs
  // provider "anthropic"; models.dev lists the model under `minimax`.
  if (provider === "anthropic" && /^minimax-/iu.test(model)) {
    return { provider: "minimax", model }
  }

  // Likewise DeepSeek models Claude Code ran through a third-party endpoint
  // (the openclaude lane): rows sit under the model's maker, priced at its rate.
  if (provider === "anthropic" && /^deepseek-/iu.test(model)) {
    return { provider: "deepseek", model }
  }

  if (WRAPPED_CLAUDE_PROVIDERS.has(provider)) {
    const wrappedModel = model.includes("/")
      ? (model.split("/").pop() ?? model)
      : model
    if (wrappedModel.startsWith("claude-")) {
      return {
        provider: "anthropic",
        model: wrappedModel.replace(/\.6$/u, "-6"),
      }
    }
  }

  const normalizedProvider = PROVIDER_ALIASES[provider] ?? provider

  return { provider: normalizedProvider, model }
}
