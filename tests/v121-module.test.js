// =============================================================================
// tests/v121-module.test.js —— 直播播放页「接管」模块的结构与行为断言（v1.12.2 版模块）
//
// 覆盖：
//   1) 版本号与模块标记
//   2) 接管模块的关键要素：媒体时钟 / Worker 时钟 / 官方函数 / 可见性续播
//   3) 硬红线：接管模块**不新增任何 GM_xmlhttpRequest**（只换时钟，不自己造请求）
//   4) 硬红线：只在视频真的在播时驱动（不给「没看」的时间发上报）
//   5) 行为：播放页会接管、暂停就不驱动、1 秒一拍、接管后清掉官方定时器
//   6) v1.12.0 的两个 bug 已修：面板状态文字能看到「直播任务点」；开关没开会说明原因
//   7) 开关打开后不必重载整页：retry() 被面板保存与「开始/继续」调用
//   8) 日志文案全部带合法标签（12 个标签集不变）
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

// =============================================================================
section('1) 版本号与模块标记');
t('@version 不低于 1.13.1-AI（发版时不用再改这个断言）', cmpVersion(versionOf(src), [1, 13, 1]) >= 0, true);
t('存在直播接管模块起始标记', src.includes('//==================== v1.12.3 直播播放页接管开始 ===================='), true);
t('存在直播接管模块结束标记', src.includes('//==================== v1.12.3 直播播放页接管结束 ===================='), true);
t('v1.12.0 的直播助手模块仍在（接管是叠加，不是替换）',
    src.includes('//==================== v1.12.3 直播任务点助手开始 ===================='), true);

