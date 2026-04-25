import { TronWeb } from 'tronweb';

let privateKey: string | null = null;

interface WorkerMessage {
  type: string;
  payload?: any;
  id: string;
}

self.onmessage = async (event: MessageEvent<WorkerMessage>) => {
  const { type, payload, id } = event.data;

  if (type === 'SET_KEY') {
    privateKey = payload?.privateKey ?? null;
    (self as any).postMessage({ type: 'SET_KEY_OK', id });
    return;
  }

  if (type === 'CLEAR_KEY') {
    privateKey = null;
    (self as any).postMessage({ type: 'CLEAR_KEY_OK', id });
    return;
  }

  if (type === 'SIGN') {
    if (!privateKey) {
      (self as any).postMessage({ type: 'ERROR', id, error: 'No key stored in worker' });
      return;
    }
    try {
      const fullHost = payload?.fullHost || 'https://api.trongrid.io';
      const tronWeb = new TronWeb({ fullHost });
      const signedTx = await tronWeb.trx.sign(payload.unsignedTx, privateKey);
      (self as any).postMessage({ type: 'SIGNED', id, signedTx });
    } catch (err: any) {
      (self as any).postMessage({ type: 'ERROR', id, error: err?.message || 'Sign failed' });
    }
    return;
  }

  if (type === 'BUILD_USDT_TRANSFER') {
    if (!privateKey) {
      (self as any).postMessage({ type: 'ERROR', id, error: 'No key stored in worker' });
      return;
    }
    try {
      const fullHost = payload?.fullHost || 'https://api.shasta.trongrid.io';
      const tronWeb = new TronWeb({ fullHost });
      const from = payload.from;
      const to = payload.to;
      const amountSun = Math.round(payload.amount * 1e6);
      const USDT_CONTRACT = payload?.usdtContract || 'TG3XXyExBkPp9nzdajDZsozEu4BkaSJgzS';
      const { transaction } = await tronWeb.transactionBuilder.triggerSmartContract(
        USDT_CONTRACT,
        'transfer(address,uint256)',
        { feeLimit: 30_000_000 },
        [
          { type: 'address', value: to },
          { type: 'uint256', value: amountSun },
        ],
        from,
      );
      (self as any).postMessage({ type: 'BUILT', id, unsignedTx: transaction });
    } catch (err: any) {
      (self as any).postMessage({ type: 'ERROR', id, error: err?.message || 'Build failed' });
    }
    return;
  }
};

export {};
