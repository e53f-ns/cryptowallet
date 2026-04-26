import { Injectable } from '@nestjs/common';
import { RedisService } from '../common/redis.service';

const RATE_CACHE_TTL = 5; // seconds
const SPREAD_PERCENT = 1.5;

interface RateResult {
  rate: number;     // median rate with spread applied
  rawRate: number;  // median rate without spread
  spread: number;   // spread percentage
  sources: { exchange: string; rate: number }[];
}

@Injectable()
export class RateService {
  constructor(private readonly redis: RedisService) {}

  /**
   * Get aggregated rate from 3 exchanges (median)
   * Applies spread for P2C conversion
   */
  async getLockedRate(network: string): Promise<RateResult> {
    const pair = network.toUpperCase() === 'TON' ? 'TON_RUB' : 'USDT_RUB';
    const cacheKey = `rate:${pair}`;

    // Check cache
    const cached = await this.redis.get(cacheKey);
    if (cached) {
      const parsed = JSON.parse(cached);
      return parsed;
    }

    // Fetch from exchanges
    const sources = await this.fetchRates(pair);

    if (sources.length === 0) {
      // Fallback rates (should not happen in production)
      const fallback = pair === 'USDT_RUB' ? 90.0 : 400.0;
      return {
        rate: fallback * (1 + SPREAD_PERCENT / 100),
        rawRate: fallback,
        spread: SPREAD_PERCENT,
        sources: [{ exchange: 'fallback', rate: fallback }],
      };
    }

    // Use P2P buy-side rate as primary (what users actually pay in RUB per USDT)
    const buySource = sources.find(s => s.exchange === 'bybit-p2p');
    const median = buySource?.rate ?? sources[0].rate;

    // Apply our spread
    const rateWithSpread = median * (1 + SPREAD_PERCENT / 100);

    const result: RateResult = {
      rate: rateWithSpread,
      rawRate: median,
      spread: SPREAD_PERCENT,
      sources,
    };

    // Cache
    await this.redis.set(cacheKey, JSON.stringify(result), RATE_CACHE_TTL);

    return result;
  }

  /**
   * Fetch P2P rates (real OTC market prices, not spot)
   * Primary: Bybit P2P, Fallback: Binance spot
   */
  private async fetchRates(
    pair: string,
  ): Promise<{ exchange: string; rate: number }[]> {
    const [base, quote] = pair.split('_'); // e.g. USDT, RUB
    const results: { exchange: string; rate: number }[] = [];

    // Bybit P2P (primary — real OTC price)
    try {
      const res = await fetch('https://api2.bybit.com/fiat/otc/item/online', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tokenId: base,
          currencyId: quote,
          payment: [],
          side: '1', // buy side (what users pay)
          size: '10',
          page: '1',
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const items = data.result?.items || [];
        if (items.length > 0) {
          // Take median of top 5 offers
          const prices = items.slice(0, 5).map((i: any) => parseFloat(i.price));
          prices.sort((a: number, b: number) => a - b);
          const median = prices[Math.floor(prices.length / 2)];
          results.push({ exchange: 'bybit-p2p', rate: median });
        }
      }
    } catch {}

    // Bybit P2P sell side (for spread calculation)
    try {
      const res = await fetch('https://api2.bybit.com/fiat/otc/item/online', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tokenId: base,
          currencyId: quote,
          payment: [],
          side: '0', // sell side
          size: '10',
          page: '1',
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const items = data.result?.items || [];
        if (items.length > 0) {
          const prices = items.slice(0, 5).map((i: any) => parseFloat(i.price));
          prices.sort((a: number, b: number) => a - b);
          const median = prices[Math.floor(prices.length / 2)];
          results.push({ exchange: 'bybit-p2p-sell', rate: median });
        }
      }
    } catch {}

    // Binance spot (fallback only)
    if (results.length === 0) {
      try {
        const symbol = `${base}${quote}`;
        const res = await fetch(
          `https://api.binance.com/api/v3/ticker/price?symbol=${symbol}`,
        );
        if (res.ok) {
          const data = await res.json();
          results.push({ exchange: 'binance-spot', rate: parseFloat(data.price) });
        }
      } catch {}
    }

    return results;
  }
}
