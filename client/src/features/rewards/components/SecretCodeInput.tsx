import React, { useState } from 'react';
/** PAXI dark-gold reward feedback: names the server-returned reward without guessing its type. */
import { Card, CardContent, Button, Input } from '@/shared/components/ui';
import { haptics } from '@/lib/telegram/telegramClient';
import { useAuthStore } from '@stores/authStore';
import { redeemSecretCode } from '../services/secretCodeService';

function getRedemptionErrorMessage(error: unknown): string {
  const serverMessage = error instanceof Error ? error.message.trim() : '';

  if (/^this code isn['’]t valid\.?$/i.test(serverMessage)) {
    return 'This Secret Code is invalid or inactive. Check the spelling and try again.';
  }

  return serverMessage || 'We could not redeem this Secret Code. Please try again.';
}

export const SecretCodeInput: React.FC = () => {
  const [code, setCode] = useState('');
  const [hasInteracted, setHasInteracted] = useState(false);
  const [isRedeeming, setIsRedeeming] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const normalizedCode = code.trim();
  const requiredError = hasInteracted && !normalizedCode ? 'Enter a Secret Code to continue.' : null;
  const serverError = message?.type === 'error' ? message.text : null;
  const fieldError = requiredError ?? serverError;
  const canRedeem = Boolean(normalizedCode) && !isRedeeming;

  const handleRedeem = async () => {
    setHasInteracted(true);
    if (!normalizedCode) return;

    setIsRedeeming(true);
    setMessage(null);
    haptics.impact('light');
    try {
      const reward = await redeemSecretCode(normalizedCode);
      setMessage({
        type: 'success',
        text: reward.currency
          ? `🎉 You received ${reward.amount} ${reward.currency}${reward.label ? ` — ${reward.label}` : ''}.`
          : `🎉 You received ${reward.label}.`,
      });
      setCode('');
      setHasInteracted(false);
      await useAuthStore.getState().refreshBootstrap();
      haptics.notification('success');
    } catch (error) {
      setMessage({ type: 'error', text: getRedemptionErrorMessage(error) });
      haptics.notification('error');
    } finally {
      setIsRedeeming(false);
    }
  };

  return (
    <Card variant="default" padding="md" className="mb-4">
      <CardContent className="space-y-2">
        <h4 className="text-sm font-bold text-paper">🔐 Got a Secret Code?</h4>
        <div className="flex gap-2">
          <Input
            placeholder="Enter code…"
            value={code}
            error={fieldError ?? undefined}
            helperText={fieldError ? undefined : 'Enter the code exactly as shared. Redemption is verified securely.'}
            aria-invalid={Boolean(fieldError)}
            onBlur={() => setHasInteracted(true)}
            onChange={(event) => {
              setCode(event.target.value.toUpperCase());
              setHasInteracted(true);
              if (message?.type === 'error') setMessage(null);
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              event.preventDefault();
              void handleRedeem();
            }}
          />
          <Button variant="primary" isLoading={isRedeeming} disabled={!canRedeem} onClick={handleRedeem}>
            Redeem
          </Button>
        </div>
        {message?.type === 'success' && (
          <p role="status" aria-live="polite" className="text-xs text-success">{message.text}</p>
        )}
      </CardContent>
    </Card>
  );
};

export default SecretCodeInput;