const lpMod = sliceModule(
    '//==================== v1.12.3 直播播放页接管开始 ====================',
    '//==================== v1.12.3 直播播放页接管结束 ===================='
);
// 去掉注释再查「有没有真的发请求」—— 注释里写着「不新增任何 GM_xmlhttpRequest」，
// 直接全文搜会把说明文字当成代码。
function stripComments(text) {
    return text
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .split('\n')
        .filter(line => !/^\s*\/\//.test(line))
        .join('\n');
}
const lpCode = stripComments(lpMod);

// =============================================================================
section('2) 接管模块的关键要素');
t('定义了 livePlayer 对象', lpMod.includes('var livePlayer = {'), true);
t('用媒体时钟（timeupdate）驱动', lpMod.includes("addEventListener('timeupdate'"), true);
t('有 Worker 时钟兜底', lpMod.includes('_startWorker'), true);
t('Worker 用 setInterval 驱动', lpMod.includes('setInterval(function(){ postMessage(1); }, 1000);'), true);
t('调用官方自己的心跳函数 setFunction', lpMod.includes('_w.setFunction()'), true);
t('调用官方断点续看打点 handleWatchMomentJob', lpMod.includes('_w.handleWatchMomentJob()'), true);
t('接管后清掉官方那个会被掐的定时器', lpMod.includes('clearInterval(_w.setT)'), true);
t('监听 visibilitychange', lpMod.includes("addEventListener('visibilitychange'"), true);
t('后台被暂停时静音续播', lpMod.includes('v.muted = true'), true);
t('续播用 play()', lpMod.includes('v.play()'), true);
t('驱动节奏是 1 秒一拍（900ms 内不重复）', lpMod.includes('this._lastDrive < 900'), true);
t('用官方页面的 watchTime 说明接管生效', lpMod.includes('_w.watchTime'), true);
t('接管状态可被探针读到', lpMod.includes('直播接管='), true);
t('监听开关变化（开关后开也能接管）', lpMod.includes("GM_addValueChangeListener('unrivalLiveAssist'"), true);

// =============================================================================
section('3) 硬红线：接管模块不自己造请求');
t('接管模块的代码里没有 GM_xmlhttpRequest', lpCode.includes('GM_xmlhttpRequest'), false);
t('接管模块的代码里没有新增 fetch/XHR', /new XMLHttpRequest|\bfetch\s*\(/.test(lpCode), false);
// —— ⚠️ 更正（v1.12.3）：v1.12.2 断言「心跳请求仍然由官方页面发出」——
//    v1.12.3 起方向相反：**官方那条计分请求被结构性抑制**，
//    计分只由学习页那条脚本心跳产生（两条流同时发可能被服务端按两倍计分）。
t('接管模块的代码里没有 saveTimePc（既不自造，也不转发官方那条）',
    lpCode.includes('saveTimePc'), false);
t('官方 setFunction 被换成「只加计数、不发请求」的替身',
    lpMod.includes('_w.setFunction = function ()'), true);
t('说明里写明「不自己造请求」', lpMod.includes('不自己造请求'), true);

// =============================================================================
section('4) 硬红线：只在视频真的在播时驱动');
t('判断播放状态用 paused', lpMod.includes('if (v.paused) return false;'), true);
t('判断播放状态用 ended', lpMod.includes('if (v.ended) return false;'), true);
t('判断播放状态用 readyState（没出帧不算在播）', lpMod.includes('v.readyState < 2'), true);
t('没在播就不驱动', lpMod.includes('if (!this.playing())'), true);
t('没在播时明确说明「不给没看的时间发上报」', lpMod.includes('不给「没看」的时间发上报'), true);

// =============================================================================
section('5) 行为：接管与驱动');
function loadPlayer(extra) {
    const timers = [];
    const sandbox = {
        console: console,
        Date: Date, Math: Math, JSON: JSON, Number: Number, String: String,
        parseFloat: parseFloat, parseInt: parseInt,
        setTimeout: (fn) => { timers.push(fn); return timers.length; },
        setInterval: () => 0,
        clearInterval: () => { },
        clearTimeout: () => { },
        Blob: function () { },
        URL: { createObjectURL: () => 'blob:x' },
        Worker: function () { this.onmessage = null; this.terminate = () => { }; },
        GM_addValueChangeListener: () => { },
        location: { host: 'zhibo.chaoxing.com' },
        document: { visibilityState: 'visible', hidden: false, addEventListener: () => { } },
        liveAssist: {
            enabled: () => true,
            log: () => { },
            start: function () { return true; },
            probe: function () { return '基础探针'; }
        }
    };
    Object.assign(sandbox, extra || {});
    const ctx = vm.createContext(sandbox);
    vm.runInContext(lpMod, ctx, { timeout: 5000 });
    ctx.__timers = timers;
    return ctx;
}

// —— 非播放页：不该接管 ——
{
    const ctx = loadPlayer({ location: { host: 'mooc1-2.chaoxing.com' } });
    t('非直播回放页不接管', ctx.livePlayer.arm(), false);
    t('非直播回放页不驱动', ctx.livePlayer.drive(), false);
}
// —— 播放页：接管后按官方节奏驱动 ——
{
    const calls = { setFunction: 0, watchMoment: 0, clearInterval: 0 };
    const vid = {
        paused: false, ended: false, readyState: 4, muted: true, currentTime: 100,
        addEventListener: () => { }
    };
    const ctx = loadPlayer({
        _w: {
            setFunction: function () { calls.setFunction++; },
            handleWatchMomentJob: function () { calls.watchMoment++; },
            myVid: vid,
            setT: 12345
        },
        _d: { getElementById: () => null },
        clearInterval: function () { calls.clearInterval++; }
    });
    t('播放页能接管', ctx.livePlayer.arm(), true);
    t('接管后清掉了官方定时器', calls.clearInterval > 0, true);
    // —— v1.12.3：接管会把官方那个 setFunction 换成「只加计数、不发请求」的替身 ——
    //    官方原函数（里面发 /saveTimePc）**不再被调用** → 全局只有学习页那条脚本心跳流。
    //    ⚠️ 更正：v1.12.1 的断言是「调用了官方心跳函数 == 1」，那是旧行为。
    t('官方心跳请求已被抑制', ctx.livePlayer._beatSuppressed, true);
    t('官方原函数被留了底（解除接管时要还原，不能把用户页面改坏）',
        typeof ctx.livePlayer._origSetFunction, 'function');
    // 第一次 drive：距上次 > 900ms → 应该驱动
    ctx.livePlayer._lastDrive = 0;
    const d1 = ctx.livePlayer.drive();
    t('在播时驱动一次', d1, true);
    t('官方计分请求没发出（官方原函数一次都没被调）', calls.setFunction, 0);
    t('官方 watchTime 计数照旧推进', ctx._w.watchTime, 1);
    t('调用了官方断点续看打点', calls.watchMoment, 1);
    // 立刻再驱动一次：不足 900ms → 不驱动
    const d2 = ctx.livePlayer.drive();
    t('不到 1 秒不重复驱动', d2, false);
    t('watchTime 计数也没再涨', ctx._w.watchTime, 1);
    // 视频暂停 → 不驱动
    vid.paused = true;
    ctx.livePlayer._lastDrive = 0;
    const d3 = ctx.livePlayer.drive();
    t('暂停时不再驱动', d3, false);
    t('暂停时官方计数也没推进', ctx._w.watchTime, 1);
    // 恢复播放 → 重新驱动
    vid.paused = false;
    ctx.livePlayer._lastDrive = 0;
    t('恢复播放后重新驱动', ctx.livePlayer.drive(), true);
    t('恢复后官方计数继续推进', ctx._w.watchTime, 2);
}
// —— 开关关闭 → 不接管 ——
{
    const ctx = loadPlayer({
        liveAssist: { enabled: () => false, log: () => { }, start: () => true, probe: () => '' },
        _w: { setFunction: () => { }, myVid: { paused: false, ended: false, readyState: 4, addEventListener: () => { } } },
        _d: { getElementById: () => null }
    });
    t('开关关闭时不接管', ctx.livePlayer.arm(), false);
}
// —— 探针里带上了接管状态 ——
{
    const ctx = loadPlayer({});
    const out = ctx.liveAssist.probe();
    t('探针输出含直播接管状态', out.includes('直播接管='), true);
    t('探针保留了原有内容', out.includes('基础探针'), true);
}

// =============================================================================
section('6) v1.12.0 的两个 bug 已修');
{
    const iOn = src.indexOf('var on = [];');
    // 用最后一次出现：补丁的说明注释里也写了同一段字面量（那是解释，不是代码）
    const iPush = src.lastIndexOf("on.push('直播任务点')");
    t('面板状态文字里能找到「直播任务点」', iPush > 0, true);
    t('「直播任务点」在 var on = []; 之后 push（v1.12.0 的 bug 就是顺序反了）', iPush > iOn, true);
    t('开关没开时 start() 会说明原因', src.includes('直播任务点助手开关未打开'), true);
    t('说明里给出怎么开', src.includes('勾选「直播任务点助手」'), true);
}

// =============================================================================
section('7) 开关打开后不必重载整页');
t('有 remember（记住本页的直播任务）', src.includes('liveAssist.remember = function'), true);
t('有 retry（重新接管）', src.includes('liveAssist.retry = function'), true);
t('面板保存开关后会调用 retry', src.includes('liveAssist.retry(); } catch (e0b)'), true);
t('点「开始/继续」会调用 retry', src.includes('liveAssist.retry(); } catch (e9)'), true);
t('状态行有「直播接管」', src.includes("s.push('直播接管='"), true);

// =============================================================================
section('8) 日志文案带合法标签（12 个标签集不变）');
const TAGS = ['视频', '文档', '测验', '答题', '题库', 'AI', '阅读', '托管', '翻章', '运行', '设置', '系统'];
{
    const specMod = sliceModule(
        '//==================== v1.11.2 日志规范开始 ====================',
        '//==================== v1.11.2 日志规范结束 ===================='
    );
    t('标签集仍正好 12 个', (specMod.match(/TAGS: \[([^\]]*)\]/) || ['', ''])[1].split(',').length, 12);
    t('没有新增第 13 个标签', (specMod.match(/TAGS: \[([^\]]*)\]/) || ['', ''])[1].split(',').length === 13, false);
}
{
    const litLogs = [];
    const re = /(?:this|self)\.log\(\s*('([^']*)')/g;
    let m;
    while ((m = re.exec(lpMod)) !== null) { litLogs.push(m[2]); }
    const untagged = litLogs.filter(s => {
        const tm = /^\[([^\]\s]{1,8})\]\s/.exec(s);
        return !(tm && TAGS.indexOf(tm[1]) >= 0);
    });
    t('接管模块的日志消息都带合法标签前缀', untagged, []);
    t('接管模块有日志消息（不是空壳）', litLogs.length > 0, true);
}

