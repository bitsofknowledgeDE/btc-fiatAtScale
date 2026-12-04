import { useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import {
  ExternalLink,
  Github,
  Globe,
  Instagram,
  Linkedin,
  Mail,
  MessageCircle,
  Rss,
  Scale,
  Send,
  Share2,
  Twitter,
  X,
  Youtube,
} from 'lucide-react';
import { BokCosmosBar } from '../../../../CI/web/BokCosmosBar';
import { BokFooter } from '../../../../CI/web/BokFooter';
import { BokShareBar, type ShareCardSpec } from '../../../../CI/web/BokShareBar';
import type { ShareContextItem } from '../../../../CI/web/shareRegistry';
import type { BokTheme } from '../../../../CI/web/useBokTheme';
import { UsdPrintedLive } from './UsdPrintedLive';
import { useBtcNetwork } from '../context/BtcNetworkContext';
import { useLiveRace } from '../context/LiveRaceContext';
import { useSocialLinks } from '../hooks/useSocialLinks';
import {
  buildHalvingCapShareContext,
  buildMoneyPrinterShareContext,
} from '../lib/shareContexts';

const navLinks = [
  { href: '#emission', label: 'Emission' },
  { href: '#scale', label: 'Scale' },
  { href: '#inflation', label: 'Inflation' },
];

/**
 * Explicit icon map. A `import * as Icons from 'lucide-react'` used to pull the
 * whole library into the bundle for four social links (the same finding as on
 * btc-realATH, WP-2.4).
 */
const SOCIAL_ICONS: Record<string, ComponentType<{ className?: string }>> = {
  Youtube,
  Twitter,
  Globe,
  Share2,
  Github,
  Instagram,
  Linkedin,
  Mail,
  MessageCircle,
  Rss,
  Send,
};

interface NavbarProps {
  theme: BokTheme;
  onToggleTheme: () => void;
  horizon: number;
  shareText: string;
  shareUrl: string;
  shareCard: ShareCardSpec;
  shareSummary: string;
}

export function Navbar({
  theme,
  onToggleTheme,
  horizon,
  shareText,
  shareUrl,
  shareCard,
  shareSummary,
}: NavbarProps) {
  const { navCounterVisible, btcPriceUsd, priceAvailable } = useLiveRace();
  const { circulatingSupply, blockReward, emission, minedPct } = useBtcNetwork();
  const [shareOpen, setShareOpen] = useState(false);
  const topbarWrapperRef = useRef<HTMLDivElement>(null);

  const shareContexts = useMemo<ShareContextItem[]>(() => {
    const m2Context: ShareContextItem = {
      id: 'm2-scenario',
      label: `${horizon} M2 Scenario`,
      text: shareText,
      url: shareUrl,
      card: shareCard,
    };
    const printerContext = buildMoneyPrinterShareContext({
      btcPriceUsd,
      priceAvailable,
      emission,
      shareUrl,
      theme,
    });
    const halvingContext = buildHalvingCapShareContext({
      circulatingSupply,
      blockReward,
      minedPct,
      emission,
      shareUrl,
      theme,
    });
    return [m2Context, printerContext, halvingContext];
  }, [
    horizon,
    shareText,
    shareUrl,
    shareCard,
    btcPriceUsd,
    priceAvailable,
    emission,
    theme,
    circulatingSupply,
    blockReward,
    minedPct,
  ]);

  useEffect(() => {
    if (!shareOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShareOpen(false);
    };
    const onPointerDown = (event: PointerEvent) => {
      if (topbarWrapperRef.current && !topbarWrapperRef.current.contains(event.target as Node)) {
        setShareOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointerdown', onPointerDown);
    };
  }, [shareOpen]);

  return (
    <>
      <div ref={topbarWrapperRef} className="sticky top-0 z-50">
        <BokCosmosBar
          icon={Scale}
          title={
            <>
              fiat<span className="text-bitcoin-orange">At</span>Scale
            </>
          }
          currentDomain="fiatatscale.com"
          theme={theme}
          onToggleTheme={onToggleTheme}
          center={
            <nav className="hidden items-center gap-1 sm:flex" aria-label="Primary navigation">
              {navLinks.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  className="rounded-full px-2.5 py-1 text-xs font-semibold text-bok-muted transition-colors hover:bg-bok-surface hover:text-bok-text"
                >
                  {link.label}
                </a>
              ))}
            </nav>
          }
          onShareClick={() => setShareOpen((open) => !open)}
          shareOpen={shareOpen}
          sharePopover={
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 border-b border-bok-border pb-2">
                <span className="font-heading text-xs font-extrabold uppercase tracking-wider text-bok-text">
                  {shareSummary}
                </span>
                <button
                  type="button"
                  onClick={() => setShareOpen(false)}
                  aria-label="Close share menu"
                  className="rounded-full p-1 text-bok-muted transition-colors hover:text-bitcoin-orange"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
              <BokShareBar
                contextId="m2-scenario"
                contextLabel={`${horizon} M2 Scenario`}
                activeContextId="m2-scenario"
                contexts={shareContexts}
                text={shareText}
                url={shareUrl}
                card={shareCard}
                lang="en"
              />
            </div>
          }
        />

        {navCounterVisible && (
          <div className="border-b border-bok-border bg-bok-card px-4 py-2">
            <div className="mx-auto max-w-6xl">
              <UsdPrintedLive />
            </div>
          </div>
        )}
      </div>
    </>
  );
}

export function Footer() {
  const { socialLinks } = useSocialLinks();

  const getIcon = (iconName: string) => {
    const Icon = SOCIAL_ICONS[iconName] ?? ExternalLink;
    return <Icon className="h-5 w-5" />;
  };

  return (
    <BokFooter domain="fiatatscale.com" lang="en">
      {socialLinks.length > 0 && (
        <div className="mt-8 flex items-center justify-center gap-3">
          {socialLinks.map((link) => (
            <a
              key={link.id}
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-bitcoin-orange"
              aria-label={link.label}
            >
              {getIcon(link.icon_name)}
            </a>
          ))}
        </div>
      )}

      <div className="mx-auto mt-8 max-w-2xl space-y-2 text-center">
        <p className="text-xs text-white/55">
          US money-supply figures from the Federal Reserve (FRED); Bitcoin supply from the
          protocol issuance schedule. Everything past the last reported year is a scenario, not
          a forecast.
        </p>
        <p className="text-xs leading-relaxed text-white/55">
          For educational purposes only. Not financial advice. Always do your own research.
        </p>
      </div>

      <p className="mt-6 text-center text-xs text-white/40">
        &copy; {new Date().getFullYear()} Bits of Knowledge. All rights reserved.
      </p>
    </BokFooter>
  );
}
