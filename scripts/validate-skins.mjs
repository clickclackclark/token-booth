// Checks every folder in skins/ against the rules in SKINS.md. CI runs this on every PR.
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { extname, join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const skinsDir = join(root, 'skins');
const apiSource = readFileSync(join(root, 'src/shared/skin-api.ts'), 'utf8');
const API_VERSION = Number(apiSource.match(/SKIN_API_VERSION = (\d+)/)[1]);

const MAX_BYTES = 200 * 1024;
const ALLOWED_EXTENSIONS = new Set(['.tsx', '.ts', '.css', '.json', '.svg', '.png', '.woff2', '.md']);
const ALLOWED_IMPORTS = new Set(['react', '@token-booth/skin-api']);
const FORBIDDEN = [
  [/\bfetch\s*\(/, 'network access (fetch)'],
  [/\bXMLHttpRequest\b/, 'network access (XMLHttpRequest)'],
  [/\bWebSocket\b/, 'network access (WebSocket)'],
  [/\bEventSource\b/, 'network access (EventSource)'],
  [/\beval\s*\(/, 'eval'],
  [/\bnew Function\b/, 'new Function'],
  [/\btokenBooth\b/, 'the app bridge (window.tokenBooth); skins receive data through props only'],
  [/dangerouslySetInnerHTML/, 'dangerouslySetInnerHTML'],
  [/\blocalStorage\b|\bsessionStorage\b|\bindexedDB\b/, 'browser storage'],
];

const HEX = /^#[0-9a-fA-F]{6}$/;
const THEME_COLORS = ['surface', 'text', 'muted', 'accent', 'live'];

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const errors = [];
const fail = (skin, message) => errors.push(`skins/${skin}: ${message}`);

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
}

function checkManifest(id) {
  const path = join(skinsDir, id, 'manifest.json');
  if (!existsSync(path)) return fail(id, 'missing manifest.json');
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    return fail(id, `manifest.json is not valid JSON (${error.message})`);
  }
  for (const field of ['id', 'name', 'author', 'description', 'version']) {
    if (typeof manifest[field] !== 'string' || manifest[field].trim() === '') {
      fail(id, `manifest.json needs a non-empty "${field}"`);
    }
  }
  if (manifest.id !== id) fail(id, `manifest id "${manifest.id}" must match the folder name "${id}"`);
  if (!/^\d+\.\d+\.\d+$/.test(manifest.version ?? '')) fail(id, 'manifest version must look like 1.0.0');
  if (manifest.apiVersion !== API_VERSION) fail(id, `manifest apiVersion must be ${API_VERSION}`);
  if ((manifest.name ?? '').length > 24) fail(id, 'manifest name must be 24 characters or fewer');
  if ((manifest.description ?? '').length > 140) fail(id, 'manifest description must be 140 characters or fewer');
  checkTheme(id, manifest.theme);
  return manifest;
}

function checkTheme(id, theme) {
  if (!theme || typeof theme !== 'object') return fail(id, 'manifest.json needs a "theme" (see SKINS.md)');
  if (typeof theme.dark !== 'boolean') fail(id, 'theme.dark must be true or false');
  for (const key of THEME_COLORS) {
    if (!HEX.test(theme[key] ?? '')) fail(id, `theme.${key} must be a #rrggbb colour`);
  }
  if (!Array.isArray(theme.agents) || theme.agents.length !== 4 || !theme.agents.every((c) => HEX.test(c))) {
    fail(id, 'theme.agents must be four #rrggbb colours');
  }
  for (const key of ['fontFamily', 'monoFamily']) {
    if (typeof theme[key] !== 'string' || /url\(|@|[{};]/.test(theme[key])) fail(id, `theme.${key} must be a plain font-family list`);
  }
  if (typeof theme.radius !== 'number' || theme.radius < 0 || theme.radius > 40) fail(id, 'theme.radius must be a number from 0 to 40');
  if (!THEME_COLORS.every((key) => HEX.test(theme[key] ?? ''))) return;
  for (const [key, min] of [['text', 4.5], ['muted', 4.5], ['accent', 3]]) {
    const ratio = contrast(theme[key], theme.surface);
    if (ratio < min) fail(id, `theme.${key} has ${ratio.toFixed(2)}:1 contrast against theme.surface; it needs ${min}:1`);
  }
}

function checkSource(id, file, text) {
  const rel = file.slice(join(skinsDir, id).length + 1);
  for (const [, spec] of text.matchAll(/(?:import|export)[^'"]*?from\s*['"]([^'"]+)['"]|import\s*['"]([^'"]+)['"]/g)) {
    if (spec === undefined) continue;
    if (spec.startsWith('./')) continue;
    if (!ALLOWED_IMPORTS.has(spec)) fail(id, `${rel} imports "${spec}"; skins may import only react, @token-booth/skin-api and files in their own folder`);
  }
  for (const [, spec] of text.matchAll(/import\s*['"]([^'"]+)['"]/g)) {
    if (!spec.startsWith('./')) fail(id, `${rel} imports "${spec}"; side-effect imports must be files in the skin's own folder`);
  }
  if (/import\s*\(/.test(text)) fail(id, `${rel} uses a dynamic import()`);
  for (const [pattern, what] of FORBIDDEN) {
    if (pattern.test(text)) fail(id, `${rel} uses ${what}`);
  }
}

function checkCss(id, file, text) {
  const rel = file.slice(join(skinsDir, id).length + 1);
  const css = text.replace(/\/\*[\s\S]*?\*\//g, '');
  if (/@import/.test(css)) fail(id, `${rel} uses @import; put the styles in the skin's own files`);
  if (/url\(\s*['"]?(https?:)?\/\//.test(css)) fail(id, `${rel} loads a remote url(); bundle the asset in the skin folder`);
  const prefix = `.${id}-`;
  for (const [, prelude] of css.matchAll(/([^{}]+)\{/g)) {
    const selector = prelude.trim();
    if (selector.startsWith('@')) {
      const keyframes = selector.match(/^@keyframes\s+([\w-]+)/);
      if (keyframes && !keyframes[1].startsWith(`${id}-`)) fail(id, `${rel}: @keyframes "${keyframes[1]}" must start with "${id}-"`);
      continue;
    }
    if (/^(from|to|\d+(\.\d+)?%)(\s*,\s*(from|to|\d+(\.\d+)?%))*$/.test(selector)) continue;
    for (const part of selector.split(',')) {
      if (!part.trim().startsWith(prefix)) fail(id, `${rel}: selector "${part.trim()}" must start with "${prefix}" so the skin cannot restyle the app or other skins`);
    }
  }
}

const ids = existsSync(skinsDir)
  ? readdirSync(skinsDir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name)
  : [];

for (const id of ids) {
  if (!/^[a-z][a-z0-9-]{1,31}$/.test(id)) fail(id, 'folder name must be kebab-case, 2–32 characters');
  const manifest = checkManifest(id);
  const dir = join(skinsDir, id);
  const index = join(dir, 'index.tsx');
  if (manifest?.layout !== undefined) {
    const base = join(skinsDir, String(manifest.layout));
    if (typeof manifest.layout !== 'string' || !existsSync(join(base, 'index.tsx'))) {
      fail(id, `layout "${manifest.layout}" must name a skin folder that has its own index.tsx`);
    }
    for (const file of walk(dir)) {
      const name = file.slice(dir.length + 1);
      if (!['manifest.json', 'README.md'].includes(name)) fail(id, `${name}: a theme-only skin (one with "layout") contains only manifest.json and an optional README.md`);
    }
  } else if (!existsSync(index)) fail(id, 'missing index.tsx (or add "layout" to the manifest to reuse another skin)');
  else if (!/export\s+default\b/.test(readFileSync(index, 'utf8'))) fail(id, 'index.tsx must have a default export (the skin component)');

  let bytes = 0;
  for (const file of walk(dir)) {
    bytes += statSync(file).size;
    const ext = extname(file);
    if (!ALLOWED_EXTENSIONS.has(ext)) fail(id, `${file.slice(dir.length + 1)}: ${ext || 'extensionless'} files are not allowed`);
    if (ext === '.ts' || ext === '.tsx') checkSource(id, file, readFileSync(file, 'utf8'));
    if (ext === '.css') checkCss(id, file, readFileSync(file, 'utf8'));
  }
  if (bytes > MAX_BYTES) fail(id, `skin folder is ${Math.round(bytes / 1024)} KB; the limit is ${MAX_BYTES / 1024} KB`);
}

if (errors.length) {
  console.error(`Skin validation failed:\n  ${errors.join('\n  ')}`);
  process.exit(1);
}
console.log(`${ids.length} skin(s) valid: ${ids.join(', ')}`);
