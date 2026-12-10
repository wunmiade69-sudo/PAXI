import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const projectRoot = resolve(process.cwd());
const read = (relativePath: string) => readFileSync(resolve(projectRoot, relativePath), 'utf8');

describe('Spin Wheel presentation guards', () => {
  it('uses reduced-motion-safe wheel motion and a clear prize reveal', () => {
    const page = read('client/src/features/spins/pages/SpinWheelPage.tsx');
    const styles = read('client/src/styles/index.css');
    expect(page).toContain('paxi-spin-pointer-active');
    expect(page).toContain('paxi-spin-burst');
    expect(page).toContain('Prize secured');
    expect(page).toContain('aria-live="polite"');
    expect(page).toContain('CONFIRMING YOUR PRIZE…');
    expect(page).toContain('SPIN NOW');
    expect(styles).toContain('@media (prefers-reduced-motion: reduce)');
    expect(styles).toContain('.paxi-spin-aura');
    expect(styles).toContain('.paxi-spin-burst');
  });

  it('keeps the outcome server-authoritative while changing only presentation', () => {
    const page = read('client/src/features/spins/pages/SpinWheelPage.tsx');
    expect(page).toContain('SpinService.executeSpin(wheelType)');
    expect(page).toContain('outcome.rewardConfigId');
    expect(page).not.toContain('Math.random()');
    expect(page).not.toContain('setLastOutcome({');
  });
});
