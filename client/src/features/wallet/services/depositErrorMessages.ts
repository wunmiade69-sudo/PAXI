export function safeDepositVerificationMessage(code: unknown): string {
  switch (code) {
    case 'invalid_hash':
      return 'That transaction ID looks incomplete. Copy the full ID from your wallet app and try again.';
    case 'tx_not_found':
      return 'We can’t find this transfer yet. Check the ID or try again after the transfer appears on the network.';
    case 'tx_failed':
      return 'This transfer failed on the network and cannot be added to your balance.';
    case 'transfer_not_found':
      return 'We couldn’t find a USDT transfer to your PAXI deposit address. Check that you used BNB Smart Chain and the address shown in PAXI.';
    case 'transaction_predates_claim':
      return 'This transfer was sent before your deposit request was created. Start a new request before sending again.';
    case 'claim_collision':
      return 'This deposit is already being checked. Please wait a moment, then check your deposit history.';
    case 'claim_unavailable':
      return 'We can’t start your deposit request right now. Refresh your Wallet and try again shortly.';
    case 'invalid_requested_amount':
      return 'Enter a valid USDT amount (up to two decimal places), then confirm your deposit request before sending.';
    case 'invalid_claim_action':
      return 'This deposit request has expired or changed. Refresh your Wallet and start again.';
    case 'duplicate_tx':
      return 'This transaction has already been submitted and cannot be credited again.';
    case 'unsupported_currency':
      return 'Only USDT sent using BNB Smart Chain can be checked here.';
    case 'unauthorized':
      return 'Your session has expired. Please reopen PAXI and try again.';
    case 'account_not_found':
      return 'Your PAXI account is not ready for deposit verification yet. Please reopen the app and try again.';
    case 'server_misconfigured':
      return 'Deposit checking is temporarily unavailable. Please don’t send funds until your PAXI deposit address is visible again.';
    case 'rejected_tx':
      return 'This deposit was declined and can’t be submitted again.';
    case 'wrong_provider_network':
      return 'We can’t check deposits right now. Please try again later.';
    case 'verification_unavailable':
      return 'Deposit checking is temporarily unavailable. Please wait a moment and try again.';
    case 'claim_required':
      return 'Get a deposit amount from PAXI before sending USDT, then submit your transaction ID.';
    case 'claim_not_found':
      return 'We couldn’t find this deposit request. Start a new one before sending USDT.';
    case 'claim_expired':
      return 'This deposit request has expired. Get a new amount before sending USDT.';
    case 'claim_amount_mismatch':
      return 'The amount sent doesn’t match the amount in your deposit request. Check both amounts before trying again.';
    case 'claim_already_matched':
      return 'This deposit request is already linked to another transfer. Check your deposit history before starting another one.';
    case 'pending_confirmations':
      return 'We found your transfer. The network is still checking it. Please check again shortly.';
    case 'insufficient_confirmations':
      return 'Your transfer is still being checked. Your balance will update when the check is complete.';
    default:
      return 'We couldn’t verify this transfer right now. Check the transaction ID and try again shortly.';
  }
}
