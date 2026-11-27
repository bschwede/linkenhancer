#!/usr/bin/env node
// I18N - Reconcile the module's msgids against the webtrees core msgids.
//
// The module masks core strings with MoreI18N::xlate() so they are NOT
// extracted into the module POT (they are expected to be translated by the
// webtrees core POT). util/update-po-files.sh documents the reconciliation
// against the core POT as a manual step; this script automates + extends it.
//
// Modes:
//   1  module-POT msgids the core already has.
//        - exact      : identical full key (msgctxt\x04msgid[\x00plural]) ->
//                       genuinely redundant; safe to mask with MoreI18N::xlate().
//        - case-only  : identical after case-folding but not byte-identical ->
//                       review (gettext lookup is case-sensitive, so the current
//                       string is NOT served by core until renamed to match).
//   2  fuzzy: module msgids with no exact/case match, ranked by normalised
//        Levenshtein ratio against the closest core msgids. Review candidates.
//   3  reverse: msgids the module masks via MoreI18N::xlate() (extracted with
//        util/gen-pot-xlate.sh) that the core does NOT carry -> they would
//        render untranslated at runtime. Needs xgettext.
//
// Key convention (as util/extract-po-json.mjs): msgctxt\x04msgid[\x00msgid_plural]
//
// Usage:
//   node util/i18n-core-diff.mjs [--core <path>] [--pot <path>]
//                                [--mode 1|2|3|all] [--threshold 0.82] [--top 3]
//                                [--json] [--strict]
// Defaults: core = <webtrees-root>/resources/lang/webtrees.pot
//           pot  = resources/lang/messages.pot, mode=all, threshold=0.82, top=3
// Exit: 0 ok; 1 --strict and mode 3 found >=1 msgid missing from core;
//       2 usage / dependency error.

import { readFileSync, existsSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import gettextParser from 'gettext-parser';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MODULE_ROOT = path.resolve(__dirname, '..');

function printHelp() {
    console.log(`i18n-core-diff - reconcile module msgids against the webtrees core POT
Options:
  --core <path>      core POT (default: <webtrees-root>/resources/lang/webtrees.pot)
  --pot <path>       module POT (default: resources/lang/messages.pot)
  --mode <1|2|3|all> which modes to run (default: all)
  --threshold <n>    fuzzy ratio threshold for mode 2 (default: 0.82)
  --top <n>          max fuzzy candidates per msgid for mode 2 (default: 3)
  --json             emit a machine-readable JSON report
  --strict           exit 1 when mode 3 finds a masked string missing from core`);
}

function parseArgs(argv) {
    const opts = { core: null, pot: null, mode: 'all', threshold: 0.82, top: 3, json: false, strict: false };
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        switch (a) {
            case '--core': opts.core = argv[++i]; break;
            case '--pot': opts.pot = argv[++i]; break;
            case '--mode': opts.mode = argv[++i]; break;
            case '--threshold': opts.threshold = parseFloat(argv[++i]); break;
            case '--top': opts.top = parseInt(argv[++i], 10); break;
            case '--json': opts.json = true; break;
            case '--strict': opts.strict = true; break;
            case '--help':
            case '-h': printHelp(); process.exit(0); break;
            default:
                console.error(`i18n-core-diff: unknown argument "${a}"`);
                printHelp();
                process.exit(2);
        }
    }
    if (!['1', '2', '3', 'all'].includes(opts.mode)) {
        console.error(`i18n-core-diff: invalid --mode "${opts.mode}" (use 1|2|3|all)`);
        process.exit(2);
    }
    opts.pot ??= path.join(MODULE_ROOT, 'resources/lang/messages.pot');
    opts.core ??= path.resolve(MODULE_ROOT, '../../resources/lang/webtrees.pot');
    return opts;
}

// Parse a POT/PO into [{key, ci, msgctxt, msgid, plural, refs}]
function parseCatalog(file) {
    const po = gettextParser.po.parse(readFileSync(file));
    const entries = [];
    for (const context in po.translations) {
        for (const msgid in po.translations[context]) {
            if (msgid === '') continue; // metadata
            const msg = po.translations[context][msgid];
            const plural = msg.msgid_plural ?? '';
            const key = (context !== '' ? context + '\x04' : '') + msgid + (plural ? '\x00' + plural : '');
            const reference = msg.comments?.reference ?? '';
            const refs = String(reference).split(/\s*\n\s*|\s+/).filter(Boolean);
            entries.push({ key, ci: key.toLowerCase(), context, msgid, plural, refs });
        }
    }
    return entries;
}

