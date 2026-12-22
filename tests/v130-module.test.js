// =============================================================================
// v130-module.test.js —— v1.13.0「设置中心 + 运行面板瘦身」断言
//   ① 统一配置存储：schema 的 GM 键与改动前**逐字一致**（一个键都不许新增/改名）
//   ② 设置页结构：8 个分组、每一项都有行、控件 id 全部沿用旧的
//   ③ 设置中心行为（沙箱 + 假 DOM 真跑一遍）：
//      填当前值 → 绑即时保存 → 触发旧保存处理器 → 写盘 → 摘要刷新
//   ④ 导出 / 导入 / 恢复默认
//   ⑤ 不变量：运行面板只剩运行控制 + 摘要 + 日志 + 任务列表
// 运行：node tests/v130-module.test.js
// =============================================================================
const fs = require('fs');
const path = require('path');
const { versionOf, cmpVersion, panelHtmlOf, blockIndex, blockCount, blockHtml, hasId } = require('./helpers/panel');

const root = path.join(__dirname, '..');
const file = path.join(root, 'dist', 'chaoxing-helper.user.js');

let pass = 0, fail = 0;
function t(name, actual, expect) {
    const a = JSON.stringify(actual), b = JSON.stringify(expect);
    if (a === b) { pass++; console.log('  [PASS] ' + name); }
    else { fail++; console.log('  [FAIL] ' + name + '\n         期望 ' + b + '\n         实际 ' + a); }
}
function section(title) { console.log('\n=== ' + title + ' ==='); }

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

// v1.13.1 起：模块换成了 v1.13.1 的版本（v1.13.0 的模块文件在仓库里保留作审计痕迹），
// 这里按「当前版本」取，免得每发一版都要改一遍标记。
function sliceModuleVer(prefix) {
    const s = new RegExp('/\\/=+ v1\\.\\d+\\.\\d+ ' + prefix + ' ?开始 =+').exec(src);
    const e = new RegExp('/\\/=+ v1\\.\\d+\\.\\d+ ' + prefix + ' ?结束 =+').exec(src);
    if (!s || !e) { console.error('未找到模块标记: ' + prefix); process.exit(1); }
    return src.slice(s.index, e.index + e[0].length);
}
const cfgCode = sliceModuleVer('统一配置存储');
const setCode = sliceModuleVer('设置中心');

const pmVar = src.match(/var UNRIVAL_PANEL_HTML = `([\s\S]*?)`;/);
const pmOld = src.match(/_d\.getElementsByTagName\("html"\)\[0\]\.innerHTML = `([\s\S]*?)`;/);
const pm = pmVar || pmOld;
t('能定位到面板 HTML', !!pm, true);
const panelHtml = pm ? pm[1] : '';

// =============================================================================
section('1) 版本与构建输入');
t('@version 不低于 1.13.1-AI（发版时不用再改这个断言）', cmpVersion(versionOf(src), [1, 13, 1]) >= 0, true);
t('旧的 1.12.9-AI 已不存在', src.includes('// @version      1.12.9-AI'), false);
t('统一配置存储模块存在', cfgCode.length > 1000, true);
t('设置中心模块存在', setCode.length > 1000, true);
['cfg.v1.13.0.js', 'settings.v1.13.0.js', 'panel.v1.13.0.html'].forEach(f =>
    t('构建输入存在：src/modules/' + f, fs.existsSync(path.join(root, 'src', 'modules', f)), true));
t('补丁脚本存在', fs.existsSync(path.join(root, 'src', 'patches', 'patch-v1.13.0.ps1')), true);

