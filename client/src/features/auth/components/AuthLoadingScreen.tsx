import type { JSX } from 'react';
import { PaxiLaunchScreen } from './PaxiLaunchScreen';

interface AuthLoadingScreenProps {
  stage: 'authenticating' | 'loading_profile' | 'idle';
}

const STAGE_LABEL: Record<AuthLoadingScreenProps['stage'], string> = {
  idle: 'Starting up',
  authenticating: 'Connecting to Telegram',
  loading_profile: 'Loading your account',
};

export function AuthLoadingScreen({ stage }: AuthLoadingScreenProps): JSX.Element {
  return <PaxiLaunchScreen message={`${STAGE_LABEL[stage]}…`} />;
}