// Normalise a msgid for fuzzy comparison: lowercase, %s/%d/%1$s -> token,
// collapse whitespace, drop trailing punctuation.
function norm(s) {
    return s
        .toLowerCase()
        .replace(/%[0-9]*\$?[a-df-z]/g, '\x01')
        .replace(/%/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/[\s.!?]+$/, '');
}

function shingles(s, n = 3) {
    const out = new Set();
    for (let i = 0; i + n <= s.length; i++) out.add(s.slice(i, i + n));
    return out;
}

// Classic Levenshtein distance, two-row DP.
function lev(a, b) {
    if (a === b) return 0;
    if (a.length === 0) return b.length;
    if (b.length === 0) return a.length;
    let prev = new Array(b.length + 1);
    let cur = new Array(b.length + 1);
    for (let j = 0; j <= b.length; j++) prev[j] = j;
    for (let i = 1; i <= a.length; i++) {
        cur[0] = i;
        for (let j = 1; j <= b.length; j++) {
            const cost = a[i - 1] === b[j - 1] ? 0 : 1;
            cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
        }
        [prev, cur] = [cur, prev];
    }
    return prev[b.length];
}

function ratio(a, b) {
    if (a === b) return 1;
    const d = lev(a, b);
    const m = Math.max(a.length, b.length);
    return m === 0 ? 1 : 1 - d / m;
}

function display(e) {
    return e.plural ? `${e.msgid} / ${e.plural}` : e.msgid;
}

