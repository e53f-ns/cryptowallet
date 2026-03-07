import { create } from 'zustand';
import { api } from '../api/client';

interface WalletInfo {
  network: string;
  balance: string;
  fiatEquivalent: string;
  fiatCurrency: string;
}

interface Transaction {
  id: string;
  type: string;
  status: string;
  network: string;
  amount: string;
  fiatAmount?: string;
  fiatCurrency?: string;
  exchangeRate?: string;
  fee?: string;
  recipient?: string;
  txHash?: string;
  createdAt: string;
}

interface RateInfo {
  pair: string;
  rate: number;
  rawRate: number;
  spread: number;
  sources: { exchange: string; rate: number }[];
}

interface WalletStore {
  wallets: WalletInfo[];
  totalFiat: string;
  transactions: Transaction[];
  rate: RateInfo | null;
  balanceLoading: boolean;
  txLoading: boolean;
  rateLoading: boolean;
  balanceError: string | null;
  txError: string | null;
  rateError: string | null;
  // Legacy compat
  loading: boolean;
  error: string | null;
  fetchBalance: () => Promise<void>;
  fetchTransactions: (limit?: number) => Promise<void>;
  fetchRate: () => Promise<void>;
  getDepositAddress: (network: string) => Promise<{ address: string; qrCode?: string }>;
}

export const useWalletStore = create<WalletStore>((set, get) => ({
  wallets: [],
  totalFiat: '0',
  transactions: [],
  rate: null,
  balanceLoading: false,
  txLoading: false,
  rateLoading: false,
  balanceError: null,
  txError: null,
  rateError: null,
  loading: false,
  error: null,

  fetchBalance: async () => {
    set({ balanceLoading: true, balanceError: null, loading: true });
    try {
      const data = await api.get('/wallet/balance');
      set({
        wallets: data.wallets,
        totalFiat: data.totalFiatEquivalent,
        balanceLoading: false,
        loading: false,
      });
    } catch (err: any) {
      set({ balanceError: err.message, balanceLoading: false, loading: false, error: err.message });
    }
  },

  fetchTransactions: async (limit = 20) => {
    set({ txLoading: true, txError: null });
    try {
      const data = await api.get(`/wallet/transactions?limit=${limit}`);
      set({ transactions: data.transactions, txLoading: false });
    } catch (err: any) {
      set({ txError: err.message, txLoading: false });
    }
  },

  fetchRate: async () => {
    set({ rateLoading: true, rateError: null });
    try {
      const data = await api.get('/rates/usdt-rub');
      set({ rate: data, rateLoading: false });
    } catch (err: any) {
      set({ rateError: err.message, rateLoading: false });
    }
  },

  getDepositAddress: async (network: string) => {
    const data = await api.get(`/wallet/deposit/${network}`);
    return data;
  },
}));
