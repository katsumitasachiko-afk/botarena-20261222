// main.ts — make.fun entry writer for BotArena.
// Node 22+ erasable TypeScript, standard library only, no install, no build:
//   node main.ts
// Copies game/ and screenshots/ into $MAKEFUN_OUTPUT_DIR (default /output) in
// sorted, deterministic order, then writes dossier.json through buildDossier.
// Two runs on the same repository produce byte-identical output.

import { buildDossier } from './vendor/makefun-game.ts';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

/** Code-unit order, the same on every machine. */
const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Every file path under `dir`, sorted by code-unit order. */
function filesSorted(dir: string): string[] {
  const out: string[] = [];
  const walk = (rel: string): void => {
    const entries = readdirSync(join(dir, rel), { withFileTypes: true });
    const names = entries.map((e) => e.name).sort(byCodeUnit);
    for (const name of names) {
      const child = rel === '' ? name : `${rel}/${name}`;
      const st = statSync(join(dir, child));
      if (st.isDirectory()) walk(child);
      else if (st.isFile()) out.push(child);
    }
  };
  if (existsSync(dir)) walk('');
  return out;
}

/** Copies a tree's files one by one in sorted order, preserving relative paths. */
function copyTree(sourceDir: string, targetDir: string): number {
  const files = filesSorted(sourceDir);
  for (const rel of files) {
    const target = join(targetDir, rel);
    mkdirSync(dirname(target), { recursive: true });
    cpSync(join(sourceDir, rel), target);
  }
  return files.length;
}

if (!existsSync(join(here, 'game', 'index.html'))) {
  console.error('main.ts: no game/index.html next to this script');
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });
const gameCount = copyTree(join(here, 'game'), join(outDir, 'game'));
const shotCount = copyTree(join(here, 'screenshots'), join(outDir, 'screenshots'));

const dossier = buildDossier(outDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
});
writeFileSync(join(outDir, 'dossier.json'), dossier);

const bytes = (p: string): number => statSync(p).size;
console.log(
  `botarena main.ts: ${gameCount} game files, ${shotCount} screenshots, ` +
    `dossier.json ${bytes(join(outDir, 'dossier.json'))} bytes -> ${outDir}`,
);
void readFileSync; // kept so the standard-library import list stays explicit
