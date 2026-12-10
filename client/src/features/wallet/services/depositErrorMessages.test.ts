import { describe, expect, it } from 'vitest';
import { safeDepositVerificationMessage } from './depositErrorMessages';

describe('safeDepositVerificationMessage', () => {
  it('explains the common BSC transaction failure states', () => {
    expect(safeDepositVerificationMessage('invalid_hash')).toContain('full BSC hash');
    expect(safeDepositVerificationMessage('tx_not_found')).toContain('wait for it to appear on BSC');
    expect(safeDepositVerificationMessage('tx_failed')).toContain('failed and cannot be credited');
    expect(safeDepositVerificationMessage('transfer_not_found')).toContain('USDT (BEP20)');
    expect(safeDepositVerificationMessage('pending_confirmations')).toContain('not have enough confirmations');
    expect(safeDepositVerificationMessage('claim_amount_mismatch')).toContain('does not match');
    expect(safeDepositVerificationMessage('duplicate_tx')).toContain('cannot be credited again');
  });

  it('explains that a rejected or expired flow needs a safe recovery action', () => {
    expect(safeDepositVerificationMessage('claim_expired')).toContain('Create a new exact amount');
    expect(safeDepositVerificationMessage('transaction_predates_claim')).toContain('newly sent BSC deposit');
    expect(safeDepositVerificationMessage('server_misconfigured')).toContain('Do not send funds');
  });

  it('never exposes an unknown transport code or raw provider response', () => {
    const message = safeDepositVerificationMessage('provider_internal_stack_trace');
    expect(message).toBe('We could not verify that transaction right now. Check the hash and try again shortly.');
    expect(message).not.toContain('provider_internal_stack_trace');
  });
});
