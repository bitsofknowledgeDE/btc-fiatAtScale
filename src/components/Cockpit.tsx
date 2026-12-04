import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Bitcoin, Printer, RotateCcw } from 'lucide-react';
import { BokDataNotice } from '../../../../CI/web/BokDataNotice';
import { BokScrubInput } from '../../../../CI/web/BokScrubInput';
import { BokShareDropdown, type ShareCardSpec } from '../../../../CI/web/BokShareDropdown';
import { BokSlidingTabs, type BokSlidingTabItem } from '../../../../CI/web/BokSlidingTabs';
import { SupplyScaleChart } from './SupplyScaleChart';
import { useLiveRace } from '../context/LiveRaceContext';
import { useBtcNetwork } from '../context/BtcNetworkContext';
import { useBtcPrice } from '../context/BtcPriceContext';
import {
  DEFAULT_M2_GROWTH_PCT,
  HISTORY_START_YEAR,
  LATEST_REPORTED_YEAR,
  SUPPLY_TABLE_END_YEAR,
  USD_PRINTED_PER_SECOND,
} from '../data/supplyData';
import {
  DEFAULT_START_YEAR,
  MAX_START_YEAR,
  formatPerCoin,
  formatTrillions,
  type ScenarioMetrics,
} from '../lib/scenario';

const GROWTH_MIN = 0;
const GROWTH_MAX = 12;
const GROWTH_STEP = 0.1;

type WindowPreset = '1971' | '2009' | '1960' | 'custom';
type GrowthPreset = 'tight' | 'trend' | 'rapid' | 'custom';

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function useAnimatedNumber(target: number, durationMs = 260): number {
  const [display, setDisplay] = useState(target);
  const currentRef = useRef(target);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const from = currentRef.current;
    if (reducedMotion || Math.abs(target - from) < 1e-6) {
      currentRef.current = target;
      setDisplay(target);
      return;
    }

    const startTime = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / durationMs);
      const next = from + (target - from) * easeOutCubic(t);
      currentRef.current = next;
      setDisplay(next);
      if (t < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        rafRef.current = null;
        currentRef.current = target;
        setDisplay(target);
      }
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [target, durationMs]);

  return display;
}

interface CockpitProps {
  startYear: number;
  horizon: number;
  growth: number;
  onStartYearChange: (year: number) => void;
  onHorizonChange: (year: number) => void;
  onGrowthChange: (pct: number) => void;
  onReset: () => void;
  scenario: ScenarioMetrics;
  shareText: string;
  shareUrl: string;
  shareCard: ShareCardSpec;
}

