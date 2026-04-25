let worker: Worker | null = null;

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL('./sign-worker.ts', import.meta.url), { type: 'module' });
  }
  return worker;
}

function sendMessage<R>(type: string, payload?: Record<string, any>): Promise<R> {
  return new Promise((resolve, reject) => {
    const id = crypto.randomUUID();
    const w = getWorker();

    const handler = (event: MessageEvent) => {
      if (event.data?.id !== id) return;
      w.removeEventListener('message', handler);

      if (event.data?.type === 'ERROR') {
        reject(new Error(event.data.error || 'Worker error'));
      } else {
        resolve(event.data as R);
      }
    };

    w.addEventListener('message', handler);
    w.postMessage({ type, payload, id });
  });
}

/** Store private key inside the Web Worker (never in React state). */
export async function workerSetKey(privateKey: string): Promise<void> {
  await sendMessage('SET_KEY', { privateKey });
}

/** Clear the key from the Web Worker. */
export async function workerClearKey(): Promise<void> {
  await sendMessage('CLEAR_KEY');
}

/** Sign a transaction inside the Web Worker. */
export async function workerSign(unsignedTx: any, fullHost?: string): Promise<any> {
  const result = await sendMessage<{ signedTx: any }>('SIGN', { unsignedTx, fullHost });
  return result.signedTx;
}

/** Build a USDT transfer transaction inside the Web Worker. */
export async function workerBuildUsdtTransfer(
  from: string,
  to: string,
  amount: number,
  fullHost?: string,
  usdtContract?: string,
): Promise<any> {
  const result = await sendMessage<{ unsignedTx: any }>('BUILD_USDT_TRANSFER', {
    from, to, amount, fullHost, usdtContract,
  });
  return result.unsignedTx;
}
