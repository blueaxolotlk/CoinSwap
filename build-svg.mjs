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
<foreignObject x="0" y="0" width="100%" height="100%">
<body xmlns="http://www.w3.org/1999/xhtml">
<iframe id="test" style="position:fixed;top:0;left:0;width:100%;height:100%;border:none;margin:0;padding:0;overflow:hidden;"></iframe>
<script>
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
