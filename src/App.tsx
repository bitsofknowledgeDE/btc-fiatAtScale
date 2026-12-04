import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Calculator } from 'lucide-react';
import { BokNextStep } from '../../../CI/web/BokNextStep';
import type { ShareCardSpec } from '../../../CI/web/BokShareBar';
import { useBokTheme } from '../../../CI/web/useBokTheme';
import { trackToolInteraction } from './utils/analytics';
import { Cockpit } from './components/Cockpit';
import {
  DEFAULT_START_YEAR,
  MAX_START_YEAR,
  computeScenarioMetrics,
  formatPerCoin,
  formatTrillions,
} from './lib/scenario';
import { Navbar, Footer } from './components/Layout';
import { LiveRaceProvider } from './context/LiveRaceContext';
import { BtcPriceProvider } from './context/BtcPriceContext';
import { BtcNetworkProvider } from './context/BtcNetworkContext';
import {
  DEFAULT_M2_GROWTH_PCT,
  HISTORY_START_YEAR,
  LATEST_REPORTED_YEAR,
  SUPPLY_TABLE_END_YEAR,
} from './data/supplyData';

/**
 * Everything below the first viewport is code-split (WP-2.4). The cockpit is
 * the only thing the first paint needs; the canvas simulation, the recharts
 * inflation chart and the long-form sections arrive in their own chunks.
 */
const MoneyPrinterSimulation = lazy(() => import('./components/MoneyPrinterSimulation'));
const ScaleVisualization = lazy(() => import('./components/ScaleVisualization'));
const InflationComparison = lazy(() => import('./components/InflationComparison'));
const HalvingTimeline = lazy(() => import('./components/HalvingTimeline'));
const ComparisonTable = lazy(() => import('./components/ComparisonTable'));
const ConversionAffiliateCta = lazy(() =>
  import('../../../CI/ConversionAffiliateCta').then((m) => ({
    default: m.ConversionAffiliateCta,
  })),
);
const BokNewsletter = lazy(() =>
  import('../../../CI/web/BokNewsletter').then((m) => ({ default: m.BokNewsletter })),
);
const FaqSection = lazy(() => import('./components/FaqSection'));

const DOMAIN = 'fiatatscale.com';

function readInitialScenario() {
  let startYear = DEFAULT_START_YEAR;
  let horizon = SUPPLY_TABLE_END_YEAR;
  let growth = DEFAULT_M2_GROWTH_PCT;

  if (typeof window !== 'undefined') {
    try {
      const params = new URLSearchParams(window.location.search);
      const startParam = params.get('start');
      const horizonParam = params.get('horizon');
      const growthParam = params.get('growth');

      if (horizonParam !== null && horizonParam.trim() !== '') {
        const rawHorizon = Number(horizonParam);
        if (Number.isFinite(rawHorizon)) {
          horizon = Math.max(
            LATEST_REPORTED_YEAR + 1,
            Math.min(SUPPLY_TABLE_END_YEAR, Math.round(rawHorizon)),
          );
        }
      }
      if (startParam !== null && startParam.trim() !== '') {
        const rawStart = Number(startParam);
        if (Number.isFinite(rawStart)) {
          startYear = Math.max(
            HISTORY_START_YEAR,
            Math.min(Math.min(MAX_START_YEAR, horizon - 5), Math.round(rawStart)),
          );
        }
      }
      if (growthParam !== null && growthParam.trim() !== '') {
        const rawGrowth = Number(growthParam);
        if (Number.isFinite(rawGrowth)) {
          growth = Math.max(0, Math.min(12, Number(rawGrowth.toFixed(1))));
        }
      }
    } catch {
      // Ignore malformed query parameters.
    }
  }

  return { startYear, horizon, growth };
}

function buildStatefulUrl(
  startYear: number,
  horizon: number,
  growth: number,
  theme: 'light' | 'dark',
): string {
  if (typeof window === 'undefined') return `https://${DOMAIN}/`;
  const url = new URL(window.location.href);
  url.searchParams.set('start', String(startYear));
  url.searchParams.set('horizon', String(horizon));
  url.searchParams.set('growth', growth.toFixed(1));
  url.searchParams.set('theme', theme);
  return url.toString();
}

/** Reserves roughly the section height so nothing jumps when a chunk lands. */
function SectionFallback({ surface = false }: { surface?: boolean }) {
  return (
    <div
      className={`px-4 py-16 sm:py-20 ${surface ? 'bg-bok-surface' : ''}`}
      aria-hidden="true"
    >
      <div className="mx-auto max-w-6xl">
        <div className="h-4 w-28 rounded bg-bok-border" />
        <div className="mt-4 h-8 w-72 max-w-full rounded bg-bok-border/70" />
        <div className="mt-8 h-48 rounded-bok border border-bok-border bg-bok-card" />
      </div>
    </div>
  );
}

/**
 * `React.lazy` alone starts every dynamic import the moment the tree mounts,
 * so recharts (368 KB) would still be fetched during the first paint. This
 * wrapper only mounts its child once the placeholder comes within 800 px of
 * the viewport — far enough ahead that the section is ready before it is
 * reached, and tall-viewport renderers (Googlebot) still resolve everything.
 */
