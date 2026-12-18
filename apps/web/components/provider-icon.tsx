import claudeSvg from "@lobehub/icons-static-svg/icons/claude.svg?raw"
import claudeCodeSvg from "@lobehub/icons-static-svg/icons/claudecode.svg?raw"
import codexSvg from "@lobehub/icons-static-svg/icons/codex.svg?raw"
import openaiSvg from "@lobehub/icons-static-svg/icons/openai.svg?raw"
import geminiSvg from "@lobehub/icons-static-svg/icons/gemini.svg?raw"
import antigravitySvg from "@lobehub/icons-static-svg/icons/antigravity.svg?raw"
import grokSvg from "@lobehub/icons-static-svg/icons/grok.svg?raw"
import hunyuanSvg from "@lobehub/icons-static-svg/icons/hunyuan.svg?raw"
import xiaomimimoSvg from "@lobehub/icons-static-svg/icons/xiaomimimo.svg?raw"
import longcatSvg from "@lobehub/icons-static-svg/icons/longcat.svg?raw"
import minimaxSvg from "@lobehub/icons-static-svg/icons/minimax.svg?raw"
import reflectionSvg from "@lobehub/icons-static-svg/icons/reflection.svg?raw"
import sakanaSvg from "@lobehub/icons-static-svg/icons/sakana.svg?raw"
import groqSvg from "@lobehub/icons-static-svg/icons/groq.svg?raw"
import kimiSvg from "@lobehub/icons-static-svg/icons/kimi.svg?raw"
import moonshotSvg from "@lobehub/icons-static-svg/icons/moonshot.svg?raw"
import opencodeSvg from "@lobehub/icons-static-svg/icons/opencode.svg?raw"
import githubcopilotSvg from "@lobehub/icons-static-svg/icons/githubcopilot.svg?raw"
import nvidiaSvg from "@lobehub/icons-static-svg/icons/nvidia.svg?raw"
import metaSvg from "@lobehub/icons-static-svg/icons/meta.svg?raw"
import deepseekSvg from "@lobehub/icons-static-svg/icons/deepseek.svg?raw"
import qwenSvg from "@lobehub/icons-static-svg/icons/qwen.svg?raw"
import chatglmSvg from "@lobehub/icons-static-svg/icons/chatglm.svg?raw"
import zaiSvg from "@lobehub/icons-static-svg/icons/zai.svg?raw"
import alibabaSvg from "@lobehub/icons-static-svg/icons/alibaba.svg?raw"
import xaiSvg from "@lobehub/icons-static-svg/icons/xai.svg?raw"
import tencentSvg from "@lobehub/icons-static-svg/icons/tencent.svg?raw"
import { VENDORED_ICONS } from "@/components/vendored-icons"

function extractPaths(svg: string): string[] {
  const matches = svg.matchAll(/\sd="([^"]+)"/g)
  return [...matches].map((m) => m[1]!)
}

const ICON_PATHS: Record<string, string[]> = {
  anthropic: extractPaths(claudeSvg),
  claude: extractPaths(claudeSvg),
  "claude-code": extractPaths(claudeCodeSvg),
  agy: extractPaths(antigravitySvg),
  codex: extractPaths(codexSvg),
  openai: extractPaths(openaiSvg),
  google: extractPaths(geminiSvg),
  gemini: extractPaths(geminiSvg),
  groq: extractPaths(groqSvg),
  kimi: extractPaths(kimiSvg),
  moonshot: extractPaths(moonshotSvg),
  moonshotai: extractPaths(moonshotSvg),
  "kimi-for-coding": extractPaths(kimiSvg),
  "github-copilot": extractPaths(githubcopilotSvg),
  opencode: extractPaths(opencodeSvg),
  nvidia: extractPaths(nvidiaSvg),
  meta: extractPaths(metaSvg),
  deepseek: extractPaths(deepseekSvg),
  dsh: extractPaths(deepseekSvg),
  qwen: extractPaths(qwenSvg),
  qwencloud: extractPaths(qwenSvg),
  glm: extractPaths(chatglmSvg),
  chatglm: extractPaths(chatglmSvg),
  zhipu: extractPaths(chatglmSvg),
  zai: extractPaths(zaiSvg),
  sakana: extractPaths(sakanaSvg),
  grok: extractPaths(grokSvg),
  hunyuan: extractPaths(hunyuanSvg),
  xiaomimimo: extractPaths(xiaomimimoSvg),
  longcat: extractPaths(longcatSvg),
  minimax: extractPaths(minimaxSvg),
  reflection: extractPaths(reflectionSvg),
  "opencode-go": extractPaths(opencodeSvg),
  alibaba: extractPaths(alibabaSvg),
  xai: extractPaths(xaiSvg),
  tencent: extractPaths(tencentSvg),
  ...Object.fromEntries(
    Object.entries(VENDORED_ICONS).map(([k, v]) => [k, v.paths])
  ),
}

