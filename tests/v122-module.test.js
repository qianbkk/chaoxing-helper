// =============================================================================
// tests/v122-module.test.js —— v1.12.2「按真实运行结果修接管」的结构与行为断言
//
// 背景：v1.12.1 装上后的第一次真实运行（直播任务确实被分派、后台确实打开了官方回放页）：
//       直播接管=未接管  驱动次数=0
//       video=paused=true muted=false currentTime=0 readyState=0 networkState=2
//       watchTime=0   setT=null
//
// 覆盖：
//   1) 版本号与模块标记
//   2) 接管的重试机制（不能因为「现在不是播放器页」就一次机会都没有）
//   3) 判定条件不再依赖 setFunction + 未接管要说原因
//   4) 探针能分辨页面里到底有什么（setFunction / playHandler / myVid / streamName）
//   5) 起播：静音 + play()
//   6) 模式 A 不自己发心跳（与设计相悖的老毛病）
//   7) 回放页不重复开（标签页句柄 + GM 时间窗兜底）
//   8) 措辞纪律：成因未定就别写成定论
//   9) 硬红线：不新增请求、不给「没看」的时间发上报
//  10) 日志文案带合法标签（12 个标签集不变）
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

const lpMod = sliceModule(
    '//==================== v1.12.3 直播播放页接管开始 ====================',
    '//==================== v1.12.3 直播播放页接管结束 ===================='
);
const lpCode = stripComments(lpMod);

// =============================================================================
section('1) 版本号与模块标记');
t('@version 不低于 1.13.1-AI（发版时不用再改这个断言）', cmpVersion(versionOf(src), [1, 13, 1]) >= 0, true);
t('存在 v1.12.3 接管模块起始标记', src.includes('//==================== v1.12.3 直播播放页接管开始 ===================='), true);
t('存在 v1.12.3 接管模块结束标记', src.includes('//==================== v1.12.3 直播播放页接管结束 ===================='), true);
t('v1.12.1 的接管模块已被整段替换（不再留在发布件里）',
    src.includes('//==================== v1.12.1 直播播放页接管开始 ===================='), false);
t('v1.12.2 的接管模块也已被整段替换（v1.12.3 的接管模块取代它）',
    src.includes('//==================== v1.12.2 直播播放页接管开始 ===================='), false);

// =============================================================================
section('2) 接管的重试机制');
t('init() 不再因为「现在不是播放器页」就早退',
    /init: function \(\) \{[\s\S]{0,400}?isPlayerPage\(\)\) return false/.test(lpCode), false);
t('init() 挂了 500ms 的重试循环', lpCode.includes('setTimeout(tryArm, 500)'), true);
t('重试上限约 60 秒', lpCode.includes('self._tries > 120'), true);
t('init() 一开始就挂上重试', lpCode.includes('setTimeout(tryArm, 300)'), true);

// —— 行为：非播放器页也照样挂重试（不再一次机会都没有）——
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
            enabled: () => true, log: () => { }, start: () => true, probe: () => '基础探针'
        }
    };
    Object.assign(sandbox, extra || {});
    const ctx = vm.createContext(sandbox);
    vm.runInContext(lpMod, ctx, { timeout: 5000 });
    ctx.__timers = timers;
    return ctx;
}
{
    const ctx = loadPlayer({ location: { host: 'mooc1-2.chaoxing.com' } });
    ctx.livePlayer.init();
    t('非播放器页也会挂上重试定时器', ctx.__timers.length > 0, true);
    t('非播放器页仍不接管', ctx.livePlayer.arm(), false);
}

// =============================================================================
section('3) 判定条件不再依赖 setFunction + 未接管要说原因');
t('有 hasOfficialBeat() 判断官方心跳函数是否就绪', lpCode.includes('hasOfficialBeat: function'), true);
t('旧判定（拿 setFunction 当「是不是播放器页」）已移除',
    lpCode.includes("return (typeof _w.setFunction === 'function');"), false);
