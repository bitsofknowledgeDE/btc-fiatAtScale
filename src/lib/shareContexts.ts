import type { ShareContextItem } from '../../../../CI/web/shareRegistry';
import type { BokTheme } from '../../../../CI/web/useBokTheme';
import {
  BITCOIN_MAX_SUPPLY,
  USD_PRINTED_PER_SECOND,
  halvingSchedule,
  type BtcEmissionRates,
} from '../data/supplyData';

const DOMAIN = 'fiatatscale.com';

interface MoneyPrinterShareInput {
  btcPriceUsd: number;
  priceAvailable: boolean;
  emission: BtcEmissionRates;
  shareUrl: string;
  theme: BokTheme;
}

/** Builds the shared `money-printer` context used by both Topbar and MoneyPrinterSimulation. */
export function buildMoneyPrinterShareContext({
  btcPriceUsd,
  priceAvailable,
  emission,
  shareUrl,
  theme,
}: MoneyPrinterShareInput): ShareContextItem {
  const satValueUsd = btcPriceUsd / 100_000_000;
  const btcUsdPerSecond = emission.satsPerSecond * satValueUsd;
  const emissionRatio =
    priceAvailable && btcUsdPerSecond > 0 ? USD_PRINTED_PER_SECOND / btcUsdPerSecond : 0;

  const usdPerSecStr = `+$${USD_PRINTED_PER_SECOND.toLocaleString('en-US')}/sec`;
  const satsPerSecStr = `~${Math.round(emission.satsPerSecond).toLocaleString('en-US')} sats/sec`;

  const statValue =
    emissionRatio > 0 ? `${emissionRatio.toFixed(1)}× Faster USD` : usdPerSecStr;

  const statLabel =
    emissionRatio > 0
      ? `Fed emits ${usdPerSecStr} vs ~$${btcUsdPerSecond.toFixed(2)}/sec BTC mined (${satsPerSecStr})`
      : `Federal Reserve prints ${usdPerSecStr} while Bitcoin emits ${satsPerSecStr}`;

  const text =
    emissionRatio > 0
      ? `At $${Math.round(btcPriceUsd).toLocaleString('en-US')}/BTC, the Fed emits ${emissionRatio.toFixed(1)}× more USD value per second (${usdPerSecStr}) than miners earn (${satsPerSecStr}). ${DOMAIN} @BitsKnowledgeDE #Bitcoin`
      : `The Federal Reserve expands USD by ${usdPerSecStr} with no cap while Bitcoin emits ${satsPerSecStr} under a hard 21M limit. ${DOMAIN} @BitsKnowledgeDE #Bitcoin`;

  const btcUsdPerSecStr = priceAvailable
    ? `+$${Math.round(btcUsdPerSecond).toLocaleString('en-US')}/sec`
    : `${Math.round(emission.btcPerDay)} BTC/d`;

  return {
    id: 'money-printer',
    label: 'Money Printer vs Miner',
    text,
    url: shareUrl,
    card: {
      headline: 'Fed money printer vs Bitcoin emission',
      statValue,
      statLabel,
      subItems: [
        { label: 'USD Printed', value: usdPerSecStr },
        { label: 'BTC Mined', value: satsPerSecStr },
        {
          label: priceAvailable ? 'Live BTC Price' : 'Daily BTC Supply',
          value: priceAvailable
            ? `$${Math.round(btcPriceUsd).toLocaleString('en-US')}`
            : `${Math.round(emission.btcPerDay)} BTC/day`,
        },
      ],
      visual: {
        kind: 'split-compare',
        leftTitle: 'Fed USD',
        leftValue: usdPerSecStr,
        leftBadge: 'Uncapped M2',
        leftFlagOrShape: 'none',
        rightTitle: 'Bitcoin',
        rightValue: btcUsdPerSecStr,
        rightBadge: satsPerSecStr,
        rightFlagOrShape: 'none',
        centerBadge: 'VS',
        bottomStrip:
          emissionRatio > 0
            ? `${emissionRatio.toFixed(1)}× faster USD expansion`
            : 'Hard 21M BTC ceiling',
      },
      domain: DOMAIN,
      theme,
    },
  };
}

interface HalvingCapShareInput {
  circulatingSupply: number;
  blockReward: number;
  minedPct: number;
  emission: BtcEmissionRates;
  shareUrl: string;
  theme: BokTheme;
}

/** Builds the `halving-cap` context highlighting Bitcoin's fixed 21M issuance schedule. */
export function buildHalvingCapShareContext({
  circulatingSupply,
  blockReward,
  minedPct,
  emission,
  shareUrl,
  theme,
}: HalvingCapShareInput): ShareContextItem {
  const remainingBtc = Math.max(0, BITCOIN_MAX_SUPPLY - circulatingSupply);
  const now = new Date();
  const nextHalving = halvingSchedule.find((event) => new Date(event.date) > now);
  const stairRewards = [12.5, 6.25, 3.125, 1.5625];
  const matchedIdx = stairRewards.findIndex((r) => Math.abs(r - blockReward) < 0.01);
  const currentIdx = matchedIdx >= 0 ? matchedIdx : 2;
  const nextIdx = Math.min(stairRewards.length - 1, currentIdx + 1);

  return {
    id: 'halving-cap',
    label: '21M Fixed Cap',
    text: `Bitcoin's hard cap is fixed at 21,000,000 BTC — ${minedPct.toFixed(1)}% is already mined at ${blockReward} BTC/block (${Math.round(emission.btcPerDay)} BTC/day) while USD M2 has no ceiling. ${DOMAIN} @BitsKnowledgeDE #Bitcoin`,
    url: shareUrl,
    card: {
      headline: 'Bitcoin cannot exceed 21 million coins',
      statValue: '21,000,000 BTC Cap',
      statLabel: `${minedPct.toFixed(1)}% mined · ${blockReward} BTC/block (${Math.round(emission.btcPerDay)} BTC/day)`,
      subItems: [
        { label: 'Circulating', value: `${(circulatingSupply / 1e6).toFixed(2)}M BTC` },
        { label: 'Remaining', value: `${(remainingBtc / 1e6).toFixed(2)}M BTC` },
        {
          label: 'Next Halving',
          value: nextHalving ? `${nextHalving.date.slice(0, 4)} (${nextHalving.blockReward} BTC)` : 'Every ~4 yrs',
        },
      ],
      visual: {
        kind: 'halving-stairs',
        steps: stairRewards.map((r, i) => ({
          label: r === 1.5625 ? '1.56' : String(r),
          ratio: r / stairRewards[0],
          isCurrent: i === currentIdx,
          isNext: i === nextIdx && i !== currentIdx,
          topTag: i === currentIdx ? 'Now' : undefined,
        })),
        nextTag: 'Next: -50%',
        bottomMeta: `${minedPct.toFixed(1)}% mined · 21M hard cap`,
      },
      domain: DOMAIN,
      theme,
    },
  };
}
