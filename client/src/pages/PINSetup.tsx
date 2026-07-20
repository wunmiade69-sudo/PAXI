import { useState } from 'react';
import { ArrowLeft, Delete, ShieldCheck } from 'lucide-react';

function validatePIN(pin: string): boolean {
  return /^\d{6}$/.test(pin);
}

interface PINSetupProps {
  onPINSet: (pin: string) => void;
  onBack: () => void;
}

export default function PINSetup({ onPINSet, onBack }: PINSetupProps) {
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [step, setStep] = useState<'create' | 'confirm'>('create');
  const [error, setError] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);

  const handleKeyPress = (digit: string) => {
    if (step === 'create') {
      if (pin.length < 6) {
        setPin(pin + digit);
        setError('');
      }
    } else {
      if (confirmPin.length < 6) {
        setConfirmPin(confirmPin + digit);
        setError('');
      }
    }
  };

  const handleBackspace = () => {
    if (step === 'create') {
      setPin(pin.slice(0, -1));
    } else {
      setConfirmPin(confirmPin.slice(0, -1));
    }
  };

  const handleContinue = () => {
    if (step === 'create') {
      if (!validatePIN(pin)) {
        setError('Your PIN must be exactly 6 digits.');
        return;
      }
      setStep('confirm');
      setError('');
    } else {
      if (!validatePIN(confirmPin)) {
        setError('Your PIN must be exactly 6 digits.');
        return;
      }
      if (pin !== confirmPin) {
        setError("Those PINs don't match. Please try again.");
        setPin('');
        setConfirmPin('');
        setStep('create');
        return;
      }
      setIsProcessing(true);
      setTimeout(() => {
        onPINSet(pin);
      }, 500);
    }
  };

  const currentPin = step === 'create' ? pin : confirmPin;
  const isComplete = currentPin.length === 6;

  return (
    <div className="min-h-screen bg-background flex flex-col px-6 py-8">
      {/* Header */}
      <div className="flex items-center justify-between mb-8">
        <button
          onClick={onBack}
          className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>
        <h1 className="text-lg font-semibold text-foreground">Secure Your Wallet</h1>
        <div className="w-12" />
      </div>

      {/* Content */}
      <div className="flex-1 flex flex-col items-center justify-center max-w-md mx-auto w-full">
        {/* Step indicator */}
        <div className="mb-8 text-center">
          <p className="text-muted-foreground text-xs font-medium uppercase tracking-wide">Step 3 of 4</p>
          <div className="flex gap-2 mt-2 justify-center">
            <div className="w-2 h-2 bg-accent rounded-full" />
            <div className="w-2 h-2 bg-accent rounded-full" />
            <div className="w-2 h-2 bg-accent rounded-full" />
            <div className="w-2 h-2 bg-muted rounded-full" />
          </div>
        </div>

        {/* Title */}
        <h2 className="text-2xl font-bold text-foreground mb-2 text-center">
          {step === 'create' ? 'Create a PIN' : 'Confirm Your PIN'}
        </h2>
        <p className="text-muted-foreground text-sm text-center mb-8 max-w-xs">
          {step === 'create'
            ? 'Choose a 6-digit PIN to unlock the app. It never leaves this device.'
            : 'Enter the same 6-digit PIN once more to confirm it.'}
        </p>

        {/* PIN Display */}
        <div className="glass-card w-full mb-8 py-8">
          <div className="flex justify-center gap-3">
            {[...Array(6)].map((_, i) => (
              <div
                key={i}
                className={`w-12 h-12 bg-secondary/50 border-2 rounded-lg flex items-center justify-center text-2xl font-bold text-accent transition-all duration-200 ${
                  i < currentPin.length ? 'border-accent' : 'border-accent/30'
                }`}
              >
                {i < currentPin.length ? '●' : ''}
              </div>
            ))}
          </div>
        </div>

        {/* Error Message */}
        {error && (
          <div className="w-full bg-destructive/10 border border-destructive/30 rounded-lg p-4 mb-6">
            <p className="text-sm text-destructive">{error}</p>
          </div>
        )}

        {/* Numeric Keypad */}
        <div className="w-full glass-card mb-6 p-4">
          <div className="grid grid-cols-3 gap-3">
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((digit) => (
              <button
                key={digit}
                onClick={() => handleKeyPress(digit.toString())}
                className="aspect-square bg-secondary hover:bg-muted border border-border rounded-lg text-foreground font-semibold text-xl transition-colors"
              >
                {digit}
              </button>
            ))}
            <button
              onClick={() => handleKeyPress('0')}
              className="col-span-3 bg-secondary hover:bg-muted border border-border rounded-lg text-foreground font-semibold text-xl transition-colors py-3"
            >
              0
            </button>
          </div>

          {/* Backspace Button */}
          <button
            onClick={handleBackspace}
            className="w-full mt-3 flex items-center justify-center gap-2 bg-destructive/10 hover:bg-destructive/15 border border-destructive/30 rounded-lg text-destructive font-semibold py-3 transition-colors"
          >
            <Delete className="w-4 h-4" />
            Delete
          </button>
        </div>

        {/* Continue Button */}
        <button
          onClick={handleContinue}
          disabled={!isComplete || isProcessing}
          className="w-full py-3 bg-gradient-to-r from-accent to-accent/80 hover:from-accent/90 hover:to-accent/70 disabled:from-muted disabled:to-muted text-accent-foreground disabled:text-muted-foreground font-semibold rounded-lg transition-all duration-300 transform hover:scale-105 active:scale-95 disabled:cursor-not-allowed disabled:transform-none"
        >
          {isProcessing ? 'Setting PIN…' : step === 'create' ? 'Continue' : 'Confirm PIN'}
        </button>

        <div className="flex items-center gap-1.5 mt-6 text-xs text-muted-foreground">
          <ShieldCheck className="w-3.5 h-3.5" />
          <p>Your PIN is stored only on this device and is never sent to us.</p>
        </div>
      </div>
    </div>
  );
}