t('isPlayerPage 认的是「域名 + 播放器特征」', lpCode.includes('_w.myVid || _w.streamName || _w.vdoid'), true);
t('接管不上会说明原因', lpCode.includes('_sayWait'), true);
t('原因写进日志', lpMod.includes('接管等待中'), true);
t('有「页面里还没有 <video> 元素」这条原因', lpMod.includes('页面里还没有 <video> 元素'), true);
t('有「页面里还没找到官方心跳函数 setFunction」这条原因', lpMod.includes('还没找到官方心跳函数 setFunction'), true);
t('同一个原因不会刷屏（只在第 1 次和每 20 次说一次）', lpCode.includes('this._waitTries % 20 === 0'), true);
t('探针里报出未接管原因', lpCode.includes("out.push('未接管原因='"), true);

// =============================================================================
section('4) 探针能分辨页面里到底有什么');
t('报 setFunction 在不在', lpCode.includes("'页面函数 setFunction='"), true);
t('报 playHandler 在不在', lpCode.includes("playHandler='"), true);
t('报 handleWatchMomentJob 在不在', lpCode.includes("handleWatchMomentJob='"), true);
t('报 myVid 在不在', lpCode.includes("' 页面参数 myVid='") || lpCode.includes("myVid='"), true);
t('报 streamName / vdoid', lpCode.includes("streamName='"), true);
t('报尝试接管次数', lpCode.includes("' 尝试接管='"), true);
{
    const ctx = loadPlayer({});
    const out = ctx.liveAssist.probe();
    t('探针输出含接管状态', out.includes('直播接管='), true);
    t('探针输出含页面函数探测', out.includes('setFunction='), true);
}

// =============================================================================
section('5) 起播：静音 + play()');
t('ensurePlaying 会静音', lpCode.includes('v.muted = true'), true);
t('ensurePlaying 会调 play()', lpCode.includes('v.play()'), true);
t('接管时主动把播放器叫醒', /arm: function \(\)[\s\S]*?ensurePlaying\(\)/.test(lpCode), true);
t('起播失败会把 readyState/networkState 报出来', lpMod.includes('readyState='), true);
t('日志写的是「没有在播」而不是「切后台后停播」', lpMod.includes('播放器没有在播'), true);
t('不再用「页面切到后台后播放器停播了」这句旧文案', lpMod.includes('页面切到后台后播放器停播了'), false);

// —— 行为：暂停的视频会被静音并请求播放 ——
{
    let muted = false, played = 0;
    const vid = {
        paused: true, ended: false, readyState: 0, muted: false, currentTime: 0,
        addEventListener: () => { },
        play: function () { played++; return Promise.resolve(); }
    };
    const ctx = loadPlayer({
        _w: { myVid: vid, streamName: 's', vdoid: 'v', setFunction: () => { } },
        _d: { getElementById: () => null }
    });
    ctx.livePlayer.video = function () { return vid; };
    ctx.livePlayer.ensurePlaying();
    t('暂停时把视频静音', vid.muted, true);
    t('暂停时调用了 play()', played, 1);
}

