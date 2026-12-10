import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { loadPublicEnv, PublicEnvError } from './config/publicEnv';
import '@/styles/index.css';

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Root element #root not found in index.html');
}

async function bootstrap() {
  try {
    // Validate before loading providers or constructing a backend client.
    loadPublicEnv(import.meta.env, { isDevServer: import.meta.env.DEV });
  } catch (error) {
    const message = error instanceof PublicEnvError ? error.message : 'PAXI configuration is unavailable.';
    const heading = document.createElement('h1');
    heading.textContent = 'PAXI setup required';
    const details = document.createElement('p');
    details.textContent = message;
    rootElement!.replaceChildren(heading, details);
    return;
  }

  try {
    const { App } = await import('@app/App');
    createRoot(rootElement!).render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
  } catch {
    // A failed initial chunk cannot reach React's not-yet-mounted boundary.
    // Keep recovery manual, preserve launch data, and never expose raw errors.
    const recovery = document.createElement('main');
    recovery.className = 'flex min-h-screen flex-col items-center justify-center bg-ink px-6 text-center text-paper';
    const heading = document.createElement('h1');
    heading.className = 'font-display text-xl font-semibold';
    heading.textContent = 'PAXI could not finish loading';
    const details = document.createElement('p');
    details.className = 'mt-2 max-w-xs text-sm text-mist';
    details.textContent = 'Check your connection, then reload PAXI.';
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'mt-8 min-h-11 rounded-full bg-gold px-8 py-3 text-sm font-semibold text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold';
    retry.textContent = 'Reload PAXI';
    retry.addEventListener('click', () => {
      retry.disabled = true;
      try {
        const retryUrl = new URL(window.location.href);
        retryUrl.searchParams.set('paxi_retry', String(Date.now()));
        window.location.replace(retryUrl.toString());
      } catch {
        window.location.reload();
      }
    });
    recovery.append(heading, details, retry);
    rootElement!.replaceChildren(recovery);
  }
}

void bootstrap();
