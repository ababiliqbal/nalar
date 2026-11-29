/**
 * Skrip Audit Kebocoran Rahasia & Kunci Jawaban pada Bundle Klien (`.next/static`).
 * Penggunaan: node scripts/audit-bundle-leak.mjs (jalankan setelah `npm run build`).
 *
 * 0 dependency eksternal. Tidak pernah mencetak nilai variabel `.env.local` ke terminal.
 */

import fs from 'node:fs';
import path from 'node:path';

const STATIC_DIR = path.resolve(process.cwd(), '.next', 'static');
const SCANNABLE_EXTENSIONS = new Set(['.js', '.mjs', '.css', '.map']);

const STATIC_FORBIDDEN_RULES = [
  {
    category: 'server_env_name:SUPABASE_SERVICE_ROLE_KEY',
    test: (content) => content.includes('SUPABASE_SERVICE_ROLE_KEY'),
  },
  {
    category: 'server_env_name:SESSION_SECRET',
    test: (content) => content.includes('SESSION_SECRET'),
  },
  {
    category: 'server_env_name:GEMINI_API_KEYS',
    test: (content) => content.includes('GEMINI_API_KEYS'),
  },
  {
    category: 'raw_google_api_key_pattern',
    test: (content) => /AIza[0-9A-Za-z_-]{30,}/.test(content),
  },
  {
    category: 'raw_jwt_or_service_role_token_pattern',
    test: (content) =>
      /eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/.test(
        content
      ),
  },
  {
    category: 'curriculum_secret:rubricCriteria',
    test: (content) => content.includes('rubricCriteria'),
  },
  {
    category: 'curriculum_secret:staticHints',
    test: (content) => content.includes('staticHints'),
  },
  {
    category: 'pretest_secret:correctIndex',
    test: (content) => content.includes('correctIndex'),
  },
  {
    category: 'pretest_secret:PRETEST_QUESTIONS',
    test: (content) => content.includes('PRETEST_QUESTIONS'),
  },
  {
    category: 'pretest_secret:PRETEST_BANK',
    test: (content) => content.includes('PRETEST_BANK'),
  },
  {
    category: 'pretest_secret:gradePretestAnswers',
    test: (content) => content.includes('gradePretestAnswers'),
  },
];

function collectFilesRecursively(dirPath, acc = []) {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      collectFilesRecursively(fullPath, acc);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (SCANNABLE_EXTENSIONS.has(ext)) {
        acc.push(fullPath);
      }
    }
  }
  return acc;
}

function loadLocalSecretMatchers() {
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) {
    return [];
  }

  const envMap = new Map();
  const raw = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key && value) {
      envMap.set(key, value);
    }
  }

  const matchers = [];

  for (const singleKey of ['SUPABASE_SERVICE_ROLE_KEY', 'SESSION_SECRET']) {
    const val = envMap.get(singleKey)?.trim();
    if (val && val.length >= 12) {
      matchers.push({
        category: `env_local_secret_value:${singleKey}`,
        secretValue: val,
      });
    }
  }

  const rawGeminiKeys = envMap.get('GEMINI_API_KEYS');
  if (rawGeminiKeys) {
    const parts = rawGeminiKeys
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item.length >= 12);

    parts.forEach((part, idx) => {
      matchers.push({
        category: `env_local_secret_value:GEMINI_API_KEYS[${idx}]`,
        secretValue: part,
      });
    });
  }

  return matchers;
}

function formatBytes(bytes) {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(2)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function main() {
  if (!fs.existsSync(STATIC_DIR) || !fs.statSync(STATIC_DIR).isDirectory()) {
    console.error(
      '[FAIL] Direktori `.next/static` tidak ditemukan. Jalankan `npm run build` terlebih dahulu sebelum audit bundle.'
    );
    process.exit(1);
  }

  const files = collectFilesRecursively(STATIC_DIR);
  const envMatchers = loadLocalSecretMatchers();

  let totalBytes = 0;
  const findings = [];

  for (const filePath of files) {
    const stat = fs.statSync(filePath);
    totalBytes += stat.size;

    const content = fs.readFileSync(filePath, 'utf8');
    const relativePath = path
      .relative(process.cwd(), filePath)
      .split(path.sep)
      .join('/');

    for (const rule of STATIC_FORBIDDEN_RULES) {
      if (rule.test(content)) {
        findings.push({
          file: relativePath,
          category: rule.category,
        });
      }
    }

    for (const envMatcher of envMatchers) {
      if (content.includes(envMatcher.secretValue)) {
        findings.push({
          file: relativePath,
          category: envMatcher.category,
        });
      }
    }
  }

  console.log('==============================================================');
  console.log('  NALAR — CLIENT BUNDLE SECRET & ANSWER LEAK AUDIT');
  console.log('==============================================================');
  console.log(`  File dipindai        : ${files.length} file (.js/.mjs/.css/.map)`);
  console.log(`  Total ukuran bundle  : ${formatBytes(totalBytes)}`);
  console.log(
    `  Secret .env.local    : ${envMatchers.length} signature nilai diperiksa (redacted)`
  );

  if (findings.length > 0) {
    console.error(`\n[FAIL] Ditemukan ${findings.length} indikasi kebocoran di bundle klien:`);
    for (const item of findings) {
      console.error(`  - ${item.file} -> ${item.category}`);
    }
    console.error('==============================================================');
    process.exit(1);
  }

  console.log('\n[PASS] Nol kebocoran rahasia server, API key, rubrik, maupun kunci pretest di `.next/static`.');
  console.log('==============================================================');
  process.exit(0);
}

main();
