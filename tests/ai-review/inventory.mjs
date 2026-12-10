import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Static review tooling, NOT an application AI service or security boundary.
// Never import application modules, read process.env, or open environment files.
export const repositoryRoot = fileURLToPath(new URL('../../', import.meta.url));
const sourceRoots = [
  'client/src', 'client/public', 'server', 'shared',
  'supabase/functions', 'supabase/migrations', 'drizzle',
];
const sourceExtensions = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.sql', '.html']);
const excludedDirectories = new Set(['.git', 'node_modules', 'dist', 'coverage']);
const aiDependency = /^(?:ai$|openai$|@ai-sdk\/|@anthropic-ai\/|@google\/(?:genai|generative-ai)$|@aws-sdk\/client-bedrock|@langchain\/|langchain$|llamaindex$|@llamaindex\/|@huggingface\/|@xenova\/transformers$|@mlc-ai\/|@tensorflow\/|onnxruntime-|ollama$|groq-sdk$|@mistralai\/|cohere-ai$|@google-cloud\/vertexai$|@openrouter\/)/i;
const rules = [
  ['ai-vocabulary', /\b(?:AI|LLM|RAG|GPT|OpenAI|Anthropic|Gemini|Groq|Ollama|OpenRouter|DeepSeek|Mistral|Cohere|Bedrock|Vertex|assistant|chatbot|generative|langchain|llamaindex|huggingface)\b/i],
  ['model-api', /\b(?:useChat|useCompletion|streamText|generateText|generateContent|embedMany)\s*\(|chat\.?completions|responses\.create\s*\(|api\.(?:openai|anthropic)\.|generativelanguage\.googleapis\./i],
  ['provider-config', /\b(?:VITE_)?(?:OPENAI|ANTHROPIC|GEMINI|GROQ|OLLAMA|OPENROUTER|DEEPSEEK|MISTRAL|COHERE|AI|LLM)_(?:API_KEY|KEY|PROVIDER|MODEL|BASE_URL|ENDPOINT)\b/],
  ['provider-config', /\bPAXI_ADMIN_AI_[A-Z_]+\b/],
  ['ai-permission', /\bai_assistant\b|\bai[._](?:ask|view|use)\b/i],
  ['ai-module', /(?:from\s*|import\s*\(|require\s*\()\s*['"](?:ai|openai|@ai-sdk\/[^'"]+|@anthropic-ai\/[^'"]+|@google\/(?:genai|generative-ai))['"]/],
];

export function isReviewableSource(relativePath) {
  const parts = relativePath.replaceAll('\\', '/').split('/');
  return !parts.some((part) => part.startsWith('.env') || excludedDirectories.has(part))
    && !/(?:^|\/)(?:credentials?|secrets?)\./i.test(parts.join('/'))
    && sourceExtensions.has(path.extname(relativePath));
}

// Return location/category only: never source lines, matches, URLs or key values.
export function findAiIndicators(source, relativePath) {
  const hits = [];
  for (const [index, line] of source.split(/\r?\n/).entries()) {
    for (const [category, pattern] of rules) {
      if (pattern.test(line)) hits.push({ path: relativePath, line: index + 1, category });
    }
  }
  if (/(?:^|\/)(?:ai|assistant|chatbot|llm)(?:[./_-]|$)/i.test(relativePath)) {
    hits.push({ path: relativePath, line: 1, category: 'ai-path' });
  }
  return hits;
}

export function extractEnvironmentNames(source) {
  const names = new Set();
  for (const pattern of [
    /Deno\.env\.get\(\s*['"]([A-Z][A-Z0-9_]*)['"]/g,
    /(?:process\.env|import\.meta\.env|\benv)\.([A-Z][A-Z0-9_]*)/g,
    /(?:process\.env|import\.meta\.env)\[\s*['"]([A-Z][A-Z0-9_]*)['"]\s*\]/g,
    /\b(VITE_[A-Z][A-Z0-9_]*)\b/g,
    /\b(PAXI_ADMIN_AI_[A-Z][A-Z0-9_]*)\b/g,
  ]) {
    for (const match of source.matchAll(pattern)) names.add(match[1]);
  }
  return [...names].sort();
}

export function findAiDependencies(manifest) {
  const names = Object.keys({ ...manifest.dependencies, ...manifest.devDependencies, ...manifest.optionalDependencies });
  return names.filter((name) => aiDependency.test(name)).sort();
}

async function walk(directory, relativeDirectory, result) {
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return;
    throw error;
  }
  for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
    if (entry.name.startsWith('.env') || excludedDirectories.has(entry.name)) continue;
    const relativePath = `${relativeDirectory}/${entry.name}`;
    if (entry.isDirectory()) await walk(path.join(directory, entry.name), relativePath, result);
    // Do not follow symlinks into configuration, credentials or other trees.
    else if (entry.isFile() && isReviewableSource(relativePath)) result.push(relativePath);
  }
}

export async function collectInventory(root = repositoryRoot) {
  const files = [];
  for (const directory of sourceRoots) await walk(path.join(root, directory), directory, files);
  const indicators = [];
  const environmentNames = new Set();
  const fileCounts = {};
  for (const file of files) {
    const source = await readFile(path.join(root, file), 'utf8');
    const scope = sourceRoots.find((directory) => file.startsWith(`${directory}/`));
    fileCounts[scope] = (fileCounts[scope] ?? 0) + 1;
    indicators.push(...findAiIndicators(source, file));
    for (const name of extractEnvironmentNames(source)) environmentNames.add(name);
  }
  const manifest = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const functionEntries = await readdir(path.join(root, 'supabase/functions'), { withFileTypes: true });
  return {
    scope: 'Local static source inventory only; not runtime or deployed AI acceptance',
    scannedSourceFiles: files.length,
    fileCounts,
    aiIndicators: indicators,
    declaredAiDependencies: findAiDependencies(manifest),
    referencedEnvironmentNames: [...environmentNames].sort(),
    edgeFunctionNames: functionEntries.filter((entry) => entry.isDirectory() && entry.name !== '_shared').map((entry) => entry.name).sort(),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(JSON.stringify(await collectInventory(), null, 2));
}