// =============================================================================
section('2) schema：一个 GM 键都不许改');
// 改动前那批用户设置键（v1.12.9 面板上能配的那些）—— 逐字列出来，
// 少一个说明有设置丢了，多一个说明有人偷偷加了新键。
const LEGACY_KEYS = [
    'unrivalrate', 'unrivalreview', 'unrivalAutoRun',
    'unrivaldowork', 'unrivalautosubmit', 'unrivalautosave',
    'unrivalWorkAuto', 'unrivalWorkSubmit',
    'tikutoken', 'unrivalaccuracy', 'unrivalJumpTypeReal',
    'unrivalAiBaseUrl', 'unrivalAiModel', 'unrivalAiKey',
    'unrivalAiFallback',
    'unrivalLiveAssist', 'unrivalLiveRatio', 'unrivalLiveMode',
    'unrivalReadAssist', 'unrivalReadSpeed',
    'unrivalExPaste', 'unrivalExExam', 'unrivalExExamProbe', 'unrivalExExamForce',
    'unrivalDbgEnabled', 'unrivalDbgSink'
];
const schemaGm = [];
const gmRe = /key:\s*'([^']+)',\s*gm:\s*(?:'([^']*)'|null)/g;
let m;
while ((m = gmRe.exec(cfgCode)) !== null) {
    if (m[2]) schemaGm.push(m[2]);
}
// v1.13.4 起：schema **有意**新增了 5 个风控键（默认全关）。
//   v1.14.1 起：又新增 4 个（1 个超时 + 3 个考试来源/熔断的全局项）。
//   断言的保护意图不变：① 改动前那 27 个键**一个不少**；
//   ② 新增的键**恰好**是那 9 个（以后再加项会被这条抓住）。
t('schema 覆盖了改动前的全部设置键（旧键一个不少）',
    LEGACY_KEYS.every(k => schemaGm.includes(k)), true);
t('schema 新增的键 = v1.13.4 的 5 个风控键 + v1.14.1 的 4 个新项',
    schemaGm.filter(k => LEGACY_KEYS.indexOf(k) < 0).sort(),
    ['unrivalAiTimeout',
        'unrivalExExamSource', 'unrivalExExamSourceBreak', 'unrivalExExamSourceFail',
        'unrivalGuardDailyLimit', 'unrivalGuardPerQDelay', 'unrivalGuardRandomDelay',
        'unrivalGuardRealTime', 'unrivalGuardWrongRate']);
t('schema 没把运行时状态/缓存键收进来', schemaGm.some(k => /unrivalCt(Cache|BankFail|BankOffUntil)|unrivalLiveTabAt|unrivalLiveBeatAt|unrivalDbgCmdSeq|unrivalPaused|unrivaltimelong|unrivalExKeepSec/.test(k)), false);
t('快照键单独一个，不与运行时键混用', cfgCode.includes("'unrivalCfg.v2'"), true);
t('schema 里有分组定义（8 组）', (cfgCode.match(/\{ id: '(play|bank|ai|quiz|live|read|exam|dev)', title:/g) || []).length, 8);

// =============================================================================
section('3) 设置页结构：每一项都有行、控件 id 沿用旧的');
const dataKeyRe = /data-cfg-key="([^"]+)"/g;
const rowKeys = [];
while ((m = dataKeyRe.exec(panelHtml)) !== null) rowKeys.push(m[1]);
// 旧 27 行的 data-cfg-key（v1.13.4 之前的全部设置项；新增 5 行不许动这 27 个）
const LEGACY_ROW_KEYS = [
    'rate', 'review', 'autoRun', 'doWork', 'autoSubmit', 'autoSave', 'workAuto', 'workSubmit',
    'ctToken', 'accuracy', 'jumpType', 'aiProviderName', 'aiBaseUrl', 'aiModel', 'aiKey', 'aiFallback',
    'liveAssist', 'liveRatio', 'liveMode', 'readAssist', 'readSpeed', 'exExam', 'exExamProbe',
    'exExamForce', 'exPaste', 'dbgEnabled', 'dbgSink'
];
// v1.13.4：27 → 32 行（新增 5 个风控开关，默认全关）；
//   断言的保护意图：旧 27 行的 key 逐字仍在，且新行都是那 5 个。
t('设置页里有 36 行设置项（v1.14.1：+aiTimeout +examSource +examSourceFail +examSourceBreak）', rowKeys.length, 36);
t('旧 27 行的 key 逐字仍在',
    LEGACY_ROW_KEYS.every(k => rowKeys.indexOf(k) >= 0), true);
