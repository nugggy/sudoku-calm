// Appends harder Meowdoku levels to www/levels/meow-levels.json without touching the existing ones,
// so players keep their place. Boards are built in parallel worker threads (13x13 takes ~9s each).
// Usage: node tools/gen-meow-extra.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { generateLevel, encodeLevel, countSolutions, gradeLevel, decodeLevel } from '../www/js/meow-engine.js';

if (!isMainThread) {
  const { n, seeds } = workerData;
  for (const s of seeds) {
    const lv = generateLevel(n, s);
    parentPort.postMessage(lv ? { code: encodeLevel(lv), score: lv.score } : null);
  }
  process.exit(0);
}

// [board size, number of levels, oversample, lowest difficulty fraction to pick from]
const PLAN = [[12, 400, 2, 0.5], [13, 600, 1.5, 0]];
const FILE = 'www/levels/meow-levels.json';
const data = JSON.parse(readFileSync(FILE, 'utf8'));
const have = new Set(data.levels);
const threads = Math.max(1, availableParallelism() - 1);

function buildPool(n, want, seedBase) {
  const seeds = Array.from({ length: want }, (_, k) => (seedBase + k) * 7919);
  const pool = new Map();
  let done = 0;
  return new Promise((resolve) => {
    let live = threads;
    for (let w = 0; w < threads; w++) {
      const worker = new Worker(new URL(import.meta.url), { workerData: { n, seeds: seeds.filter((_, k) => k % threads === w) } });
      worker.on('message', (m) => {
        done++;
        if (m && !have.has(m.code)) pool.set(m.code, m.score);
        if (done % 50 === 0) console.log(`  ${n}x${n}: ${done}/${want}`);
      });
      worker.on('exit', () => { if (--live === 0) resolve(pool); });
    }
  });
}

let seedBase = 2_000_000;
for (const [n, count, over, from] of PLAN) {
  const t0 = Date.now();
  const pool = await buildPool(n, Math.ceil(count * over), seedBase);
  seedBase += 1_000_000;
  const sorted = [...pool].sort((a, b) => a[1] - b[1]).slice(Math.floor(pool.size * from));
  const picks = [];
  for (let k = 0; k < count && sorted.length; k++) picks.push(sorted[Math.round(k * (sorted.length - 1) / Math.max(1, count - 1))]);
  const uniq = [...new Map(picks).keys()];
  for (const code of uniq) {
    const lv = decodeLevel(code);
    if (countSolutions(lv.n, lv.regions, 2).count !== 1 || !gradeLevel(lv.n, lv.regions).solved) throw new Error('bad level ' + code);
    data.levels.push(code);
    have.add(code);
  }
  console.log(`${n}x${n}: ${uniq.length} levels from pool ${pool.size}, ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}
writeFileSync(FILE, JSON.stringify(data));
console.log('wrote', data.levels.length, 'levels');
