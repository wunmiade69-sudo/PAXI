import { useState } from 'react';
import { ArrowLeft, Mail } from 'lucide-react';
import { toast } from 'sonner';
import { SUPPORT_EMAIL } from '@/lib/appInfo';

interface ReportIssueScreenProps {
  onBack: () => void;
}

const SEVERITIES: Array<{ id: 'low' | 'medium' | 'high'; label: string; hint: string }> = [
  { id: 'low', label: 'Minor', hint: 'Cosmetic or small annoyance' },
  { id: 'medium', label: 'Moderate', hint: 'Something is broken but I can work around it' },
  { id: 'high', label: 'Severe', hint: "Can't use the app, or funds/safety related" },
];

/**
 * No backend or database involved on purpose - this just opens the
 * device's email app with everything pre-filled, straight to support.
 * Simpler and more reliable than a submission table nobody has to maintain.
 */
export default function ReportIssueScreen({ onBack }: ReportIssueScreenProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [severity, setSeverity] = useState<'low' | 'medium' | 'high'>('medium');

  const canSubmit = title.trim().length > 0 && description.trim().length > 0;

  const handleSubmit = () => {
    const subject = `[${severity.toUpperCase()}] ${title.trim()}`;
    const body = [
      description.trim(),
      '',
      '---',
      `Severity: ${severity}`,
      `App: ${navigator.userAgent}`,
    ].join('\n');

    window.location.href = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    toast.success('Opening your email app…');
  };

  return (
    <div className="min-h-screen bg-background pb-16">
      <div className="sticky top-0 z-40 bg-secondary/50 backdrop-blur-xl border-b border-foreground/5">
        <div className="max-w-md mx-auto px-6 py-4 flex items-center gap-3">
          <button onClick={onBack} className="text-muted-foreground hover:text-foreground">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="text-lg font-bold text-foreground">Report an Issue</h1>
        </div>
      </div>

      <div className="max-w-md mx-auto px-6 py-6 space-y-6">
        <div className="glass-card p-4 flex items-start gap-2.5">
          <Mail className="w-4 h-4 text-muted-foreground mt-0.5 shrink-0" />
          <p className="text-xs text-muted-foreground">
            This opens your email app with everything filled in, sent straight to {SUPPORT_EMAIL}. Feel free to
            attach a screenshot there before sending.
          </p>
        </div>

        <div className="space-y-1.5">
          <p className="text-xs font-medium text-muted-foreground px-1">What went wrong?</p>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Short summary, e.g. 'Swap fails on BSC'"
            className="w-full bg-secondary border border-border rounded-lg py-2.5 px-3.5 text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-accent/50"
          />
        </div>

        <div className="space-y-1.5">
          <p className="text-xs font-medium text-muted-foreground px-1">Details</p>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={5}
            placeholder="What did you do, what happened, what did you expect instead?"
            className="w-full bg-secondary border border-border rounded-lg py-2.5 px-3.5 text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-accent/50 resize-none"
          />
        </div>

        <div className="space-y-2">
          <p className="text-xs font-medium text-muted-foreground px-1">Severity</p>
          <div className="space-y-2">
            {SEVERITIES.map((s) => (
              <button
                key={s.id}
                onClick={() => setSeverity(s.id)}
                className={`w-full text-left glass-card p-3 flex items-center justify-between transition-colors ${
                  severity === s.id ? 'ring-1 ring-accent' : ''
                }`}
              >
                <div>
                  <p className="text-sm font-semibold text-foreground">{s.label}</p>
                  <p className="text-xs text-muted-foreground">{s.hint}</p>
                </div>
              </button>
            ))}
          </div>
        </div>

        <button
          onClick={handleSubmit}
          disabled={!canSubmit}
          className="w-full bg-accent hover:bg-accent/90 disabled:opacity-40 disabled:cursor-not-allowed text-accent-foreground font-semibold text-sm py-3 rounded-lg transition-colors"
        >
          Open Email to Send Report
        </button>
      </div>
    </div>
  );
}
