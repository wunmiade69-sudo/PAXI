import { describe, expect, it } from 'vitest';
import { safeDepositVerificationMessage } from './depositErrorMessages';

describe('safeDepositVerificationMessage', () => {
  it('explains the common BSC transaction failure states', () => {
    expect(safeDepositVerificationMessage('invalid_hash')).toContain('full ID from your wallet app');
    expect(safeDepositVerificationMessage('tx_not_found')).toContain('transfer appears on the network');
    expect(safeDepositVerificationMessage('tx_failed')).toContain('failed on the network');
    expect(safeDepositVerificationMessage('transfer_not_found')).toContain('BNB Smart Chain');
    expect(safeDepositVerificationMessage('pending_confirmations')).toContain('network is still checking it');
    expect(safeDepositVerificationMessage('claim_amount_mismatch')).toContain('doesn’t match');
    expect(safeDepositVerificationMessage('duplicate_tx')).toContain('cannot be credited again');
  });

  it('explains that a rejected or expired flow needs a safe recovery action', () => {
    expect(safeDepositVerificationMessage('claim_expired')).toContain('Get a new amount');
    expect(safeDepositVerificationMessage('transaction_predates_claim')).toContain('before your deposit request was created');
    expect(safeDepositVerificationMessage('server_misconfigured')).toContain('don’t send funds');
  });

  it('never exposes an unknown transport code or raw provider response', () => {
    const message = safeDepositVerificationMessage('provider_internal_stack_trace');
    expect(message).toBe('We couldn’t verify this transfer right now. Check the transaction ID and try again shortly.');
    expect(message).not.toContain('provider_internal_stack_trace');
  });
});
