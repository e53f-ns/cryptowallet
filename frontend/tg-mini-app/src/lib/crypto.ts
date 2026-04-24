/**
 * Self-custody cryptography utilities.
 * Uses Web Crypto API for encryption and TronWeb for key derivation.
 */

const PBKDF2_ITERATIONS = 100_000;
const SALT_KEY = 'rw_sc_salt';
const SEED_KEY = 'rw_sc_seed';
const LOCKOUT_KEY = 'rw_sc_lockout';

// ── PIN → AES Key ────────────────────────────────────────────────────────────

async function pinToKey(pin: string, salt: Uint8Array): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(pin),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

// ── Encrypt / Decrypt ────────────────────────────────────────────────────────

export async function encryptSeed(mnemonic: string, pin: string): Promise<void> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await pinToKey(pin, salt);
  const enc = new TextEncoder();
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    enc.encode(mnemonic),
  );
  localStorage.setItem(SALT_KEY, bufToB64(salt));
  const blob = new Uint8Array(iv.length + new Uint8Array(ciphertext).length);
  blob.set(iv);
  blob.set(new Uint8Array(ciphertext), iv.length);
  localStorage.setItem(SEED_KEY, bufToB64(blob));
}

export async function decryptSeed(pin: string): Promise<string> {
  const saltB64 = localStorage.getItem(SALT_KEY);
  const blobB64 = localStorage.getItem(SEED_KEY);
  if (!saltB64 || !blobB64) throw new Error('No seed stored');

  const salt = b64ToBuf(saltB64);
  const blob = b64ToBuf(blobB64);
  const iv = blob.slice(0, 12);
  const ciphertext = blob.slice(12);

  const key = await pinToKey(pin, salt);
  try {
    const plainBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      key,
      ciphertext,
    );
    return new TextDecoder().decode(plainBuf);
  } catch {
    throw new Error('Wrong PIN');
  }
}

export function hasSeedStored(): boolean {
  return !!(localStorage.getItem(SALT_KEY) && localStorage.getItem(SEED_KEY));
}

export function wipeSeed(): void {
  localStorage.removeItem(SALT_KEY);
  localStorage.removeItem(SEED_KEY);
  localStorage.removeItem(LOCKOUT_KEY);
}

// ── Lockout ──────────────────────────────────────────────────────────────────

interface LockoutState {
  failures: number;
  lockedUntil: number;
}

export function getLockout(): LockoutState {
  try {
    const raw = localStorage.getItem(LOCKOUT_KEY);
    if (!raw) return { failures: 0, lockedUntil: 0 };
    return JSON.parse(raw);
  } catch {
    return { failures: 0, lockedUntil: 0 };
  }
}

export function recordFailure(): LockoutState {
  const state = getLockout();
  state.failures += 1;
  if (state.failures >= 5) {
    const minutes = 5 * Math.pow(2, Math.max(0, state.failures - 5));
    state.lockedUntil = Date.now() + minutes * 60_000;
  }
  localStorage.setItem(LOCKOUT_KEY, JSON.stringify(state));
  return state;
}

export function clearLockout(): void {
  localStorage.removeItem(LOCKOUT_KEY);
}

export function isLockedOut(): { locked: boolean; remainingMs: number } {
  const state = getLockout();
  if (state.lockedUntil <= Date.now()) return { locked: false, remainingMs: 0 };
  return { locked: true, remainingMs: state.lockedUntil - Date.now() };
}

// ── TronWeb Key Derivation ───────────────────────────────────────────────────

export async function mnemonicToAddress(mnemonic: string): Promise<{
  address: string;
  privateKey: string;
}> {
  const { TronWeb } = await import('tronweb');
  const account = TronWeb.fromMnemonic(mnemonic);
  return {
    address: account.address,
    privateKey: account.privateKey.replace(/^0x/, ''),
  };
}

export async function generateMnemonic(): Promise<string> {
  const { TronWeb } = await import('tronweb');
  const account = TronWeb.createRandom();
  return account.mnemonic!.phrase;
}

export function validateMnemonic(mnemonic: string): boolean {
  const words = mnemonic.trim().split(/\s+/);
  return words.length === 24;
}

// ── Signing ──────────────────────────────────────────────────────────────────

export async function signTransaction(unsignedTx: any, privateKey: string): Promise<any> {
  const { TronWeb } = await import('tronweb');
  const tronWeb = new TronWeb({ fullHost: 'https://api.trongrid.io' });
  return tronWeb.trx.sign(unsignedTx, privateKey);
}

export async function broadcastTransaction(signedTx: any): Promise<{ txHash: string; success: boolean }> {
  const { TronWeb } = await import('tronweb');
  const fullHost = import.meta.env.VITE_TRON_FULL_HOST || 'https://api.shasta.trongrid.io';
  const tronWeb = new TronWeb({ fullHost });
  const result = await tronWeb.trx.sendRawTransaction(signedTx);
  return {
    txHash: result.txid || result.transaction?.txID || '',
    success: result.result === true,
  };
}

export async function buildUsdtTransfer(
  from: string,
  to: string,
  amount: number,
): Promise<any> {
  const { TronWeb } = await import('tronweb');
  const fullHost = import.meta.env.VITE_TRON_FULL_HOST || 'https://api.shasta.trongrid.io';
  const tronWeb = new TronWeb({ fullHost });
  const USDT_CONTRACT = import.meta.env.VITE_TRON_USDT_CONTRACT
    || 'TG3XXyExBkPp9nzdajDZsozEu4BkaSJgzS';
  const amountSun = Math.round(amount * 1e6);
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
  return transaction;
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function bufToB64(buf: Uint8Array): string {
  return btoa(String.fromCharCode(...buf));
}

function b64ToBuf(b64: string): Uint8Array {
  const bin = atob(b64);
  const buf = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
  return buf;
}
