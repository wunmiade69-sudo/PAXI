import { readFile, writeFile } from 'node:fs/promises';

const query = await readFile(new URL('../supabase/migrations/20260816000000_telegram_alerts.sql', import.meta.url), 'utf8');
const payload = {
  project_id: 'adgfjjrcsutmezzlovad',
  name: 'telegram_alerts',
  query,
};
await writeFile(new URL('../qa/paxi-alerts-migration.json', import.meta.url), `${JSON.stringify(payload, null, 2)}\n`);
