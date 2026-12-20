#!/usr/bin/env bash
// ============================================================
// Coin Swap — backup runner: Account 1 (production) -> Account 3 (vault)
//
// Dumps the production schema+data and stores it locally + in the
// backup project's Storage. Read-only against production.
//
// Usage:
//   ./backup.mjs            monthly backup
//   ./backup.mjs --quiet    for scheduled tasks
// Run with Node 18+:  node backup.mjs
// ============================================================
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const HOME = process.env.USERPROFILE || process.env.HOME;
const TOKEN_FILE = path.join(HOME, '.supabase-coinswap-tokens.txt');

function readToken(label) {
  const line = fs.readFileSync(TOKEN_FILE, 'utf8').split('\n')
    .find(l => l.startsWith(label + '='));
  if (!line) throw new Error('missing ' + label + ' in ' + TOKEN_FILE);
  return line.split('=')[1].trim();
}

const PROD_TOKEN = readToken('A1');
const BACKUP_TOKEN = readToken('A3');
const PROD_REF = 'hwxxwflbvpfimgcmauwl';
const BACKUP_REF = 'hlfwbmudmvlscdiqmqpe';

const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const outDir = path.join(HOME, 'Documents', 'CoinSwapBackups');
fs.mkdirSync(outDir, { recursive: true });

async function api(token, ref, method, urlPath, body) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}${urlPath}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = text; }
  if (!res.ok) throw new Error(`${method} ${urlPath} -> ${res.status}: ${text.slice(0, 200)}`);
  return json;
}

function rowsToSql(rows, table) {
  if (!rows.length) return `-- ${table}: (empty)\n`;
  return rows.map(r => {
    const cols = Object.keys(r);
    const vals = cols.map(c => {
      const v = r[c];
      if (v === null || v === undefined) return 'null';
      if (typeof v === 'number') return String(v);
      if (typeof v === 'boolean') return v ? 'true' : 'false';
      if (typeof v === 'object') return `'${JSON.stringify(v).replace(/'/g, "''")}'::jsonb`;
      return `'${String(v).replace(/'/g, "''")}'`;
    });
    return `insert into public.${table} (${cols.join(',')}) values (${vals.join(',')}) on conflict do nothing;`;
  }).join('\n') + '\n';
}

const TABLES = ['profiles', 'shop_items', 'achievements', 'inventory', 'listings', 'orders',
  'transactions', 'xp_events', 'messages', 'notifications', 'friends', 'game_scores', 'follows'];

const quiet = process.argv.includes('--quiet');
function log(m) { if (!quiet) console.log(m); }

let sql = `-- Coin Swap production backup ${new Date().toISOString()}\n-- source: ${PROD_REF}\n`;
let totalRows = 0;
for (const t of TABLES) {
  const rows = await api(PROD_TOKEN, PROD_REF, 'POST', '/database/query', { query: `select * from public.${t}` });
  sql += `\n-- ${t} (${rows.length} rows)\n` + rowsToSql(rows, t);
  totalRows += rows.length;
  log(`  ${t}: ${rows.length} rows`);
}

const outFile = path.join(outDir, `coinswap-backup-${stamp}.sql`);
fs.writeFileSync(outFile, sql);
log(`wrote ${outFile} (${totalRows} rows)`);

// store in the backup project's Storage
const content = fs.readFileSync(outFile);
const objectPath = `coinswap-backup-${stamp}.sql`;
const HOST = `https://${BACKUP_REF}.supabase.co`;
  // Storage requires a signed JWT key; the management token is not one.
  // Fetch the service_role key at runtime — used in memory only, never stored.
  const keys = await api(BACKUP_TOKEN, BACKUP_REF, 'GET', '/api-keys');
  const svcKey = (keys || []).find(k => k.id === 'service_role')?.api_key;
  if (!svcKey) throw new Error('could not fetch backup project service key');
const up = await fetch(`${HOST}/storage/v1/object/backups/${encodeURIComponent(objectPath)}`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${svcKey}`, apikey: svcKey, 'Content-Type': 'application/sql', 'x-upsert': 'true' },
  body: content,
});
if (!up.ok) {
  // bucket may not exist yet — create it and retry once
  await fetch(`${HOST}/storage/v1/bucket`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${svcKey}`, apikey: svcKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: 'backups', name: 'backups', public: false }),
  });
  const retry = await fetch(`${HOST}/storage/v1/object/backups/${encodeURIComponent(objectPath)}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${svcKey}`, apikey: svcKey, 'Content-Type': 'application/sql', 'x-upsert': 'true' },
    body: content,
  });
  if (!retry.ok) throw new Error('storage upload failed: ' + (await retry.text()).slice(0, 200));
}
log(`uploaded to backup project storage: ${objectPath}`);

// keep only the 12 newest local dumps
const dumps = fs.readdirSync(outDir).filter(f => f.startsWith('coinswap-backup-')).sort().reverse();
for (const old of dumps.slice(12)) { fs.unlinkSync(path.join(outDir, old)); log('pruned old dump: ' + old); }
log('BACKUP OK');