// =============================================================================
section('9) 边界声明仍然成立');
t('接管不加速（节奏固定 1 秒一拍）', lpMod.includes('this._lastDrive < 900'), true);
t('说明「不伪造时间戳」这类边界仍在 v1.12.0 模块里',
    src.includes('不伪造时间戳'), true);
t('无人值守模式 B：v1.12.2 起技术障碍已消除（脚本心跳实测会被计分），但**默认仍关闭**',
    src.includes('无人值守模式：不打开回放页'), true);
t('接管与 B 的区别有写清楚', lpMod.includes('无人值守模式 B'), true);
// —— 文档纪律：不能把「被节流」当成已证事实（AGENTS 规则 6）——
t('不把节流写成「直接原因」', lpMod.includes('直接原因'), false);
t('写明成因目前未定', lpMod.includes('成因目前未定'), true);
t('写明需要装上后实测再定论', lpMod.includes('再定论'), true);
t('两种可能都被覆盖（定时器 / 自动暂停）', lpMod.includes('后台被自动暂停'), true);

// =============================================================================
console.log('\n========================================');
console.log('结果：' + pass + ' 通过，' + fail + ' 失败');
if (fail > 0) { console.log('失败项：\n  - ' + failures.join('\n  - ')); }
console.log('========================================');
process.exit(fail > 0 ? 1 : 0);
