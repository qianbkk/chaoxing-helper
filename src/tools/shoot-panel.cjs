#!/usr/bin/env node
// =============================================================================
// shoot-panel.cjs —— 用真实浏览器把「运行面板」与「设置中心」渲染出来并截图
//
//   用途：**实证**。不看源码也能确认这次界面改造到底长什么样、有没有崩。
//   它只打开本地静态页（build/panel-harness.html），全程离线，
//   不访问超星、不访问任何外部地址（bootstrap 样式取不到时页面照样能看）。
//
//   用法：node src/tools/shoot-panel.cjs [--out build/shots]
// =============================================================================
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const harness = path.join(root, 'build', 'panel-harness.html');

function arg(name, def) {
    const i = process.argv.indexOf('--' + name);
    return (i >= 0 && process.argv[i + 1]) ? process.argv[i + 1] : def;
}

if (!fs.existsSync(harness)) {
    console.error('找不到预览页: ' + harness + '\n请先运行 node src/tools/make-panel-harness.cjs');
    process.exit(1);
}

/* playwright 可能只装在全局 —— 挨个试 */
function loadPlaywright() {
    const globalRoot = path.join(process.env.APPDATA || process.env.HOME || '', 'npm', 'node_modules');
    const candidates = [
        'playwright', 'playwright-core',
        path.join(globalRoot, 'playwright'),
        path.join(globalRoot, 'playwright-core')
    ];
    for (const c of candidates) {
        try { return require(c); } catch (e) { /* 换下一个 */ }
    }
    console.error('找不到 playwright —— 截图工具不可用（不影响脚本本身的功能与测试）');
    process.exit(2);
}

const pw = loadPlaywright();