// =============================================================================
section('6) 心跳：计分源回到脚本心跳（⚠️ v1.12.3 已改这条）');
//  ⚠️ 更正（v1.12.3）：v1.12.2 断言的是「心跳前先看 GM 键 unrivalLiveBeatAt，
//     键是新的就不重复发」—— 这条做法**已被实测推翻**：
//     2026-12-04 第二场直播 72 分钟只记 61 秒，根因就是这条**静默**的压制
//     （心跳既不成功也不失败、一条日志都不打，从日志上看就是「心跳凭空消失」）。
//     v1.12.3 起：计分源回到脚本心跳；「不重复计分」改由播放页侧**结构性抑制官方计分请求**保证。
{
    const liveMod = sliceModule(
        '//==================== v1.12.3 直播任务点助手开始 ====================',
        '//==================== v1.12.3 直播任务点助手结束 ===================='
    );
    t('不再用接管键静默压制心跳（这条是第二场不计分的根因）',
        liveMod.includes('(Date.now() - _otherBeat) < 90000'), false);
    t('心跳早退用的 _otherBeat 变量已移除',
        liveMod.includes('var _otherBeat = 0;'), false);
    t('接管键仍然读，但只作诊断（探针里能看到「接管在位标记」）',
        liveMod.includes("GM_getValue('unrivalLiveBeatAt'") &&
        liveMod.includes('接管在位标记='), true);
    t('不再有「模式 A 一律不发心跳」的写法', liveMod.includes('if (this.mode() === this.MODE_PLAY) return;'), false);
    t('带「⚠️ 更正」标注', liveMod.includes('⚠️ 更正'), true);
    t('更正里写的是实测结论（脚本心跳被计分、1× 真实时间）',
        liveMod.includes('被计分') && liveMod.includes('1× 真实时间'), true);
    t('Cookie 只作为「推断」出现，不写成已证事实',
        liveMod.includes('最可能的原因') && !liveMod.includes('会带目标站点的 Cookie**'), true);
    t('心跳间隔仍是官方 30 秒', liveMod.includes('HEARTBEAT_MS: 30000'), true);
}
t('播放页接管仍会写 GM 键 unrivalLiveBeatAt（现在只作诊断标记）',
    lpMod.includes("GM_setValue('unrivalLiveBeatAt'"), true);
t('模式 B 现在可用但默认关闭（合规取舍）', src.includes('无人值守模式：不打开回放页'), true);
t('模式 B 的日志点明「服务端只认心跳，不校验视频是否真在播」', src.includes('服务端只认心跳，不校验视频是否真在播'), true);
t('面板有直播模式下拉', src.includes('id="unrivalLiveMode"'), true);
t('面板列出两个模式', src.includes('value="play"') && src.includes('value="auto"'), true);
t('面板保存直播模式', src.includes("GM_setValue('unrivalLiveMode'"), true);
t('面板回填直播模式', src.includes("getElementById('unrivalLiveMode').value = liveAssist.mode()"), true);
t('状态行有直播模式', src.includes("s.push('直播模式='"), true);

// =============================================================================
section('7) 回放页不重复开');
// 注意：这段代码在 v1.12.0 的直播助手模块里（打开回放页那处），不在接管模块里
t('记住标签页句柄', src.includes('this._tab'), true);
t('句柄活着就复用', src.includes('if (this._tab && !this._tab.closed)'), true);
t('句柄不可用时用 GM 存储的时间窗兜底', src.includes("GM_getValue('unrivalLiveTabAt'"), true);
t('时间窗写回 GM 存储', src.includes("GM_setValue('unrivalLiveTabAt'"), true);
t('时间窗是 10 分钟', src.includes('> 600000'), true);

// =============================================================================
section('8) 措辞纪律：成因未定就别写成定论');
t('不出现「判定会扑空」这类定论措辞', lpMod.includes('判定会扑空'), false);
t('写明扑空原因还没定', lpMod.includes('扑空的**原因还没定**'), true);
t('写明更可能是 setFunction 不是可达全局（仍标注未定）', lpMod.includes('并不是可达的全局'), true);
t('明确说本版不下结论', lpMod.includes('本版**不下结论**'), true);
t('仍需实测确认最小化时账本涨不涨', lpMod.includes('仍然未验证') || lpMod.includes('仍需实测确认'), true);

// =============================================================================
section('9) 硬红线');
t('接管模块的代码里没有 GM_xmlhttpRequest', lpCode.includes('GM_xmlhttpRequest'), false);
t('接管模块的代码里没有新增 fetch/XHR', /new XMLHttpRequest|\bfetch\s*\(/.test(lpCode), false);
t('仍然只在视频真的在播时驱动', lpCode.includes('if (!this.playing())'), true);
t('仍然明说「不给没看的时间发上报」', lpMod.includes('不给「没看」的时间发上报'), true);

// =============================================================================
section('10) 日志文案带合法标签（12 个标签集不变）');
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
console.log('\n========================================');
console.log('结果：' + pass + ' 通过，' + fail + ' 失败');
if (fail > 0) { console.log('失败项：\n  - ' + failures.join('\n  - ')); }
console.log('========================================');
process.exit(fail > 0 ? 1 : 0);
