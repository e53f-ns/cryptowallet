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

interface WalletStore {
  wallets: WalletInfo[];
  totalFiat: string;
  transactions: Transaction[];
  loading: boolean;
  error: string | null;
  fetchBalance: () => Promise<void>;
  fetchTransactions: (limit?: number) => Promise<void>;
  getDepositAddress: (network: string) => Promise<{ address: string; qrCode?: string }>;
}

export const useWalletStore = create<WalletStore>((set) => ({
  wallets: [],
  totalFiat: '0',
  transactions: [],
  loading: false,
  error: null,

  fetchBalance: async () => {
    set({ loading: true, error: null });
    try {
      const data = await api.get('/wallet/balance');
      set({
        wallets: data.wallets,
        totalFiat: data.totalFiatEquivalent,
        loading: false,
      });
    } catch (err: any) {
      set({ error: err.message, loading: false });
    }
  },

  fetchTransactions: async (limit = 20) => {
    set({ loading: true, error: null });
    try {
      const data = await api.get(`/wallet/transactions?limit=${limit}`);
      set({ transactions: data.transactions, loading: false });
    } catch (err: any) {
      set({ error: err.message, loading: false });
    }
  },

  getDepositAddress: async (network: string) => {
    const data = await api.get(`/wallet/deposit/${network}`);
    return data;
  },
}));