t('每一项都唯一', rowKeys.length, new Set(rowKeys).size);
const KEY_RE = /key:\s*'([^']+)',\s*gm:/g;
const schemaKeys = [];
while ((m = KEY_RE.exec(cfgCode)) !== null) schemaKeys.push(m[1]);
t('schema 的每一项在面板里都有对应行', schemaKeys.filter(k => !rowKeys.includes(k)), []);
t('面板里的每一行在 schema 里都有定义', rowKeys.filter(k => !schemaKeys.includes(k)), []);
// 控件 id 全部沿用旧的（htmlHook 的「面板已就绪」闸门靠它们定位）
const CTRL_IDS = ['unrivalRate', 'reviewModeButton', 'unrivalAutoRun',
    'autoDoWorkButton', 'autoSubmitButton', 'autoSaveButton',
    'unrivalWorkAuto', 'unrivalWorkSubmit',
    'unrivalCtToken', 'unrivalAccuracy', 'unrivalJumpType',
    'unrivalAiProviderName', 'unrivalAiBaseUrl', 'unrivalAiModel', 'unrivalAiKey', 'unrivalAiFallback',
    'unrivalLiveAssist', 'unrivalLiveRatio', 'unrivalLiveMode',
    'unrivalReadAssist', 'unrivalReadSpeed',
    'unrivalExPaste', 'unrivalExExam', 'unrivalExExamProbe', 'unrivalExExamForce',
    'unrivalDbgEnabled', 'unrivalDbgSink'];
CTRL_IDS.forEach(id => t('控件 id 沿用旧的：' + id, panelHtml.includes('id="' + id + '"') || panelHtml.includes("id='" + id + "'"), true));
t('设置页是独立的一屏（有自己的容器与返回按钮）',
    panelHtml.includes('id="unrivalSettingsView"') && panelHtml.includes('id="unrivalCloseSettings"'), true);
t('运行面板有进入设置中心的入口', panelHtml.includes('id="unrivalOpenSettings"'), true);
t('运行面板有当前配置摘要', panelHtml.includes('id="unrivalCfgSummary"'), true);
t('旧保存处理器仍在 DOM 里（兼容层）', ['updateRateButton', 'saveCtButton', 'saveAiButton', 'saveWorkAutoButton', 'saveExButton', 'saveDbgButton']
    .every(id => panelHtml.includes("id='" + id + "'") || panelHtml.includes('id="' + id + '"')), true);

// =============================================================================
// 假 DOM：够设置中心跑起来就行
// =============================================================================
function El(tag, attrs) {
    this.tagName = (tag || 'div').toUpperCase();
    this.className = (attrs && attrs['class']) || '';
    this.id = (attrs && attrs.id) || '';
    this.attrs = {};
    this.parts = {};
    this.children = [];
    this.parentNode = null;
    this._html = '';
    this.value = (attrs && attrs.value !== undefined) ? attrs.value : '';
    this.checked = !!(attrs && attrs.checked);
    this.type = (attrs && attrs.type) || '';
    this.style = {};
    this.listeners = {};
    if (attrs) for (const k in attrs) if (k !== 'class') this.attrs[k] = attrs[k];
}
El.prototype.getAttribute = function (k) { return this.attrs[k] !== undefined ? this.attrs[k] : null; };
El.prototype.setAttribute = function (k, v) { this.attrs[k] = v; };
El.prototype.appendChild = function (c) { c.parentNode = this; this.children.push(c); return c; };
El.prototype.addEventListener = function (ty, fn) { (this.listeners[ty] = this.listeners[ty] || []).push(fn); };
El.prototype.dispatch = function (ty) {
    (this.listeners[ty] || []).forEach(fn => fn({ preventDefault: function () { }, target: this }));
};
El.prototype.focus = function () { };
El.prototype.select = function () { };
El.prototype.querySelector = function (sel) { return this.parts[sel] || null; };
El.prototype.querySelectorAll = function (sel) {
    if (sel === '[data-cfg-key]') return this.__rows || [];
    if (sel === '#unrivalSettingsNav a') return this.__navLinks || [];
    return [];
};
Object.defineProperty(El.prototype, 'innerHTML', {
    get: function () { return this._html; },
    set: function (v) { this._html = v; }
});

