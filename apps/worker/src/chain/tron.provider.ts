/**
 * TRON Blockchain Provider
 * Supports: Mainnet + Nile Testnet
 *
 * Uses TronGrid API for transaction monitoring
 * USDT TRC-20 contract addresses:
 *   Mainnet: TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t
 *   Nile:    TXLAQ63Xg1NAzckPwKHvzw7CSEmLMEqcdj
 */

const NETWORKS = {
  mainnet: {
    api: 'https://api.trongrid.io',
    usdtContract: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t',
    confirmations: 19,
    blockTime: 3000, // 3 seconds
  },
  testnet: {
    api: 'https://nile.trongrid.io',
    usdtContract: 'TXLAQ63Xg1NAzckPwKHvzw7CSEmLMEqcdj',
    confirmations: 19,
    blockTime: 3000,
  },
};

export type TronNetwork = 'mainnet' | 'testnet';

export interface TronDeposit {
  txHash: string;
  from: string;
  to: string;
  amount: number; // in USDT (6 decimals)
  blockNumber: number;
  timestamp: number;
  confirmed: boolean;
}

export class TronProvider {
  private network: typeof NETWORKS.mainnet;
  private apiKey: string;

  constructor(
    networkName: TronNetwork = (process.env.TRON_NETWORK as TronNetwork) || 'testnet',
    apiKey: string = process.env.TRONGRID_API_KEY || '',
  ) {
    if (networkName === 'mainnet' && process.env.MAINNET_ENABLED !== 'true') {
      throw new Error('TRON mainnet requires MAINNET_ENABLED=true');
    }
    this.network = NETWORKS[networkName];
    this.apiKey = apiKey;
    console.log(`[TRON] Initialized on ${networkName} (${this.network.api})`);
  }

  /**
   * Get latest block number
   */
  async getLatestBlock(): Promise<number> {
    const res = await this.fetch('/wallet/getnowblock');
    return res.block_header?.raw_data?.number || 0;
  }

  /**
   * Get TRC-20 transfers for an address since a given block
   */
  async getUsdtTransfers(
    address: string,
    minBlockTimestamp?: number,
  ): Promise<TronDeposit[]> {
    const params = new URLSearchParams({
      only_to: 'true',
      only_confirmed: 'false',
      limit: '50',
      contract_address: this.network.usdtContract,
    });

    if (minBlockTimestamp) {
      params.set('min_timestamp', minBlockTimestamp.toString());
    }

    const res = await this.fetch(
      `/v1/accounts/${address}/transactions/trc20?${params}`,
    );

    if (!res.data || !Array.isArray(res.data)) return [];

    return res.data
      .filter((tx: any) => tx.to === address)
      .map((tx: any) => ({
        txHash: tx.transaction_id,
        from: tx.from,
        to: tx.to,
        amount: parseInt(tx.value) / 1e6, // USDT has 6 decimals
        blockNumber: tx.block_timestamp ? Math.floor(tx.block_timestamp / 3000) : 0,
        timestamp: tx.block_timestamp || 0,
        confirmed: false, // Will be checked separately
      }));
  }

  /**
   * Check if a transaction has enough confirmations
   */
  async isConfirmed(txHash: string): Promise<{ confirmed: boolean; confirmations: number }> {
    const [txInfo, latestBlock] = await Promise.all([
      this.getTransactionInfo(txHash),
      this.getLatestBlock(),
    ]);

    if (!txInfo || !txInfo.blockNumber) {
      return { confirmed: false, confirmations: 0 };
    }

    const confirmations = latestBlock - txInfo.blockNumber;
    return {
      confirmed: confirmations >= this.network.confirmations,
      confirmations,
    };
  }

  /**
   * Get transaction info
   */
  async getTransactionInfo(txHash: string): Promise<{ blockNumber: number; receipt: any } | null> {
    const res = await this.fetch('/wallet/gettransactioninfobyid', {
      method: 'POST',
      body: JSON.stringify({ value: txHash }),
    });

    if (!res || !res.blockNumber) return null;

    return {
      blockNumber: res.blockNumber,
      receipt: res.receipt,
    };
  }

  /**
   * Generate a new address (requires TronWeb / HD wallet)
   * For MVP: we use pre-generated addresses from Vault
   */
  async validateAddress(address: string): Promise<boolean> {
    const res = await this.fetch('/wallet/validateaddress', {
      method: 'POST',
      body: JSON.stringify({ address }),
    });
    return res?.result === true;
  }

  /**
   * Get USDT balance for an address
   */
  async getUsdtBalance(address: string): Promise<number> {
    // TRC-20 balance query via TriggerSmartContract
    const params = {
      owner_address: address,
      contract_address: this.network.usdtContract,
      function_selector: 'balanceOf(address)',
      parameter: this.padAddress(address),
      visible: true,
    };

    const res = await this.fetch('/wallet/triggerconstantcontract', {
      method: 'POST',
      body: JSON.stringify(params),
    });

    if (res?.constant_result?.[0]) {
      const hex = res.constant_result[0];
      return parseInt(hex, 16) / 1e6;
    }
    return 0;
  }

  // ==================== PRIVATE ====================

  private async fetch(path: string, init?: RequestInit): Promise<any> {
    const url = `${this.network.api}${path}`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (this.apiKey) {
      headers['TRON-PRO-API-KEY'] = this.apiKey;
    }

    try {
      const res = await globalThis.fetch(url, {
        ...init,
        headers: { ...headers, ...((init?.headers as Record<string, string>) || {}) },
      });
      return await res.json();
    } catch (err) {
      console.error(`[TRON] API error (${path}):`, err);
      throw err;
    }
  }

  private padAddress(address: string): string {
    // Convert base58 address to hex and pad to 32 bytes
    // Simplified — in production use TronWeb
    return '0'.repeat(24) + address.replace('T', '41').slice(0, 40);
  }

  get config() {
    return this.network;
  }
}
