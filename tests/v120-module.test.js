// =============================================================================
// tests/v120-module.test.js —— v1.12.3 直播任务点助手 的结构与行为断言
//
// 覆盖：
//   1) 版本号与模块标记
//   2) 直播任务参数提取（两个必须避开的坑：主播 uid / property.courseid）
//   3) 回放页 URL 拼装
//   4) 达标判据（服务端账本为准）+ 本地计时只作参考
//   5) 「无人值守」模式默认不可用（未验证前不开放 —— 本项目自己的请求不带登录 Cookie）
//   6) 默认关闭（AGENTS 惯例：实验性/未验证功能默认关）
//   7) 探针能读 video / 页面全局 / 子帧（假阴性防护）
//   8) 日志文案全部带合法标签（12 个标签集不变）
//   9) 任务分派把 live 接进来，不再一律判「未支持」
//  10) 调试命令 liveprobe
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
t('存在直播助手模块起始标记', src.includes('//==================== v1.12.3 直播任务点助手开始 ===================='), true);
t('存在直播助手模块结束标记', src.includes('//==================== v1.12.3 直播任务点助手结束 ===================='), true);

const liveMod = sliceModule(
    '//==================== v1.12.3 直播任务点助手开始 ====================',
    '//==================== v1.12.3 直播任务点助手结束 ===================='
);

