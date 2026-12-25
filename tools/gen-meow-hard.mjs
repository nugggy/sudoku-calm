// Replaces Woofdoku levels from a given point onwards with harder boards, keeping every level before it so
// players keep their place. Each board starts as a normal generated level, then its region borders are nudged
// one cell at a time, keeping a change only when the answer stays unique and the logic gets harder, until it
// reaches its target score. Targets climb steadily from just above the level before --from (score about 70)
// to --end, so there is no sudden wall. The "imagine a dog here" chain step (tech 5) creeps in along the way.
// Usage: node tools/gen-meow-hard.mjs [--from 1715] [--count 1285] [--start 70] [--end 300] [--quick]
import { readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { generateLevel, encodeLevel, countSolutions, gradeLevel, decodeLevel } from '../www/js/meow-engine.js';
import { mulberry32 } from '../www/js/sudoku-engine.js';

const n4 = (n, i) => {
  const r = (i / n) | 0, c = i % n, out = [];
  if (r > 0) out.push(i - n);
  if (r < n - 1) out.push(i + n);
  if (c > 0) out.push(i - 1);
  if (c < n - 1) out.push(i + 1);
  return out;
};
function connectedWithout(n, regions, g, removed) {
  const cells = [];
  for (let i = 0; i < n * n; i++) if (regions[i] === g && i !== removed) cells.push(i);
  if (!cells.length) return false;
  const seen = new Set([cells[0]]), stack = [cells[0]];
  while (stack.length) {
    const i = stack.pop();
    for (const k of n4(n, i)) if (k !== removed && regions[k] === g && !seen.has(k)) { seen.add(k); stack.push(k); }
  }
  return seen.size === cells.length;
}

// How hard a board feels: chain steps count most, and boards that give away lots of easy dogs score lower.
const rate = (g) => g.uses[5] * 40 + g.uses[4] * 12 + g.uses[3] * 6 + g.uses[2] * 2 - g.uses[1];

function harden(n, seed, steps, target) {
  const rng = mulberry32(seed);
  const lv = generateLevel(n, seed);
  if (!lv) return null;
  const dogs = new Set(lv.solution.map((c, r) => r * n + c));
  let regions = lv.regions.slice(), best = gradeLevel(n, regions), bestRate = rate(best);
  for (let s = 0; s < steps && best.score < target; s++) {
    // move one border cell (never a dog's cell) into a neighbouring region
    const i = (rng() * n * n) | 0;
    if (dogs.has(i)) continue;
    const from = regions[i];
    const to = n4(n, i).map((k) => regions[k]).filter((g) => g !== from);
    if (!to.length || !connectedWithout(n, regions, from, i)) continue;
    const next = regions.slice();
    next[i] = to[(rng() * to.length) | 0];
    if (countSolutions(n, next, 2).count !== 1) continue;
    const g = gradeLevel(n, next);
    if (!g.solved || g.score > target * 1.15) continue;
    const r = rate(g);
    if (r >= bestRate || rng() < 0.03) { regions = next; best = g; bestRate = r; }
  }
  return { code: encodeLevel({ n, regions }), score: best.score, target, uses: best.uses };
}

if (!isMainThread) {
  for (const { n, seed, steps, target } of workerData.jobs) parentPort.postMessage(harden(n, seed, steps, target));
  process.exit(0);
}

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? +process.argv[i + 1] : d; };
const quick = process.argv.includes('--quick');
const FROM = arg('--from', 1715), COUNT = quick ? 24 : arg('--count', 1285);
const START = arg('--start', 70), END = arg('--end', 300);
const FILE = 'www/levels/meow-levels.json';
const data = JSON.parse(readFileSync(FILE, 'utf8'));
const threads = Math.max(1, availableParallelism() - 1);

// Board sizes cycle so the run doesn't feel samey: mostly 9 to 11, with the odd 8x8 or 12x12.
const SIZES = [10, 9, 11, 10, 8, 11, 9, 12, 10, 11];
const STEPS = { 8: 500, 9: 600, 10: 600, 11: 500, 12: 400 };
// Build a few extra boards, each aimed at its own point on the climb, then keep the ones that landed nearest.
const OVER = 1.3, JOBS = Math.ceil(COUNT * OVER);
const jobs = Array.from({ length: JOBS }, (_, k) => {
  const n = SIZES[k % SIZES.length];
  return { n, seed: (6_000_000 + k) * 7919, steps: STEPS[n], target: Math.round(START + (END - START) * k / (JOBS - 1)) };
});

const t0 = Date.now();
const results = [];
await new Promise((resolve) => {
  let live = threads;
  for (let w = 0; w < threads; w++) {
    const worker = new Worker(new URL(import.meta.url), { workerData: { jobs: jobs.filter((_, k) => k % threads === w) } });
    worker.on('message', (m) => {
      if (m) results.push(m);
      if (results.length % 25 === 0) console.log(`  ${results.length}/${jobs.length}  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
    });
    worker.on('exit', () => { if (--live === 0) resolve(); });
  }
});

const keep = new Set(data.levels.slice(0, FROM));
const uniq = [...new Map(results.filter((r) => r.score >= START * 0.9 && !keep.has(r.code)).map((r) => [r.code, r])).values()];
// drop the boards that missed their target by most, then climb by score
uniq.sort((a, b) => Math.abs(a.score - a.target) / a.target - Math.abs(b.score - b.target) / b.target);
const picked = uniq.slice(0, COUNT);
// gentle climb, but mix sizes within each stretch so neighbouring levels look different
picked.sort((a, b) => a.score - b.score);
const BAND = 20;
const ordered = [];
for (let k = 0; k < picked.length; k += BAND) {
  const band = picked.slice(k, k + BAND);
  const bySize = new Map();
  band.forEach((p) => { const n = +p.code.split(':')[0]; bySize.set(n, [...(bySize.get(n) || []), p]); });
  while (bySize.size) for (const [n, list] of bySize) { ordered.push(list.shift()); if (!list.length) bySize.delete(n); }
}
for (const p of ordered) {
  const lv = decodeLevel(p.code);
  const g = gradeLevel(lv.n, lv.regions);
  if (countSolutions(lv.n, lv.regions, 2).count !== 1 || !g.solved) throw new Error('bad level ' + p.code);
}
data.levels = [...data.levels.slice(0, FROM), ...ordered.map((p) => p.code)];
data.version = 2;
writeFileSync(FILE, JSON.stringify(data));
const sc = ordered.map((p) => p.score), u5 = ordered.map((p) => p.uses[5]);
console.log(`kept ${FROM}, added ${ordered.length} levels (score ${sc[0]}..${sc[sc.length - 1]}, chain steps ${Math.min(...u5)}..${Math.max(...u5)}), total ${data.levels.length}, ${((Date.now() - t0) / 1000).toFixed(0)}s`);