// =============================================================================
section('4) 沙箱：设置中心真跑一遍（填值 → 即时保存 → 写盘 → 摘要刷新）');
function buildSandbox(store) {
    const els = {};
    const saverCalls = [];
    const doc = {
        getElementById: (id) => (id in els ? els[id] : null),
        querySelectorAll: (sel) => (sel === '[data-cfg-key]' ? rows : []),
        querySelector: (sel) => (sel === '[data-cfg-group="play"]' ? groupBox : null),
        createElement: (tag) => new El(tag)
    };
    const rows = [];
    const groupBox = new El('div');
    const nav = new El('nav'); nav.id = 'unrivalSettingsNav';
    const view = new El('div'); view.id = 'unrivalSettingsView';
    const saved = new El('span'); saved.id = 'unrivalCfgSavedAt';
    const summary = new El('div'); summary.id = 'unrivalCfgSummary';
    const openBtn = new El('a'); openBtn.id = 'unrivalOpenSettings';
    const closeBtn = new El('a'); closeBtn.id = 'unrivalCloseSettings';
    const io = new El('div'); io.id = 'unrivalCfgIo';
    const ta = new El('textarea'); ta.id = 'unrivalCfgText';
    els.unrivalSettingsView = view; els.unrivalSettingsNav = nav;
    els.unrivalCfgSavedAt = saved; els.unrivalCfgSummary = summary;
    els.unrivalOpenSettings = openBtn; els.unrivalCloseSettings = closeBtn;
    els.unrivalCfgIo = io; els.unrivalCfgText = ta;
    // v1.13.8：显式保存模型 —— 顶栏那个「保存设置」按钮
    const saveBtn = new El('a'); saveBtn.id = 'unrivalCfgSave';
    els.unrivalCfgSave = saveBtn;
    ['unrivalCfgExport', 'unrivalCfgImport', 'unrivalCfgDoImport', 'unrivalCfgCopy', 'unrivalCfgIoClose', 'unrivalCfgReset']
        .forEach(id => { const e = new El('a'); e.id = id; els[id] = e; });

    // 旧面板的保存处理器：设置中心就是触发它们。
    // 这里按**旧处理器的真实行为**实现（读 DOM → 写对应的那批 GM 键），
    // 这样测的就是「设置中心 → 旧处理器 → 落盘」整条链，而不只是「有没有被调用」。
    const st = Object.assign({}, store);
    const GM_getValue = (k, d) => (k in st ? st[k] : d);
    const GM_setValue = (k, v) => { st[k] = v; };
    const S = (id) => (els[id] ? els[id].checked : false);
    const V = (id) => (els[id] ? els[id].value : '');
    const savers = {
        updateRateButton: () => { GM_setValue('unrivalrate', parseFloat(V('unrivalRate')) || 1); },
        saveCtButton: () => {
            GM_setValue('tikutoken', String(V('unrivalCtToken') || ''));
            GM_setValue('unrivalaccuracy', parseInt(V('unrivalAccuracy'), 10) || 0);
            GM_setValue('unrivalJumpTypeReal', String(V('unrivalJumpType') || '1'));
            GM_setValue('unrivaljumpType', String(V('unrivalJumpType') || '1'));
        },
        saveAiButton: () => {
            GM_setValue('unrivalAiBaseUrl', String(V('unrivalAiBaseUrl') || ''));
            GM_setValue('unrivalAiModel', String(V('unrivalAiModel') || ''));
            GM_setValue('unrivalAiKey', String(V('unrivalAiKey') || ''));
        },
        saveWorkAutoButton: () => {
            GM_setValue('unrivalWorkAuto', S('unrivalWorkAuto') ? '1' : '0');
            GM_setValue('unrivalWorkSubmit', S('unrivalWorkSubmit') ? '1' : '0');
        },
        saveExButton: () => {
            GM_setValue('unrivalExPaste', S('unrivalExPaste') ? '1' : '0');
            GM_setValue('unrivalExExam', S('unrivalExExam') ? '1' : '0');
            GM_setValue('unrivalExExamProbe', S('unrivalExExamProbe') ? '1' : '0');
            GM_setValue('unrivalExExamForce', S('unrivalExExamForce') ? '1' : '0');
            GM_setValue('unrivalReadAssist', S('unrivalReadAssist') ? '1' : '0');
            GM_setValue('unrivalReadSpeed', String(parseFloat(V('unrivalReadSpeed')) || 10));
            GM_setValue('unrivalLiveAssist', S('unrivalLiveAssist') ? '1' : '0');
            GM_setValue('unrivalLiveRatio', String(parseFloat(V('unrivalLiveRatio')) || 0.9));
            GM_setValue('unrivalLiveMode', String(V('unrivalLiveMode') || 'play'));
            GM_setValue('unrivalAiFallback', String(V('unrivalAiFallback') || 'keep'));
        },
        saveDbgButton: () => {
            GM_setValue('unrivalDbgEnabled', S('unrivalDbgEnabled') ? '1' : '0');
            GM_setValue('unrivalDbgSink', String(V('unrivalDbgSink') || ''));
        }
    };
    Object.keys(savers).forEach(id => {
        const b = new El('a'); b.id = id;
        b.onclick = function () { saverCalls.push(id); savers[id](); };
        els[id] = b;
    });

    // 按 schema 摆出每一行（行 → 控件）
    const schemaItems = [];
    const itemRe = /key:\s*'([^']+)',[^}]*?id:\s*'([^']+)',[^}]*?type:\s*'([^']+)'/g;
    while ((m = itemRe.exec(cfgCode)) !== null) schemaItems.push({ key: m[1], id: m[2], type: m[3] });
    schemaItems.forEach(it => {
        const ctl = new El('input', { id: it.id });
        if (it.type === 'bool') ctl.type = 'checkbox';
        else if (it.type === 'number') ctl.type = 'number';
        else if (it.type === 'enum') ctl.type = 'select';
        els[it.id] = ctl;
        const row = new El('div');
        row.setAttribute('data-cfg-key', it.key);
        const label = new El('span'); const desc = new El('span'); const unit = new El('span');
        row.parts['.unrival-switch-label'] = label;
        row.parts['.unrival-switch-desc'] = desc;
        row.parts['.unrival-cfg-title'] = label;
        row.parts['.unrival-cfg-desc'] = desc;
        row.parts['.unrival-cfg-unit'] = unit;
        row.__ctl = ctl;
        rows.push(row);
    });

    const factory = new Function('GM_getValue', 'GM_setValue', 'document', 'window', 'location', 'history',
        'navigator', 'alert', 'confirm', cfgCode + '\n' + setCode +
        '\nreturn { cfgStore: cfgStore, settingsCenter: settingsCenter };');
    const mod = factory(GM_getValue, GM_setValue, doc,
        { addEventListener: () => { } }, { hash: '' }, { replaceState: () => { } },
        { clipboard: null }, () => { }, () => true);
    return { mod: mod, els: els, rows: rows, st: st, saverCalls: saverCalls, doc: doc, nav: nav, view: view };
}

