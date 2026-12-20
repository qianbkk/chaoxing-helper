// =============================================================================
// tests/v123-module.test.js —— v1.12.3「把第二场直播不计分的根因修掉」的结构与行为断言
//
// 背景（2026-12-04 两场直播对照，同一台机器、同一套代码）：
//   · 第一场（v1.12.1，**没有**「接管优先」的互斥）：
//     13:51:54 日志「[视频] 已开始上报直播观看时长（每 30 秒一次）」
//     账本 44 分钟墙钟 = 44 分钟计分（1× 真实时间）；同期官方播放器一条心跳都没发。
//   · 第二场（v1.12.2，**有**那条互斥）：
//     接管 16:48:49 成功，但 72 分钟里成功日志与失败日志**一条都没有**
//     （那条互斥是**静默 return、不打任何日志**）；账本只从 0 涨到 60998 ms（61 秒）。
//   ⇒ 根因：v1.12.2 把**唯一被实测验证会计分**的脚本心跳，换成了**从未被单独验证**的官方心跳。
//
// 覆盖：
//   1) 版本号与模块标记（v1.12.3 的两个模块）
//   2) 计分源回到脚本心跳（那条静默压制必须消失）
//   3) 官方计分请求被结构性抑制（接管侧）
//   4) 心跳诊断（计数 / 最后一次结果 / 探针字段）
//   5) 措辞纪律：「官方心跳不计分」只能写成推断
//   6) 硬红线：接管模块不自造请求；不给「没看」的时间发上报
//   7) 行为回归：接管键是新的，心跳照样发
// =============================================================================
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { versionOf, cmpVersion, panelHtmlOf, blockIndex, blockCount, blockHtml, hasId } = require('./helpers/panel');

let pass = 0, fail = 0;
const failures = [];
function t(name, actual, expected) {
    const ok = JSON.stringify(actual) === JSON.stringify(expected);
    if (ok) { pass++; console.log('  [PASS] ' + name); }
    else {
        fail++;
        failures.push(name);
        console.log('  [FAIL] ' + name + '\n         期望 ' + JSON.stringify(expected) + '\n         实际 ' + JSON.stringify(actual));
    }
}
function section(title) { console.log('\n=== ' + title + ' ==='); }

const file = path.join(__dirname, '..', 'dist', 'chaoxing-helper.user.js');
if (!fs.existsSync(file)) {
    console.error('找不到发布件: ' + file + '\n请先运行 pwsh -File src/build.ps1');
    process.exit(1);
}
const src = fs.readFileSync(file, 'utf8');

