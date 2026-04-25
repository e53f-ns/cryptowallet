import { describe, it, expect, beforeEach, vi } from 'vitest';

// Mock localStorage before importing crypto module
const store: Record<string, string> = {};
const localStorageMock = {
  getItem: vi.fn((key: string) => store[key] ?? null),
  setItem: vi.fn((key: string, value: string) => { store[key] = value; }),
  removeItem: vi.fn((key: string) => { delete store[key]; }),
  clear: vi.fn(() => { Object.keys(store).forEach(k => delete store[k]); }),
  get length() { return Object.keys(store).length; },
  key: vi.fn((i: number) => Object.keys(store)[i] ?? null),
};
Object.defineProperty(globalThis, 'localStorage', { value: localStorageMock, writable: true });

import {
  encryptSeed,
  decryptSeed,
  hasSeedStored,
  wipeSeed,
  validateMnemonic,
  getLockout,
  recordFailure,
  clearLockout,
  isLockedOut,
} from '../lib/crypto';

const TEST_MNEMONIC =
  'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon art';

const CORRECT_PIN = '123456';
const WRONG_PIN = '999999';

describe('crypto.ts', () => {
  beforeEach(() => {
    localStorageMock.clear();
    vi.clearAllMocks();
  });

  describe('encryptSeed / decryptSeed', () => {
    it('encrypts and decrypts with correct PIN', async () => {
      await encryptSeed(TEST_MNEMONIC, CORRECT_PIN);
      const result = await decryptSeed(CORRECT_PIN);
      expect(result).toBe(TEST_MNEMONIC);
    });

    it('throws on wrong PIN', async () => {
      await encryptSeed(TEST_MNEMONIC, CORRECT_PIN);
      await expect(decryptSeed(WRONG_PIN)).rejects.toThrow('Wrong PIN');
    });

    it('throws when no seed stored', async () => {
      await expect(decryptSeed(CORRECT_PIN)).rejects.toThrow('No seed stored');
    });

    it('uses unique salt and IV per encryption', async () => {
      await encryptSeed(TEST_MNEMONIC, CORRECT_PIN);
      const blob1 = localStorage.getItem('rw_sc_seed');
      const salt1 = localStorage.getItem('rw_sc_salt');

      await encryptSeed(TEST_MNEMONIC, CORRECT_PIN);
      const blob2 = localStorage.getItem('rw_sc_seed');
      const salt2 = localStorage.getItem('rw_sc_salt');

      expect(blob1).not.toBe(blob2);
      expect(salt1).not.toBe(salt2);
    });
  });

  describe('hasSeedStored', () => {
    it('returns false when nothing stored', () => {
      expect(hasSeedStored()).toBe(false);
    });

    it('returns true after encryption', async () => {
      await encryptSeed(TEST_MNEMONIC, CORRECT_PIN);
      expect(hasSeedStored()).toBe(true);
    });
  });

  describe('wipeSeed', () => {
    it('removes all storage keys', async () => {
      await encryptSeed(TEST_MNEMONIC, CORRECT_PIN);
      recordFailure();
      wipeSeed();
      expect(hasSeedStored()).toBe(false);
      expect(getLockout().failures).toBe(0);
    });
  });

  describe('validateMnemonic', () => {
    it('accepts 24-word mnemonic', () => {
      expect(validateMnemonic(TEST_MNEMONIC)).toBe(true);
    });

    it('rejects 12-word mnemonic', () => {
      const words12 = TEST_MNEMONIC.split(' ').slice(0, 12).join(' ');
      expect(validateMnemonic(words12)).toBe(false);
    });

    it('rejects empty string', () => {
      expect(validateMnemonic('')).toBe(false);
    });

    it('handles extra whitespace', () => {
      const padded = '  ' + TEST_MNEMONIC.replace(/ /g, '  ') + '  ';
      expect(validateMnemonic(padded)).toBe(true);
    });
  });

  describe('lockout', () => {
    it('starts with 0 failures', () => {
      const state = getLockout();
      expect(state.failures).toBe(0);
      expect(state.lockedUntil).toBe(0);
    });

    it('increments failures', () => {
      recordFailure();
      recordFailure();
      expect(getLockout().failures).toBe(2);
    });

    it('does not lock before 5 failures', () => {
      for (let i = 0; i < 4; i++) recordFailure();
      expect(isLockedOut().locked).toBe(false);
    });

    it('locks after 5 failures', () => {
      for (let i = 0; i < 5; i++) recordFailure();
      const lockout = isLockedOut();
      expect(lockout.locked).toBe(true);
      expect(lockout.remainingMs).toBeGreaterThan(0);
    });

    it('clears lockout', () => {
      for (let i = 0; i < 5; i++) recordFailure();
      clearLockout();
      expect(isLockedOut().locked).toBe(false);
      expect(getLockout().failures).toBe(0);
    });

    it('exponential backoff increases with more failures', () => {
      for (let i = 0; i < 6; i++) recordFailure();
      const state6 = getLockout();
      // 5th failure: 5min, 6th: 10min
      // lockedUntil should be ~10 minutes from now
      const remaining = state6.lockedUntil - Date.now();
      expect(remaining).toBeGreaterThan(5 * 60_000);
      expect(remaining).toBeLessThanOrEqual(10 * 60_000 + 1000);
    });
  });
});
