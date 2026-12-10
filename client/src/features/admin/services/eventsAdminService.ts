import { callAdminFunction } from './adminFunctionClient';
export type EventEffectType = 'mining_rate' | 'xp_rate' | 'spin_luck' | 'lucky_draw_ticket' | 'reward_rate';

export interface AdminEvent {
  id: string;
  name: string;
  description: string;
  effectType: EventEffectType;
  multiplierValue: number;
  startsAt: string;
  endsAt: string;
  isActive: boolean;
}

async function callFunction(body: Record<string, unknown>): Promise<any> {
  return callAdminFunction<any>('admin-events', body);
}

function mapRow(row: any): AdminEvent {
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? '',
    effectType: row.effect_type,
    multiplierValue: parseFloat(row.multiplier_value),
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    isActive: row.is_active,
  };
}

export async function listEvents(sessionToken: string): Promise<AdminEvent[]> {
  const data = await callFunction({ sessionToken, mode: 'list' });
  return (data.events ?? []).map(mapRow);
}

export async function createEvent(
  sessionToken: string,
  params: {
    name: string;
    description: string;
    effectType: EventEffectType;
    multiplierValue: number;
    startsAt: string;
    endsAt: string;
  },
): Promise<AdminEvent> {
  const data = await callFunction({ sessionToken, mode: 'create', event: params });
  return mapRow(data.event);
}

export async function setEventActive(sessionToken: string, eventId: string, isActive: boolean): Promise<void> {
  await callFunction({ sessionToken, mode: 'set_active', eventId, isActive });
}