function sliceModule(startMark, endMark) {
    const s = src.indexOf(startMark);
    const e = src.indexOf(endMark);
    if (s < 0 || e < 0) { console.error('未找到模块标记: ' + startMark); process.exit(1); }
    return src.slice(s, e);
}
function stripComments(text) {
    return text
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .split('\n')
        .filter(line => !/^\s*\/\//.test(line))
        .join('\n');
}

const liveMod = sliceModule(
    '//==================== v1.12.3 直播任务点助手开始 ====================',
    '//==================== v1.12.3 直播任务点助手结束 ===================='
);
const lpMod = sliceModule(
    '//==================== v1.12.3 直播播放页接管开始 ====================',
    '//==================== v1.12.3 直播播放页接管结束 ===================='
);
const liveCode = stripComments(liveMod);
const lpCode = stripComments(lpMod);

// =============================================================================
section('1) 版本号与模块标记');
t('@version 不低于 1.13.1-AI（发版时不用再改这个断言）', cmpVersion(versionOf(src), [1, 13, 1]) >= 0, true);
t('存在 v1.12.3 直播助手模块起始标记',
    src.includes('//==================== v1.12.3 直播任务点助手开始 ===================='), true);
t('存在 v1.12.3 直播助手模块结束标记',
    src.includes('//==================== v1.12.3 直播任务点助手结束 ===================='), true);
t('存在 v1.12.3 接管模块起始标记',
    src.includes('//==================== v1.12.3 直播播放页接管开始 ===================='), true);
t('存在 v1.12.3 接管模块结束标记',
    src.includes('//==================== v1.12.3 直播播放页接管结束 ===================='), true);
t('v1.12.0 的直播助手模块已被整段替换',
    src.includes('//==================== v1.12.0 直播任务点助手开始 ===================='), false);
t('v1.12.2 的接管模块已被整段替换',
    src.includes('//==================== v1.12.2 直播播放页接管开始 ===================='), false);

// =============================================================================
section('2) 计分源回到脚本心跳（v1.12.2 那条静默压制必须消失）');
t('不再有 _otherBeat 早退（这条是第二场不计分的根因）',
    liveCode.includes('_otherBeat'), false);
t('不再有「键是新的就不重复发」那行',
    liveMod.includes('(Date.now() - _otherBeat) < 90000'), false);
t('接管键仍然读，但只作诊断',
    liveMod.includes("GM_getValue('unrivalLiveBeatAt'") &&
    liveMod.includes('接管在位标记='), true);
t('心跳恒发：_beat() 里没有「因为接管在位就不发」的分支',
    liveCode.includes('if (_otherBeat'), false);
t('心跳间隔仍是官方 30 秒', liveMod.includes('HEARTBEAT_MS: 30000'), true);
t('成功日志文案保持不变（取证痕迹要能跨版本对比）',
    liveMod.includes('[视频] 已开始上报直播观看时长'), true);
t('失败日志文案保持不变',
    liveMod.includes('[视频] 心跳上报未成功'), true);

// =============================================================================
section('3) 官方计分请求被结构性抑制（接管侧）');
t('接管模块里没有 saveTimePc（既不自造，也不转发官方那条）',
    lpCode.includes('saveTimePc'), false);
t('接管模块里没有 GM_xmlhttpRequest', lpCode.includes('GM_xmlhttpRequest'), false);
t('接管模块里没有新增 fetch/XHR',
    /new XMLHttpRequest|\bfetch\s*\(/.test(lpCode), false);
t('有 _suppressOfficialBeat 方法', lpMod.includes('_suppressOfficialBeat'), true);
t('官方 setFunction 被换成「只加计数、不发请求」的替身',
    lpMod.includes('_w.setFunction = function ()'), true);
t('替身里保留了官方那条 watchTime 计数',
    lpMod.includes('_w.watchTime = (Number(_w.watchTime) || 0) + 1'), true);
t('抑制函数在接管成功前先执行（顺序不能反）',
    lpCode.indexOf('this._suppressOfficialBeat()') < lpCode.indexOf('this._armed = true'), true);
t('接管不上时会说清原因', lpMod.includes('没能抑制官方心跳函数 setFunction 的计分请求'), true);
t('解除接管时把官方 setFunction 还原（不能把用户页面改坏）',
    lpMod.includes('_w.setFunction = this._origSetFunction'), true);
t('接管键仍然写（现在只作「接管在位」诊断标记）',
    lpMod.includes("GM_setValue('unrivalLiveBeatAt'"), true);

// =============================================================================
section('4) 心跳诊断（取证用）');
t('有触发计数 _beatTried', liveMod.includes('_beatTried'), true);
t('有发出计数 _beatSent', liveMod.includes('_beatSent'), true);
t('有成功计数 _beatOk', liveMod.includes('_beatOk'), true);
t('有失败计数 _beatFail', liveMod.includes('_beatFail'), true);
t('留了最后一次心跳的结果 _lastBeat', liveMod.includes('_lastBeat'), true);
t('记录了 HTTP 状态码', liveMod.includes('status: status'), true);
t('记录了 accepted 字段', liveMod.includes('accepted: accepted'), true);
t('心跳结果进调试通道（不进用户日志，避免刷屏）',
    liveMod.includes('_beatDbg') && liveMod.includes('[直播心跳]'), true);
t('探针报出心跳计数', liveMod.includes('心跳 触发='), true);
t('探针报出最后一次心跳结果', liveMod.includes('最后='), true);
t('探针报出接管在位标记', liveMod.includes('接管在位标记='), true);
t('接管侧探针报出「官方计分请求已抑制」', lpMod.includes('官方计分请求已抑制='), true);

// =============================================================================
section('5) 措辞纪律：「官方心跳不计分」只能写成推断');
t('直播助手里明确写明「只是推断」', liveMod.includes('只是推断'), true);
t('接管模块里明确写明「只是推断」', lpMod.includes('只是推断'), true);
t('没有把「官方心跳根本不计分」写成断言句',
    !/(官方心跳根本不计分[。，])/.test(liveMod + lpMod), true);
t('写明了「别把它当定论」', (liveMod + lpMod).includes('别把它当定论'), true);
t('写明了需要对照实验才能坐实',
    (liveMod + lpMod).includes('对照实验'), true);
t('保留了「脚本心跳被计分、1× 真实时间」这条实测结论',
    liveMod.includes('被计分') && liveMod.includes('1× 真实时间'), true);
t('Cookie 仍只作为「推断」出现',
    liveMod.includes('最可能的原因') &&
    !liveMod.includes('会带目标站点的 Cookie**'), true);

// =============================================================================
section('6) 硬红线');
t('接管模块仍然只在视频真在播时驱动', lpMod.includes('if (!this.playing())'), true);
t('不在播时不给「没看」的时间发上报', lpMod.includes('不给「没看」的时间发上报'), true);
t('模式 B 仍然默认关闭（合规取舍没动）',
    src.includes('无人值守模式：不打开回放页'), true);
t('模式 B 的日志仍点明「服务端只认心跳，不校验视频是否真在播」',
    src.includes('服务端只认心跳，不校验视频是否真在播'), true);

// =============================================================================
section('7) 行为回归：接管键是新的，心跳照样发');
// —— 学习页侧：GM 键 unrivalLiveBeatAt 是「刚刚」的（模拟接管在位）——
{
    const sent = [];
    const sandbox = {
        console: console,
        // 接管键永远是新的 —— v1.12.2 就是被这一行静默压掉的
        GM_getValue: (k, d) => {
            if (k === 'unrivalLiveBeatAt') return String(Date.now());
            if (k === 'unrivalLiveAssist') return '1';   // 开关打开
            return (d === undefined ? '' : d);
        },
        GM_setValue: () => { },
        GM_xmlhttpRequest: (opt) => {
            sent.push(opt.url);
            if (opt.onload) opt.onload({ status: 200, responseText: '{"result":1,"msg":"ok"}' });
        },
        Date: Date, Math: Math, JSON: JSON, Number: Number, String: String,
        parseFloat: parseFloat, parseInt: parseInt,
        setTimeout: () => 0, setInterval: () => 0, clearTimeout: () => { }, clearInterval: () => { },
        _d: { getElementsByTagName: () => [] },
        _w: { frames: [] },
        document: { visibilityState: 'visible', hidden: false }
    };
    const ctx = vm.createContext(sandbox);
    const def = liveMod.replace(/try\s*\{\s*readAssist\.start\(\);[\s\S]*$/, '');
    vm.runInContext(def, ctx, { timeout: 5000 });

    const st = { streamName: 'sn1', vdoid: 'vd1', userId: 'u1', courseId: 'c1' };
    ctx.liveAssist._state = st;
    ctx.liveAssist._beat(st);
    t('接管键是新的，心跳照样发出去（v1.12.3 的核心回归防护）', sent.length, 1);
    t('心跳 URL 带着 streamName', sent.length > 0 && sent[0].includes('streamName=sn1'), true);
    t('心跳 URL 带着 vdoid', sent.length > 0 && sent[0].includes('vdoid=vd1'), true);
    t('心跳计数：已发 +1', ctx.liveAssist._beatSent, 1);
    t('心跳计数：成功 +1', ctx.liveAssist._beatOk, 1);
    t('心跳计数：失败 0', ctx.liveAssist._beatFail, 0);
    t('第一次心跳用 isStart=0（官方「开始」语义）',
        sent.length > 0 && sent[0].includes('isStart=0'), true);
    const probe = ctx.liveAssist.probe();
    t('探针里能看到心跳计数', probe.includes('心跳 触发='), true);
    t('探针里能看到最后一次心跳结果', probe.includes('最后='), true);
}

// —— 接管页侧：官方原函数不再被调用，但 watchTime 照旧推进 ——
{
    const calls = { orig: 0, watchMoment: 0 };
    const vid = {
        paused: false, ended: false, readyState: 4, muted: true, currentTime: 100,
        addEventListener: () => { }
    };
    const sandbox = {
        console: console,
        Date: Date, Math: Math, JSON: JSON, Number: Number, String: String,
        parseFloat: parseFloat, parseInt: parseInt,
        setTimeout: () => 0, setInterval: () => 0, clearTimeout: () => { }, clearInterval: () => { },
        Blob: function () { }, URL: { createObjectURL: () => 'blob:x' },
        Worker: function () { this.onmessage = null; this.terminate = () => { }; },
        GM_addValueChangeListener: () => { }, GM_setValue: () => { },
        location: { host: 'zhibo.chaoxing.com' },
        document: { visibilityState: 'visible', hidden: false, addEventListener: () => { } },
        _w: {
            setFunction: function () { calls.orig++; },
            handleWatchMomentJob: function () { calls.watchMoment++; },
            myVid: vid,
            setT: 12345
        },
        _d: { getElementById: () => null },
        liveAssist: {
            enabled: () => true,
            log: () => { },
            start: () => true,
            probe: () => ''
        }
    };
    const ctx = vm.createContext(sandbox);
    vm.runInContext(lpMod, ctx, { timeout: 5000 });

    t('播放页能接管', ctx.livePlayer.arm(), true);
    t('官方计分请求已被抑制', ctx.livePlayer._beatSuppressed, true);
    ctx.livePlayer._lastDrive = 0;
    t('在播时驱动一次', ctx.livePlayer.drive(), true);
    t('官方原函数（会发 saveTimePc）一次都没被调', calls.orig, 0);
    t('官方 watchTime 计数照旧推进', ctx._w.watchTime, 1);
    t('断点续看打点照旧调用', calls.watchMoment, 1);
    // 解除接管 → 官方函数还原
    ctx.livePlayer.disarm();
    t('解除接管后官方函数被还原', calls.orig, 0);
    t('还原后 _beatSuppressed 归零', ctx.livePlayer._beatSuppressed, false);
}

// =============================================================================
console.log('\n========================================');
console.log('通过 ' + pass + ' 项，失败 ' + fail + ' 项');
if (fail > 0) { console.log('失败项：\n - ' + failures.join('\n - ')); process.exit(1); }
console.log('v1.12.3 全部断言通过');
