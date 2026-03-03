/**
 * TON Blockchain Provider
 * Supports: Mainnet + Testnet
 *
 * Uses TON HTTP API (toncenter.com)
 */

const NETWORKS = {
  mainnet: {
    api: 'https://toncenter.com/api/v2',
    confirmations: 1,
    blockTime: 5000, // ~5 seconds
  },
  testnet: {
    api: 'https://testnet.toncenter.com/api/v2',
    confirmations: 1,
    blockTime: 5000,
  },
};

export type TonNetwork = 'mainnet' | 'testnet';

export interface TonDeposit {
  txHash: string;
  from: string;
  to: string;
  amount: number; // in TON (9 decimals)
  lt: string;     // logical time
  timestamp: number;
  confirmed: boolean;
  comment?: string;
}

export class TonProvider {
  private network: typeof NETWORKS.mainnet;
  private apiKey: string;

  constructor(
    networkName: TonNetwork = (process.env.TON_NETWORK as TonNetwork) || 'testnet',
    apiKey: string = process.env.TONCENTER_API_KEY || '',
  ) {
    if (networkName === 'mainnet' && process.env.MAINNET_ENABLED !== 'true') {
      throw new Error('TON mainnet requires MAINNET_ENABLED=true');
    }
    this.network = NETWORKS[networkName];
    this.apiKey = apiKey;
    console.log(`[TON] Initialized on ${networkName} (${this.network.api})`);
  }

  /**
   * Get incoming transactions for an address
   */
  async getTransactions(
    address: string,
    limit: number = 20,
    lt?: string,
    hash?: string,
  ): Promise<TonDeposit[]> {
    const params = new URLSearchParams({
      address,
      limit: limit.toString(),
      archival: 'true',
    });

    if (lt) params.set('lt', lt);
    if (hash) params.set('hash', hash);

    const res = await this.fetch(`/getTransactions?${params}`);

    if (!res.ok || !res.result) return [];

    return res.result
      .filter((tx: any) => {
        // Only incoming transactions (value > 0 in in_msg)
        const inMsg = tx.in_msg;
        return inMsg && parseInt(inMsg.value || '0') > 0;
      })
      .map((tx: any) => ({
        txHash: tx.transaction_id?.hash || `${tx.transaction_id?.lt}`,
        from: tx.in_msg?.source || '',
        to: tx.in_msg?.destination || address,
        amount: parseInt(tx.in_msg?.value || '0') / 1e9, // nanoton → TON
        lt: tx.transaction_id?.lt || '',
        timestamp: tx.utime * 1000,
        confirmed: true, // TON: 1 confirmation is enough
        comment: tx.in_msg?.msg_data?.text
          ? Buffer.from(tx.in_msg.msg_data.text, 'base64').toString('utf-8')
          : undefined,
      }));
  }

  /**
   * Get address balance
   */
  async getBalance(address: string): Promise<number> {
    const res = await this.fetch(`/getAddressBalance?address=${address}`);
    if (!res.ok) return 0;
    return parseInt(res.result || '0') / 1e9;
  }

  /**
   * Get address info (deployed, balance, etc.)
   */
  async getAddressInfo(address: string): Promise<{
    balance: number;
    state: string;
    lastTxLt: string;
    lastTxHash: string;
  }> {
    const res = await this.fetch(`/getAddressInformation?address=${address}`);
    if (!res.ok) return { balance: 0, state: 'unknown', lastTxLt: '0', lastTxHash: '' };

    return {
      balance: parseInt(res.result?.balance || '0') / 1e9,
      state: res.result?.state || 'unknown',
      lastTxLt: res.result?.last_transaction_id?.lt || '0',
      lastTxHash: res.result?.last_transaction_id?.hash || '',
    };
  }

  /**
   * Detect new deposits since last known logical time
   */
  async getNewDeposits(address: string, afterLt: string): Promise<TonDeposit[]> {
    const txns = await this.getTransactions(address, 50);

    // Filter only transactions after our last known lt
    return txns.filter(tx => {
      return BigInt(tx.lt) > BigInt(afterLt || '0');
    });
  }

  /**
   * Validate TON address format
   */
  validateAddress(address: string): boolean {
    // Basic TON address validation
    // Raw: 0:hex (66 chars) or base64url (48 chars)
    if (address.match(/^[0-9a-fA-F]{64}$/)) return true;
    if (address.match(/^-?[0-9]+:[0-9a-fA-F]{64}$/)) return true;
    if (address.match(/^[A-Za-z0-9_-]{48}$/)) return true;
    // User-friendly: EQ... or UQ... (48 chars base64url)
    if (address.match(/^(EQ|UQ)[A-Za-z0-9_-]{46}$/)) return true;
    return false;
  }

  // ==================== PRIVATE ====================

  private async fetch(path: string): Promise<any> {
    const url = `${this.network.api}${path}`;
    const headers: Record<string, string> = {};
    if (this.apiKey) {
      headers['X-API-Key'] = this.apiKey;
    }

    try {
      const res = await globalThis.fetch(url, { headers });
      return await res.json();
    } catch (err) {
      console.error(`[TON] API error (${path}):`, err);
      throw err;
    }
  }

  get config() {
    return this.network;
  }
}
