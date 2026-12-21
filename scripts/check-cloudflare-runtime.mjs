import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const entry = path.join(root, 'src/main.tsx');
const visited = new Set();
const firebaseImports = [];
const unresolvedLocalImports = [];

function resolveLocal(specifier, importer) {
  let base;
  if (specifier.startsWith('@/')) base = path.join(root, 'src', specifier.slice(2));
  else if (specifier.startsWith('.')) base = path.resolve(path.dirname(importer), specifier);
  else return null;

  const candidates = [base, ...['.ts', '.tsx', '.js', '.jsx', '.mjs', '.json', '.css', '.svg', '.png', '.jpg', '.jpeg', '.webp', '.woff', '.woff2', '.mp4', '.pdf'].map(ext => base + ext),
    ...['index.ts', 'index.tsx', 'index.js', 'index.jsx'].map(name => path.join(base, name))];
  return candidates.find(candidate => fs.existsSync(candidate) && fs.statSync(candidate).isFile()) || null;
}

function visit(file) {
  const absolute = path.resolve(file);
  if (visited.has(absolute)) return;
  visited.add(absolute);
  if (!/\.(?:ts|tsx|js|jsx|mjs)$/.test(absolute)) return;

  const source = fs.readFileSync(absolute, 'utf8');
  const expression = /\b(?:import|export)\s+(?!type\b)(?:[^'";]*?\s+from\s*)?['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
  for (const match of source.matchAll(expression)) {
    const specifier = match[1] || match[2];
    if (/^firebase(?:\/|$)/.test(specifier)) {
      firebaseImports.push({ file: path.relative(root, absolute), specifier });
      continue;
    }
    const resolved = resolveLocal(specifier, absolute);
    if (resolved) visit(resolved);
    else if (specifier.startsWith('.') || specifier.startsWith('@/')) {
      unresolvedLocalImports.push({ file: path.relative(root, absolute), specifier });
    }
  }
}

if (!fs.existsSync(entry)) {
  console.error('Cloudflare runtime entrypoint src/main.tsx is missing.');
  process.exit(1);
}
visit(entry);

if (firebaseImports.length || unresolvedLocalImports.length) {
  for (const item of firebaseImports) console.error(`Firebase runtime import: ${item.file} -> ${item.specifier}`);
  for (const item of unresolvedLocalImports) console.error(`Unresolved local import: ${item.file} -> ${item.specifier}`);
  process.exit(1);
}

console.log(`Cloudflare runtime dependency scan passed: ${visited.size} reachable source modules; no Firebase runtime imports.`);