/* 浏览器：优先用系统自带的 Edge / Chrome（不用下 Chromium） */
const BROWSERS = [
    { channel: 'msedge' },
    { channel: 'chrome' },
    { executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe' },
    { executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' }
];

(async () => {
    const outDir = path.resolve(root, arg('out', 'build/shots'));
    fs.mkdirSync(outDir, { recursive: true });
    const fileUrl = 'file:///' + harness.replace(/\\/g, '/');

    let browser = null, used = null;
    for (const b of BROWSERS) {
        try { browser = await pw.chromium.launch(b); used = b; break; } catch (e) { /* 换下一个 */ }
    }
    if (!browser) { console.error('起不来浏览器（Edge/Chrome 都没找到）'); process.exit(3); }
    console.log('浏览器: ' + JSON.stringify(used));

    const results = [];

    /* 面板改版后控件 id 变过（v1.13.2：新面板用 #unrivalOpenSettings，
       旧面板是 #unrivalOpenSettingsLocal）。工具不该因为界面改版就废掉，
       所以这里按候选列表找第一个存在的元素。 */
    async function openSettings(page) {
        for (const sel of ['#unrivalOpenSettings', '#unrivalOpenSettingsLocal']) {
            const el = await page.$(sel);
            if (el) { await el.click(); return sel; }
        }
        throw new Error('找不到「设置」按钮（试过 #unrivalOpenSettings / #unrivalOpenSettingsLocal）');
    }

    /* 设置中心是整屏浮层（内部滚动），要拍整页就得先把它改成「随内容长高」 */
    async function flattenSettings(page) {
        await page.evaluate(() => {
            const v = document.getElementById('unrivalSettingsView');
            if (!v) return;
            v.style.position = 'absolute';
            v.style.height = 'auto';
            v.style.overflow = 'visible';
        });
    }

    async function shoot(name, width, height, prep, full) {
        const ctx = await browser.newContext({ viewport: { width: width, height: height }, deviceScaleFactor: 2 });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(String(e)));
        page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
        await page.goto(fileUrl, { waitUntil: 'load' });
        await page.waitForTimeout(400);
        if (prep) await prep(page);
        await page.waitForTimeout(250);
        const file = path.join(outDir, name);
        // full 由参数显式传进来 —— ⚠️ 曾经写成 `prep.__full = true`（挂到了 page 上），
        // 于是 fullPage 永远 false，「整屏设置页」实际只截了首屏。已修。
        await page.screenshot({ path: file, fullPage: !!full });
        const metrics = await page.evaluate(() => {
            const q = s => document.querySelectorAll(s).length;
            const visible = s => Array.from(document.querySelectorAll(s)).filter(e => e.offsetParent !== null);
            const inSettings = e => !!(e.closest && e.closest('.unrival-settings'));
            return {
                visiblePanels: visible('.panel-heading, .unrival-card-hd').map(h => {
                    const t = (h.querySelector('h3') || h).textContent.trim();
                    return t;
                }),
                // 运行视图里「肉眼可见」的控件（设置中心还没打开时用户能看到的那些）
                runViewButtons: visible('button, a.btn').filter(b => !inSettings(b))
                    .map(b => b.textContent.trim()).filter(t => t && t.length < 20),
                runViewSwitches: visible('.unrival-switch').filter(s => !inSettings(s)).length,
                switches: q('.unrival-settings .unrival-switch'),
                settingsRows: q('[data-cfg-key]'),
                navItems: q('#unrivalSettingsNav a'),
                chips: q('#unrivalCfgSummary .unrival-chip'),
                buttons: q('.unrival-settings button, .unrival-settings a.btn'),
                docHeight: document.documentElement.scrollHeight
            };
        });
        results.push({ name: name, width: width, metrics: metrics, errors: errors });
        console.log('  ✓ ' + name + '（' + width + '×' + height + '，页面高 ' + metrics.docHeight + 'px）');
        if (errors.length) console.log('    ⚠ 页面报错 ' + errors.length + ' 条：' + errors.slice(0, 3).join(' | '));
        await ctx.close();
    }

    console.log('开始截图 → ' + outDir);
    await shoot('01-运行面板.png', 1440, 900, null, true);
    await shoot('02-设置中心-全屏.png', 1440, 900, async (page) => {
        await openSettings(page);
        // 设置中心是整屏浮层（内部滚动），要拍整页就得先把它改成「随内容长高」
        await flattenSettings(page);
    }, true);
    await shoot('03-设置中心-窄屏.png', 430, 900, async (page) => {
        await openSettings(page);
        await flattenSettings(page);
    }, true);
    await shoot('04-运行面板-窄屏.png', 430, 900, null, true);
    await shoot('05-设置中心-下半屏.png', 1440, 900, async (page) => {
        await openSettings(page);
        await page.waitForTimeout(200);
        // 滚到「考试」那一组，拍下半屏（直播 / 阅读 / 考试 / 高级与调试）
        await page.evaluate(() => {
            const box = document.querySelector('[data-cfg-group="exam"]');
            if (box) {
                let target = box;
                // 往上找「区块容器」：新面板是 .unrival-group，旧面板是 .panel
                while (target && target !== document.body) {
                    const cn = (target.className || '').toString();
                    if (cn.indexOf('unrival-group') >= 0 || cn.indexOf('panel') >= 0) break;
                    target = target.parentNode;
                }
                try { (target || box).scrollIntoView({ block: 'start' }); } catch (e) { }
            }
        });
        await page.waitForTimeout(200);
    }, false);

    await browser.close();

    const report = {
        harness: harness,
        generatedAt: new Date().toISOString(),
        shots: results
    };
    fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2), 'utf8');
    console.log('\n实测数字：');
    results.forEach(r => {
        const m = r.metrics;
        console.log('  ' + r.name + '：可见面板 ' + m.visiblePanels.length + ' 个 [' + m.visiblePanels.join(' / ') + ']' +
            '，运行视图可见按钮 ' + m.runViewButtons.length + ' 个 [' + m.runViewButtons.join(' | ') + ']' +
            '，设置项 ' + m.settingsRows + ' 行，开关 ' + m.switches + ' 个，导航 ' + m.navItems +
            ' 项，摘要 ' + m.chips + ' 个，页面高 ' + m.docHeight + 'px，JS 报错 ' + r.errors.length + ' 条');
    });
    console.log('报告: ' + path.join(outDir, 'report.json'));
})();
