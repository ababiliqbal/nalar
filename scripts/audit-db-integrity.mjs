/**
 * Skrip CLI Audit Integritas Database Nalar (100% READ-ONLY).
 * Penggunaan: node scripts/audit-db-integrity.mjs <NISN_10_DIGIT>
 *
 * Hanya melakukan operasi `select` pada Supabase untuk mengaudit 7 tabel riset:
 * students, pretest_attempts, mission_progress, stage_drafts,
 * ai_interaction_logs, code_execution_logs, dan api_key_health.
 */

import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';

const CANONICAL_LEVELS = new Set(['EXPLORER', 'BUILDER', 'ARCHITECT']);
const NISN_PATTERN = /^\d{10}$/;

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) {
    return;
  }

  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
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

    if (key && process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

function buildPiiTokens(student) {
  const tokens = [];
  const nisn = String(student.nisn ?? '').trim();
  const nama = String(student.nama ?? '').trim();
  const sekolah = String(student.sekolah ?? '').trim();

  if (nisn.length > 0) {
    tokens.push({ label: 'nisn', needle: nisn.toLowerCase() });
  }
  if (nama.length > 3) {
    tokens.push({ label: 'nama', needle: nama.toLowerCase() });
  }
  if (sekolah.length > 3) {
    tokens.push({ label: 'sekolah', needle: sekolah.toLowerCase() });
  }

  return tokens;
}

function findPiiMatches(text, tokens) {
  if (!text || typeof text !== 'string') {
    return [];
  }
  const lowered = text.toLowerCase();
  const matched = [];
  for (const token of tokens) {
    if (lowered.includes(token.needle)) {
      matched.push(token.label);
    }
  }
  return matched;
}

function formatBool(flag) {
  return flag ? 'Y' : '-';
}

async function main() {
  const targetNisn = String(process.argv[2] ?? '').trim();

  if (!NISN_PATTERN.test(targetNisn)) {
    console.error(
      'Penggunaan: node scripts/audit-db-integrity.mjs <NISN_10_DIGIT>'
    );
    console.error('Contoh    : node scripts/audit-db-integrity.mjs 0012345678');
    process.exit(1);
  }

  loadEnvLocal();

  const supabaseUrl = process.env.SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!supabaseUrl || !serviceRoleKey) {
    console.error(
      '[FAIL] SUPABASE_URL atau SUPABASE_SERVICE_ROLE_KEY tidak ditemukan di .env.local / environment.'
    );
    process.exit(1);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  const checks = [];
  const recordCheck = (status, title, detail) => {
    checks.push({ status, title, detail });
    console.log(`[${status}] ${title}`);
    if (detail) {
      for (const line of detail.split('\n')) {
        console.log(`       ${line}`);
      }
    }
  };

  console.log('==============================================================');
  console.log('  NALAR — READ-ONLY DATABASE INTEGRITY AUDIT');
  console.log(`  Target NISN : ${targetNisn}`);
  console.log('==============================================================\n');

  // ---------------------------------------------------------------------------
  // 1. Audit Identitas & Pretest
  // ---------------------------------------------------------------------------
  const { data: studentRows, error: studentErr } = await supabase
    .from('students')
    .select(
      'id, nama, nisn, kelas, sekolah, pin_hash, initial_level, current_level, pretest_score, pretest_completed_at, consent_at'
    )
    .eq('nisn', targetNisn);

  if (studentErr) {
    recordCheck(
      'FAIL',
      '1. Identitas & Pretest',
      `Gagal membaca tabel students: ${studentErr.message}`
    );
    printSummaryAndExit(checks);
    return;
  }

  if (!studentRows || studentRows.length !== 1) {
    recordCheck(
      'FAIL',
      '1. Identitas & Pretest',
      `Ditemukan ${studentRows?.length ?? 0} baris di tabel students untuk NISN tersebut (wajib tepat 1).`
    );
    printSummaryAndExit(checks);
    return;
  }

  const student = studentRows[0];

  const { data: pretestRows, error: pretestErr } = await supabase
    .from('pretest_attempts')
    .select('id, score, assigned_level, duration_sec, submitted_at')
    .eq('student_id', student.id);

  if (pretestErr) {
    recordCheck(
      'FAIL',
      '1. Identitas & Pretest',
      `Gagal membaca tabel pretest_attempts: ${pretestErr.message}`
    );
  } else {
    const pinHashRaw = String(student.pin_hash ?? '');
    const isPinHashedSafely =
      pinHashRaw.length > 20 && !/^\d{4}$/.test(pinHashRaw);
    const hasPretestTimestamp = Boolean(student.pretest_completed_at);
    const hasExactOneAttempt = (pretestRows?.length ?? 0) === 1;
    const validLevels =
      (!student.initial_level || CANONICAL_LEVELS.has(student.initial_level)) &&
      (!student.current_level || CANONICAL_LEVELS.has(student.current_level));

    const issues = [];
    if (!isPinHashedSafely) {
      issues.push('pin_hash tampak tidak ter-hash aman (panjang <= 20 atau 4 digit plaintext)');
    }
    if (!hasPretestTimestamp) {
      issues.push('pretest_completed_at masih NULL');
    }
    if (!hasExactOneAttempt) {
      issues.push(
        `Jumlah baris pretest_attempts = ${pretestRows?.length ?? 0} (wajib tepat 1)`
      );
    }
    if (!validLevels) {
      issues.push(
        `Kode level tidak kanonik (initial=${student.initial_level}, current=${student.current_level})`
      );
    }

    const detailLines = [
      `Student ID      : ${student.id}`,
      `PIN Hash Status : ${isPinHashedSafely ? 'ter-hash aman (>20 karakter)' : 'TIDAK AMAN'}`,
      `Level           : initial=${student.initial_level ?? 'NULL'} -> current=${student.current_level ?? 'NULL'}`,
      `Pretest         : score=${student.pretest_score ?? 'NULL'}/6, attempts=${pretestRows?.length ?? 0}, completed_at=${student.pretest_completed_at ?? 'NULL'}`,
    ];

    if (issues.length > 0) {
      detailLines.push(`Temuan          : ${issues.join('; ')}`);
      recordCheck('FAIL', '1. Identitas & Pretest', detailLines.join('\n'));
    } else {
      recordCheck('PASS', '1. Identitas & Pretest', detailLines.join('\n'));
    }
  }

  // Muat seluruh tabel riset lainnya secara paralel (100% READ-ONLY SELECT)
  const [progressRes, draftsRes, aiLogsRes, codeLogsRes, keyHealthRes] =
    await Promise.all([
      supabase
        .from('mission_progress')
        .select(
          'mission_id, status, current_stage, logic_passed, analysis_passed, evaluation_passed, coding_passed, reflection_text, failed_eval_count, hint_count, chat_count, coding_attempts_count, started_at, completed_at'
        )
        .eq('student_id', student.id)
        .order('mission_id', { ascending: true }),
      supabase
        .from('stage_drafts')
        .select('mission_id, stage, content_text, updated_at')
        .eq('student_id', student.id)
        .order('mission_id', { ascending: true }),
      supabase
        .from('ai_interaction_logs')
        .select(
          'id, mission_id, stage, interaction_type, prompt_level, input_text, response_text, key_alias, source, is_passed, created_at'
        )
        .eq('student_id', student.id)
        .order('created_at', { ascending: true }),
      supabase
        .from('code_execution_logs')
        .select(
          'id, mission_id, code_snapshot, stdout, stderr, error_type, passed_tests, total_tests, all_passed, execution_time_ms, created_at'
        )
        .eq('student_id', student.id)
        .order('created_at', { ascending: true }),
      supabase
        .from('api_key_health')
        .select('key_alias, cooldown_until, last_error_code, failure_count, updated_at')
        .order('key_alias', { ascending: true }),
    ]);

  // ---------------------------------------------------------------------------
  // 2. Kelengkapan Progres 5 Misi
  // ---------------------------------------------------------------------------
  const progressRows = progressRes.data ?? [];
  if (progressRes.error) {
    recordCheck(
      'FAIL',
      '2. Kelengkapan Progres 5 Misi',
      `Gagal membaca mission_progress: ${progressRes.error.message}`
    );
  } else {
    const ids = progressRows.map((row) => row.mission_id);
    const hasAllFive =
      progressRows.length === 5 &&
      ids.join(',') === '1,2,3,4,5';

    const header =
      'Misi | Status    | Stage      | L/A/E/C | ReflLen | FailEval | Hint | Chat | CodeRuns';
    const sep =
      '-----+-----------+------------+---------+---------+----------+------+------+---------';
    const tableLines = progressRows.map((r) => {
      const flags = `${formatBool(r.logic_passed)}/${formatBool(r.analysis_passed)}/${formatBool(r.evaluation_passed)}/${formatBool(r.coding_passed)}`;
      const reflLen = r.reflection_text ? r.reflection_text.length : 0;
      return [
        String(r.mission_id).padEnd(4),
        String(r.status).padEnd(9),
        String(r.current_stage).padEnd(10),
        flags.padEnd(7),
        String(reflLen).padStart(7),
        String(r.failed_eval_count).padStart(8),
        String(r.hint_count).padStart(4),
        String(r.chat_count).padStart(4),
        String(r.coding_attempts_count).padStart(8),
      ].join(' | ');
    });

    const detail = [header, sep, ...tableLines].join('\n');
    recordCheck(
      hasAllFive ? 'PASS' : 'FAIL',
      '2. Kelengkapan Progres 5 Misi',
      hasAllFive
        ? detail
        : `Ditemukan ${progressRows.length} baris (IDs: ${ids.join(', ') || 'kosong'}, wajib 1..5).\n${detail}`
    );
  }

  // ---------------------------------------------------------------------------
  // 3. Audit Zero-PII di Log AI & Kode
  // ---------------------------------------------------------------------------
  const aiLogs = aiLogsRes.data ?? [];
  const codeLogs = codeLogsRes.data ?? [];

  if (aiLogsRes.error || codeLogsRes.error) {
    recordCheck(
      'FAIL',
      '3. Audit Zero-PII di Log AI & Kode',
      `Gagal membaca tabel log: ${aiLogsRes.error?.message ?? codeLogsRes.error?.message}`
    );
  } else {
    const piiTokens = buildPiiTokens(student);
    const piiFindings = [];

    for (const row of aiLogs) {
      const inHits = findPiiMatches(row.input_text, piiTokens);
      const outHits = findPiiMatches(row.response_text, piiTokens);
      if (inHits.length > 0 || outHits.length > 0) {
        piiFindings.push(
          `ai_interaction_logs[id=${row.id}, type=${row.interaction_type}]: field=${[...new Set([...inHits, ...outHits])].join(',')}`
        );
      }
    }

    for (const row of codeLogs) {
      const hits = [
        ...findPiiMatches(row.code_snapshot, piiTokens),
        ...findPiiMatches(row.stdout, piiTokens),
        ...findPiiMatches(row.stderr, piiTokens),
      ];
      if (hits.length > 0) {
        piiFindings.push(
          `code_execution_logs[id=${row.id}, mission=${row.mission_id}]: field=${[...new Set(hits)].join(',')}`
        );
      }
    }

    if (piiFindings.length > 0) {
      recordCheck(
        'FAIL',
        '3. Audit Zero-PII di Log AI & Kode',
        `Ditemukan ${piiFindings.length} kebocoran PII mentah:\n${piiFindings.slice(0, 10).join('\n')}`
      );
    } else {
      recordCheck(
        'PASS',
        '3. Audit Zero-PII di Log AI & Kode',
        `Dipindai ${aiLogs.length} baris ai_interaction_logs dan ${codeLogs.length} baris code_execution_logs — nol kebocoran PII mentah.`
      );
    }
  }

  // ---------------------------------------------------------------------------
  // 4. Audit Keamanan API Key di Log & Health
  // ---------------------------------------------------------------------------
  const keyHealthRows = keyHealthRes.data ?? [];
  if (keyHealthRes.error || aiLogsRes.error) {
    recordCheck(
      'FAIL',
      '4. Audit Keamanan API Key di Log & Health',
      `Gagal membaca api_key_health/ai_interaction_logs: ${keyHealthRes.error?.message ?? aiLogsRes.error?.message}`
    );
  } else {
    const leakedAliases = [];

    for (const row of aiLogs) {
      if (typeof row.key_alias === 'string' && row.key_alias.includes('AIza')) {
        leakedAliases.push(`ai_interaction_logs[id=${row.id}]`);
      }
    }
    for (const row of keyHealthRows) {
      if (typeof row.key_alias === 'string' && row.key_alias.includes('AIza')) {
        leakedAliases.push(`api_key_health[alias_redacted]`);
      }
    }

    const nowMs = Date.now();
    const coolingDownCount = keyHealthRows.filter((row) => {
      const ts = Date.parse(String(row.cooldown_until ?? ''));
      return !Number.isNaN(ts) && ts > nowMs;
    }).length;

    if (leakedAliases.length > 0) {
      recordCheck(
        'FAIL',
        '4. Audit Keamanan API Key di Log & Health',
        `TERDETEKSI RAW API KEY ('AIza...') pada ${leakedAliases.length} baris: ${leakedAliases.join(', ')}`
      );
    } else {
      recordCheck(
        'PASS',
        '4. Audit Keamanan API Key di Log & Health',
        `Tidak ada raw API key ('AIza') pada ${aiLogs.length} log AI maupun ${keyHealthRows.length} baris api_key_health (sedang cooldown: ${coolingDownCount}).`
      );
    }
  }

  // ---------------------------------------------------------------------------
  // 5. Konsistensi Metrik Riset
  // ---------------------------------------------------------------------------
  if (progressRes.error || aiLogsRes.error || codeLogsRes.error) {
    recordCheck(
      'FAIL',
      '5. Konsistensi Metrik Riset',
      'Tidak dapat membandingkan metrik karena gagal membaca salah satu tabel sumber.'
    );
  } else {
    const aiTypeTotals = { hint: 0, chat: 0, evaluate: 0, coding_feedback: 0 };
    const perMissionLogs = new Map();

    for (let m = 1; m <= 5; m += 1) {
      perMissionLogs.set(m, {
        hint: 0,
        chat: 0,
        failedEval: 0,
        codeRuns: 0,
      });
    }

    for (const row of aiLogs) {
      if (row.interaction_type in aiTypeTotals) {
        aiTypeTotals[row.interaction_type] += 1;
      }
      const bucket = perMissionLogs.get(row.mission_id);
      if (!bucket) {
        continue;
      }
      if (row.interaction_type === 'hint') {
        bucket.hint += 1;
      } else if (row.interaction_type === 'chat') {
        bucket.chat += 1;
      } else if (
        row.interaction_type === 'evaluate' &&
        row.is_passed === false
      ) {
        bucket.failedEval += 1;
      }
    }

    for (const row of codeLogs) {
      const bucket = perMissionLogs.get(row.mission_id);
      if (bucket) {
        bucket.codeRuns += 1;
      }
    }

    const diffs = [];
    for (const row of progressRows) {
      const bucket = perMissionLogs.get(row.mission_id);
      if (!bucket) {
        continue;
      }
      if (row.hint_count !== bucket.hint) {
        diffs.push(
          `Misi ${row.mission_id} hint_count=${row.hint_count} vs log=${bucket.hint}`
        );
      }
      if (row.chat_count !== bucket.chat) {
        diffs.push(
          `Misi ${row.mission_id} chat_count=${row.chat_count} vs log=${bucket.chat}`
        );
      }
      if (row.failed_eval_count !== bucket.failedEval) {
        diffs.push(
          `Misi ${row.mission_id} failed_eval_count=${row.failed_eval_count} vs log=${bucket.failedEval}`
        );
      }
      if (row.coding_attempts_count !== bucket.codeRuns) {
        diffs.push(
          `Misi ${row.mission_id} coding_attempts_count=${row.coding_attempts_count} vs code_execution_logs=${bucket.codeRuns}`
        );
      }
    }

    const summaryLine = `Total AI Logs: hint=${aiTypeTotals.hint}, chat=${aiTypeTotals.chat}, evaluate=${aiTypeTotals.evaluate}, coding_feedback=${aiTypeTotals.coding_feedback} | Code Runs=${codeLogs.length}`;

    if (diffs.length > 0) {
      recordCheck(
        'WARN',
        '5. Konsistensi Metrik Riset',
        `${summaryLine}\nSelisih ditemukan:\n- ${diffs.join('\n- ')}`
      );
    } else {
      recordCheck(
        'PASS',
        '5. Konsistensi Metrik Riset',
        `${summaryLine}\nSeluruh counter mission_progress 100% sinkron dengan tabel log.`
      );
    }
  }

  // ---------------------------------------------------------------------------
  // 6. Kelengkapan Draf (stage_drafts)
  // ---------------------------------------------------------------------------
  const draftRows = draftsRes.data ?? [];
  if (draftsRes.error) {
    recordCheck(
      'FAIL',
      '6. Kelengkapan Draf (stage_drafts)',
      `Gagal membaca stage_drafts: ${draftsRes.error.message}`
    );
  } else {
    const byMission = new Map();
    for (let m = 1; m <= 5; m += 1) {
      byMission.set(m, []);
    }
    for (const row of draftRows) {
      const stages = byMission.get(row.mission_id);
      if (stages) {
        stages.push(`${row.stage}(${String(row.content_text ?? '').length}ch)`);
      }
    }

    const lines = [];
    for (let m = 1; m <= 5; m += 1) {
      const stages = byMission.get(m);
      lines.push(
        `Misi ${m}: ${stages.length} draf${stages.length > 0 ? ` [${stages.join(', ')}]` : ''}`
      );
    }

    recordCheck(
      draftRows.length > 0 ? 'PASS' : 'WARN',
      '6. Kelengkapan Draf (stage_drafts)',
      draftRows.length > 0
        ? `Total ${draftRows.length} draf tersimpan:\n${lines.join('\n')}`
        : `Belum ada draf tersimpan di stage_drafts (siswa mungkin belum mengetik di ruang misi).\n${lines.join('\n')}`
    );
  }

  printSummaryAndExit(checks);
}

function printSummaryAndExit(checks) {
  const passCount = checks.filter((c) => c.status === 'PASS').length;
  const warnCount = checks.filter((c) => c.status === 'WARN').length;
  const failCount = checks.filter((c) => c.status === 'FAIL').length;

  console.log('\n==============================================================');
  console.log(
    `  RINGKASAN AUDIT: PASS=${passCount} | WARN=${warnCount} | FAIL=${failCount}`
  );
  console.log('==============================================================');

  process.exit(failCount > 0 ? 1 : 0);
}

main().catch((err) => {
  const safeMsg = err instanceof Error ? err.message : 'Unknown audit error';
  console.error(`[FAIL] Audit berhenti karena kesalahan tak terduga: ${safeMsg}`);
  process.exit(1);
});
