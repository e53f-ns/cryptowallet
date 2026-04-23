import { create } from 'zustand';
import {
  encryptSeed,
  decryptSeed,
  hasSeedStored,
  wipeSeed,
  mnemonicToAddress,
  generateMnemonic,
  validateMnemonic,
  signTransaction,
  broadcastTransaction,
  buildUsdtTransfer,
  isLockedOut,
  recordFailure,
  clearLockout,
} from '../lib/crypto';

interface SelfCustodyState {
  hasSelfCustody: boolean;
  isUnlocked: boolean;
  address: string | null;
  privateKey: string | null;

  init: () => void;
  generateWallet: () => Promise<string>;
  importWallet: (mnemonic: string) => Promise<string>;
  saveAndEncrypt: (mnemonic: string, pin: string) => Promise<string>;
  unlock: (pin: string) => Promise<boolean>;
  lock: () => void;
  sign: (unsignedTx: any) => Promise<any>;
  broadcast: (signedTx: any) => Promise<{ txHash: string; success: boolean }>;
  buildTransfer: (to: string, amount: number) => Promise<any>;
  exportMnemonic: (pin: string) => Promise<string>;
  wipe: (seedWords: string) => Promise<boolean>;
}

export const useSelfCustodyStore = create<SelfCustodyState>((set, get) => ({
  hasSelfCustody: false,
  isUnlocked: false,
  address: null,
  privateKey: null,

  init: () => {
    const has = hasSeedStored();
    const addr = localStorage.getItem('rw_sc_address');
    set({ hasSelfCustody: has, address: has ? addr : null });
  },

  generateWallet: async () => {
    return generateMnemonic();
  },

  importWallet: async (mnemonic: string) => {
    if (!validateMnemonic(mnemonic)) throw new Error('Invalid mnemonic (need 24 words)');
    const { address } = await mnemonicToAddress(mnemonic);
    return address;
  },

  saveAndEncrypt: async (mnemonic: string, pin: string) => {
    const { address } = await mnemonicToAddress(mnemonic);
    await encryptSeed(mnemonic, pin);
    localStorage.setItem('rw_sc_address', address);
    set({ hasSelfCustody: true, address });
    return address;
  },

  unlock: async (pin: string) => {
    const lockout = isLockedOut();
    if (lockout.locked) {
      throw new Error(`Locked for ${Math.ceil(lockout.remainingMs / 60000)} min`);
    }
    try {
      const mnemonic = await decryptSeed(pin);
      const { address, privateKey } = await mnemonicToAddress(mnemonic);
      clearLockout();
      set({ isUnlocked: true, address, privateKey });
      return true;
    } catch {
      recordFailure();
      return false;
    }
  },

  lock: () => {
    set({ isUnlocked: false, privateKey: null });
  },

  sign: async (unsignedTx: any) => {
    const { privateKey } = get();
    if (!privateKey) throw new Error('Wallet locked');
    return signTransaction(unsignedTx, privateKey);
  },

  broadcast: async (signedTx: any) => {
    return broadcastTransaction(signedTx);
  },

  buildTransfer: async (to: string, amount: number) => {
    const { address } = get();
    if (!address) throw new Error('No wallet');
    return buildUsdtTransfer(address, to, amount);
  },

  exportMnemonic: async (pin: string) => {
    return decryptSeed(pin);
  },

  wipe: async (seedWords: string) => {
    if (!validateMnemonic(seedWords)) return false;
    const { address: inputAddr } = await mnemonicToAddress(seedWords);
    const storedAddr = localStorage.getItem('rw_sc_address');
    if (inputAddr !== storedAddr) return false;
    wipeSeed();
    localStorage.removeItem('rw_sc_address');
    set({ hasSelfCustody: false, isUnlocked: false, address: null, privateKey: null });
    return true;
  },
}));
