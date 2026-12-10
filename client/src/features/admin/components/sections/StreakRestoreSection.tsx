import { Card, CardContent } from '@/shared/components/ui';

export default function StreakRestoreSection() {
  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold text-white">Streak recovery</h3>
        <p className="text-sm text-mist">
          Read-only policy information. Manual administrator restoration is retired; there is no admin bypass.
        </p>
      </div>
      <Card variant="default" padding="md">
        <CardContent className="space-y-3 text-sm text-mist">
          <p>
            Players must complete three verified ads through the self-service recovery flow.
            The policy allows at most four recoveries per UTC calendar month.
          </p>
          <p>
            Verification requires three distinct, authenticated, server-confirmed provider-qualified
            rewarded shows; it is not proof of full-video duration. Recovery is disabled by default
            and requires provider verification and release gating. If provider
            verification is unavailable or the release gate is closed, recovery remains unavailable.
            This page does not confirm that recovery is enabled in the deployed app.
          </p>
          <p>
            Historical administrator actions remain accessible in Audit Logs to administrators
            with audit_logs.view permission. No recovery counts or individual eligibility are loaded here.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