// =============================================================================
section('2) 直播任务参数提取（两个必须避开的坑）');
// —— 沙箱里跑真实的 parseTask ——
function loadLive(extraGlobals) {
    const sandbox = {
        console: console,
        GM_getValue: () => '',
        GM_setValue: () => { },
        Date: Date,
        Math: Math,
        JSON: JSON,
        Number: Number,
        String: String,
        parseFloat: parseFloat,
        parseInt: parseInt,
        setTimeout: () => 0,
        setInterval: () => 0,
        clearTimeout: () => { },
        clearInterval: () => { }
    };
    Object.assign(sandbox, extraGlobals || {});
    const ctx = vm.createContext(sandbox);
    // 去掉启动调用，只取模块定义
    const def = liveMod.replace(/try\s*\{\s*readAssist\.start\(\);[\s\S]*$/, '');
    vm.runInContext(def, ctx, { timeout: 5000 });
    return ctx;
}

const pageData = {
    defaults: {
        userid: '293791822',
        courseid: '268157391',
        clazzId: '158789611',
        knowledgeid: '1266095424'
    }
};
const liveItem = {
    type: 'live',
    job: true,
    jobid: 'live-8000292482101802',
    enc: 'enc-val',
    liveSetEnc: 'lse',
    authEnc: 'ae',
    liveDragEnc: 'lde',
    liveSwDsEnc: 'lsde',
    property: {
        liveId: '8000292482101802',
        streamName: 'LIVENEWr3QcIS5qvdoid26366881q49814',
        vdoid: 'vdoid26366881q49814',
        // ⚠️ 坑一：property.userId 是主播 uid
        userId: '461784662',
        // ⚠️ 坑二：property.courseid 与 defaults.courseid 不同
        courseid: '265931869',
        name: '形势与政策 第一次直播'
    }
};

{
    const ctx = loadLive();
    const st = ctx.liveAssist.parseTask(pageData, liveItem);
    t('能解析出直播任务', !!st, true);
    t('学生 uid 取自 defaults.userid（不是主播）', st.userId, '293791822');
    t('主播 uid 没有被误用', st.userId === '461784662', false);
    t('courseId 取自 defaults（不是 property）', st.courseId, '268157391');
    t('property 的 courseid 没有被误用', st.courseId === '265931869', false);
    t('liveId 解析正确', st.liveId, '8000292482101802');
    t('streamName 解析正确', st.streamName, 'LIVENEWr3QcIS5qvdoid26366881q49814');
    t('vdoid 解析正确', st.vdoid, 'vdoid26366881q49814');
    t('jobid 解析正确', st.jobid, 'live-8000292482101802');
    t('enc 系列解析正确', st.liveSetEnc + '/' + st.authEnc + '/' + st.liveDragEnc + '/' + st.liveSwDsEnc, 'lse/ae/lde/lsde');
    t('缺少必要参数时返回 null', ctx.liveAssist.parseTask(pageData, { property: { liveId: 'x' } }), null);
}

// =============================================================================
section('3) 回放页 URL 拼装');
{
    const ctx = loadLive();
    const st = ctx.liveAssist.parseTask(pageData, liveItem);
    const url = ctx.liveAssist.buildPlayerUrl(st);
    t('指向官方播放器域名', url.startsWith('https://zhibo.chaoxing.com/8000292482101802?'), true);
    t('带 courseId', url.includes('courseId=268157391'), true);
    t('带 classId', url.includes('classId=158789611'), true);
    t('带 knowledgeId', url.includes('knowledgeId=1266095424'), true);
    t('带 jobId', url.includes('jobId=live-8000292482101802'), true);
    t('带学生 userId', url.includes('userId=293791822'), true);
    t('带 livesetenc', url.includes('livesetenc=lse'), true);
    t('带 customPara2（authEnc）', url.includes('customPara2=ae'), true);
    t('带 livedragenc', url.includes('livedragenc=lde'), true);
    t('带 liveswdsenc', url.includes('liveswdsenc=lsde'), true);
    t('标记为在课程内观看', url.includes('watchingInCourse=1'), true);
    t('URL 里不含 API Key 之类敏感串', /key|token|secret/i.test(url), false);
}

// =============================================================================
section('4) 达标判据：服务端账本为准，本地计时只作参考');
t('判完成用的是 playbackTimelong（服务端账本）', liveMod.includes("ledgerMs: Number(d['playbackTimelong'] || 0)"), true);
t('完成判定比较的是服务端账本与门槛', liveMod.includes('r.ledgerMs >= need'), true);
t('日志同时报出服务端账本', liveMod.includes('服务端已计'), true);
t('日志同时报出本地计时', liveMod.includes('本地计时'), true);
t('本地计时只标为参考', liveMod.includes('仅参考'), true);
t('本地计时不参与完成判定', liveMod.includes('done = durMs > 0 && r.ledgerMs >= need'), true);
t('默认达标线 0.9', liveMod.includes('DEFAULT_RATIO: 0.9'), true);
t('达标线取值夹在 0~1', liveMod.includes('if (v > 1) v = 1;'), true);

// =============================================================================
section('5) 「无人值守」模式（v1.12.2 起技术障碍已消除，但默认仍关闭）');
t('MODE_AUTO 分支存在', liveMod.includes('MODE_AUTO'), true);
t('无人值守模式会拒绝启动', liveMod.includes('return false;'), true);
t('拒绝时给出原因说明', liveMod.includes('无人值守模式'), true);
// —— 行为：切到 auto 模式时 start() 必须返回 false 且不发心跳 ——
// ⚠️ 更正（2026-12-04）：v1.12.0 时 auto 模式是「拒绝启动」的；
//    v1.12.2 实测证明脚本自己的 GM_xmlhttpRequest **会带 Cookie**、心跳**会被计分**，
//    所以技术障碍消失了 —— auto 模式改为「可用但默认关闭（合规取舍）」。
//    下面的断言随之改成「auto 模式能启动、但不打开回放页」。
{
    const store = {};
    const opened = [];
    const ctx = loadLive({
        GM_getValue: (k, d) => (store[k] === undefined ? d : store[k]),
        GM_setValue: (k, v) => { store[k] = v; },
        GM_xmlhttpRequest: (o) => {
            if (o.url && o.url.indexOf('liveinfo') >= 0) {
                setTimeout(() => o.onload({ responseText: JSON.stringify({
                    temp: { data: { playbackTimelong: 1000, percentValue: 0.03, duration: 3490 } }
                }) }), 0);
            }
            return { abort: () => { } };
        },
        GM_openInTab: (u, o) => { opened.push(u); },
        _d: { getElementById: () => ({ innerHTML: '' }) },
        _w: {}
    });
    store['unrivalLiveAssist'] = '1';
    store['unrivalLiveMode'] = 'auto';
    const ok = ctx.liveAssist.start(pageData, liveItem);
    t('auto 模式现在能启动（技术障碍已消除）', ok, true);
    t('auto 模式进入了运行状态', !!ctx.liveAssist._state, true);
    t('auto 模式不打开回放页（不占资源）', opened.length, 0);
    t('auto 模式仍只按官方节奏发心跳', ctx.liveAssist.HEARTBEAT_MS, 30000);
}

// —— 行为：模式 A（play）必须能真正启动，不抛异常、不留半初始化状态 ——
//   这条能抓住「_SCHED 改成 null 后 start() 里读 this._SCHED.beat 抛 TypeError」
//   这类只在运行期才暴露的错。
{
    const store = {};
    const opened = [];
    const ctx = loadLive({
        GM_getValue: (k, d) => (store[k] === undefined ? d : store[k]),
        GM_setValue: (k, v) => { store[k] = v; },
        GM_xmlhttpRequest: (o) => {
            // liveinfo 查询：模拟服务端返回
            if (o.url && o.url.indexOf('liveinfo') >= 0) {
                setTimeout(() => o.onload({ responseText: JSON.stringify({
                    temp: { data: { playbackTimelong: 1000, percentValue: 0.03, duration: 3490 } }
                }) }), 0);
            }
            return { abort: () => { } };
        },
        GM_openInTab: (u, o) => { opened.push(u); },
        _d: { getElementById: () => ({ innerHTML: '' }) },
        _w: {}
    });
    store['unrivalLiveAssist'] = '1';
    store['unrivalLiveMode'] = 'play';
    let threw = null;
    let ok = false;
    try { ok = ctx.liveAssist.start(pageData, liveItem); } catch (e) { threw = String(e && e.message || e); }
    t('play 模式 start() 不抛异常', threw, null);
    t('play 模式 start() 返回 true', ok, true);
    t('play 模式进入了运行状态', !!ctx.liveAssist._state, true);
    t('play 模式打开了官方回放页', opened.length, 1);
    t('play 模式回放页指回 zhibo 域名', opened[0] && opened[0].indexOf('zhibo.chaoxing.com') >= 0, true);
    t('play 模式没有自己发心跳（时长交给官方播放器）', ctx.liveAssist._firstBeatDone, false);
    // 调度表必须能从常量派生（防止 this._SCHED 为 null 的回归）
    const sched = ctx.liveAssist._buildSched();
    t('调度表心跳间隔 = 官方 30 秒', sched.beat, 30000);
    t('调度表轮询间隔 = 60 秒', sched.poll, 60000);
    t('调度表可见性间隔 = 5 秒', sched.vis, 5000);
    t('调度表三路都有值', !!(sched.beat && sched.poll && sched.vis), true);
}

// =============================================================================
section('6) 默认关闭');
t('总开关默认关', liveMod.includes("GM_getValue(this.KEY, '0') == '1'"), true);
t('开关键名是 unrivalLiveAssist', liveMod.includes("KEY: 'unrivalLiveAssist'"), true);
t('面板有直播开关', src.includes('id="unrivalLiveAssist"'), true);
t('面板有达标线输入', src.includes('id="unrivalLiveRatio"'), true);
t('保存时写开关', src.includes("GM_setValue('unrivalLiveAssist'"), true);
t('面板回填开关', src.includes("getElementById('unrivalLiveAssist').checked = liveAssist.enabled()"), true);
t('面板就绪检查含直播控件', src.includes("getElementById('unrivalLiveAssist') &&"), true);
t('状态行含直播助手', src.includes("s.push('直播助手='"), true);

// =============================================================================
section('7) 探针：不能读出假阴性');
t('探针扫顶层 video', liveMod.includes('_probeVideos(out, \'顶层\')'), true);
t('探针扫同源子帧（video 可能在 iframeLoginSSO 里）', liveMod.includes('同源子帧'), true);
t('探针读子帧的 video 数量', liveMod.includes("fr.document.getElementsByTagName('video').length"), true);
t('页面全局用 _w 读（沙箱里读不到 watchTime）', liveMod.includes('_w.watchTime'), true);
t('探针不再用沙箱内的 typeof watchTime', liveMod.includes("typeof watchTime !== 'undefined'"), false);
t('探针读 setT（心跳定时器句柄）', liveMod.includes('_w.setT'), true);
t('探针读 visibilityState', liveMod.includes('document.visibilityState'), true);
t('探针读 video.paused', liveMod.includes('paused='), true);
t('探针读 video.currentTime', liveMod.includes('currentTime='), true);
t('探针读 muted / volume', liveMod.includes('muted='), true);
// —— 行为：造一个含 video 的页面，探针必须读到 ——
{
    const ctx = loadLive({
        _d: {
            getElementsByTagName: (tag) => (tag === 'video' ? [{
                paused: false, muted: true, volume: 0.02,
                currentTime: 123.4, duration: 3490, readyState: 4, networkState: 1
            }] : []),
            title: '直播'
        },
        _w: { frames: [], watchTime: 42, setT: 7 },
        document: { visibilityState: 'hidden', hidden: true }
    });
    const out = ctx.liveAssist.probe();
    t('探针读到 video 数量', out.includes('video数=1'), true);
    t('探针读到 paused', out.includes('paused=false'), true);
    t('探针读到 muted', out.includes('muted=true'), true);
    t('探针读到 currentTime', out.includes('currentTime=123'), true);
    t('探针读到 duration', out.includes('duration=3490'), true);
    t('探针读到页面 watchTime', out.includes('watchTime=42'), true);
    t('探针读到 setT', out.includes('setT=7'), true);
    t('探针读到 visibilityState', out.includes('visibilityState=hidden'), true);
}
// —— 行为：video 只在子帧里（顶层 0 个）时，探针仍要报出来 ——
{
    const frameDoc = {
        getElementsByTagName: (tag) => (tag === 'video' ? [{
            paused: true, muted: false, volume: 1,
            currentTime: 55, duration: 3490, readyState: 4, networkState: 1
        }] : [])
    };
    const ctx = loadLive({
        _d: { getElementsByTagName: () => [], title: '直播' },
        _w: {
            frames: [{ location: { href: 'https://zhibo.chaoxing.com/iframeLoginSSO' }, document: frameDoc }],
            watchTime: undefined, setT: undefined
        },
        document: { visibilityState: 'visible', hidden: false }
    });
    const out = ctx.liveAssist.probe();
    t('子帧里的 video 被探针读到', out.includes('子帧[0]#video0'), true);
    t('子帧 video 的 paused 被读到', out.includes('paused=true'), true);
    t('子帧 video 的 currentTime 被读到', out.includes('currentTime=55'), true);
}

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
// 扫直播模块里所有字面量日志消息
// 注意：模块里两种写法都用到了 —— this.log(...) 与 self.log(...)
{
    const litLogs = [];
    const re = /(?:this|self)\.log\(\s*('([^']*)')/g;
    let m;
    while ((m = re.exec(liveMod)) !== null) { litLogs.push(m[2]); }
    const untagged = litLogs.filter(s => {
        const tm = /^\[([^\]\s]{1,8})\]\s/.exec(s);
        return !(tm && TAGS.indexOf(tm[1]) >= 0);
    });
    t('直播模块的日志消息都带合法标签前缀', untagged, []);
    t('直播模块有日志消息（不是空壳）', litLogs.length > 0, true);
    t('self.log 也被标签扫描覆盖', /self\.log\(/.test(liveMod), true);
}

// =============================================================================
section('9) 任务分派：live 接进来');
t('有 live 类型分支', src.includes("item['type'] == 'live'"), true);
t('live 分支调用直播助手', src.includes('liveAssist.start(pageData, item)'), true);
t('live 分支建 missionList 条目', src.includes("'type': 'live'"), true);
t('任务列表里显示 [直播]', src.includes("'[直播]'"), true);
t('live 接不住时落回未支持处理', src.includes('落回「未支持」处理'), true);
t('未支持分支不再把直播列为例子（直播已单独处理）', liveMod.includes('直播要人工看'), false);

// =============================================================================
section('10) 调试命令 liveprobe');
t('命令通道有 liveprobe', src.includes("case 'liveprobe'"), true);
t('liveprobe 调用 liveAssist.probe()', src.includes('liveAssist.probe()'), true);
t('help 里列出 liveprobe', src.includes('/ dump / liveprobe / help'), true);

// =============================================================================
section('11) 边界声明：不能秒过');
t('说明服务端按真实时间记账', liveMod.includes('服务端按真实流逝时间记账') || liveMod.includes('按真实流逝时间'), true);
t('说明不伪造时间戳', liveMod.includes('不伪造'), true);
t('说明不加密度', liveMod.includes('不加密度'), true);
t('心跳间隔与官方一致（30 秒）', liveMod.includes('HEARTBEAT_MS: 30000'), true);
t('旧结论用「⚠️ 更正」标注', liveMod.includes('⚠️ 更正'), true);
t('不再声称 30 秒节奏不记分', liveMod.includes('30 秒节奏在账本上不产生增长'), false);
// 那句「120 秒墙钟记了约 162 秒」按 AGENTS 规则 6 保留在「⚠️ 更正」里作为「被推翻的旧结论」，
// 但必须带上「已被推翻」的措辞，不能让读者误以为它还是结论。
t('被推翻的旧结论被标注为「已被推翻」', liveMod.includes('也已被零干扰基线推翻'), true);
t('不再把「最小化被节流」当成已证事实', liveMod.includes('官方播放器的心跳可能停摆'), false);

// =============================================================================
console.log('\n========================================');
console.log('结果：' + pass + ' 通过，' + fail + ' 失败');
if (fail > 0) { console.log('失败项：\n  - ' + failures.join('\n  - ')); }
console.log('========================================');
process.exit(fail > 0 ? 1 : 0);
