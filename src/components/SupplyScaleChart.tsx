import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { chartColor, useChartThemeVersion } from '../lib/chart-colors';
import {
  BITCOIN_MAX_SUPPLY,
  LATEST_REPORTED_YEAR,
  btcSupplyMillionsAt,
  currentFractionalYear,
  m2TrillionsAt,
} from '../data/supplyData';

const BTC_GENESIS_YEAR = 2009;
const BTC_CAP_MILLIONS = BITCOIN_MAX_SUPPLY / 1e6;
const SAMPLE_COUNT = 56;
const SPRING_STIFFNESS = 120;
const SPRING_DAMPING = 15;
const TERMINAL_PILL_GAP = 24;

interface SupplyScaleChartProps {
  startYear: number;
  endYear: number;
  growthPct: number;
}

interface Point {
  year: number;
  m2: number;
  btc: number | null;
}

interface SpringSample {
  year: number;
  m2: number;
  btc: number | null;
}

function niceCeil(value: number): number {
  if (value <= 0) return 1;
  const magnitude = Math.pow(10, Math.floor(Math.log10(value)));
  const steps = [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 7.5, 10];
  for (const step of steps) {
    if (value <= step * magnitude) return step * magnitude;
  }
  return 10 * magnitude;
}

function formatTrillions(value: number): string {
  if (value >= 100) return `$${Math.round(value).toLocaleString('en-US')}T`;
  if (value >= 10) return `$${value.toFixed(0)}T`;
  if (value >= 1) return `$${value.toFixed(1)}T`;
  return `$${value.toFixed(2)}T`;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Container width, so the chart can draw at 1:1 px instead of scaling text. */
function useElementWidth<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const update = () => setWidth(node.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return { ref, width };
}

/**
 * The cockpit key visual: USD M2 against Bitcoin's circulating supply and its
 * 21 million cap. Axes rescale immediately while curves, area wedges, and
 * terminal pills animate with an underdamped spring (respecting reduced motion).
 */
export function SupplyScaleChart({ startYear, endYear, growthPct }: SupplyScaleChartProps) {
  const themeVersion = useChartThemeVersion();
  const clipId = useId();
  const { ref, width } = useElementWidth<HTMLDivElement>();
  const [hoverYear, setHoverYear] = useState<number | null>(null);

  const compact = width > 0 && width < 520;
  const height = Math.round(Math.max(250, Math.min(430, (width || 640) * 0.58)));
  const pad = {
    top: 20,
    right: compact ? 40 : 54,
    bottom: 28,
    left: compact ? 44 : 56,
  };
  const plotW = Math.max(10, (width || 640) - pad.left - pad.right);
  const plotH = Math.max(10, height - pad.top - pad.bottom);

  // Exact integer-year points for hover readout and axis scaling
  const points = useMemo<Point[]>(() => {
    const out: Point[] = [];
    for (let year = startYear; year <= endYear; year++) {
      out.push({
        year,
        m2: m2TrillionsAt(year, growthPct),
        btc: year >= BTC_GENESIS_YEAR ? btcSupplyMillionsAt(year) : null,
      });
    }
    return out;
  }, [startYear, endYear, growthPct]);

  const targetSamples = useMemo<SpringSample[]>(() => {
    const span = Math.max(1, endYear - startYear);
    const out: SpringSample[] = [];
    for (let i = 0; i < SAMPLE_COUNT; i++) {
      const year = startYear + (i / (SAMPLE_COUNT - 1)) * span;
      out.push({
        year,
        m2: m2TrillionsAt(year, growthPct),
        btc: year >= BTC_GENESIS_YEAR ? btcSupplyMillionsAt(year) : null,
      });
    }
    return out;
  }, [startYear, endYear, growthPct]);

  const maxM2 = useMemo(
    () => niceCeil(Math.max(...points.map((p) => p.m2))),
    [points],
  );

  // Spring animation over sampled M2 values so curves/wedges glide smoothly
  const [animM2, setAnimM2] = useState<number[]>(() => targetSamples.map((s) => s.m2));
  const animM2Ref = useRef<number[]>(targetSamples.map((s) => s.m2));
  const velM2Ref = useRef<number[]>(new Array(SAMPLE_COUNT).fill(0));
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const targets = targetSamples.map((s) => s.m2);

    if (prefersReducedMotion()) {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      animM2Ref.current = targets;
      velM2Ref.current = new Array(SAMPLE_COUNT).fill(0);
      setAnimM2(targets);
      return;
    }

    if (animM2Ref.current.length !== SAMPLE_COUNT) {
      animM2Ref.current = [...targets];
      velM2Ref.current = new Array(SAMPLE_COUNT).fill(0);
      setAnimM2(targets);
      return;
    }

    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    const dispThreshold = Math.max(1e-4, 0.0005 * maxM2);
    const velThreshold = Math.max(1e-4, 0.001 * maxM2);
    let lastTs = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.032, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const cur = animM2Ref.current;
      const vel = velM2Ref.current;
      const next = new Array<number>(SAMPLE_COUNT);
      const nextVel = new Array<number>(SAMPLE_COUNT);
      let settled = true;

      for (let i = 0; i < SAMPLE_COUNT; i++) {
        const target = targets[i];
        let p = cur[i] ?? target;
        let v = vel[i] ?? 0;

        const force = (target - p) * SPRING_STIFFNESS - v * SPRING_DAMPING;
        v += force * dt;
        p += v * dt;

        if (p < 0) {
          p = 0;
          if (v < 0) v = 0;
        }

        if (Math.abs(target - p) > dispThreshold || Math.abs(v) > velThreshold) {
          settled = false;
        } else {
          p = target;
          v = 0;
        }

        next[i] = p;
        nextVel[i] = v;
      }

      animM2Ref.current = next;
      velM2Ref.current = nextVel;
      setAnimM2(next);

      if (!settled) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        rafRef.current = null;
      }
    };

    rafRef.current = requestAnimationFrame(step);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [targetSamples, maxM2]);

  const animatedPoints = useMemo<SpringSample[]>(
    () =>
      targetSamples.map((sample, i) => ({
        year: sample.year,
        m2: animM2[i] ?? sample.m2,
        btc: sample.btc,
      })),
    [targetSamples, animM2],
  );

  const x = useCallback(
    (year: number) =>
      pad.left + ((year - startYear) / Math.max(1, endYear - startYear)) * plotW,
    [pad.left, startYear, endYear, plotW],
  );
  const yM2 = useCallback(
    (value: number) => pad.top + plotH - (value / maxM2) * plotH,
    [pad.top, plotH, maxM2],
  );
  const yBtc = useCallback(
    (value: number) => pad.top + plotH - (value / BTC_CAP_MILLIONS) * plotH,
    [pad.top, plotH],
  );

  const splitYear = Math.min(Math.max(LATEST_REPORTED_YEAR, startYear), endYear);

  const { reported, scenario } = useMemo(() => {
    const rep: SpringSample[] = [];
    const scen: SpringSample[] = [];

    for (const p of animatedPoints) {
      if (p.year <= splitYear) rep.push(p);
      if (p.year >= splitYear) scen.push(p);
    }

    if (splitYear > startYear && splitYear < endYear) {
      const splitM2 = m2TrillionsAt(splitYear, growthPct);
      const splitBtc = splitYear >= BTC_GENESIS_YEAR ? btcSupplyMillionsAt(splitYear) : null;
      const anchor: SpringSample = { year: splitYear, m2: splitM2, btc: splitBtc };
      if (rep.length === 0 || rep[rep.length - 1].year < splitYear) {
        rep.push(anchor);
      }
      if (scen.length === 0 || scen[0].year > splitYear) {
        scen.unshift(anchor);
      }
    }

    return { reported: rep, scenario: scen };
  }, [animatedPoints, splitYear, startYear, endYear, growthPct]);

  const linePath = (
    rows: SpringSample[],
    value: (p: SpringSample) => number | null,
    yScale: (v: number) => number,
  ) => {
    let d = '';
    let open = false;
    for (const p of rows) {
      const v = value(p);
      if (v == null) {
        open = false;
        continue;
      }
      d += `${open ? 'L' : 'M'}${x(p.year).toFixed(1)},${yScale(v).toFixed(1)} `;
      open = true;
    }
    return d.trim();
  };

  const areaPath = (rows: SpringSample[]) => {
    if (rows.length < 2) return '';
    const base = pad.top + plotH;
    const top = rows
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.year).toFixed(1)},${yM2(p.m2).toFixed(1)}`)
      .join(' ');
    return `${top} L${x(rows[rows.length - 1].year).toFixed(1)},${base.toFixed(1)} L${x(rows[0].year).toFixed(1)},${base.toFixed(1)} Z`;
  };

  const yTicks = useMemo(() => {
    const count = 4;
    return Array.from({ length: count + 1 }, (_, i) => (maxM2 / count) * i);
  }, [maxM2]);

  const xTicks = useMemo(() => {
    const span = endYear - startYear;
    const stride = span > 70 ? 20 : span > 40 ? 10 : span > 18 ? 5 : 2;
    const ticks: number[] = [];
    const first = Math.ceil(startYear / stride) * stride;
    for (let year = first; year <= endYear; year += stride) ticks.push(year);
    if (ticks[0] !== startYear) ticks.unshift(startYear);
    if (ticks[ticks.length - 1] !== endYear) ticks.push(endYear);
    return ticks;
  }, [startYear, endYear]);

  const today = currentFractionalYear();
  const todayInRange = today >= startYear && today <= endYear;
  const hovered = hoverYear == null ? null : points.find((p) => p.year === hoverYear) ?? null;

  const handlePointer = useCallback(
    (e: React.PointerEvent<SVGRectElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      const ratio = (e.clientX - rect.left) / Math.max(1, rect.width);
      const year = Math.round(startYear + ratio * (endYear - startYear));
      setHoverYear(Math.min(endYear, Math.max(startYear, year)));
    },
    [startYear, endYear],
  );

  // Re-evaluate token colors whenever themeVersion updates
  const colors = useMemo(
    () => ({
      fiat: chartColor.fiat(),
      fiatFillTop: chartColor.fiat(0.24),
      fiatFillScenarioTop: chartColor.fiat(0.11),
      fiatFillZero: chartColor.fiat(0),
      bitcoin: chartColor.bitcoin(),
      bitcoinCapLine: chartColor.bitcoin(0.45),
      grid: chartColor.grid(),
      axis: chartColor.axis(),
      tracker: chartColor.text(0.28),
      card: chartColor.card(),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [themeVersion],
  );

  const lastAnimated = animatedPoints[animatedPoints.length - 1];
  const terminalPills = useMemo(() => {
    if (!lastAnimated) return null;
    const rawM2Y = yM2(lastAnimated.m2);
    const rawBtcY = lastAnimated.btc != null ? yBtc(lastAnimated.btc) : null;

    let m2Y = Math.max(pad.top + 12, Math.min(pad.top + plotH - 12, rawM2Y));
    let btcY =
      rawBtcY != null
        ? Math.max(pad.top + 12, Math.min(pad.top + plotH - 12, rawBtcY))
        : null;

    if (btcY != null && Math.abs(m2Y - btcY) < TERMINAL_PILL_GAP) {
      if (m2Y <= btcY) {
        m2Y = Math.max(pad.top + 12, btcY - TERMINAL_PILL_GAP);
        btcY = Math.min(pad.top + plotH - 12, m2Y + TERMINAL_PILL_GAP);
      } else {
        btcY = Math.max(pad.top + 12, m2Y - TERMINAL_PILL_GAP);
        m2Y = Math.min(pad.top + plotH - 12, btcY + TERMINAL_PILL_GAP);
      }
    }

    return {
      endX: x(endYear),
      m2DotY: rawM2Y,
      m2PillY: m2Y,
      m2Label: formatTrillions(lastAnimated.m2),
      btcDotY: rawBtcY,
      btcPillY: btcY,
      btcLabel: lastAnimated.btc != null ? `${lastAnimated.btc.toFixed(1)}M` : null,
    };
  }, [lastAnimated, yM2, yBtc, pad.top, plotH, x, endYear]);

  const tooltipLeft = hovered
    ? Math.min(Math.max(x(hovered.year) - 82, 4), Math.max(4, (width || 640) - 172))
    : 0;

  return (
    <div ref={ref} className="relative w-full">
      <svg
        width={width || '100%'}
        height={height}
        role="img"
        aria-label={`US dollar M2 and Bitcoin supply, ${startYear} to ${endYear}`}
      >
        <defs>
          <linearGradient id={`fiatFill-${clipId}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={colors.fiatFillTop} />
            <stop offset="100%" stopColor={colors.fiatFillZero} />
          </linearGradient>
          <linearGradient id={`fiatFillScenario-${clipId}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={colors.fiatFillScenarioTop} />
            <stop offset="100%" stopColor={colors.fiatFillZero} />
          </linearGradient>
          <clipPath id={clipId}>
            <rect
              x={pad.left - 3}
              y={pad.top - 10}
              width={plotW + 6}
              height={plotH + 14}
            />
          </clipPath>
        </defs>

        {/* Horizontal grid + left axis (USD M2) */}
        {yTicks.map((tick) => (
          <g key={`y-${tick}`}>
            <line
              x1={pad.left}
              x2={pad.left + plotW}
              y1={yM2(tick)}
              y2={yM2(tick)}
              stroke={colors.grid}
              strokeDasharray={tick === 0 ? undefined : '3 3'}
            />
            <text
              x={pad.left - 8}
              y={yM2(tick) + 4}
              textAnchor="end"
              fontSize={compact ? 9 : 11}
              fill={colors.axis}
            >
              {tick === 0 ? '0' : formatTrillions(tick)}
            </text>
          </g>
        ))}

        {/* Right axis (BTC supply) */}
        {[0, 7, 14, 21].map((tick) => (
          <text
            key={`btc-${tick}`}
            x={pad.left + plotW + 8}
            y={yBtc(tick) + 4}
            fontSize={compact ? 9 : 11}
            fill={colors.bitcoin}
          >
            {tick}M
          </text>
        ))}

        {/* 21M cap */}
        <line
          x1={pad.left}
          x2={pad.left + plotW}
          y1={yBtc(BTC_CAP_MILLIONS)}
          y2={yBtc(BTC_CAP_MILLIONS)}
          stroke={colors.bitcoinCapLine}
          strokeDasharray="2 4"
        />
        <text
          x={pad.left + 6}
          y={yBtc(BTC_CAP_MILLIONS) + (compact ? 12 : 14)}
          fontSize={compact ? 9 : 11}
          fontWeight={700}
          fill={colors.bitcoin}
        >
          21M cap
        </text>

        {/* X axis */}
        {xTicks.map((tick) => (
          <text
            key={`x-${tick}`}
            x={x(tick)}
            y={pad.top + plotH + 18}
            textAnchor="middle"
            fontSize={compact ? 9 : 11}
            fill={colors.axis}
          >
            {tick}
          </text>
        ))}

        {/* Clipped curves & wedges */}
        <g clipPath={`url(#${clipId})`}>
          <path d={areaPath(reported)} fill={`url(#fiatFill-${clipId})`} />
          <path d={areaPath(scenario)} fill={`url(#fiatFillScenario-${clipId})`} />
          <path
            d={linePath(reported, (p) => p.m2, yM2)}
            fill="none"
            stroke={colors.fiat}
            strokeWidth={2.5}
            strokeLinecap="round"
          />
          <path
            d={linePath(scenario, (p) => p.m2, yM2)}
            fill="none"
            stroke={colors.fiat}
            strokeWidth={2.5}
            strokeDasharray="6 5"
            strokeLinecap="round"
          />

          <path
            d={linePath(animatedPoints, (p) => p.btc, yBtc)}
            fill="none"
            stroke={colors.bitcoin}
            strokeWidth={2.75}
            strokeLinecap="round"
          />
        </g>

        {/* Today marker, derived from the clock */}
        {todayInRange && (
          <>
            <line
              x1={x(today)}
              x2={x(today)}
              y1={pad.top}
              y2={pad.top + plotH}
              stroke={colors.axis}
              strokeDasharray="5 5"
            />
            <text
              x={x(today)}
              y={pad.top - 6}
              textAnchor="middle"
              fontSize={compact ? 9 : 11}
              fontWeight={700}
              fill={colors.axis}
            >
              Today
            </text>
          </>
        )}

        {/* Terminal dots & de-collided value pills */}
        {terminalPills && !hovered && (
          <g className="pointer-events-none">
            <circle
              cx={terminalPills.endX}
              cy={terminalPills.m2DotY}
              r={4}
              fill={colors.fiat}
              stroke={colors.card}
              strokeWidth={1.5}
            />
            <g transform={`translate(${terminalPills.endX - 8}, ${terminalPills.m2PillY})`}>
              <rect
                x={-(terminalPills.m2Label.length * 6.8 + 14)}
                y={-10}
                width={terminalPills.m2Label.length * 6.8 + 14}
                height={20}
                rx={10}
                fill={colors.fiat}
              />
              <text
                x={-7}
                y={3.5}
                textAnchor="end"
                fontSize={10.5}
                fontWeight={700}
                fill="#FFFFFF"
                style={{ fontVariantNumeric: 'tabular-nums' }}
              >
                {terminalPills.m2Label}
              </text>
            </g>

            {terminalPills.btcDotY != null &&
              terminalPills.btcPillY != null &&
              terminalPills.btcLabel && (
                <>
                  <circle
                    cx={terminalPills.endX}
                    cy={terminalPills.btcDotY}
                    r={4}
                    fill={colors.bitcoin}
                    stroke={colors.card}
                    strokeWidth={1.5}
                  />
                  <g
                    transform={`translate(${terminalPills.endX - 8}, ${terminalPills.btcPillY})`}
                  >
                    <rect
                      x={-(terminalPills.btcLabel.length * 6.8 + 14)}
                      y={-10}
                      width={terminalPills.btcLabel.length * 6.8 + 14}
                      height={20}
                      rx={10}
                      fill={colors.bitcoin}
                    />
                    <text
                      x={-7}
                      y={3.5}
                      textAnchor="end"
                      fontSize={10.5}
                      fontWeight={700}
                      fill="#FFFFFF"
                      style={{ fontVariantNumeric: 'tabular-nums' }}
                    >
                      {terminalPills.btcLabel}
                    </text>
                  </g>
                </>
              )}
          </g>
        )}

        {/* Hover tracker */}
        {hovered && (
          <>
            <line
              x1={x(hovered.year)}
              x2={x(hovered.year)}
              y1={pad.top}
              y2={pad.top + plotH}
              stroke={colors.tracker}
            />
            <circle cx={x(hovered.year)} cy={yM2(hovered.m2)} r={4.5} fill={colors.fiat} />
            {hovered.btc != null && (
              <circle cx={x(hovered.year)} cy={yBtc(hovered.btc)} r={4.5} fill={colors.bitcoin} />
            )}
          </>
        )}

        <rect
          x={pad.left}
          y={pad.top}
          width={plotW}
          height={plotH}
          fill="transparent"
          onPointerMove={handlePointer}
          onPointerLeave={() => setHoverYear(null)}
        />
      </svg>

      {hovered && (
        <div
          className="pointer-events-none absolute top-2 w-44 rounded-lg border border-bok-border bg-bok-card p-2.5 text-xs shadow-sm"
          style={{ left: tooltipLeft }}
        >
          <p className="mb-1 font-semibold text-bok-text">
            {hovered.year}
            {hovered.year > LATEST_REPORTED_YEAR && (
              <span className="ml-1 font-normal text-bok-muted">scenario</span>
            )}
          </p>
          <p className="tabular-nums text-series-3">USD M2 {formatTrillions(hovered.m2)}</p>
          {hovered.btc != null && (
            <p className="tabular-nums text-bitcoin-orange">
              BTC {hovered.btc.toFixed(2)}M
            </p>
          )}
          {hovered.btc != null && hovered.btc > 0 && (
            <p className="mt-1 tabular-nums text-bok-muted">
              ${(((hovered.m2 * 1e12) / (hovered.btc * 1e6)) / 1e6).toFixed(2)}M M2 per BTC
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export default SupplyScaleChart;
