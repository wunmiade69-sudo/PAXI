import { useEffect, useRef, useState } from 'react';
import { useAdminStore } from '@stores/adminStore';
import {
  generatePublicHelp, getPublicHelpStatus, PublicHelpError, PUBLIC_HELP_TOPICS,
  type PublicHelpAction, type PublicHelpResult, type PublicHelpStatus, type PublicHelpTopic,
} from '../../services/adminAiService';

type PanelStatus = PublicHelpStatus | 'checking' | 'error' | 'forbidden';
interface PanelState { status: PanelStatus; busy: boolean; result: PublicHelpResult | null; error: string | null }
const initial: PanelState = { status: 'checking', busy: false, result: null, error: null };

export default function AiAssistantSection() {
  const { sessionToken, isAdminMode, permissions, adminSession } = useAdminStore();
  const canUse = permissions?.ai_assistant?.view === true && permissions?.ai_assistant?.ask === true;
  const [action, setAction] = useState<PublicHelpAction>('explain');
  const [topic, setTopic] = useState<PublicHelpTopic>('general_navigation');
  const [panel, setPanel] = useState<PanelState>(initial);
  const mounted = useRef(false);
  const sequence = useRef(0);
  const pending = useRef<AbortController | null>(null);

  function hasCurrentSession(token: string | null): token is string {
    const current = useAdminStore.getState();
    const expiry = current.adminSession?.expiresAt;
    return Boolean(token && current.sessionToken === token && current.isAdminMode &&
      current.permissions?.ai_assistant?.view === true && current.permissions?.ai_assistant?.ask === true &&
      (!expiry || Date.parse(expiry) > Date.now()));
  }

  function invalidate() {
    sequence.current += 1;
    pending.current?.abort();
    pending.current = null;
  }

  async function checkStatus() {
    if (!mounted.current || !hasCurrentSession(sessionToken) || pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    const request = ++sequence.current;
    setPanel({ ...initial });
    try {
      const status = await getPublicHelpStatus(sessionToken, controller.signal);
      if (mounted.current && request === sequence.current && hasCurrentSession(sessionToken)) setPanel({ status, busy: false, result: null, error: null });
    } catch (error) {
      if (mounted.current && request === sequence.current && hasCurrentSession(sessionToken)) setPanel({ status: 'error', busy: false, result: null, error: error instanceof PublicHelpError ? error.message : 'Public help status is unavailable.' });
    } finally {
      if (request === sequence.current) pending.current = null;
    }
  }

  useEffect(() => {
    mounted.current = true;
    invalidate();
    setPanel({ ...initial });
    const loseSession = () => {
      if (hasCurrentSession(sessionToken)) return;
      invalidate();
      if (mounted.current) setPanel({ status: 'forbidden', busy: false, result: null, error: 'A current administrator session and both AI permissions are required.' });
    };
    // Subscription invalidates synchronously, before a slow render or promise
    // resolution can expose a previous session's mounted-only result.
    const unsubscribe = useAdminStore.subscribe(loseSession);
    const expiry = adminSession?.expiresAt ? Date.parse(adminSession.expiresAt) : NaN;
    const expiryTimer = Number.isFinite(expiry) ? setTimeout(loseSession, Math.max(0, Math.min(expiry - Date.now(), 2_147_483_647))) : undefined;
    if (hasCurrentSession(sessionToken)) void checkStatus();
    else loseSession();
    return () => {
      mounted.current = false;
      invalidate();
      unsubscribe();
      if (expiryTimer !== undefined) clearTimeout(expiryTimer);
    };
    // New session/permission capability or expiry resets all local results.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionToken, isAdminMode, canUse, adminSession?.expiresAt]);

  async function generate() {
    // Ref guard prevents repeat clicks before React commits the busy state.
    if (!mounted.current || pending.current || panel.status !== 'ready' || !hasCurrentSession(sessionToken)) return;
    const controller = new AbortController();
    pending.current = controller;
    const request = ++sequence.current;
    setPanel({ status: 'ready', busy: true, result: null, error: null });
    try {
      const result = await generatePublicHelp(sessionToken, action, topic, controller.signal);
      if (mounted.current && request === sequence.current && hasCurrentSession(sessionToken)) setPanel({ status: 'ready', busy: false, result, error: null });
    } catch (error) {
      if (!mounted.current || request !== sequence.current || !hasCurrentSession(sessionToken)) return;
      const code = error instanceof PublicHelpError ? error.code : '';
      const status: PanelStatus = code === 'feature_disabled' ? 'disabled' : code === 'configuration_required' ? 'configuration_required' : code === 'invalid_session' || code === 'permission_denied' ? 'forbidden' : 'ready';
      setPanel({ status, busy: false, result: null, error: error instanceof PublicHelpError ? error.message : 'Public help is unavailable. No automatic retry will occur.' });
    } finally {
      if (request === sequence.current) pending.current = null;
    }
  }

  const locked = !canUse || !isAdminMode || !sessionToken || panel.status !== 'ready' || panel.busy;
  const control = 'rounded-lg border border-gold/20 bg-ink px-3 py-2 text-sm text-paper disabled:opacity-50';
  return (
    <section className="space-y-4 rounded-xl border border-gold/20 bg-surface p-4 sm:p-6" aria-label="Public-information AI help">
      <h3 className="text-lg font-semibold text-paper">Public-information help and draft templates</h3>
      <p className="text-sm text-mist">Fixed public topics only. No account data, private operations, analytics or free-text prompts. Nothing is saved, published or executed.</p>
      <p className="text-sm text-mist">Default off. Owner configuration must acknowledge free-tier data use, billing disabled, and eligibility of the actual client audience and regions. An admin panel alone does not establish compliance. These acknowledgments are not automatic verification or a free-cost guarantee.</p>
      <p className="text-xs text-mist">The actual API client must not be directed toward or likely accessed by under-18s, and must be for professional/business use. Paid-Services-only availability in the EEA, Switzerland or UK is incompatible with this billing-disabled free-tier configuration.</p>
      <details className="rounded-lg border border-paper/10 p-3 text-sm text-mist">
        <summary className="min-h-11 cursor-pointer font-medium text-paper">Owner setup checklist</summary>
        <ol className="list-decimal space-y-2 pl-5 leading-6">
          <li>Have the durable quota SQL reviewed, tested and installed, and deploy the matching admin-ai-public-help function.</li>
          <li>Grant both AI Assistant → View and Ask only to eligible admin roles. Ordinary player access is not supported.</li>
          <li>Add PAXI_ADMIN_AI_API_KEY privately in Supabase Edge Function secrets, never in the Mini App or a VITE variable.</li>
          <li>Complete the documented billing, audience, regional and data-use reviews before setting their acknowledgment flags and enabling the feature.</li>
          <li>Refresh status, then generate one fixed public topic. Review the draft manually; it cannot change settings, rewards or tasks.</li>
        </ol>
        <p className="mt-2 text-xs">An API key alone does not enable this assistant. Deployment and live provider verification are separate acceptance steps; no automatic retries or paid fallback are used.</p>
      </details>
      <p role="status" className="text-sm text-gold">
        {panel.status === 'checking' ? 'Checking server configuration; no generation requested.' :
          panel.status === 'disabled' ? 'Disabled on the server. Generation is unavailable.' :
          panel.status === 'configuration_required' ? 'Owner configuration and eligibility acknowledgments are incomplete. Generation is blocked.' :
          panel.status === 'ready' ? 'Configuration acknowledged; each generation still requires server authorization and durable quota approval. Not live data.' :
          panel.status === 'forbidden' ? 'Current session and both AI view/ask permissions are required.' : 'Server configuration could not be confirmed. Generation is blocked.'}
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm text-mist">Action
          <select aria-label="Help action" className={control} disabled={locked} value={action} onChange={(event) => { setAction(event.target.value as PublicHelpAction); setPanel((old) => ({ ...old, result: null, error: null })); }}>
            <option value="explain">Explain public topic</option><option value="draft_template">Draft support template</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm text-mist">Topic
          <select aria-label="Public topic" className={control} disabled={locked} value={topic} onChange={(event) => { setTopic(event.target.value as PublicHelpTopic); setPanel((old) => ({ ...old, result: null, error: null })); }}>
            {PUBLIC_HELP_TOPICS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <button type="button" className={control} disabled={locked} onClick={() => void generate()}>{panel.busy ? 'Generating…' : 'Generate'}</button>
        {panel.busy && <button type="button" className={control} onClick={() => { invalidate(); setPanel({ status: 'ready', busy: false, result: null, error: 'Cancelled locally. A server attempt may still consume quota. No automatic retry will occur.' }); }}>Cancel</button>}
        {!panel.busy && panel.status !== 'checking' && panel.status !== 'forbidden' && <button type="button" className={control} onClick={() => void checkStatus()}>Refresh status</button>}
      </div>
      {panel.error && <p role="alert" className="text-sm text-danger">{panel.error}</p>}
      {panel.result && canUse && isAdminMode && sessionToken && <div className="space-y-3 border-t border-gold/20 pt-4">
        <p className="text-sm font-semibold text-gold">AI-generated advisory — manual review required; unsaved draft</p>
        <p className="text-xs text-mist">Source: {panel.result.source}<br />Source version: {panel.result.sourceVersion}<br />Server generated at: {panel.result.generatedAt}</p>
        <pre role="region" aria-label="Generated public help" className="whitespace-pre-wrap break-words font-sans text-sm text-paper">{panel.result.text}</pre>
      </div>}
    </section>
  );
}
