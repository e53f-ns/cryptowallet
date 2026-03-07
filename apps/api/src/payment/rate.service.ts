import { Injectable } from '@nestjs/common';
import { RedisService } from '../common/redis.service';

const RATE_CACHE_TTL = 60; // seconds — cache for 1 minute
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

    // Sort and take median
    const rates = sources.map((s) => s.rate).sort((a, b) => a - b);
    const median =
      rates.length % 2 === 0
        ? (rates[rates.length / 2 - 1] + rates[rates.length / 2]) / 2
        : rates[Math.floor(rates.length / 2)];

    // Circuit breaker: if spread between min/max > 3%, reject
    const minRate = rates[0];
    const maxRate = rates[rates.length - 1];
    const interExchangeSpread = ((maxRate - minRate) / minRate) * 100;

    if (interExchangeSpread > 3) {
      throw new Error(
        `Rate discrepancy too high: ${interExchangeSpread.toFixed(1)}% between exchanges`,
      );
    }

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
   * Fetch rates from multiple exchanges
   */
  private async fetchRates(
    pair: string,
  ): Promise<{ exchange: string; rate: number }[]> {
    const [base, quote] = pair.split('_'); // e.g. USDT, RUB
    const results: { exchange: string; rate: number }[] = [];

    // Binance
    try {
      const symbol = `${base}${quote}`;
      const res = await fetch(
        `https://api.binance.com/api/v3/ticker/price?symbol=${symbol}`,
      );
      if (res.ok) {
        const data = await res.json();
        results.push({ exchange: 'binance', rate: parseFloat(data.price) });
      }
    } catch {}

    // OKX
    try {
      const instId = `${base}-${quote}`;
      const res = await fetch(
        `https://www.okx.com/api/v5/market/ticker?instId=${instId}`,
      );
      if (res.ok) {
        const data = await res.json();
        if (data.data?.[0]) {
          results.push({
            exchange: 'okx',
            rate: parseFloat(data.data[0].last),
          });
        }
      }
    } catch {}

    // Bybit
    try {
      const symbol = `${base}${quote}`;
      const res = await fetch(
        `https://api.bybit.com/v5/market/tickers?category=spot&symbol=${symbol}`,
      );
      if (res.ok) {
        const data = await res.json();
        if (data.result?.list?.[0]) {
          results.push({
            exchange: 'bybit',
            rate: parseFloat(data.result.list[0].lastPrice),
          });
        }
      }
    } catch {}

    return results;
  }
}
