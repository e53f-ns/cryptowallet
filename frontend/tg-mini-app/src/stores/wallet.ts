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
  loadingMore: boolean;
  hasMore: boolean;
  txOffset: number;
  error: string | null;
  fetchBalance: () => Promise<void>;
  fetchTransactions: (limit?: number) => Promise<void>;
  loadMoreTransactions: () => Promise<void>;
  rate: number;
  rateSources: string[];
  fetchRate: () => Promise<void>;
  getDepositAddress: (network: string) => Promise<{ address: string; qrCode?: string }>;
}

const TX_PAGE = 20;

export const useWalletStore = create<WalletStore>((set, get) => ({
  wallets: [],
  totalFiat: '0',
  transactions: [],
  loading: false,
  loadingMore: false,
  hasMore: true,
  txOffset: 0,
  rate: 92.5,
  rateSources: [],
  error: null,

  fetchRate: async () => {
    try {
      const data = await api.get('/payment/rate');
      set({ rate: data.rate, rateSources: data.sources || [] });
    } catch {}
  },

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

  fetchTransactions: async (limit = TX_PAGE) => {
    set({ loading: true, error: null });
    try {
      const data = await api.get(`/wallet/transactions?limit=${limit}&offset=0`);
      const txs: Transaction[] = data.transactions || [];
      set({
        transactions: txs,
        loading: false,
        txOffset: txs.length,
        hasMore: txs.length >= limit,
      });
    } catch (err: any) {
      set({ error: err.message, loading: false });
    }
  },

  loadMoreTransactions: async () => {
    const { loadingMore, hasMore, txOffset, transactions } = get();
    if (loadingMore || !hasMore) return;
    set({ loadingMore: true });
    try {
      const data = await api.get(`/wallet/transactions?limit=${TX_PAGE}&offset=${txOffset}`);
      const newTxs: Transaction[] = data.transactions || [];
      set({
        transactions: [...transactions, ...newTxs],
        txOffset: txOffset + newTxs.length,
        hasMore: newTxs.length >= TX_PAGE,
        loadingMore: false,
      });
    } catch {
      set({ loadingMore: false });
    }
  },

  getDepositAddress: async (network: string) => {
    const data = await api.get(`/wallet/deposit/${network}`);
    return data;
  },
}));
