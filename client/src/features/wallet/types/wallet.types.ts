export interface Wallet {
  id: string;
  userId: string;
  balancePoints: string;
  balanceTokens: string;
  balanceUsdt: string;
  updatedAt: string;
}

export interface WalletBalance {
  points: number;
  usdt: number;
  paxi: number;
}

export interface Transaction {
  id: string;
  type: 'deposit' | 'withdraw' | 'earn' | 'spend' | 'transfer';
  currency: 'points' | 'usdt' | 'paxi';
  amount: number;
  description: string;
  status: 'pending' | 'completed' | 'failed';
  createdAt: string;
  updatedAt: string;
}

export interface WithdrawRequest {
  id: string;
  currency: 'usdt' | 'paxi';
  amount: number;
  address: string;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  createdAt: string;
  completedAt?: string;
}

export interface DepositInfo {
  currency: 'usdt' | 'paxi';
  address: string;
  minAmount: number;
  maxAmount: number;
  fee: number;
}
