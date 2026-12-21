// build-svg.mjs — packs the whole CoinSwap app into index.svg
// (jsDelivr workaround: SVGs render in the browser, HTML shows as raw text.
//  This embeds a self-contained build of the app as base64 inside an SVG;
//  opening the SVG decodes it into a fullscreen iframe and the app runs.)
//
// Usage:  node build-svg.mjs
// Reads index.html, inlines every local <link rel=stylesheet> and <script src>,
// keeps external CDN references, base64-encodes the result into index.svg.
import fs from 'node:fs';
import path from 'node:path';

const root = decodeURIComponent(new URL('.', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));

const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

let packed = html.replace(
  /<link rel="stylesheet" href="(?!https?:)([^"]+)"><\/link>|<link rel="stylesheet" href="(?!https?:)([^"]+)"\s*\/?>/g,
  (m, a, b) => {
    const href = a || b;
    const css = fs.readFileSync(path.join(root, href), 'utf8');
    return '<style>\n' + css + '\n</style>';
  }
);

packed = packed.replace(
  /<script src="(?!https?:)([^"]+)"><\/script>/g,
  (m, src) => {
    const code = fs.readFileSync(path.join(root, src), 'utf8');
    if (code.includes('<\/script>')) {
      throw new Error(src + ' contains a literal </script> — cannot inline safely');
    }
    return '<script>\n' + code + '\n</script>';
  }
);

const ROUTE_SHIM = `<script>
window.__route = '/';
window.__setRoute = function (h) {
  h = String(h == null ? '/' : h);
  window.__route = h.charAt(0) === '#' ? h.slice(1) : (h || '/');
  window.dispatchEvent(new Event('hashchange'));
};
document.addEventListener('click', function (e) {
  var a = (e.target instanceof Element) ? e.target.closest('a[href^="#"]') : null;
  if (a) { e.preventDefault(); window.__setRoute(a.getAttribute('href')); }
}, true);
<` + '/script>';

let patched = packed
  .replace(/location\.hash\.slice\(1\) \|\| '\/'/g, "window.__route || '/'")
  .replace(/location\.hash = ([^;\n]+);/g, '__setRoute($1);');
if (patched.includes("location.hash = ")) {
  throw new Error('unpatched location.hash write remains in SVG build');
}
if (!patched.includes('<body>')) throw new Error('no <body> tag found');
patched = patched.replace('<body>', '<body>\n' + ROUTE_SHIM);

const b64 = Buffer.from(patched, 'utf8').toString('base64');

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" style="position:fixed;top:0;left:0;">
<title>Coin Swap — Play. Earn. Trade.</title>
<foreignObject x="0" y="0" width="100%" height="100%">
<body xmlns="http://www.w3.org/1999/xhtml">
<iframe id="test" style="position:fixed;top:0;left:0;width:100%;height:100%;border:none;margin:0;padding:0;overflow:hidden;"></iframe>
<script>
// favicon for the SVG document (browsers honour link[rel=icon] in SVG docs)
try {
  const fav = document.createElementNS('http://www.w3.org/1999/xhtml', 'link');
  fav.setAttribute('rel', 'icon');
  fav.setAttribute('type', 'image/svg+xml');
  fav.setAttribute('href', "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='8' y1='4' x2='56' y2='60' gradientUnits='userSpaceOnUse'%3E%3Cstop stop-color='%23ffe08a'/%3E%3Cstop offset='.45' stop-color='%23f2b63c'/%3E%3Cstop offset='1' stop-color='%23b97b0c'/%3E%3C/linearGradient%3E%3C/defs%3E%3Ccircle cx='32' cy='32' r='29' fill='url(%23g)'/%3E%3Ccircle cx='32' cy='32' r='23' fill='none' stroke='%23fff' stroke-opacity='.4' stroke-width='1.5' stroke-dasharray='2.5 4.4'/%3E%3Cpath d='M21 25.5h18m0 0-5.5-5.5M39 25.5l-5.5 5.5M43 38.5H25m0 0 5.5-5.5M25 38.5l5.5 5.5' fill='none' stroke='%236b4a06' stroke-width='5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
  document.documentElement.appendChild(fav);
} catch (e) {}
let encoded = "${b64}";
// atob() gives a raw byte string; multi-byte UTF-8 characters would be
// mangled if assigned directly. Decode bytes -> proper UTF-8 string first.
let bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
let html = new TextDecoder('utf-8').decode(bytes);
document.getElementById("test").srcdoc = html;
</${''}script>
</body>
</foreignObject>
</svg>
`.replace(/<\/${''}script>/, '</script>');

fs.writeFileSync(path.join(root, 'index.svg'), svg);
console.log('index.svg written: ' + (svg.length / 1024).toFixed(1) + ' KB (html ' + (patched.length / 1024).toFixed(1) + ' KB)');

// RULE OF THUMB: every file must stay under 25 MB. jsDelivr hard-fails files
// over 20 MB (the CDN simply won't serve them), so that's the real ceiling —
// if a file gets too big, shorten/minify it rather than splitting it.
const MB = svg.length / (1024 * 1024);
if (MB > 25) {
  throw new Error('index.svg is ' + MB.toFixed(1) + ' MB — over the 25 MB rule. Shorten it (minify JS/CSS, trim comments) before publishing.');
}
if (MB > 20) {
  console.warn('WARNING: index.svg is ' + MB.toFixed(1) + ' MB — jsDelivr will NOT serve files over 20 MB. Shorten the app before publishing.');
}
