import type { CSSProperties, RefObject } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Button } from '@/shared/components/ui';
import type { SpinOutcome } from '../services/spinService';

interface Props {
  outcome: SpinOutcome | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  returnFocus: RefObject<HTMLButtonElement | null>;
}

/** Dismissal is presentation only: the server has already settled this reward. */
export function SpinPrizeReveal({ outcome, open, onOpenChange, returnFocus }: Props) {
  return (
    <Dialog.Root open={open && Boolean(outcome)} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="paxi-prize-overlay fixed inset-0 z-[80] bg-ink/85 backdrop-blur-sm" />
        <Dialog.Content
          className="paxi-prize-reveal fixed left-1/2 top-1/2 z-[81] max-h-[80dvh] w-[calc(100%_-_2rem)] max-w-sm overflow-y-auto rounded-3xl border border-gold/40 bg-surface p-6 text-center text-paper shadow-[0_24px_100px_rgba(0,0,0,0.6)] focus:outline-none"
          onCloseAutoFocus={(event) => { event.preventDefault(); returnFocus.current?.focus(); }}
        >
          <div className="pointer-events-none absolute inset-x-0 top-6 h-32 overflow-hidden" aria-hidden="true">
            {Array.from({ length: 12 }, (_, index) => <span key={index} className="paxi-prize-confetti" style={{
              '--piece-x': `${(index % 2 ? 1 : -1) * (24 + Math.floor(index / 2) * 19)}px`,
              '--piece-turn': `${index * 53}deg`,
              animationDelay: `${index * 22}ms`,
              backgroundColor: index % 3 === 0 ? 'var(--color-violet)' : 'var(--color-gold)',
            } as CSSProperties} />)}
          </div>
          <div className="relative mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-full border border-gold/30 bg-gold/10 text-4xl text-gold" aria-hidden="true">✦</div>
          <Dialog.Title className="font-display text-xl font-semibold">Your reward is confirmed</Dialog.Title>
          <p className="mt-4 break-words text-3xl font-bold leading-tight text-gold">{outcome?.label}</p>
          <Dialog.Description className="mt-3 text-sm leading-6 text-mist">
            Added to your PAXI account. No second claim or payment is needed. In-app rewards are not on-chain transfers.
          </Dialog.Description>
          {Boolean(outcome?.bonusLuckyDrawTickets) && <p className="mt-3 text-sm text-paper">+{outcome?.bonusLuckyDrawTickets} bonus Lucky Draw ticket(s)</p>}
          {outcome?.bonusBoosterName && <p className="mt-2 text-sm text-paper">{outcome.bonusBoosterName} activated</p>}
          <Dialog.Close asChild><Button variant="primary" fullWidth className="mt-6">Done</Button></Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
