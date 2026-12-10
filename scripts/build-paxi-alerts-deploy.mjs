import { readFile, writeFile } from 'node:fs/promises';

const projectRoot = new URL('..', import.meta.url);
const functionPath = new URL('../supabase/functions/paxi-alerts/index.ts', import.meta.url);
const outputPath = new URL('../qa/paxi-alerts-deploy.json', import.meta.url);
const content = await readFile(functionPath, 'utf8');
const payload = {
  project_id: 'adgfjjrcsutmezzlovad',
  name: 'paxi-alerts',
  entrypoint_path: 'index.ts',
  verify_jwt: false,
  files: [{ name: 'index.ts', content }],
};
await writeFile(outputPath, `${JSON.stringify(payload, null, 2)}\n`);
void projectRoot;