const ICON_VIEWBOX: Record<string, string> = Object.fromEntries(
  Object.entries(VENDORED_ICONS).map(([k, v]) => [k, v.viewBox])
)

function getModelIconName(model: string, provider?: string): string {
  const raw = model.includes(" / ")
    ? (model.split(" / ").pop() ?? model)
    : model
  const base = raw.includes("/") ? (raw.split("/").pop() ?? raw) : raw
  const m = base.toLowerCase()
  if (m.startsWith("muse-spark") || m.startsWith("muse-")) return "meta"
  if (m.startsWith("qwen")) return "qwen"
  if (m.startsWith("glm")) return "zai"
  if (m.startsWith("kimi")) return "kimi"
  if (m.startsWith("claude")) return "anthropic"
  if (
    m.startsWith("gpt") ||
    m.startsWith("codex") ||
    m.startsWith("o1") ||
    m.startsWith("o3")
  )
    return "openai"
  if (m.startsWith("gemini") || m.startsWith("gemma")) return "gemini"
  if (m.startsWith("deepseek")) return "deepseek"
  if (m.startsWith("fugu")) return "sakana"
  if (m.startsWith("grok")) return "grok"
  if (m.startsWith("minimax")) return "minimax"
  if (m.startsWith("hunyuan") || /^hy\d/.test(m)) return "hunyuan"
  if (m.startsWith("mimo")) return "xiaomimimo"
  if (m.startsWith("longcat")) return "longcat"
  if (m.startsWith("beam")) return "reflection"
  if (m.startsWith("subq")) return "subquadratic"
  if (provider && ICON_PATHS[provider]) return provider
  return m.split("-")[0] ?? provider ?? "unknown"
}

export function ModelIcon({
  model,
  provider,
  size = 12,
  className,
}: {
  model: string
  provider?: string
  size?: number
  className?: string
}) {
  const name = getModelIconName(model, provider)
  return <ProviderIcon name={name} size={size} className={className} />
}

export function ProviderIcon({
  name,
  size = 14,
  className,
}: {
  name: string
  size?: number
  className?: string
}) {
  const paths = ICON_PATHS[name]
  const viewBox = ICON_VIEWBOX[name] ?? "0 0 24 24"
  const stroke = VENDORED_ICONS[name]?.stroke

  if (!paths || paths.length === 0) {
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center rounded-sm bg-stone-300 font-mono text-[8px] font-bold text-stone-600 dark:bg-stone-700 dark:text-stone-400 ${className ?? ""}`}
        style={{ width: size, height: size }}
      >
        {name.charAt(0).toUpperCase()}
      </span>
    )
  }

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center opacity-60 ${className ?? ""}`}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width={size}
        height={size}
        viewBox={viewBox}
        fill={stroke ? "none" : "currentColor"}
        fillRule="evenodd"
        stroke={stroke ? "currentColor" : undefined}
        strokeWidth={stroke}
        strokeLinecap={stroke ? "round" : undefined}
        strokeLinejoin={stroke ? "round" : undefined}
        aria-hidden="true"
      >
        {paths.map((d, i) => (
          <path key={i} d={d} />
        ))}
      </svg>
    </span>
  )
}
