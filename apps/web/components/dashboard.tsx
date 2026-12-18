"use client"

import {
  useState,
  useMemo,
  useCallback,
  useRef,
  useEffect,
  useSyncExternalStore,
} from "react"
import {
  type DashboardData,
  isUnpricedSegment,
  sortSegmentsByCost,
  tokenCount,
} from "@/lib/dashboard/chart-shape"
import {
  computeStreaks,
  computeModelStats,
  computeUsageMetrics,
} from "@/lib/dashboard/stats"
import {
  type Currency,
  CURRENCY_RATES,
  type CurrencyRates,
  formatCompact,
  formatFull,
} from "@/lib/dashboard/currency"
import { sourceLabel } from "@/lib/dashboard/source-labels"
import { ProviderIcon, ModelIcon } from "./provider-icon"
import { Heatmap } from "./heatmap"
import { HourHeatmap } from "./hour-heatmap"
import { StatsPanel } from "./stats-panel"
import { Volume2, VolumeOff } from "lucide-react"
import {
  tickSound,
  cellSound,
  selectSound,
  deselectSound,
  enterSound,
  exitSound,
  bootSound,
} from "@/lib/sounds"
import {
  tickVibrate,
  selectVibrate,
  deselectVibrate,
  toggleVibrate,
} from "@/lib/haptics"

type Range = "7d" | "30d" | "all"
type View = "bars" | "heatmap" | "stats"

type StoredUsdInrRate = {
  date: string
  rate: number
  asOf: string
  source: string
}

const USD_INR_RATE_CACHE_KEY = "kharcha:fx:usd-inr"

