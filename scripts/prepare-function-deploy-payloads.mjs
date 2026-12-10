import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const projectRoot = '/home/ubuntu/paxi-launch-v2';
const projectId = 'adgfjjrcsutmezzlovad';
const outputDirectory = '/tmp/paxi-function-deploys';
const sharedFiles = [
  '_shared/supabaseAdmin.ts',
  '_shared/cors.ts',
  '_shared/telegramValidation.ts',
  '_shared/hashIp.ts',
];
const functions = [
  { slug: 'telegram-auth', verifyJwt: true },
  { slug: 'admin-legacy-config', verifyJwt: true },
  // This handler validates the server-side admin session itself. Its current
  // production contract deliberately accepts the public gateway key and must
  // remain compatible with Telegram-only administrator access.
  { slug: 'admin-review-withdrawal', verifyJwt: false },
];

async function source(relativePath) {
  return readFile(resolve(projectRoot, 'supabase/functions', relativePath), 'utf8');
}

await mkdir(outputDirectory, { recursive: true });

for (const functionConfig of functions) {
  const files = [
    {
      name: `${functionConfig.slug}/index.ts`,
      content: await source(`${functionConfig.slug}/index.ts`),
    },
    ...(await Promise.all(sharedFiles.map(async (relativePath) => ({
      name: relativePath,
      content: await source(relativePath),
    })))),
  ];

  const payload = {
    project_id: projectId,
    name: functionConfig.slug,
    entrypoint_path: `${functionConfig.slug}/index.ts`,
    verify_jwt: functionConfig.verifyJwt,
    files,
  };

  await writeFile(
    resolve(outputDirectory, `${functionConfig.slug}.json`),
    `${JSON.stringify(payload)}\n`,
    'utf8',
  );
}

console.log(`Prepared ${functions.length} credential-free deployment payloads in ${outputDirectory}`);