function Deferred({
  children,
  id,
  surface = false,
}: {
  children: ReactNode;
  id?: string;
  surface?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (show) return;
    const node = ref.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setShow(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShow(true);
          observer.disconnect();
        }
      },
      { rootMargin: '800px 0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [show]);

  return (
    <div ref={ref} id={id}>
      {show ? (
        <Suspense fallback={<SectionFallback surface={surface} />}>{children}</Suspense>
      ) : (
        <SectionFallback surface={surface} />
      )}
    </div>
  );
}

function App() {
  const { theme, toggleTheme } = useBokTheme('light');
  const initial = useMemo(() => readInitialScenario(), []);
  const [startYear, setStartYear] = useState(initial.startYear);
  const [horizon, setHorizon] = useState(initial.horizon);
  const [growth, setGrowth] = useState(initial.growth);

  useEffect(() => {
    const onInteract = () => trackToolInteraction('fiatatscale', 'interact');
    document.addEventListener('pointerdown', onInteract, { once: true });
    return () => document.removeEventListener('pointerdown', onInteract);
  }, []);

  const handleReset = useCallback(() => {
    setStartYear(DEFAULT_START_YEAR);
    setHorizon(SUPPLY_TABLE_END_YEAR);
    setGrowth(DEFAULT_M2_GROWTH_PCT);
  }, []);

  const scenario = useMemo(
    () => computeScenarioMetrics(horizon, growth),
    [horizon, growth],
  );

  const shareUrl = useMemo(
    () => buildStatefulUrl(startYear, horizon, growth, theme),
    [startYear, horizon, growth, theme],
  );

  const shareText = useMemo(
    () =>
      `By ${horizon} US M2 reaches ${formatTrillions(scenario.m2Then)} at ${growth.toFixed(1)}%/yr while Bitcoin stays capped at 21M coins — ` +
      `${formatPerCoin(scenario.perCoinThen)} of money supply per bitcoin (${scenario.multiple.toFixed(1)}× today). ` +
      `${DOMAIN} @BitsKnowledgeDE #Bitcoin`,
    [horizon, growth, scenario],
  );

  const shareCard = useMemo<ShareCardSpec>(
    () => ({
      headline: `${horizon} US M2: ${formatPerCoin(scenario.perCoinThen)} per BTC`,
      statValue: `${formatPerCoin(scenario.perCoinThen)} per BTC`,
      statLabel: `US M2 per bitcoin in ${horizon}, at ${growth.toFixed(1)}% annual M2 growth`,
      subItems: [
        { label: `USD M2 in ${horizon}`, value: formatTrillions(scenario.m2Then) },
        { label: 'Bitcoin supply', value: `${scenario.btcThen.toFixed(2)}M / 21M` },
        { label: 'Versus today', value: `${scenario.multiple.toFixed(1)}× M2` },
      ],
      visual: {
        kind: 'm2-funnel',
        heroValue: formatPerCoin(scenario.perCoinThen),
        heroSub: `per BTC in ${horizon}`,
        leftPill: `${formatTrillions(scenario.m2Then)} USD M2`,
        capLabel: '÷ 21M',
        rightBadge: '1 BTC',
      },
      domain: DOMAIN,
      theme,
    }),
    [horizon, growth, scenario, theme],
  );

  const nextStepHref = `https://bitcoindcaplan.com/?tab=simulator&currency=USD&lang=en&theme=${theme}`;

  return (
    <BtcPriceProvider>
      <BtcNetworkProvider>
        <LiveRaceProvider>
          <div className="relative flex min-h-[100dvh] flex-col overflow-x-clip bg-bok-bg text-bok-text">
            <Navbar
              theme={theme}
              onToggleTheme={toggleTheme}
              horizon={horizon}
              shareText={shareText}
              shareUrl={shareUrl}
              shareCard={shareCard}
              shareSummary={`${horizon} · ${formatPerCoin(scenario.perCoinThen)} / BTC`}
            />
            <main className="relative flex-1 overflow-x-clip">
              <Cockpit
                startYear={startYear}
                horizon={horizon}
                growth={growth}
                onStartYearChange={setStartYear}
                onHorizonChange={setHorizon}
                onGrowthChange={setGrowth}
                onReset={handleReset}
                scenario={scenario}
                shareText={shareText}
                shareUrl={shareUrl}
                shareCard={shareCard}
              />
              <Deferred id="emission" surface>
                <MoneyPrinterSimulation theme={theme} shareUrl={shareUrl} />
              </Deferred>
              <Deferred id="scale">
                <ScaleVisualization />
              </Deferred>
              <Deferred id="inflation" surface>
                <InflationComparison theme={theme} shareUrl={shareUrl} />
              </Deferred>
              <Deferred>
                <HalvingTimeline />
              </Deferred>
              <Deferred>
                <ComparisonTable />
              </Deferred>
              <Deferred>
                <div className="container-custom pb-8">
                  <ConversionAffiliateCta sourceDomain={DOMAIN} />
                </div>
              </Deferred>
              <Deferred>
                <BokNewsletter lang="en" />
              </Deferred>
            </main>
            {/* The FAQ stays eagerly mounted: its wording has to be in the DOM
                for the FAQPage JSON-LD it mirrors. */}
            <Suspense fallback={<SectionFallback />}>
              <FaqSection />
            </Suspense>
            <div className="container-custom pb-10">
              <BokNextStep
                kicker="Next Step in BoK Cosmos"
                title="Turn monetary expansion into a steady DCA plan"
                description={`At ${growth.toFixed(1)}%/yr M2 growth, USD money supply reaches ${formatTrillions(scenario.m2Then)} by ${horizon} (${formatPerCoin(scenario.perCoinThen)} per BTC). See how regular Bitcoin accumulation compounds over time.`}
                ctaLabel="Open Bitcoin DCA Plan"
                href={nextStepHref}
                icon={Calculator}
              />
            </div>
            <Footer />
          </div>
        </LiveRaceProvider>
      </BtcNetworkProvider>
    </BtcPriceProvider>
  );
}

export default App;