function fmtTokens(n: number): string {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1)}b`
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}m`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`
  return n.toString()
}

function fmtPct(n: number): string {
  return `${(n * 100).toFixed(1)}%`
}

function fmtDate(iso: string) {
  const d = new Date(`${iso}T00:00:00Z`)
  if (isNaN(d.getTime())) return iso
  const month = d.toLocaleDateString("en-US", {
    month: "short",
    timeZone: "UTC",
  })
  const day = d.getUTCDate()
  const s =
    day === 1 || day === 21 || day === 31
      ? "st"
      : day === 2 || day === 22
        ? "nd"
        : day === 3 || day === 23
          ? "rd"
          : "th"
  return `${month} ${day}${s}`
}

function todayKey(): string {
  return new Date().toISOString().slice(0, 10)
}

function isValidUsdInrRate(rate: unknown): rate is number {
  return (
    typeof rate === "number" && Number.isFinite(rate) && rate > 50 && rate < 150
  )
}

function readStoredUsdInrRate(): StoredUsdInrRate | null {
  if (typeof localStorage === "undefined") return null
  try {
    const parsed = JSON.parse(
      localStorage.getItem(USD_INR_RATE_CACHE_KEY) ?? "null"
    ) as Partial<StoredUsdInrRate> | null
    if (
      parsed?.date === todayKey() &&
      isValidUsdInrRate(parsed.rate) &&
      typeof parsed.asOf === "string" &&
      typeof parsed.source === "string"
    ) {
      return {
        date: parsed.date,
        rate: parsed.rate,
        asOf: parsed.asOf,
        source: parsed.source,
      }
    }
  } catch {
    return null
  }
  return null
}

function initialCurrencyRates(): CurrencyRates {
  const cached = readStoredUsdInrRate()
  return cached ? { ...CURRENCY_RATES, INR: cached.rate } : CURRENCY_RATES
}

function displayModel(label: string) {
  const slash = label.lastIndexOf(" / ")
  const raw = slash >= 0 ? label.slice(slash + 3) : label
  return raw
    .replace(/^claude-/, "")
    .replace(/^gpt-/, "GPT ")
    .replace(/-\d{8,}$/, "")
    .split("-")
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    .join(" ")
    .replace(/(\d) (\d)/g, "$1.$2")
    .replace(/\s+Preview\s*$/i, "")
    .replace(/\s+Customtools\s*$/i, "")
}

function providerFromKey(key: string): string {
  return key.split(":")[0] ?? ""
}

function timeAgo(iso: string) {
  const diff = Date.now() - new Date(iso).getTime()
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return "just now"
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  return `${Math.floor(hrs / 24)}d ago`
}

type Theme = "light" | "dark"
const themeListeners = new Set<() => void>()

function getThemeSnapshot(): Theme {
  if (typeof document === "undefined") return "light"
  return document.documentElement.classList.contains("dark") ? "dark" : "light"
}

function subscribeTheme(listener: () => void) {
  themeListeners.add(listener)
  return () => themeListeners.delete(listener)
}

function emitThemeChange() {
  for (const listener of themeListeners) listener()
}

function getMobileSnapshot(): boolean {
  return typeof window !== "undefined" && window.innerWidth < 640
}

function subscribeViewport(listener: () => void) {
  window.addEventListener("resize", listener)
  return () => window.removeEventListener("resize", listener)
}

function useIsMobile() {
  return useSyncExternalStore(subscribeViewport, getMobileSnapshot, () => false)
}

function useTheme() {
  const resolvedTheme = useSyncExternalStore(
    subscribeTheme,
    getThemeSnapshot,
    () => "light"
  )

  const setTheme = useCallback((theme: Theme) => {
    document.documentElement.classList.toggle("dark", theme === "dark")
    localStorage.setItem("theme", theme)
    emitThemeChange()
  }, [])

  return { resolvedTheme, setTheme }
}

function fillGaps(days: DashboardData["days"]): DashboardData["days"] {
  if (days.length <= 1) return days
  const map = new Map(days.map((d) => [d.day, d]))
  const start = new Date(`${days[0]!.day}T00:00:00Z`)
  const end = new Date(`${days[days.length - 1]!.day}T00:00:00Z`)
  const result: DashboardData["days"] = []
  const cur = new Date(start)
  while (cur <= end) {
    const iso = cur.toISOString().slice(0, 10)
    result.push(map.get(iso) ?? { day: iso, total: 0, segments: [] })
    cur.setUTCDate(cur.getUTCDate() + 1)
  }
  return result
}

function filterByRange(
  days: DashboardData["days"],
  range: Range
): DashboardData["days"] {
  if (range === "all") return days
  const n = range === "7d" ? 7 : 30
  const cutoff = new Date()
  cutoff.setUTCDate(cutoff.getUTCDate() - n)
  const cutoffStr = cutoff.toISOString().slice(0, 10)
  return days.filter((d) => d.day >= cutoffStr)
}

const MAX_HEIGHT = 300
const MOBILE_MAX_HEIGHT = 200

export function Dashboard({ data }: { data: DashboardData }) {
  const [range, setRange] = useState<Range>("all")
  const [view, setView] = useState<View>("bars")
  const [hovered, setHovered] = useState<number | null>(null)
  const [locked, setLocked] = useState<number | null>(null)
  const [muted, setMuted] = useState(false)
  const [selectedModels, setSelectedModels] = useState<Set<string>>(new Set())
  const [currency, setCurrency] = useState<Currency>("USD")
  const [currencyRates, setCurrencyRates] =
    useState<CurrencyRates>(initialCurrencyRates)
  const [usdInrRate, setUsdInrRate] = useState<StoredUsdInrRate | null>(
    readStoredUsdInrRate
  )
  useEffect(() => {
    const stored = localStorage.getItem("currency")
    if (stored === "USD" || stored === "INR") setCurrency(stored)
  }, [])
  useEffect(() => {
    localStorage.setItem("currency", currency)
  }, [currency])
  useEffect(() => {
    if (usdInrRate?.date === todayKey()) return

    let cancelled = false
    fetch("/api/fx/usd-inr")
      .then((response) => (response.ok ? response.json() : null))
      .then((data: unknown) => {
        if (cancelled || !data || typeof data !== "object") return
        const rate = (data as { rate?: unknown }).rate
        const asOf = (data as { asOf?: unknown }).asOf
        const source = (data as { source?: unknown }).source
        if (
          !isValidUsdInrRate(rate) ||
          typeof asOf !== "string" ||
          typeof source !== "string"
        ) {
          return
        }
        const next = { date: todayKey(), rate, asOf, source }
        localStorage.setItem(USD_INR_RATE_CACHE_KEY, JSON.stringify(next))
        setUsdInrRate(next)
        setCurrencyRates({ ...CURRENCY_RATES, INR: rate })
      })
      .catch(() => {})

    return () => {
      cancelled = true
    }
  }, [usdInrRate])
  const fmt = useCallback(
    (v: number) => formatCompact(v, currency, currencyRates),
    [currency, currencyRates]
  )
  const fmtFull = useCallback(
    (v: number) => formatFull(v, currency, currencyRates),
    [currency, currencyRates]
  )
  const barsRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const { resolvedTheme, setTheme } = useTheme()
  const sfx = useCallback(
    <T extends unknown[]>(fn: (...args: T) => void, ...args: T) => {
      if (!muted) fn(...args)
    },
    [muted]
  )

  const allDays = useMemo(() => fillGaps(data.days), [data.days])
  const rangedDays = useMemo(
    () => filterByRange(allDays, range),
    [allDays, range]
  )
  const filteredDays = useMemo(() => {
    if (selectedModels.size === 0) return rangedDays
    return rangedDays.map((d) => {
      const segments = d.segments.filter((s) => selectedModels.has(s.key))
      const total = segments.reduce((s, seg) => s + seg.costUsd, 0)
      return { ...d, segments, total }
    })
  }, [rangedDays, selectedModels])
  const maxCost = useMemo(
    () => Math.max(...filteredDays.map((d) => d.total), 0.01),
    [filteredDays]
  )
  const rangeTotal = useMemo(
    () => filteredDays.reduce((s, d) => s + d.total, 0),
    [filteredDays]
  )
  const streaks = useMemo(() => computeStreaks(filteredDays), [filteredDays])
  const modelStats = useMemo(() => computeModelStats(rangedDays), [rangedDays])
  const metrics = useMemo(
    () => computeUsageMetrics(filteredDays),
    [filteredDays]
  )

  const prevRangeTotal = useMemo(() => {
    if (range === "all") return null
    const n = range === "7d" ? 7 : 30
    const today = new Date()
    today.setUTCHours(0, 0, 0, 0)
    const startCur = new Date(today)
    startCur.setUTCDate(startCur.getUTCDate() - (n - 1))
    const endPrev = new Date(startCur)
    endPrev.setUTCDate(endPrev.getUTCDate() - 1)
    const startPrev = new Date(endPrev)
    startPrev.setUTCDate(startPrev.getUTCDate() - (n - 1))
    const startStr = startPrev.toISOString().slice(0, 10)
    const endStr = endPrev.toISOString().slice(0, 10)
    let total = 0
    for (const d of allDays) {
      if (d.day < startStr || d.day > endStr) continue
      if (selectedModels.size === 0) total += d.total
      else
        for (const seg of d.segments)
          if (selectedModels.has(seg.key)) total += seg.costUsd
    }
    return total
  }, [allDays, range, selectedModels])

  const popDelta = useMemo(() => {
    if (prevRangeTotal === null) return null
    if (prevRangeTotal === 0) return rangeTotal > 0 ? Infinity : 0
    return (rangeTotal - prevRangeTotal) / prevRangeTotal
  }, [prevRangeTotal, rangeTotal])

  const toggleModel = useCallback((key: string) => {
    setSelectedModels((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
    setLocked(null)
    setHovered(null)
  }, [])

  const providers = useMemo(() => {
    const map = new Map<
      string,
      { costUsd: number; tokens: number; unpricedTokens: number }
    >()
    for (const day of filteredDays) {
      for (const seg of day.segments) {
        const p = seg.key.split(":")[0]!
        const cur = map.get(p) ?? { costUsd: 0, tokens: 0, unpricedTokens: 0 }
        cur.costUsd += seg.costUsd
        cur.tokens += tokenCount(seg)
        for (const m of seg.modeTotals) {
          if (m.mode === "unpriced") cur.unpricedTokens += tokenCount(m)
        }
        map.set(p, cur)
      }
    }
    return [...map.entries()]
      .map(([provider, totals]) => ({ provider, ...totals }))
      .filter((p) => p.costUsd >= 0.01 || p.tokens > 0)
      .sort((a, b) => b.costUsd - a.costUsd || b.tokens - a.tokens)
  }, [filteredDays])

  const peakIndex = useMemo(() => {
    let max = 0
    let idx = -1
    for (let i = 0; i < filteredDays.length; i++) {
      if (filteredDays[i]!.total > max) {
        max = filteredDays[i]!.total
        idx = i
      }
    }
    return idx
  }, [filteredDays])

  const activeDays = useMemo(
    () => filteredDays.filter((d) => d.total > 0).length,
    [filteredDays]
  )

  const costPerHour = useMemo(
    () => (activeDays > 0 ? rangeTotal / activeDays / 8 : 0),
    [rangeTotal, activeDays]
  )

  const uniqueModels = useMemo(() => {
    const s = new Set<string>()
    for (const day of filteredDays)
      for (const seg of day.segments)
        if (seg.costUsd > 0 || tokenCount(seg) > 0) s.add(seg.key)
    return s.size
  }, [filteredDays])

  const uniqueSources = useMemo(() => {
    const s = new Set<string>()
    for (const day of filteredDays)
      for (const seg of day.segments)
        for (const t of seg.sourceTotals) s.add(t.source)
    return s.size
  }, [filteredDays])

  const activeIndex = locked ?? hovered
  const activeDay = activeIndex !== null ? filteredDays[activeIndex] : null

  const sorted = useMemo(() => {
    if (!activeDay) return []
    return sortSegmentsByCost(activeDay.segments).slice(0, 8)
  }, [activeDay])

  const resolveIndex = useCallback(
    (clientX: number) => {
      const container = barsRef.current
      if (!container || filteredDays.length === 0) return null
      const rect = container.getBoundingClientRect()
      const x = clientX - rect.left
      const ratio = Math.max(0, Math.min(1, x / rect.width))
      return Math.min(
        Math.floor(ratio * filteredDays.length),
        filteredDays.length - 1
      )
    },
    [filteredDays.length]
  )

  const handleChartMouseMove = useCallback(
    (e: React.MouseEvent) => {
      if (locked !== null) return
      const idx = resolveIndex(e.clientX)
      if (idx === null || idx === hovered) return
      const day = filteredDays[idx]
      sfx(tickSound, day ? Math.min(day.total / maxCost, 1) : 0)
      tickVibrate()
      setHovered(idx)
    },
    [locked, hovered, filteredDays, maxCost, resolveIndex, sfx]
  )

  const handleChartClick = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation()
      const idx = resolveIndex(e.clientX)
      if (idx === null) return
      const isDeselect = locked === idx
      if (isDeselect) {
        sfx(deselectSound)
        deselectVibrate()
      } else {
        sfx(selectSound)
        selectVibrate()
      }
      setLocked(isDeselect ? null : idx)
    },
    [locked, resolveIndex, sfx]
  )

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "Escape") {
        setLocked(null)
        setHovered(null)
        return
      }
      const idx = locked ?? hovered
      if (idx === null) return
      if (e.key === "ArrowLeft" && idx > 0) {
        setLocked(idx - 1)
        e.preventDefault()
      }
      if (e.key === "ArrowRight" && idx < filteredDays.length - 1) {
        setLocked(idx + 1)
        e.preventDefault()
      }
    },
    [locked, hovered, filteredDays.length]
  )

  const isMobile = useIsMobile()
  const [syncedLabel, setSyncedLabel] = useState<string | null>(null)
  useEffect(() => {
    if (!data.lastSynced) return
    const update = () => setSyncedLabel(timeAgo(data.lastSynced!))
    update()
    const id = setInterval(update, 60_000)
    return () => clearInterval(id)
  }, [data.lastSynced])

  // Translate vertical wheel into horizontal scroll across the bar chart, but only
  // while it actually overflows — otherwise let the page scroll normally. Attached
  // manually so preventDefault works (React's onWheel is passive).
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth) return
      const delta =
        Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
      if (delta === 0) return
      el.scrollLeft += delta
      e.preventDefault()
    }
    el.addEventListener("wheel", onWheel, { passive: false })
    return () => el.removeEventListener("wheel", onWheel)
  }, [view])

  // Open on the most recent days (right edge) whenever the chart re-populates.
  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollLeft = el.scrollWidth
  }, [view, range, filteredDays.length])

  const barGap = isMobile ? 4 : 10
  const chartHeight = isMobile ? MOBILE_MAX_HEIGHT : MAX_HEIGHT

  if (data.days.length === 0) {
    return (
      <div className="flex min-h-svh items-center justify-center bg-[#ede8e1] px-6 dark:bg-stone-950">
        <div className="max-w-sm space-y-3 text-center">
          <p className="font-mono text-sm text-stone-700 dark:text-stone-300">
            No usage data synced yet
          </p>
          <p className="font-mono text-xs text-stone-500 dark:text-stone-400">
            Run{" "}
            <code className="bg-stone-200 px-1.5 py-0.5 dark:bg-stone-800">
              bun run sync
            </code>{" "}
            to import local usage
          </p>
        </div>
      </div>
    )
  }

  return (
    <div
      className="relative flex h-svh min-h-svh flex-col overflow-hidden bg-[#ede8e1] dark:bg-stone-950"
      onKeyDown={handleKeyDown}
      onPointerDown={() => {
        sfx(bootSound)
        if (locked !== null) {
          deselectVibrate()
          setLocked(null)
          setHovered(null)
        }
      }}
      tabIndex={0}
    >
      {/* Header */}
      <header className="fixed inset-x-0 top-0 z-50 animate-in px-3 pt-4 pb-2 duration-500 fill-mode-both fade-in slide-in-from-top-2 min-[380px]:px-4 sm:px-6 sm:pt-[30px] sm:pb-3">
        <div className="mx-auto flex max-w-[1178px] items-center justify-between gap-2 sm:gap-4">
          {/* Range + view pills */}
          <div className="flex min-w-0 items-center gap-2 sm:gap-4">
            <div className="flex gap-1.5 sm:gap-2">
              {(["7d", "30d", "all"] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    toggleVibrate()
                    setRange(r)
                    setLocked(null)
                    setHovered(null)
                  }}
                  className={`px-1 font-mono text-[11px] transition-colors duration-200 ${
                    range === r
                      ? "text-stone-800 dark:text-stone-100"
                      : "text-stone-400 hover:text-stone-600 dark:text-stone-600 dark:hover:text-stone-400"
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
            <span className="hidden text-stone-300 sm:inline dark:text-stone-700">
              ·
            </span>
            <div className="flex gap-1.5 sm:gap-2">
              {(["bars", "heatmap", "stats"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-label={v}
                  onClick={(e) => {
                    e.stopPropagation()
                    toggleVibrate()
                    setView(v)
                    setLocked(null)
                    setHovered(null)
                  }}
                  className={`px-1 font-mono text-[11px] transition-colors duration-200 ${
                    view === v
                      ? "text-stone-800 dark:text-stone-100"
                      : "text-stone-400 hover:text-stone-600 dark:text-stone-600 dark:hover:text-stone-400"
                  }`}
                >
                  {v === "heatmap" ? (
                    <>
                      <span className="sm:hidden">map</span>
                      <span className="hidden sm:inline">heatmap</span>
                    </>
                  ) : (
                    v
                  )}
                </button>
              ))}
            </div>
          </div>

          {/* Meta line (center) */}
          <div className="hidden flex-1 items-center justify-center gap-3 font-mono text-[10px] text-stone-400 md:flex md:gap-4 md:text-[11px] dark:text-stone-600">
            <span>{filteredDays.filter((d) => d.total > 0).length} days</span>
            <span className="text-stone-300 dark:text-stone-700">·</span>
            <span>{fmtTokens(metrics.totalTokens)} tokens</span>
            <span className="text-stone-300 dark:text-stone-700">·</span>
            <span>{fmtPct(metrics.pricedCoverage)} priced</span>
            <span className="text-stone-300 dark:text-stone-700">·</span>
            <span>{fmtPct(metrics.cacheShare)} cache</span>
            <span className="text-stone-300 dark:text-stone-700">·</span>
            <span>
              {metrics.costPerMillionTokens === null
                ? "n/a"
                : `${fmt(metrics.costPerMillionTokens)}/mtok`}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
            {data.lastSynced && (
              <span className="hidden font-mono text-[10px] text-stone-400 sm:inline dark:text-stone-600">
                synced {syncedLabel ?? " "}
              </span>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                toggleVibrate()
                setCurrency((c) => (c === "USD" ? "INR" : "USD"))
              }}
              className="font-mono text-[10px] text-stone-400 transition-colors hover:text-stone-600 dark:text-stone-600 dark:hover:text-stone-400"
              title={`switch to ${currency === "USD" ? "INR" : "USD"} · USD/INR ${currencyRates.INR.toFixed(2)}${usdInrRate ? ` · ${usdInrRate.source}` : ""}`}
            >
              {currency === "USD" ? "$" : "₹"}
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                setMuted((m) => !m)
              }}
              className="hidden font-mono text-[10px] text-stone-400 transition-colors hover:text-stone-600 sm:inline-flex dark:text-stone-600 dark:hover:text-stone-400"
              title={muted ? "unmute" : "mute"}
            >
              {muted ? <VolumeOff size={12} /> : <Volume2 size={12} />}
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                toggleVibrate()
                setTheme(resolvedTheme === "dark" ? "light" : "dark")
              }}
              className="font-mono text-[10px] text-stone-400 transition-colors hover:text-stone-600 dark:text-stone-600 dark:hover:text-stone-400"
            >
              {resolvedTheme === "dark" ? "light" : "dark"}
            </button>
            <div className="min-w-0 text-right max-[360px]:hidden">
              <div
                className="flex items-baseline justify-end gap-1.5 text-sm tracking-tight text-stone-800 dark:text-stone-100"
                style={{ fontFamily: "var(--font-display)" }}
              >
                {fmtFull(rangeTotal)}
                {popDelta !== null && (
                  <span
                    className={`font-mono text-[9px] tracking-tight ${
                      popDelta > 0
                        ? "text-amber-700 dark:text-amber-400"
                        : popDelta < 0
                          ? "text-emerald-700 dark:text-emerald-400"
                          : "text-stone-400 dark:text-stone-600"
                    }`}
                    title={`vs previous ${range}`}
                  >
                    {popDelta === Infinity
                      ? "new"
                      : `${popDelta > 0 ? "↑" : popDelta < 0 ? "↓" : "·"} ${Math.abs(popDelta * 100).toFixed(0)}%`}
                  </span>
                )}
              </div>
              {costPerHour > 0 && (
                <div className="font-mono text-[9px] text-stone-400 dark:text-stone-600">
                  ~{fmt(costPerHour)}/hr
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Main content */}
      <div
        className={`flex flex-1 flex-col items-center px-4 sm:px-8 sm:pt-0 sm:pb-0 lg:px-24 ${
          view === "stats"
            ? "justify-start pt-16 pb-5 sm:justify-center"
            : "justify-center pt-12 pb-20"
        }`}
      >
        {/* Meta line — mobile fallback (header has it on md+) */}
        <div
          className="mb-3 flex animate-in flex-wrap justify-center gap-x-2 gap-y-1 font-mono text-[10px] text-stone-400 duration-700 fill-mode-both fade-in min-[380px]:gap-x-3 sm:mb-5 sm:gap-x-4 sm:text-[11px] md:hidden dark:text-stone-600"
          style={{ animationDelay: "200ms" }}
        >
          <span>{filteredDays.filter((d) => d.total > 0).length} days</span>
          <span className="text-stone-300 dark:text-stone-700">·</span>
          <span>{fmtTokens(metrics.totalTokens)} tokens</span>
          <span className="text-stone-300 dark:text-stone-700">·</span>
          <span>{fmtPct(metrics.pricedCoverage)} priced</span>
          <span className="text-stone-300 dark:text-stone-700">·</span>
          <span>{fmtPct(metrics.cacheShare)} cache</span>
        </div>

        {/* Chart area */}
        {view === "stats" ? (
          <div
            key="view-stats"
            className="no-scrollbar grid h-[calc(100dvh-8rem)] min-h-0 w-full max-w-[1200px] animate-in grid-cols-1 content-start gap-3 overflow-y-auto px-0.5 pb-2 duration-300 fill-mode-both fade-in slide-in-from-bottom-1 sm:h-[calc(100dvh-8rem)] sm:gap-4 sm:px-0 sm:pb-0 lg:grid-cols-[minmax(0,1.35fr)_minmax(300px,0.65fr)] lg:gap-8 lg:overflow-hidden"
          >
            <div className="pr-1 lg:min-h-0 lg:overflow-y-auto">
              <StatsPanel
                streaks={streaks}
                modelStats={modelStats}
                metrics={metrics}
                onSelectModel={(k) => {
                  sfx(selectSound)
                  selectVibrate()
                  toggleModel(k)
                }}
                selectedModels={selectedModels}
                fmt={fmt}
                fmtTokens={fmtTokens}
              />
            </div>
            <div className="flex flex-col gap-4 pr-1 sm:gap-5 lg:min-h-0 lg:overflow-y-auto">
              <div className="grid grid-cols-2 gap-x-5 gap-y-2 font-mono text-[10px] text-stone-500 sm:text-[11px] dark:text-stone-500">
                <Metric label="sources" value={uniqueSources.toString()} />
                <Metric label="models" value={uniqueModels.toString()} />
                <Metric
                  label="direct tokens"
                  value={fmtTokens(metrics.directTokens)}
                />
                <Metric
                  label="cache tokens"
                  value={fmtTokens(metrics.cacheTokens)}
                />
                <Metric label="exact spend" value={fmt(metrics.exactCostUsd)} />
                <Metric
                  label="estimated spend"
                  value={fmt(metrics.estimatedCostUsd)}
                />
                <Metric
                  label="output share"
                  value={fmtPct(metrics.outputShare)}
                />
                <Metric
                  label="cache-read share"
                  value={fmtPct(metrics.cacheReadShare)}
                />
              </div>
              {data.hourBuckets && data.hourBuckets.length > 0 && (
                <div className="flex flex-col gap-2">
                  <div className="flex items-baseline justify-between font-mono text-[10px] text-stone-400 dark:text-stone-600">
                    <span>activity by hour</span>
                    <span className="text-[9px]">all-time · UTC</span>
                  </div>
                  <HourHeatmap buckets={data.hourBuckets} fmt={fmt} />
                </div>
              )}
            </div>
          </div>
        ) : view === "heatmap" ? (
          <div
            key="view-heatmap"
            className="w-full max-w-[920px] animate-in overflow-x-auto duration-300 fill-mode-both fade-in slide-in-from-bottom-1"
          >
            <Heatmap
              days={filteredDays}
              activeIndex={activeIndex}
              onHover={(idx) => {
                if (locked !== null) return
                if (idx !== null && idx !== hovered) {
                  const day = filteredDays[idx]
                  sfx(cellSound, day ? Math.min(day.total / maxCost, 1) : 0)
                  tickVibrate()
                }
                setHovered(idx)
              }}
              onClick={(idx) => {
                const isDeselect = locked === idx
                if (isDeselect) {
                  sfx(deselectSound)
                  deselectVibrate()
                } else {
                  sfx(selectSound)
                  selectVibrate()
                }
                setLocked(isDeselect ? null : idx)
              }}
              fmt={fmt}
            />
          </div>
        ) : (
          <div
            key="view-bars"
            ref={scrollRef}
            className="no-scrollbar w-full max-w-[1178px] overflow-x-auto px-3 pt-6 pb-8 sm:px-10"
          >
            <div
              className="relative mx-auto w-fit animate-in cursor-default touch-pan-x duration-300 fill-mode-both fade-in slide-in-from-bottom-1"
              onMouseEnter={() => sfx(enterSound)}
              onMouseMove={handleChartMouseMove}
              onClick={handleChartClick}
              onMouseLeave={() => {
                if (locked === null) {
                  sfx(exitSound)
                  setHovered(null)
                }
              }}
            >
              <div
                ref={barsRef}
                className="relative mx-auto flex w-fit animate-in items-end duration-700 fill-mode-both fade-in slide-in-from-bottom-4"
                style={{ gap: barGap, animationDelay: "400ms" }}
              >
                {filteredDays.map((day, i) => {
                  const dimmed =
                    (hovered !== null || locked !== null) && activeIndex !== i
                  const isActive = i === activeIndex
                  const isPeak = i === peakIndex && day.total > 0
                  const segments = [...day.segments].sort(
                    (a, b) => b.costUsd - a.costUsd
                  )

                  return (
                    <div
                      key={day.day}
                      className="animate-grow-up relative flex flex-col gap-0.5 select-none"
                      style={{ width: 1, animationDelay: `${450 + i * 8}ms` }}
                    >
                      {day.total <= 0 ? (
                        <div
                          className={`h-1 w-full transition-colors duration-150 ${
                            dimmed
                              ? "bg-stone-300 dark:bg-stone-800"
                              : "bg-stone-400 dark:bg-stone-600"
                          }`}
                        />
                      ) : (
                        segments.map((seg) => (
                          <div
                            key={seg.key}
                            className={`w-full transition-colors duration-150 ${
                              dimmed
                                ? isPeak
                                  ? "bg-red-300 dark:bg-red-900"
                                  : "bg-stone-400 dark:bg-stone-700"
                                : isPeak
                                  ? "bg-red-500 dark:bg-red-400"
                                  : "bg-stone-900 dark:bg-stone-100"
                            }`}
                            style={{
                              height: Math.max(
                                1,
                                (seg.costUsd / maxCost) * chartHeight
                              ),
                            }}
                          />
                        ))
                      )}

                      {isActive && (
                        <>
                          <div
                            className="pointer-events-none absolute bottom-0 left-1/2 w-[2px] -translate-x-1/2 bg-amber-500/30 dark:bg-amber-400/25"
                            style={{ height: chartHeight + 20 }}
                          />
                          <div
                            className="pointer-events-none absolute top-full left-1/2 mt-2 -translate-x-1/2 text-center text-[11px] tracking-tight whitespace-nowrap text-stone-500 select-none sm:mt-3 sm:text-[13px] dark:text-stone-400"
                            style={{ fontFamily: "var(--font-display)" }}
                          >
                            {fmtDate(day.day)}
                          </div>
                        </>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        )}

        {/* Active day breakdown */}
        {view !== "stats" && (
          <div className="relative mt-8 h-[140px] sm:mt-10 sm:h-[180px]">
            {sorted.length === 0 && (
              <div className="absolute inset-0 flex items-center justify-center">
                <span className="font-mono text-[10px] whitespace-nowrap text-stone-400/80 dark:text-stone-600/80">
                  hover or tap a {view === "heatmap" ? "cell" : "bar"} for
                  details
                </span>
              </div>
            )}
            <div
              className="flex flex-col gap-1 transition-opacity duration-200 sm:gap-1.5"
              style={{ opacity: sorted.length > 0 ? 1 : 0 }}
            >
              {sorted.map((seg, i) => {
                const unpriced = isUnpricedSegment(seg)
                return (
                  <div
                    key={seg.key}
                    className="flex animate-in items-center whitespace-nowrap fade-in slide-in-from-bottom-1"
                    style={{
                      animationDelay: `${i * 30}ms`,
                      animationFillMode: "both",
                    }}
                  >
                    <span className="inline-flex w-4 justify-center sm:w-5">
                      <ModelIcon
                        model={seg.label}
                        provider={providerFromKey(seg.key)}
                        size={12}
                      />
                    </span>
                    <span
                      className="inline-block w-28 truncate text-[11px] text-stone-700 sm:w-44 sm:text-[13px] dark:text-stone-300"
                      style={{ fontFamily: "var(--font-display)" }}
                    >
                      {displayModel(seg.label)}
                    </span>
                    <span
                      className={`inline-block w-16 text-right font-mono text-[11px] tabular-nums sm:w-20 sm:text-[13px] ${
                        unpriced
                          ? "text-stone-400 dark:text-stone-600"
                          : "text-stone-500 dark:text-stone-400"
                      }`}
                    >
                      {unpriced ? "unpriced" : fmt(seg.costUsd)}
                    </span>
                    <span className="inline-block w-16 text-right font-mono text-[10px] text-stone-400 tabular-nums sm:w-20 sm:text-[12px] dark:text-stone-500">
                      {fmtTokens(
                        seg.input + seg.output + seg.cacheRead + seg.cacheWrite
                      )}
                    </span>
                    <span
                      className="inline-flex w-5 justify-end sm:w-6"
                      title={sourceLabel(seg.source)}
                    >
                      <ProviderIcon name={seg.source} size={11} />
                    </span>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* Mobile sync status */}
        {data.lastSynced && (
          <div className="mt-2 sm:hidden">
            <span className="font-mono text-[10px] text-stone-400 dark:text-stone-600">
              synced {syncedLabel ?? " "}
            </span>
          </div>
        )}
      </div>

      {/* Footer: provider breakdown */}
      <footer
        className={`fixed inset-x-0 bottom-0 animate-in px-4 pt-2 pb-4 duration-500 fill-mode-both fade-in slide-in-from-bottom-2 sm:pt-3 sm:pb-6 ${
          view === "stats" ? "hidden sm:block" : ""
        }`}
        style={{ animationDelay: "800ms" }}
      >
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 sm:gap-x-4">
          {providers.map((p, i) => {
            const providerModels = modelStats
              .filter((m) => m.provider === p.provider)
              .map((m) => m.key)
            const anySelected = providerModels.some((k) =>
              selectedModels.has(k)
            )
            return (
              <button
                key={p.provider}
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  toggleVibrate()
                  setSelectedModels((prev) => {
                    const next = new Set(prev)
                    const allSelected = providerModels.every((k) => next.has(k))
                    if (allSelected) {
                      for (const k of providerModels) next.delete(k)
                    } else {
                      for (const k of providerModels) next.add(k)
                    }
                    return next
                  })
                  setLocked(null)
                  setHovered(null)
                }}
                className={`inline-flex items-center gap-1 transition-opacity sm:gap-1.5 ${
                  selectedModels.size > 0 && !anySelected
                    ? "opacity-40 hover:opacity-70"
                    : "hover:opacity-80"
                }`}
              >
                <ProviderIcon name={p.provider} size={11} />
                <span
                  className="text-[10px] text-stone-400 sm:text-[11px] dark:text-stone-600"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  {p.provider}
                </span>
                <span className="font-mono text-[10px] text-stone-500 sm:text-[11px] dark:text-stone-500">
                  {p.costUsd === 0 && p.unpricedTokens > 0
                    ? "unpriced"
                    : fmt(p.costUsd)}
                </span>
                {i < providers.length - 1 && (
                  <span className="ml-1 hidden text-stone-300 sm:ml-3 sm:inline dark:text-stone-700">
                    ·
                  </span>
                )}
              </button>
            )
          })}
          {selectedModels.size > 0 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                setSelectedModels(new Set())
              }}
              className="font-mono text-[10px] text-stone-400 underline underline-offset-2 sm:text-[11px] dark:text-stone-600"
            >
              clear filter
            </button>
          )}
        </div>
      </footer>
    </div>
  )
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2 border-b border-stone-300/70 pb-1 dark:border-stone-800">
      <span className="text-stone-400 dark:text-stone-600">{label}</span>
      <span className="text-stone-700 dark:text-stone-300">{value}</span>
    </div>
  )
}