// 4.1 默认值：schema 的默认值就是改动前的运行时默认值
{
    const h = buildSandbox({});
    t('倍速默认 1', h.mod.cfgStore.get('rate'), 1);
    t('复习模式默认关', h.mod.cfgStore.get('review'), false);
    t('全程托管默认关', h.mod.cfgStore.get('autoRun'), false);
    t('自动答题默认开', h.mod.cfgStore.get('doWork'), true);
    t('自动提交默认开', h.mod.cfgStore.get('autoSubmit'), true);
    t('自动保存默认关', h.mod.cfgStore.get('autoSave'), false);
    t('作业自动作答默认开', h.mod.cfgStore.get('workAuto'), true);
    t('作业自动提交默认开', h.mod.cfgStore.get('workSubmit'), true);
    t('提交门槛默认 80%', h.mod.cfgStore.get('accuracy'), 80);
    t('翻章默认遍历', h.mod.cfgStore.get('jumpType'), '1');
    t('AI 兜底默认保留原答案', h.mod.cfgStore.get('aiFallback'), 'keep');
    t('直播助手默认关', h.mod.cfgStore.get('liveAssist'), false);
    t('直播达标线默认 0.9', h.mod.cfgStore.get('liveRatio'), 0.9);
    t('直播模式默认真实播放', h.mod.cfgStore.get('liveMode'), 'play');
    t('阅读助手默认关', h.mod.cfgStore.get('readAssist'), false);
    t('阅读每段默认 10 秒', h.mod.cfgStore.get('readSpeed'), 10);
    t('考试端默认关', h.mod.cfgStore.get('exExam'), false);
    t('考试探针默认关', h.mod.cfgStore.get('exExamProbe'), false);
    t('强制重答默认关', h.mod.cfgStore.get('exExamForce'), false);
    t('复制粘贴默认关', h.mod.cfgStore.get('exPaste'), false);
    t('调试模式默认关', h.mod.cfgStore.get('dbgEnabled'), false);
    t('调试接收端默认本机 8124', h.mod.cfgStore.get('dbgSink'), 'http://127.0.0.1:8124');
}

