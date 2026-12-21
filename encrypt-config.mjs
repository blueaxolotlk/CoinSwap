// encrypt-config.mjs — builds the encoded Supabase config blob for js/lib/config.js
//
// The plaintext source is `.tools/cs-config.json` (GITIGNORED — never commit it).
// This script reads it, encodes it, and prints the blob + key parts to paste
// into js/lib/config.js (K1) and js/lib/shell.js (K2).
//
// NOTE: client-side encoding is obfuscation, not real security. The anon key
// is a PUBLIC browser key by design — Row Level Security is the real defense.
// Account access tokens (sbp_...) must NEVER be in .tools/cs-config.json.
import fs from 'node:fs';
import crypto from 'node:crypto';

const raw = fs.readFileSync(new URL('./.tools/cs-config.json', import.meta.url), 'utf8');
const json = JSON.parse(raw);

// two random 32-bit halves — K1 goes in config.js, K2 in shell.js
const k1 = crypto.randomBytes(4).readUInt32LE(0);
const k2 = crypto.randomBytes(4).readUInt32LE(0);

// sfc32 PRNG seeded from both halves (same implementation as the decoder)
function sfc32(a, b, c, d) {
  return function () {
    a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
    let t = (a + b) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    d = (d + 1) | 0;
    t = (t + d) | 0;
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
}

function encode(obj) {
  const bytes = Buffer.from(JSON.stringify(obj), 'utf8');
  const out = Buffer.alloc(bytes.length);
  let seed = (k1 ^ k2) >>> 0;
  const rnd = sfc32(seed, seed ^ 0x9e3779b9, seed ^ 0x85ebca6b, seed ^ 0xc2b2ae35);
  // warm up
  for (let i = 0; i < 8; i++) rnd();
  for (let i = 0; i < bytes.length; i++) {
    out[i] = bytes[i] ^ Math.floor(rnd() * 256);
  }
  return out.toString('base64');
}

const blob = encode(json);
console.log('CS_K1 = 0x' + k1.toString(16).padStart(8, '0'));
console.log('CS_BLOB = ' + blob.length + ' chars');
console.log('CS_K2 = 0x' + k2.toString(16).padStart(8, '0'));

// auto-patch the two files that hold the key halves
const cfgPath = new URL('./js/lib/config.js', import.meta.url);
const shellPath = new URL('./js/lib/shell.js', import.meta.url);
let cfg = fs.readFileSync(cfgPath, 'utf8');
cfg = cfg.replace(/const CS_K1 = .*;/, 'const CS_K1 = 0x' + k1.toString(16).padStart(8, '0') + ';');
cfg = cfg.replace(/const CS_BLOB = "[^"]*";/, 'const CS_BLOB = "' + blob + '";');
fs.writeFileSync(cfgPath, cfg);
let sh = fs.readFileSync(shellPath, 'utf8');
if (sh.includes('CS_K2 = ')) {
  sh = sh.replace(/const CS_K2 = .*;/, 'const CS_K2 = 0x' + k2.toString(16).padStart(8, '0') + ';');
} else {
  sh = 'const CS_K2 = 0x' + k2.toString(16).padStart(8, '0') + ';\n' + sh;
}
fs.writeFileSync(shellPath, sh);
console.log('patched js/lib/config.js and js/lib/shell.js');