function main() {
    const opts = parseArgs(process.argv.slice(2));
    const run = (m) => opts.mode === 'all' || opts.mode === m;

    if (!existsSync(opts.pot)) {
        console.error(`i18n-core-diff: module POT not found: ${opts.pot}`);
        process.exit(2);
    }
    if (!existsSync(opts.core)) {
        console.error(`i18n-core-diff: core POT not found: ${opts.core}`);
        console.error('           (webtrees root not located - pass --core <path>)');
        process.exit(2);
    }

    const core = parseCatalog(opts.core);
    const mod = parseCatalog(opts.pot);

    const coreByKey = new Map();   // exact key -> entry
    const coreByCi = new Map();    // folded key -> [entries]
    for (const e of core) {
        coreByKey.set(e.key, e);
        if (!coreByCi.has(e.ci)) coreByCi.set(e.ci, []);
        coreByCi.get(e.ci).push(e);
    }

    const result = { core: opts.core, pot: opts.pot, coreCount: core.length, potCount: mod.length, m1: null, m2: null, m3: null };

    // ---- Mode 1: module msgids the core already has ----
    if (run('1')) {
        const exact = [];
        const caseOnly = [];
        for (const m of mod) {
            if (coreByKey.has(m.key)) {
                exact.push({ msgid: display(m), refs: m.refs, core: display(coreByKey.get(m.key)) });
            } else if (coreByCi.has(m.ci)) {
                const c = coreByCi.get(m.ci)[0];
                caseOnly.push({ msgid: display(m), refs: m.refs, core: display(c) });
            }
        }
        result.m1 = { exact, caseOnly };
    }

    // ---- Mode 2: fuzzy candidates (module msgids with no exact/case match) ----
    if (run('2')) {
        // shingle index over core for cheap candidate blocking
        const coreNorm = core.map(e => norm(e.key));
        const coreByShingle = new Map();
        for (let i = 0; i < core.length; i++) {
            for (const s of shingles(coreNorm[i])) {
                if (!coreByShingle.has(s)) coreByShingle.set(s, []);
                coreByShingle.get(s).push(i);
            }
        }
        const cands = [];
        for (const m of mod) {
            if (coreByKey.has(m.key) || coreByCi.has(m.ci)) continue; // only M1-remainders
            const mn = norm(m.key);
            if (mn.length < 3) continue; // too short to fuzzy-match meaningfully
            const idxSet = new Set();
            for (const s of shingles(mn)) {
                const hits = coreByShingle.get(s);
                if (hits) for (const idx of hits) idxSet.add(idx);
            }
            let best = [];
            for (const idx of idxSet) {
                const cn = coreNorm[idx];
                if (Math.abs(cn.length - mn.length) > Math.max(2, Math.floor(0.4 * Math.max(cn.length, mn.length)))) continue;
                const r = ratio(mn, cn);
                if (r >= opts.threshold) best.push({ ratio: r, core: display(core[idx]) });
            }
            best.sort((a, b) => b.ratio - a.ratio);
            if (best.length) cands.push({ msgid: display(m), refs: m.refs, matches: best.slice(0, opts.top) });
        }
        result.m2 = cands;
    }

    // ---- Mode 3: masked (xlate) strings missing from core ----
    if (run('3')) {
        if (!hasBinary('xgettext')) {
            if (opts.strict) {
                console.error('i18n-core-diff: mode 3 requested but xgettext is missing (and --strict).');
                process.exit(2);
            }
            if (!opts.json) console.error('i18n-core-diff: mode 3 skipped (xgettext not available).');
            result.m3 = { skipped: 'xgettext not available' };
        } else {
            const tmp = mkdtempSync(path.join(os.tmpdir(), 'le-xlate-'));
            try {
                const xpot = path.join(tmp, 'xlate.pot');
                execFileSync('bash', [path.join(__dirname, 'gen-pot-xlate.sh'), xpot], { stdio: 'pipe' });
                const xlate = parseCatalog(xpot);
                const missing = [];
                for (const e of xlate) {
                    if (coreByKey.has(e.key) || coreByCi.has(e.ci)) continue;
                    const prev = missing.find(x => x.msgid === display(e));
                    if (prev) prev.refs.push(...e.refs);
                    else missing.push({ msgid: display(e), refs: [...e.refs] });
                }
                result.m3 = { missing };
            } finally {
                rmSync(tmp, { recursive: true, force: true });
            }
        }
    }

    if (opts.json) {
        console.log(JSON.stringify(result, null, 2));
    } else {
        printReport(result);
    }

    if (opts.strict && result.m3 && Array.isArray(result.m3.missing) && result.m3.missing.length) {
        process.exit(1);
    }
}

function printReport(r) {
    console.log(`i18n core-diff`);
    console.log(`  core : ${r.core}  (${r.coreCount} msgids)`);
    console.log(`  pot  : ${r.pot}  (${r.potCount} msgids)`);
    if (r.m1) {
        const { exact, caseOnly } = r.m1;
        console.log(`\n[1] module msgids already in core (${exact.length} exact, ${caseOnly.length} case-only)`);
        console.log(`    exact (redundant -> MoreI18N::xlate):`);
        for (const e of exact) console.log(`      ${e.msgid}   <${e.refs.join(' ')}>`);
        console.log(`    case-only (review - rename to core casing):`);
        for (const e of caseOnly) console.log(`      ${e.msgid}  ~core~  ${e.core}   <${e.refs.join(' ')}>`);
    }
    if (r.m2) {
        console.log(`\n[2] fuzzy candidates (${r.m2.length})`);
        for (const e of r.m2) {
            console.log(`    ${e.msgid}   <${e.refs.join(' ')}>`);
            for (const m of e.matches) console.log(`        ~${m.ratio.toFixed(2)}~  ${m.core}`);
        }
    }
    if (r.m3) {
        if (r.m3.skipped) {
            console.log(`\n[3] skipped: ${r.m3.skipped}`);
        } else {
            const { missing } = r.m3;
            console.log(`\n[3] masked (xlate) strings MISSING from core (${missing.length})  <- translation risk`);
            for (const e of missing) console.log(`      ${e.msgid}   <${e.refs.join(' ')}>`);
        }
    }
}

function hasBinary(bin) {
    try {
        execFileSync('sh', ['-c', `command -v -- ${JSON.stringify(bin)}`], {
            stdio: 'pipe',
        });
        return true;
    } catch {
        return false;
    }
}

main();
