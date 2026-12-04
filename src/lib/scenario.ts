import {
  BITCOIN_MAX_SUPPLY,
  btcSupplyMillionsAt,
  LATEST_REPORTED_YEAR,
  m2TrillionsAt,
} from '../data/supplyData';

export const DEFAULT_START_YEAR = 1971;
export const MAX_START_YEAR = 2015;
const BTC_CAP_MILLIONS = BITCOIN_MAX_SUPPLY / 1e6;

export interface ScenarioMetrics {
  m2Now: number;
  m2Then: number;
  btcNow: number;
  btcThen: number;
  multiple: number;
  perCoinNow: number;
  perCoinThen: number;
  capShare: number;
}

export function formatTrillions(value: number): string {
  if (value >= 100) return `$${Math.round(value).toLocaleString('en-US')}T`;
  if (value >= 10) return `$${value.toFixed(0)}T`;
  return `$${value.toFixed(1)}T`;
}

/** Money supply per bitcoin, written the way people read it: $1.24M. */
export function formatPerCoin(usd: number): string {
  if (usd >= 1e6) return `$${(usd / 1e6).toFixed(2)}M`;
  if (usd >= 1e3) return `$${Math.round(usd).toLocaleString('en-US')}`;
  return `$${usd.toFixed(2)}`;
}

export function computeScenarioMetrics(horizon: number, growth: number): ScenarioMetrics {
  const m2Now = m2TrillionsAt(LATEST_REPORTED_YEAR, growth);
  const m2Then = m2TrillionsAt(horizon, growth);
  const btcNow = btcSupplyMillionsAt(LATEST_REPORTED_YEAR);
  const btcThen = btcSupplyMillionsAt(horizon);
  return {
    m2Now,
    m2Then,
    btcNow,
    btcThen,
    multiple: m2Then / m2Now,
    perCoinNow: (m2Now * 1e12) / (btcNow * 1e6),
    perCoinThen: (m2Then * 1e12) / (btcThen * 1e6),
    capShare: (btcThen / BTC_CAP_MILLIONS) * 100,
  };
}
