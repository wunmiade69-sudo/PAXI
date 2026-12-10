/**
 * Clipboard utility reminder: keep this data-only helper independent from the
 * PAXI visual system. It must never create rewards or mutate referral state;
 * callers own haptics, toasts, and user-facing copy.
 */

export async function copyTextToClipboard(value: string): Promise<void> {
  if (!value) throw new Error('Nothing to copy');

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value);
    return;
  }

  if (typeof document === 'undefined') throw new Error('Clipboard unavailable');

  const textarea = document.createElement('textarea');
  textarea.value = value;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  textarea.style.pointerEvents = 'none';
  document.body.appendChild(textarea);
  textarea.select();

  try {
    if (!document.execCommand('copy')) throw new Error('Copy command failed');
  } finally {
    document.body.removeChild(textarea);
  }
}