// 4.2 初始化：填当前值 + 填文案 + 生成导航 + 生成摘要
{
    const h = buildSandbox({ unrivalaccuracy: '65', unrivalreview: '1', unrivalLiveAssist: '1' });
    h.mod.settingsCenter.init();
    t('门槛读回存储值 65', h.els.unrivalAccuracy.value, '65');
    t('复习模式读回存储值（勾上）', h.els.reviewModeButton.checked, true);
    t('直播助手读回存储值（勾上）', h.els.unrivalLiveAssist.checked, true);
    t('托管开关读回存储值（没配 = 关）', h.els.unrivalAutoRun.checked, false);
    const rateRow = h.rows.find(r => r.getAttribute('data-cfg-key') === 'rate');
    t('行标题来自 schema', rateRow.parts['.unrival-cfg-title'].innerHTML, '视频倍速');
    t('行说明来自 schema', rateRow.parts['.unrival-cfg-desc'].innerHTML.indexOf('倍速') >= 0, true);
    t('导航生成了 8 个分组', h.nav.children.length, 8);
    t('导航第一项是「播放与刷课」', h.nav.children[0].innerHTML, '播放与刷课');
    t('摘要条渲染出来了', h.els.unrivalCfgSummary.children.length >= 9, true);
}

// 4.3 v1.13.8：改一个开关 → **不落盘**（显式保存模型）；点「保存设置」才落盘
{
    const h = buildSandbox({});
    h.mod.settingsCenter.init();
    h.els.unrivalLiveAssist.checked = true;
    h.els.unrivalLiveAssist.dispatch('change');
    t('改动阶段不落盘（还没点保存）', h.st.unrivalLiveAssist, undefined);
    t('改动阶段不触发旧保存处理器', h.saverCalls.includes('saveExButton'), false);
    t('顶栏提示「有未保存的改动」', h.els.unrivalCfgSavedAt.innerHTML.indexOf('未保存') >= 0, true);
    // 点「保存设置」
    h.els.unrivalCfgSave.onclick({ preventDefault: () => { } });
    t('点保存后触发了旧保存处理器（saveExButton）', h.saverCalls.includes('saveExButton'), true);
    t('点保存后直播开关写盘了', h.st.unrivalLiveAssist, '1');
    t('点保存后顶栏出现「已保存」', h.els.unrivalCfgSavedAt.innerHTML.indexOf('已保存') === 0, true);
}
// 4.4 v1.13.8：题库组改门槛 → 同样要点保存
{
    const h = buildSandbox({});
    h.mod.settingsCenter.init();
    h.els.unrivalAccuracy.value = '90';
    h.els.unrivalAccuracy.dispatch('change');
    t('改动门槛不触发 saveCtButton', h.saverCalls.includes('saveCtButton'), false);
    h.els.unrivalCfgSave.onclick({ preventDefault: () => { } });
    t('点保存后触发了 saveCtButton', h.saverCalls.includes('saveCtButton'), true);
    t('门槛写进了 unrivalaccuracy', h.st.unrivalaccuracy, 90);
}
// 4.5 v1.13.8：调试组 → saveDbgButton；作业组 → saveWorkAutoButton
{
    const h = buildSandbox({});
    h.mod.settingsCenter.init();
    h.els.unrivalDbgEnabled.checked = true;
    h.els.unrivalDbgEnabled.dispatch('change');
    h.els.unrivalWorkAuto.checked = false;
    h.els.unrivalWorkAuto.dispatch('change');
    t('改动阶段两个处理器都没被触发',
        h.saverCalls.includes('saveDbgButton') || h.saverCalls.includes('saveWorkAutoButton'), false);
    h.els.unrivalCfgSave.onclick({ preventDefault: () => { } });
    t('点保存后触发 saveDbgButton', h.saverCalls.includes('saveDbgButton'), true);
    t('点保存后触发 saveWorkAutoButton', h.saverCalls.includes('saveWorkAutoButton'), true);
}
// 4.6 v1.13.8：**风控五项必须真的落盘**（旧模型下它们改了等于白改 ——
//     schema 里的 saver 是 saveAiButton，而那个处理器根本不写这五个键）
{
    const h = buildSandbox({});
    h.mod.settingsCenter.init();
    h.els.unrivalGuardRandomDelaySel.value = 'mid';
    h.els.unrivalGuardPerQDelay.value = '7';
    h.els.unrivalGuardDailyLimit.value = '30';
    h.els.unrivalGuardWrongRate.value = '5';
    h.els.unrivalGuardRealTime.checked = true;
    h.els.unrivalGuardRandomDelaySel.dispatch('change');
    h.els.unrivalGuardPerQDelay.dispatch('change');
    h.els.unrivalGuardDailyLimit.dispatch('change');
    h.els.unrivalGuardWrongRate.dispatch('change');
    h.els.unrivalGuardRealTime.dispatch('change');
    h.els.unrivalCfgSave.onclick({ preventDefault: () => { } });
    t('随机延迟落盘了', h.st.unrivalGuardRandomDelay, 'mid');
    t('每题间隔落盘了', h.st.unrivalGuardPerQDelay, 7);
    t('每日时长上限落盘了', h.st.unrivalGuardDailyLimit, 30);
    t('故意答错率落盘了', h.st.unrivalGuardWrongRate, 5);
    t('1:1 时长模拟落盘了', h.st.unrivalGuardRealTime, '1');
}