export function Cockpit({
  startYear,
  horizon,
  growth,
  onStartYearChange,
  onHorizonChange,
  onGrowthChange,
  onReset,
  scenario,
  shareText,
  shareUrl,
  shareCard,
}: CockpitProps) {
  const { emission } = useBtcNetwork();
  const { loading: priceLoading, refetch: refetchPrice } = useBtcPrice();
  const {
    elapsed,
    btcMined,
    ratio,
    priceAvailable,
    btcPriceUsd,
    usdPrintedSinceLoad,
    formatUsd,
    counterAnchorRef,
  } = useLiveRace();

  const animatedPerCoin = useAnimatedNumber(scenario.perCoinThen, 240);

  const isDefault =
    startYear === DEFAULT_START_YEAR &&
    horizon === SUPPLY_TABLE_END_YEAR &&
    Math.abs(growth - DEFAULT_M2_GROWTH_PCT) < 0.05;

  const activeWindow: WindowPreset =
    startYear === 1971 && horizon === SUPPLY_TABLE_END_YEAR
      ? '1971'
      : startYear === 2009 && horizon === SUPPLY_TABLE_END_YEAR
        ? '2009'
        : startYear === 1960 && horizon === SUPPLY_TABLE_END_YEAR
          ? '1960'
          : 'custom';

  const windowTabs = useMemo<readonly BokSlidingTabItem<WindowPreset>[]>(() => {
    const base: BokSlidingTabItem<WindowPreset>[] = [
      { value: '1971', label: '1971+' },
      { value: '2009', label: '2009+' },
      { value: '1960', label: '1960+' },
    ];
    if (activeWindow === 'custom') {
      base.push({ value: 'custom', label: 'Custom' });
    }
    return base;
  }, [activeWindow]);

  const handleWindowTabChange = (preset: WindowPreset) => {
    if (preset === '1971') {
      onStartYearChange(1971);
      onHorizonChange(SUPPLY_TABLE_END_YEAR);
    } else if (preset === '2009') {
      onStartYearChange(2009);
      onHorizonChange(SUPPLY_TABLE_END_YEAR);
    } else if (preset === '1960') {
      onStartYearChange(1960);
      onHorizonChange(SUPPLY_TABLE_END_YEAR);
    }
  };

  const activeGrowthPreset: GrowthPreset =
    Math.abs(growth - 3) < 0.05
      ? 'tight'
      : Math.abs(growth - DEFAULT_M2_GROWTH_PCT) < 0.05
        ? 'trend'
        : Math.abs(growth - 8.5) < 0.05
          ? 'rapid'
          : 'custom';

  const growthTabs = useMemo<readonly BokSlidingTabItem<GrowthPreset>[]>(() => {
    const base: BokSlidingTabItem<GrowthPreset>[] = [
      { value: 'tight', label: '3% Tight' },
      { value: 'trend', label: `${DEFAULT_M2_GROWTH_PCT}% Trend` },
      { value: 'rapid', label: '8.5% Rapid' },
    ];
    if (activeGrowthPreset === 'custom') {
      base.push({ value: 'custom', label: 'Custom' });
    }
    return base;
  }, [activeGrowthPreset]);

  const handleGrowthTabChange = (preset: GrowthPreset) => {
    if (preset === 'tight') onGrowthChange(3);
    else if (preset === 'trend') onGrowthChange(DEFAULT_M2_GROWTH_PCT);
    else if (preset === 'rapid') onGrowthChange(8.5);
  };

  const growthFillPct = Math.max(
    0,
    Math.min(100, ((growth - GROWTH_MIN) / (GROWTH_MAX - GROWTH_MIN)) * 100),
  );

  const stats = [
    {
      label: `USD M2 in ${horizon}`,
      value: formatTrillions(scenario.m2Then),
      sub: `${scenario.multiple.toFixed(1)}× today's ${formatTrillions(scenario.m2Now)}`,
      tone: 'fiat' as const,
    },
    {
      label: `Bitcoin supply in ${horizon}`,
      value: `${scenario.btcThen.toFixed(2)}M`,
      sub: `${scenario.capShare.toFixed(1)}% of the 21M cap`,
      tone: 'bitcoin' as const,
    },
    {
      label: `M2 per bitcoin in ${horizon}`,
      value: formatPerCoin(scenario.perCoinThen),
      sub: `today ${formatPerCoin(scenario.perCoinNow)}`,
      tone: 'neutral' as const,
    },
  ];

  return (
    <section
      aria-labelledby="cockpit-heading"
      className="container-custom pb-8 pt-4 sm:pt-6"
      id="cockpit"
    >
      <div className="bok-card p-4 sm:p-6">
        {/* Compact Hero Headline */}
        <div className="mb-4 flex flex-col gap-1.5">
          <p className="section-kicker !mb-0">
            <span className="num">01</span>
            <span className="label">Money supply vs 21 million</span>
          </p>
          <h1
            id="cockpit-heading"
            className="font-heading text-xl font-extrabold tracking-tight text-bok-text sm:text-2xl lg:text-3xl"
          >
            See how far the dollar supply runs ahead of Bitcoin&rsquo;s fixed{' '}
            <span className="text-bitcoin-orange">21 million</span>
          </h1>
          <p className="max-w-2xl text-xs text-bok-muted sm:text-sm">
            Compare Federal Reserve M2 growth against Bitcoin&rsquo;s deterministic issuance schedule. Drag the growth rate or window to see implied M2 per bitcoin.
          </p>
        </div>

        {/* Row 1: Verdict Header */}
        <div className="flex flex-col gap-3 border-b border-bok-border pb-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
            <div className="flex items-baseline gap-2.5">
              <span className="font-heading text-3xl font-extrabold tabular-nums tracking-tight text-bitcoin-orange sm:text-5xl">
                {formatPerCoin(animatedPerCoin)}
              </span>
              <span className="text-xs font-bold uppercase tracking-wider text-bok-muted sm:text-sm">
                M2 / BTC in {horizon}
              </span>
            </div>

            <span className="inline-flex items-center rounded-full bg-bok-emerald/15 px-2.5 py-0.5 text-xs font-bold tabular-nums text-bok-emerald sm:text-sm">
              {scenario.multiple.toFixed(1)}× M2
            </span>

            <div className="inline-flex items-center gap-1.5 rounded-full border border-bok-border bg-bok-surface px-3 py-1 text-xs">
              <span className="h-2 w-2 rounded-full bg-series-3" />
              <span className="text-bok-muted">USD M2</span>
              <span className="font-extrabold tabular-nums text-series-3">
                {formatTrillions(scenario.m2Then)}
              </span>
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-full border border-bok-border bg-bok-surface px-3 py-1 text-xs">
              <span className="h-2 w-2 rounded-full bg-bitcoin-orange" />
              <span className="text-bok-muted">BTC Supply</span>
              <span className="font-extrabold tabular-nums text-bok-text">
                {scenario.btcThen.toFixed(2)}M / 21M
              </span>
            </div>

            {priceAvailable && (
              <div className="inline-flex items-center gap-1.5 rounded-full border border-bok-emerald/35 bg-bok-emerald/10 px-2.5 py-1 text-xs font-bold tabular-nums text-bok-emerald">
                <span className="h-1.5 w-1.5 rounded-full bg-bok-emerald animate-pulse" />
                <span>BTC ${Math.round(btcPriceUsd).toLocaleString('en-US')}</span>
              </div>
            )}
          </div>

          <div className="stage-controls flex items-center self-start lg:self-auto">
            <div className="max-w-full overflow-x-auto no-scrollbar">
              <BokSlidingTabs
                items={windowTabs}
                value={activeWindow}
                onChange={handleWindowTabChange}
                size="sm"
                ariaLabel="Chart window preset"
                idPrefix="fiatscale-window"
              />
            </div>
          </div>
        </div>

        {/* Top Control Deck directly ABOVE SupplyScaleChart */}
        <div className="stage-controls mt-4 rounded-xl border border-bok-border bg-bok-surface/60 px-3.5 py-3">
          {/* Sub-row A: Primary horizontal range scrubber */}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
            <div className="flex items-center justify-between gap-2 sm:contents">
              <label
                htmlFor="m2-growth-slider"
                className="shrink-0 text-xs font-bold uppercase tracking-wider text-bok-muted"
              >
                USD M2 Growth
              </label>
              <span className="shrink-0 rounded-md border border-bok-border bg-bok-card px-2.5 py-1 text-xs font-extrabold tabular-nums text-bok-text sm:order-3">
                {growth.toFixed(1)}%/yr
              </span>
            </div>
            <div className="min-w-0 flex-1 py-1 sm:order-2">
              <input
                id="m2-growth-slider"
                type="range"
                min={GROWTH_MIN}
                max={GROWTH_MAX}
                step={GROWTH_STEP}
                value={growth}
                onChange={(e) => onGrowthChange(parseFloat(e.target.value))}
                aria-label="USD M2 annual growth rate"
                className="range-slider w-full"
                style={{ '--fill-percent': `${growthFillPct}%` } as CSSProperties}
              />
            </div>
          </div>

          {/* Sub-row B: Scenario tabs + Unity-style BokScrubInput controls */}
          <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-bok-border/60 pt-2.5">
            <div className="max-w-full overflow-x-auto no-scrollbar">
              <BokSlidingTabs
                items={growthTabs}
                value={activeGrowthPreset}
                onChange={handleGrowthTabChange}
                size="sm"
                ariaLabel="M2 growth scenario preset"
                idPrefix="fiatscale-growth"
              />
            </div>

            <BokScrubInput
              id="scrub-start-year"
              label="Start"
              value={startYear}
              onChange={(v) => onStartYearChange(Math.min(Math.round(v), horizon - 5))}
              min={HISTORY_START_YEAR}
              max={Math.min(MAX_START_YEAR, horizon - 5)}
              step={1}
              integerOnly
            />

            <BokScrubInput
              id="scrub-horizon-year"
              label="Horizon"
              value={horizon}
              onChange={(v) => onHorizonChange(Math.max(Math.round(v), startYear + 5))}
              min={Math.max(LATEST_REPORTED_YEAR + 1, startYear + 5)}
              max={SUPPLY_TABLE_END_YEAR}
              step={1}
              integerOnly
            />

            <BokScrubInput
              id="scrub-m2-growth"
              label="M2 Rate"
              value={growth}
              onChange={onGrowthChange}
              min={GROWTH_MIN}
              max={GROWTH_MAX}
              step={GROWTH_STEP}
              suffix="%/yr"
            />

            {!isDefault && (
              <button
                type="button"
                onClick={onReset}
                className="inline-flex items-center gap-1.5 rounded-full border border-bok-border bg-bok-card px-2.5 py-1 text-xs font-bold text-bok-muted transition-colors hover:border-bitcoin-orange/40 hover:text-bitcoin-orange"
              >
                <RotateCcw className="h-3 w-3" strokeWidth={2} />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>

        {/* Centerpiece Legend + Chart */}
        <div className="mb-2 mt-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <span className="flex items-center gap-2 text-xs text-bok-text sm:text-sm">
              <span className="h-2.5 w-2.5 rounded-full bg-series-3" />
              USD M2 (FRED)
            </span>
            <span className="flex items-center gap-2 text-xs text-bok-text sm:text-sm">
              <span className="h-2.5 w-2.5 rounded-full bg-bitcoin-orange" />
              Bitcoin supply
            </span>
            <span className="flex items-center gap-2 text-xs text-bok-muted sm:text-sm">
              <span className="h-0.5 w-4 border-t-2 border-dashed border-bok-muted" />
              Scenario ({growth.toFixed(1)}%/yr)
            </span>
          </div>
          <span className="text-xs tabular-nums text-bok-muted">
            {horizon - LATEST_REPORTED_YEAR} years out
          </span>
        </div>

        <SupplyScaleChart startYear={startYear} endYear={horizon} growthPct={growth} />

        {/* Summary KPI Strip */}
        <div className="mt-4 grid grid-cols-1 gap-3 border-t border-bok-border pt-4 sm:grid-cols-3">
          {stats.map((stat) => (
            <div key={stat.label} className="rounded-xl border border-bok-border/70 bg-bok-surface/50 p-3">
              <p className="text-xs text-bok-muted">{stat.label}</p>
              <p
                className={`data-metric mt-0.5 ${
                  stat.tone === 'fiat'
                    ? 'text-series-3'
                    : stat.tone === 'bitcoin'
                      ? 'text-bitcoin-orange'
                      : 'text-bok-text'
                }`}
              >
                {stat.value}
              </p>
              <p className="mt-0.5 text-xs tabular-nums text-bok-muted">{stat.sub}</p>
            </div>
          ))}
        </div>

        {/* Contextual Share Scenario Dropdown */}
        <div className="mt-4 flex items-center justify-between gap-2 border-t border-bok-border pt-4">
          <span className="text-xs font-semibold uppercase tracking-wider text-bok-muted">
            Share this scenario
          </span>
          <BokShareDropdown
            contextId="m2-scenario"
            contextLabel={`${horizon} M2 Scenario`}
            label="Share Scenario"
            tone="subtle"
            text={shareText}
            url={shareUrl}
            card={shareCard}
            lang="en"
          />
        </div>
      </div>

      {/* Live Counter Bar */}
      <div ref={counterAnchorRef} className="bok-card mt-4 p-4 sm:p-5">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="font-heading text-xs font-extrabold uppercase tracking-[0.14em] text-bok-muted sm:text-sm">
            Since you opened this page
          </h2>
          <span className="text-xs tabular-nums text-bok-muted">{elapsed}s</span>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 sm:items-center">
          <div>
            <p className="flex items-center gap-1.5 text-xs font-semibold text-series-3">
              <Printer className="h-3.5 w-3.5" strokeWidth={1.75} />
              USD printed
            </p>
            <p className="mt-1 text-xl font-bold tabular-nums text-series-3 sm:text-2xl">
              ${formatUsd(usdPrintedSinceLoad)}
            </p>
            <p className="mt-0.5 text-xs tabular-nums text-bok-muted">
              +${USD_PRINTED_PER_SECOND.toLocaleString('en-US')}/sec
            </p>
          </div>

          <div>
            <p className="flex items-center gap-1.5 text-xs font-semibold text-bitcoin-orange">
              <Bitcoin className="h-3.5 w-3.5" strokeWidth={1.75} />
              BTC mined
            </p>
            <p className="mt-1 text-xl font-bold tabular-nums text-bitcoin-orange sm:text-2xl">
              {btcMined.toFixed(6)}
            </p>
            <p className="mt-0.5 text-xs tabular-nums text-bok-muted">
              ~{Math.round(emission.satsPerSecond).toLocaleString('en-US')} sats/sec
            </p>
          </div>

          <div className="border-t border-bok-border pt-3 sm:border-l sm:border-t-0 sm:pl-4 sm:pt-0">
            {priceAvailable ? (
              <p className="text-sm text-bok-text">
                <span className="font-bold tabular-nums text-series-3">
                  {ratio > 0 ? `${ratio.toLocaleString('en-US')}×` : '—'}
                </span>{' '}
                more USD printed than BTC mined, measured in bitcoin at $
                {Math.round(btcPriceUsd).toLocaleString('en-US')}
              </p>
            ) : priceLoading ? (
              <p className="text-sm text-bok-muted">Loading the live bitcoin price…</p>
            ) : (
              <BokDataNotice lang="en" onRetry={refetchPrice}>
                <p style={{ margin: 0 }}>
                  The live bitcoin price is not reachable right now, so the BTC-equivalent
                  comparison is hidden rather than shown with an old price. The dollar and
                  bitcoin counters above are unaffected.
                </p>
              </BokDataNotice>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

export default Cockpit;
