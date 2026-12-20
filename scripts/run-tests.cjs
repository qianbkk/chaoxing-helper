#!/usr/bin/env node
/* =============================================================================
 * scripts/run-tests.cjs —— 统一测试入口
 *
 * 【为什么要有它】
 *   仓库里有一堆 tests/*.test.js（每个都是独立可执行的一次性脚本，
 *   自己实现断言、自己打印「通过 N 项，失败 M 项」）。以前没有统一入口，
 *   靠 PowerShell 的 for 循环跑，**断言总数只能靠人手工统计** ——
 *   于是文档里出现过「25 套 / 1755 项」这种和实际对不上的数字（实际是 26 套 / 1846 项）。
 *
 *   这个脚本把「跑哪些、跑了多少、失败没有」变成**机器可读的事实**：
 *     · 逐个跑 tests/*.test.js，任一失败 ⇒ 退出码 1；
 *     · 解析每个文件自己打印的汇总行，汇总出套数与断言总数；
 *     · `--json` 打印机器可读的 JSON（文档里的数字直接引用它，不要手数）。
 *
 * 【用法】
 *   node scripts/run-tests.cjs              # 跑全部，打印表格
 *   node scripts/run-tests.cjs --json       # 打印 JSON（供脚本/文档引用）
 *   node scripts/run-tests.cjs v13          # 只跑文件名里含 "v13" 的
 *
 * 【汇总行的格式不止一种】（实测，2026-12-21）
 *   「结果: 通过 91 项，失败 0 项」
 *   「结果：102 通过，0 失败」
 *   「通过 64 项，失败 0 项」
 *   「通过 133 / 失败 0」
 *   —— 所以下面按三种语序各配一条正则，取**最后一个**匹配（汇总行在末尾）。
 * =============================================================================
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const TEST_DIR = path.join(ROOT, 'tests');

/* 汇总行的三种语序：谁在前谁在后都认 */
const SUM_PATTERNS = [
    /通过\s*[:：]?\s*(\d+)\s*项?\s*[，,]\s*失败\s*[:：]?\s*(\d+)/g,
    /(\d+)\s*通过\s*[，,]\s*(\d+)\s*失败/g,
    /通过\s*[:：]?\s*(\d+)\s*项?\s*[/／]\s*失败\s*[:：]?\s*(\d+)/g
];

function parseSummary(stdout) {
    for (const re of SUM_PATTERNS) {
        re.lastIndex = 0;
        let m, last = null;
        while ((m = re.exec(stdout)) !== null) last = m;
        if (last) return { pass: parseInt(last[1], 10), fail: parseInt(last[2], 10) };
    }
    return null;
}

function main() {
    const argv = process.argv.slice(2);
    const wantJson = argv.includes('--json');
    const filters = argv.filter((a) => !a.startsWith('--'));

    if (!fs.existsSync(TEST_DIR)) {
        console.error('找不到测试目录: ' + TEST_DIR);
        process.exit(2);
    }

    let files = fs.readdirSync(TEST_DIR)
        .filter((f) => f.endsWith('.test.js'))
        .sort();
    if (filters.length) {
        files = files.filter((f) => filters.some((k) => f.toLowerCase().includes(k.toLowerCase())));
    }
    if (!files.length) {
        console.error('没有匹配到测试文件' + (filters.length ? '（过滤词: ' + filters.join(', ') + '）' : ''));
        process.exit(2);
    }

    const rows = [];
    let totalPass = 0, totalFail = 0, failedFiles = 0;

    for (const f of files) {
        const abs = path.join(TEST_DIR, f);
        const r = spawnSync(process.execPath, [abs], {
            cwd: ROOT,
            encoding: 'utf8',
            maxBuffer: 32 * 1024 * 1024
        });
        const out = (r.stdout || '') + (r.stderr || '');
        const sum = parseSummary(r.stdout || '');
        const ok = r.status === 0 && (!sum || sum.fail === 0);
        if (sum) { totalPass += sum.pass; totalFail += sum.fail; }
        if (!ok) failedFiles++;
        rows.push({
            file: f,
            ok: ok,
            pass: sum ? sum.pass : null,
            fail: sum ? sum.fail : null,
            exitCode: r.status,
            summaryFound: !!sum,
            output: ok ? '' : out
        });
    }

    const report = {
        suites: rows.length,
        assertions: totalPass,
        failedAssertions: totalFail,
        failedSuites: failedFiles,
        generatedAt: new Date().toISOString(),
        rows: rows.map((r) => ({
            file: r.file, ok: r.ok, pass: r.pass, fail: r.fail,
            exitCode: r.exitCode, summaryFound: r.summaryFound
        }))
    };

    if (wantJson) {
        console.log(JSON.stringify(report, null, 2));
        process.exit(failedFiles ? 1 : 0);
    }

    /* ---------- 人读的表格 ---------- */
    const nameW = Math.max(10, ...rows.map((r) => r.file.length));
    for (const r of rows) {
        const mark = r.ok ? 'OK  ' : 'FAIL';
        const cnt = r.summaryFound
            ? (String(r.pass) + ' 项' + (r.fail ? '（失败 ' + r.fail + '）' : ''))
            : ('<无汇总行> exit=' + r.exitCode);
        console.log(mark + '  ' + r.file.padEnd(nameW) + '  ' + cnt);
    }
    console.log('-'.repeat(nameW + 24));
    console.log('套件 ' + rows.length + ' 个，断言 ' + totalPass + ' 项，失败 ' + totalFail + ' 项');
    if (failedFiles) {
        console.log('');
        console.log('=== 失败详情 ===');
        for (const r of rows) {
            if (r.ok) continue;
            console.log('--- ' + r.file + ' ---');
            console.log(r.output.split(/\r?\n/).slice(-40).join('\n'));
        }
    }
    process.exit(failedFiles ? 1 : 0);
}

main();