// =============================================================================
section('5) 导出 / 导入 / 恢复默认');
{
    const h = buildSandbox({ unrivalaccuracy: '70', unrivalLiveAssist: '1' });
    const txt = h.mod.cfgStore.exportText();
    const data = JSON.parse(txt);
    t('导出是合法 JSON', typeof data, 'object');
    t('导出带版本号', data.v, 1);
    t('导出含门槛 70', data.values.accuracy, 70);
    t('导出含直播助手开', data.values.liveAssist, true);

    const h2 = buildSandbox({});
    const r = h2.mod.cfgStore.importText(txt);
    t('导入成功', r.ok, true);
    t('导入应用了全部项', r.applied.length, h.mod.cfgStore.count());
    t('导入后门槛变成 70（按旧处理器的老形态写成数字）', h2.st.unrivalaccuracy, 70);
    t('导入后直播助手是开的', h2.st.unrivalLiveAssist, '1');

    const bad = h2.mod.cfgStore.importText('这不是 JSON');
    t('导入非法内容会被挡下', bad.ok, false);
    const junk = h2.mod.cfgStore.importText('{"values":{"不存在的键":1}}');
    t('导入不认识的键会被忽略并报出来', junk.skipped, ['不存在的键']);

    const h3 = buildSandbox({ unrivalaccuracy: '70', unrivalreview: '1' });
    h3.mod.cfgStore.reset('');
    t('恢复默认后门槛回到 80', h3.st.unrivalaccuracy, 80);
    t('恢复默认后复习模式回到关', h3.st.unrivalreview, '0');
}

