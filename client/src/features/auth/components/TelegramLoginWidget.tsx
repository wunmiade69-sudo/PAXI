import { useEffect, useRef } from 'react';
import { configService } from '@/lib/config/configService';

interface TelegramWidgetPayload {
  id?: unknown;
  auth_date?: unknown;
  hash?: unknown;
  [key: string]: unknown;
}

interface TelegramLoginWidgetProps {
  onAuth: (payload: Record<string, string>) => void;
  botName?: string;
  buttonSize?: 'large' | 'medium' | 'small';
  cornerRadius?: number;
  requestAccess?: 'write';
  showUserPhoto?: boolean;
}

export function TelegramLoginWidget({
  onAuth,
  botName,
  buttonSize = 'large',
  cornerRadius,
  requestAccess = 'write',
  showUserPhoto = true,
}: TelegramLoginWidgetProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const config = configService.getConfig();
  const finalBotName = (botName || config.telegramBotUsername).replace(/^@/, '');

  useEffect(() => {
    if (!finalBotName || !containerRef.current) return undefined;

    const callbackName = `__paxiTelegramAuth_${Math.random().toString(36).slice(2)}`;
    const windowWithCallback = window as unknown as Window & Record<string, unknown>;
    windowWithCallback[callbackName] = (payload: TelegramWidgetPayload) => {
      if (!payload || typeof payload !== 'object') return;
      const id = String(payload.id ?? '');
      const authDate = String(payload.auth_date ?? '');
      const hash = String(payload.hash ?? '');
      if (!id || !authDate || !/^[a-f0-9]{64}$/i.test(hash)) return;

      const serialized = Object.fromEntries(
        Object.entries(payload)
          .filter(([, value]) => value !== undefined && value !== null)
          .map(([key, value]) => [key, String(value)]),
      );
      onAuth(serialized);
    };

    const script = document.createElement('script');
    script.src = 'https://telegram.org/js/telegram-widget.js?22';
    script.async = true;
    script.setAttribute('data-telegram-login', finalBotName);
    script.setAttribute('data-size', buttonSize);
    script.setAttribute('data-request-access', requestAccess);
    script.setAttribute('data-userpic', String(showUserPhoto));
    script.setAttribute('data-onauth', `${callbackName}(user)`);
    if (cornerRadius !== undefined) script.setAttribute('data-radius', String(cornerRadius));

    containerRef.current.replaceChildren(script);

    return () => {
      containerRef.current?.replaceChildren();
      delete windowWithCallback[callbackName];
    };
  }, [buttonSize, cornerRadius, finalBotName, onAuth, requestAccess, showUserPhoto]);

  return <div ref={containerRef} className="flex min-h-12 justify-center" aria-label="Telegram Login Widget" />;
}
