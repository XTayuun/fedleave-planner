// Zero-Dependency Bundler for FedLeave Planner
// Outputs:
//   1. dist/FedLeave_Planner.html  (100% offline standalone single-file app)
//   2. docs/index.html             (GitHub Pages entry point & downloadable offline single-file app)

import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.dirname(new URL(import.meta.url).pathname);
const DIST = path.join(ROOT, 'dist');
const DOCS = path.join(ROOT, 'docs');

const MODULE_ORDER = [
  'src/engine/dates.js',
  'src/engine/payTables.js',
  'src/engine/ledger.js',
  'src/engine/paycheck.js',
  'src/engine/deployment.js',
  'src/engine/xlsx.js',
  'src/engine/state.js',
  'src/ui/helpers.js',
  'src/ui/charts.js',
  'src/ui/renderOverview.js',
  'src/ui/renderCalendar.js',
  'src/ui/renderLedger.js',
  'src/ui/renderPaycheck.js',
  'src/ui/renderDeploy.js',
  'src/ui/renderSetup.js',
  'src/ui/app.js'
];

function resolveImportPath(fromRel, spec) {
  const baseDir = path.posix.dirname(fromRel);
  return path.posix.normalize(path.posix.join(baseDir, spec));
}

function transpileModule(relPath, code) {
  let out = code;
  const exportedNames = [];

  // Transform import statements: import { a, b as c } from './foo.js';
  out = out.replace(
    /^\s*import\s*\{([\s\S]*?)\}\s*from\s*['"]([^'"]+)['"]\s*;?/gm,
    (_m, namesStr, spec) => {
      const target = resolveImportPath(relPath, spec);
      const mapped = namesStr
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((part) => {
          const [orig, alias] = part.split(/\s+as\s+/).map((x) => x.trim());
          return alias ? `${orig}: ${alias}` : orig;
        })
        .join(', ');
      return `const { ${mapped} } = __req('${target}');`;
    }
  );

  // Transform export async function NAME( / export function NAME(
  out = out.replace(/^\s*export\s+(async\s+)?function\s+([A-Za-z0-9_$]+)\s*\(/gm, (_m, asyncKw, name) => {
    exportedNames.push(name);
    return `${asyncKw || ''}function ${name}(`;
  });

  // Transform export const/let/var NAME =
  out = out.replace(/^\s*export\s+(const|let|var)\s+([A-Za-z0-9_$]+)\b/gm, (_m, kw, name) => {
    exportedNames.push(name);
    return `${kw} ${name}`;
  });

  const exportLines = exportedNames.map((n) => `__exp.${n} = ${n};`).join('\n');
  return `'${relPath}': function(__req, __exp) {\n${out}\n${exportLines}\n}`;
}

function buildBundleJs() {
  const defs = MODULE_ORDER.map((rel) => {
    const abs = path.join(ROOT, rel);
    const code = fs.readFileSync(abs, 'utf8');
    return transpileModule(rel, code);
  });

  return `(function() {\n'use strict';\nconst __mods = {\n${defs.join(',\n')}\n};\nconst __cache = {};\nfunction __req(id) {\n  if (__cache[id]) return __cache[id];\n  const exp = {};\n  __cache[id] = exp;\n  if (!__mods[id]) throw new Error('Missing module: ' + id);\n  __mods[id](__req, exp);\n  return exp;\n}\n__req('src/ui/app.js');\n})();`;
}

function main() {
  fs.mkdirSync(DIST, { recursive: true });
  fs.mkdirSync(DOCS, { recursive: true });
  const bundleJs = buildBundleJs();
  fs.writeFileSync(path.join(DIST, 'bundle.js'), bundleJs, 'utf8');

  const standaloneTokens = fs.readFileSync(path.join(ROOT, 'src/styles/standalone-tokens.css'), 'utf8');
  const layoutCss = fs.readFileSync(path.join(ROOT, 'src/styles/layout.css'), 'utf8');

  const standaloneHtml = `<!DOCTYPE html>
<html lang="en" data-theme="light">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>FedLeave Planner — Perpetual Federal &amp; Guard/Reserve Leave, Pay &amp; Deployment Planner</title>
  <meta name="description" content="Offline-ready perpetual federal employee leave, pay period, TSP, and military deployment planner." />
  <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='6' fill='%23123c69'/%3E%3Ctext x='16' y='21' font-family='sans-serif' font-size='14' font-weight='700' text-anchor='middle' fill='%23fff'%3EFL%3C/text%3E%3C/svg%3E" />
  <style>
${standaloneTokens}
${layoutCss}
  </style>
  <script>window.__FEDLEAVE_STANDALONE__ = true;</script>
</head>
<body>
  <div id="app"></div>
  <script>
${bundleJs}
  </script>
</body>
</html>
`;

  fs.writeFileSync(path.join(DIST, 'FedLeave_Planner.html'), standaloneHtml, 'utf8');
  fs.writeFileSync(path.join(DOCS, 'index.html'), standaloneHtml, 'utf8');

  console.log(`Built dist/FedLeave_Planner.html (${(standaloneHtml.length / 1024).toFixed(1)} KB)`);
  console.log(`Built docs/index.html (${(standaloneHtml.length / 1024).toFixed(1)} KB)`);
}

main();
