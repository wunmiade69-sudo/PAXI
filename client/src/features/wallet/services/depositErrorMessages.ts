export function safeDepositVerificationMessage(code: unknown): string {
  switch (code) {
    case 'invalid_hash':
      return 'That transaction hash looks incomplete. Paste the full BSC hash beginning with 0x.';
    case 'tx_not_found':
      return 'That transaction hash cannot be found on BSC yet. Check the hash or try again after the transaction is broadcast. If you just sent it, wait for it to appear on BSC before retrying.';
    case 'tx_failed':
      return 'That BSC transaction failed and cannot be credited.';
    case 'transfer_not_found':
      return 'This transaction does not contain a USDT (BEP20) transfer to your assigned PAXI deposit address. Confirm that you used BSC and the server-issued address.';
    case 'transaction_predates_claim':
      return 'This transaction was mined before your exact-amount claim was created. Create a new claim and use a newly sent BSC deposit.';
    case 'claim_collision':
      return 'This exact-amount claim is already being processed. Wait a moment and check your deposit history before trying again.';
    case 'claim_unavailable':
      return 'Your exact-amount claim is temporarily unavailable. Please reload the Wallet and try again shortly.';
    case 'invalid_requested_amount':
      return 'Enter a positive USDT amount with no more than two decimal places, then reserve it before sending.';
    case 'invalid_claim_action':
      return 'This deposit request needs to be refreshed. Reload the Wallet and create a new exact-amount claim.';
    case 'duplicate_tx':
      return 'This transaction has already been submitted and cannot be credited again.';
    case 'unsupported_currency':
      return 'Only USDT deposits on BNB Smart Chain (BEP20) can be verified here.';
    case 'unauthorized':
      return 'Your session has expired. Please reopen PAXI and try again.';
    case 'account_not_found':
      return 'Your PAXI account is not ready for deposit verification yet. Please reopen the app and try again.';
    case 'server_misconfigured':
      return 'Deposit verification is temporarily unavailable. Do not send funds until the deposit address is shown again.';
    case 'rejected_tx':
      return 'This BSC deposit was rejected and cannot be submitted again.';
    case 'wrong_provider_network':
      return 'BSC verification is temporarily unavailable because the blockchain provider is not on BNB Smart Chain. Please try again later.';
    case 'verification_unavailable':
      return 'BSC verification is temporarily unavailable. Please wait a moment and try again.';
    case 'claim_required':
      return 'Reserve an exact USDT deposit amount before you submit a BSC transaction hash.';
    case 'claim_not_found':
      return 'Your BSC deposit claim was not found. Create a new exact amount before depositing.';
    case 'claim_expired':
      return 'Your BSC deposit claim expired. Create a new exact amount before depositing.';
    case 'claim_amount_mismatch':
      return 'The USDT amount in this transaction does not match your reserved exact deposit amount.';
    case 'claim_already_matched':
      return 'This BSC deposit claim is already connected to another transaction. Check your deposit history before creating another claim.';
    case 'pending_confirmations':
      return 'The transaction is on BSC but does not have enough confirmations yet. Wait for the required confirmations, then try again.';
    case 'insufficient_confirmations':
      return 'The transaction is still awaiting the required BSC confirmations. Your balance has not changed.';
    default:
      return 'We could not verify that transaction right now. Check the hash and try again shortly.';
  }
}