// =============================================================================
section('6) 不变量：运行面板瘦身了，功能没少');
// ⚠️ v1.13.2 面板重做：区块数按**标题**数，不再按 Bootstrap 的 panel-heading 标记数
const BLOCKS_V130 = ['运行日志', '任务列表', '运行控制', '当前配置',
    '播放与刷课', '题库', 'AI 接口', '章节测验与作业', '直播任务点', '阅读助手',
    '考试', '高级与调试', '学习进度', '章节测试'];
t('面板一共 14 个一级区块：运行视图 2（运行日志/任务列表）+ 右栏 2（运行控制/当前配置）'
    + ' + 设置中心 8 个分组 + 2 个默认隐藏（学习进度/章节测试）',
    BLOCKS_V130.filter(b => blockIndex(panelHtml, b) >= 0).length, 14);
t('运行控制仍在右栏', (() => {
    const s = panelHtml.indexOf('unrival-sidecol');
    const e = panelHtml.indexOf('</aside>', s);
    return s >= 0 && e > s && panelHtml.slice(s, e).includes('runCtlPanel');
})(), true);
t('开始/继续 + 暂停两个按钮都还在',
    (panelHtml.match(/id\s*=\s*["']pause(Start|Toggle)Button["']/g) || []).length, 2);
t('运行日志与任务列表都还在',
    blockIndex(panelHtml, '运行日志') >= 0 && blockIndex(panelHtml, '任务列表') >= 0, true);
t('学习进度 / 章节测试两个隐藏面板都还在',
    blockIndex(panelHtml, '学习进度') >= 0 && blockIndex(panelHtml, '章节测试') >= 0, true);
t('一次性操作按钮（学习进度 / 激活挂机）都还在',
    hasId(panelHtml, 'videoTimeButton') && hasId(panelHtml, 'backGround'), true);
t('设置中心有导入导出与恢复默认', ['unrivalCfgExport', 'unrivalCfgImport', 'unrivalCfgReset']
    .every(id => panelHtml.includes('id="' + id + '"')), true);
t('设置中心带路由锚点（#/settings）', setCode.includes('#/settings'), true);
// v1.13.8：模型从「即时保存」改回「显式保存」⇒ 界面与代码都要写明这一点
t('设置中心写明「保存设置」按钮', setCode.includes('unrivalCfgSave'), true);
t('设置中心对外提供 saveAll()（显式保存的入口）',
    typeof buildSandbox({}).mod.settingsCenter.saveAll, 'function');
t('设置中心不再调用 scrollIntoView（会连带滚动背后的页面）', setCode.includes('.scrollIntoView('), false);

console.log('\n----------------------------------------');
console.log(`结果: 通过 ${pass} 项，失败 ${fail} 项`);
console.log('----------------------------------------');
process.exit(fail === 0 ? 0 : 1);
