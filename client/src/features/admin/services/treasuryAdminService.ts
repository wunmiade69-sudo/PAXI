import { callAdminFunction } from './adminFunctionClient';
export interface AdminTreasuryAccount {
  id: string;
  name: string;
  currency: string;
  balance: number;
  description: string | null;
  isActive: boolean;
}

export interface AdminTreasuryTransaction {
  id: string;
  accountId: string;
  accountName: string;
  currency: string;
  direction: 'credit' | 'debit';
  amount: number;
  referenceType: string;
  createdAt: string;
}

async function callFunction(body: Record<string, unknown>): Promise<any> {
  return callAdminFunction<any>('admin-treasury', body);
}

export async function listTreasuryAccounts(sessionToken: string): Promise<AdminTreasuryAccount[]> {
  const data = await callFunction({ sessionToken, mode: 'list_accounts' });
  return (data.accounts ?? []).map((row: any) => ({
    id: row.id,
    name: row.name,
    currency: row.currency,
    balance: parseFloat(row.balance),
    description: row.description,
    isActive: row.is_active,
  }));
}

export async function listTreasuryTransactions(
  sessionToken: string,
  accountId?: string,
): Promise<AdminTreasuryTransaction[]> {
  const data = await callFunction({ sessionToken, mode: 'list_transactions', accountId });
  return (data.transactions ?? []).map((row: any) => ({
    id: row.id,
    accountId: row.account_id,
    accountName: row.treasury_accounts?.name ?? 'Unknown',
    currency: row.treasury_accounts?.currency ?? '',
    direction: row.direction,
    amount: parseFloat(row.amount),
    referenceType: row.reference_type,
    createdAt: row.created_at,
  }));
}
