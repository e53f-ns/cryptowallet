import { Injectable, Logger, OnModuleInit } from '@nestjs/common';

@Injectable()
export class TronService implements OnModuleInit {
  private readonly logger = new Logger(TronService.name);
  private tronWeb: any;
  private initialized = false;

  async onModuleInit() {
    try {
      const { TronWeb } = await import('tronweb');
      this.tronWeb = new TronWeb({
        fullHost: process.env.TRON_FULL_HOST || 'https://api.trongrid.io',
        headers: { 'TRON-PRO-API-KEY': process.env.TRONGRID_API_KEY || '' },
      });
      this.initialized = true;
      this.logger.log('TronWeb initialized');
    } catch (err) {
      this.logger.warn(
        `TronWeb not available: ${(err as Error).message}. Blockchain features disabled.`,
      );
    }
  }

  isAvailable(): boolean {
    return this.initialized;
  }

  async getUsdtBalance(address: string): Promise<number> {
    if (!this.initialized) return 0;
    const USDT_CONTRACT =
      process.env.TRON_USDT_CONTRACT || 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
    const contract = await this.tronWeb.contract().at(USDT_CONTRACT);
    const balance = await contract.methods.balanceOf(address).call();
    return Number(balance) / 1e6;
  }

  async getUsdtTransfers(
    address: string,
    sinceTimestamp: number,
    limit = 50,
  ): Promise<
    Array<{
      txHash: string;
      from: string;
      to: string;
      amount: number;
      blockNumber: number;
      timestamp: number;
    }>
  > {
    if (!this.initialized) return [];
    const USDT_CONTRACT =
      process.env.TRON_USDT_CONTRACT || 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
    try {
      const url = `${process.env.TRON_FULL_HOST || 'https://api.trongrid.io'}/v1/contracts/${USDT_CONTRACT}/events?event_name=Transfer&min_block_timestamp=${sinceTimestamp}&limit=${limit}&order_by=block_timestamp,asc`;
      const res = await fetch(url, {
        headers: {
          'TRON-PRO-API-KEY': process.env.TRONGRID_API_KEY || '',
        },
      });
      if (!res.ok) return [];
      const data = await res.json();
      return (data.data || [])
        .filter((e: any) => {
          const toAddr = this.tronWeb.address.fromHex(
            '41' + e.result.to.slice(2),
          );
          return toAddr === address;
        })
        .map((e: any) => ({
          txHash: e.transaction_id,
          from: this.tronWeb.address.fromHex('41' + e.result.from.slice(2)),
          to: this.tronWeb.address.fromHex('41' + e.result.to.slice(2)),
          amount: Number(e.result.value) / 1e6,
          blockNumber: e.block_number,
          timestamp: e.block_timestamp,
        }));
    } catch (err) {
      this.logger.error(
        `getUsdtTransfers failed: ${(err as Error).message}`,
      );
      return [];
    }
  }

  async getCurrentBlock(): Promise<number> {
    if (!this.initialized) return 0;
    const block = await this.tronWeb.trx.getCurrentBlock();
    return block.block_header.raw_data.number;
  }

  private isValidTronAddress(address: string): boolean {
    return /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(address);
  }

  async buildUsdtTransfer(
    from: string,
    to: string,
    amount: number,
  ): Promise<any> {
    if (!this.initialized) throw new Error('TronWeb not available');
    if (!this.isValidTronAddress(to)) {
      throw new Error('Invalid TRON address format');
    }
    if (!this.isValidTronAddress(from)) {
      throw new Error('Invalid TRON sender address format');
    }
    const USDT_CONTRACT =
      process.env.TRON_USDT_CONTRACT || 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
    const amountSun = Math.round(amount * 1e6);
    const { transaction } =
      await this.tronWeb.transactionBuilder.triggerSmartContract(
        USDT_CONTRACT,
        'transfer(address,uint256)',
        { feeLimit: 30_000_000 },
        [
          { type: 'address', value: to },
          { type: 'uint256', value: amountSun },
        ],
        from,
      );
    return transaction;
  }

  async broadcastTransaction(signedTx: any): Promise<{ txHash: string; success: boolean }> {
    if (!this.initialized) throw new Error('TronWeb not available');
    const result = await this.tronWeb.trx.sendRawTransaction(signedTx);
    return {
      txHash: result.txid || result.transaction?.txID || '',
      success: result.result === true,
    };
  }

  hexToBase58(hexAddress: string): string {
    if (!this.initialized) throw new Error('TronWeb not available');
    // Ensure 41-prefix (TRON hex format)
    const hex = hexAddress.startsWith('41') ? hexAddress : '41' + hexAddress;
    return this.tronWeb.address.fromHex(hex);
  }

  async getTransactionInfo(
    txHash: string,
  ): Promise<{ confirmed: boolean; blockNumber: number } | null> {
    if (!this.initialized) return null;
    try {
      const info = await this.tronWeb.trx.getTransactionInfo(txHash);
      if (!info || !info.blockNumber) return null;
      return { confirmed: true, blockNumber: info.blockNumber };
    } catch {
      return null;
    }
  }
}
