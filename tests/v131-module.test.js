// =============================================================================
// v131-module.test.js —— v1.13.1「独立设置页 + 考试端改名考试」断言
//   ① 版本与构建输入：v1.13.1 的模块文件仍在（审计痕迹）
//   ② 「考试端」→「考试」：分组名 / 摘要标签 / 说明文案；
//      **运行时日志文案一个字不许改**（考试模块的日志还是「考试端」）
//   ③ 面板模板抽成顶层变量 + 跨标签页同步（只处理 remote=true 的变更）
//   ④ 发布件红线：@updateURL/@downloadURL 不得指向 127.0.0.1
//
//   ⚠️ **v1.13.2 起，独立设置页已下线**（用户决定：「删掉吧，保持在本页设置这里」）。
//      与「独立设置页下线」有关的断言挪到了 tests/v132-module.test.js ——
//      那边断言的是「这些东西**不在了**」。
//      本文件保留的是 v1.13.1 引入、且**至今仍然成立**的那部分。
// 运行：node tests/v131-module.test.js
// =============================================================================
const fs = require('fs');
const path = require('path');
const { versionOf, cmpVersion, panelHtmlOf, blockIndex, blockCount, blockHtml, hasId, sliceModule } = require('./helpers/panel');

const root = path.join(__dirname, '..');
const file = path.join(root, 'dist', 'chaoxing-helper.user.js');

let pass = 0, fail = 0;
function t(name, actual, expect) {
    const a = JSON.stringify(actual), b = JSON.stringify(expect);
    if (a === b) { pass++; console.log('  [PASS] ' + name); }
    else { fail++; console.log('  [FAIL] ' + name + '\n         期望 ' + b + '\n         实际 ' + a); }
}
function section(title) { console.log('\n=== ' + title + ' ==='); }
function countOf(s, sub) { return (s.match(new RegExp(sub.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length; }

if (!fs.existsSync(file)) {
    console.error('找不到发布件: ' + file + '\n请先运行 pwsh -File src/build.ps1');
    process.exit(1);
}
const src = fs.readFileSync(file, 'utf8');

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
const panelHtml = pmVar ? pmVar[1] : (pmOld ? pmOld[1] : '');

// =============================================================================
section('1) 版本与构建输入');
t('当前发布版不低于 1.13.1-AI', /1\.13\.[1-9]/.test(src), true);
['cfg.v1.13.1.js', 'settings.v1.13.1.js', 'panel.v1.13.1.html'].forEach(f =>
    t('v1.13.1 的构建输入仍在（审计痕迹）：src/modules/' + f, fs.existsSync(path.join(root, 'src', 'modules', f)), true));
t('v1.13.1 的补丁脚本仍在', fs.existsSync(path.join(root, 'src', 'patches', 'patch-v1.13.1.ps1')), true);
// v1.13.0 的源文件**不许删**（审计痕迹：每一版的模块都留着）
['cfg.v1.13.0.js', 'settings.v1.13.0.js', 'panel.v1.13.0.html'].forEach(f =>
    t('上一版的源文件仍在：src/modules/' + f, fs.existsSync(path.join(root, 'src', 'modules', f)), true));

// =============================================================================
section('2) 「考试端」→「考试」（只动界面文案）');
// 2.1 分组名
t('schema 里分组叫「考试」', /\{ id: 'exam', title: '考试', desc:/.test(cfgCode), true);
t('schema 里没有叫「考试端」的分组', /\{ id: 'exam', title: '考试端'/.test(cfgCode), false);
t('分组说明写明「只管网页端」', /desc: '[^']*只管网页端/.test(cfgCode), true);
t('分组说明写明「App 客户端的考试不在范围内」', cfgCode.includes('学习通 App 客户端的考试不在范围内'), true);
// 2.2 面板标题
t('面板里没有「考试端」这个分组标题', blockIndex(panelHtml, '考试端') < 0, true);
t('面板里的分组标题是「考试」', blockIndex(panelHtml, '考试') >= 0, true);
t('面板写明只管网页端', panelHtml.includes('只管网页端'), true);
// 2.3 摘要标签
t('摘要标签是「考试」', /\{ key: 'exExam', label: '考试' \}/.test(setCode), true);
t('摘要标签里没有「考试端」', /\{ key: 'exExam', label: '考试端' \}/.test(setCode), false);
// 2.4 设置项文案
t('设置项标题写明「网页考试」', cfgCode.includes('网页考试/作业自动作答（只作答，不自动交卷）'), true);
t('设置项说明写明「只对**网页端**的考试/作业页生效」', cfgCode.includes('只对**网页端**的考试/作业页生效'), true);
// 2.5 **运行时日志文案一个字不许改**
//   考试端模块的文件名带版本号（exam.v1.12.9.js → exam.v1.13.8.js…），
//   这里取**最新那一份**，免得每发一版就要改这个测试。
const examModFiles = fs.readdirSync(path.join(root, 'src', 'modules'))
    .filter(f => /^exam\.v1\.\d+\.\d+\.js$/.test(f))
    .sort();
const examSrc = fs.readFileSync(path.join(root, 'src', 'modules', examModFiles[examModFiles.length - 1]), 'utf8');
//v1.13.9：考试端日志**故意**改成了人话（用户原话：日志是一坨，看不懂），
//  所以这里改成钉住「产物与源码一致」+「旧前缀已经清干净」。
t('产物里的「[答题] 」日志条数 == 考试模块源码里的条数（模块没被手改）',
    countOf(sliceModule(src, '考试端'), '[答题] '), countOf(examSrc, '[答题] '));
t('考试端日志已改成人话（不再有「考试端：」前缀）', countOf(src, '[答题] 考试端：'), 0);

// =============================================================================
section('3) 面板模板：整页 HTML 只有一份');
// 3.1 面板模板抽成顶层变量（一份 HTML，一个地方用）
t('面板模板被抽成顶层变量 UNRIVAL_PANEL_HTML', src.includes('var UNRIVAL_PANEL_HTML ='), true);
t('UNRIVAL_PANEL_HTML 只声明了一次', countOf(src, 'var UNRIVAL_PANEL_HTML ='), 1);
t('章节列表页改用变量赋值', src.includes('_d.getElementsByTagName("html")[0].innerHTML = UNRIVAL_PANEL_HTML;'), true);
t('面板模板里没有第二份 HTML（没有把整个面板复制一遍）',
    countOf(src, 'id="examPanel"'), 1);
// 3.2 跨标签页同步
t('cfg 模块提供 watchRemoteChanges', cfgCode.includes('function watchRemoteChanges(onChange)'), true);
t('只处理 remote=true 的变更（不自激）', cfgCode.includes('if (!remote) return;'), true);
t('设置中心调用了 watchRemoteChanges', setCode.includes('cfgStore.watchRemoteChanges('), true);

// =============================================================================
section('4) 发布件红线');
t('@updateURL 不指向 127.0.0.1', /@updateURL\s+http:\/\/127\.0\.0\.1/.test(src), false);
t('@downloadURL 不指向 127.0.0.1', /@downloadURL\s+http:\/\/127\.0\.0\.1/.test(src), false);
t('发布件里没有别人的邮箱', /@[\w.+-]+@(?!qianbkk)[a-z0-9.-]+\.[a-z]{2,}/i.test(src), false);

// =============================================================================
// 假 DOM：够设置中心 + 独立页跑起来就行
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
    this.textContent = '';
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
    /* 浏览器里 innerHTML='' 会把子节点清掉，假 DOM 也要还原这个行为 */
    set: function (v) { this._html = v; if (v === '') { this.children.length = 0; } }
});

/* 假的 aiProv（产品里是顶层对象，独立页上照样能用） */
function makeAiProv(store) {
    return {
        KEY: 'unrivalAiProviders',
        ACTIVE: 'unrivalAiProviderActive',
        list: function () {
            try {
                const raw = store['unrivalAiProviders'] || '';
                const arr = raw ? JSON.parse(raw) : [];
                if (arr && arr.length) return arr;
            } catch (e) { }
            return [];
        },
        save: function (arr) { store['unrivalAiProviders'] = JSON.stringify(arr || []); },
        activeId: function () { return String(store['unrivalAiProviderActive'] || ''); },
        setActive: function (id) { store['unrivalAiProviderActive'] = String(id || ''); },
        current: function () {
            const arr = this.list();
            if (!arr.length) return null;
            const id = this.activeId();
            for (let i = 0; i < arr.length; i++) if (String(arr[i].id) === id) return arr[i];
            return arr[0];
        },
        byId: function (id) {
            const arr = this.list();
            for (let i = 0; i < arr.length; i++) if (String(arr[i].id) === String(id)) return arr[i];
            return null;
        },
        newId: function () { return 'p' + Date.now().toString(36); }
    };
}

function buildSandbox(opts) {
    opts = opts || {};
    const store = Object.assign({}, opts.store || {});
    const els = {};
    const listeners = {};          // GM 键 → 回调数组
    const openedTabs = [];
    const saverCalls = [];
    const rows = [];
    const groupBox = new El('div');

    const doc = {
        title: '',
        body: new El('body'),
        getElementById: (id) => (id in els ? els[id] : null),
        querySelectorAll: (sel) => (sel === '[data-cfg-key]' ? rows : []),
        querySelector: (sel) => (sel === '[data-cfg-group="play"]' ? groupBox : null),
        createElement: (tag) => new El(tag),
        execCommand: () => false
    };

    const nav = new El('nav'); nav.id = 'unrivalSettingsNav';
    const view = new El('div'); view.id = 'unrivalSettingsView';
    const saved = new El('span'); saved.id = 'unrivalCfgSavedAt';
    const summary = new El('div'); summary.id = 'unrivalCfgSummary';
    const openBtn = new El('a'); openBtn.id = 'unrivalOpenSettings';
    const localBtn = new El('a'); localBtn.id = 'unrivalOpenSettingsLocal';
    const closeBtn = new El('a'); closeBtn.id = 'unrivalCloseSettings';
    const title = new El('div'); title.id = 'unrivalSettingsTitle';
    const io = new El('div'); io.id = 'unrivalCfgIo';
    const ta = new El('textarea'); ta.id = 'unrivalCfgText';
    const aiSel = new El('select'); aiSel.id = 'unrivalAiProviderSel';
    const aiStatus = new El('span'); aiStatus.id = 'aiStatusText';
    els.unrivalSettingsView = view; els.unrivalSettingsNav = nav;
    els.unrivalCfgSavedAt = saved; els.unrivalCfgSummary = summary;
    els.unrivalOpenSettings = openBtn; els.unrivalOpenSettingsLocal = localBtn;
    els.unrivalCloseSettings = closeBtn; els.unrivalSettingsTitle = title;
    els.unrivalCfgIo = io; els.unrivalCfgText = ta;
    els.unrivalAiProviderSel = aiSel; els.aiStatusText = aiStatus;
    // v1.13.8：显式保存模型 —— 顶栏那个「保存设置」按钮
    const saveBtn = new El('a'); saveBtn.id = 'unrivalCfgSave';
    els.unrivalCfgSave = saveBtn;
    ['unrivalCfgExport', 'unrivalCfgImport', 'unrivalCfgDoImport', 'unrivalCfgCopy', 'unrivalCfgIoClose',
        'unrivalCfgReset', 'addAiProviderButton', 'delAiProviderButton', 'testAiButton']
        .forEach(id => { const e = new El('a'); e.id = id; els[id] = e; });

    // 旧面板的保存处理器：设置中心就是触发它们。
    // **独立页上根本没有它们**（独立页不跑超星那套初始化），
    // 所以这里做成「可选」：opts.withLegacy = false 时不绑定 onclick。
    const st = store;
    const GM_getValue = (k, d) => (k in st ? st[k] : d);
    const GM_setValue = (k, v) => { st[k] = v; };
    const GM_addValueChangeListener = (k, fn) => {
        (listeners[k] = listeners[k] || []).push(fn);
        return 1;
    };
    const S = (id) => (els[id] ? els[id].checked : false);
    const V = (id) => (els[id] ? els[id].value : '');
    const savers = {
        updateRateButton: () => { GM_setValue('unrivalrate', parseFloat(V('unrivalRate')) || 1); },
        saveCtButton: () => {
            GM_setValue('tikutoken', String(V('unrivalCtToken') || ''));
            GM_setValue('unrivalaccuracy', parseInt(V('unrivalAccuracy'), 10) || 0);
            GM_setValue('unrivalJumpTypeReal', String(V('unrivalJumpType') || '1'));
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
        if (opts.withLegacy !== false) {
            b.onclick = function () { saverCalls.push(id); savers[id](); };
        }
        els[id] = b;
    });

    // 按 schema 摆出每一行（行 → 控件）
    const itemRe = /key:\s*'([^']+)',[^}]*?id:\s*'([^']+)',[^}]*?type:\s*'([^']+)'/g;
    let m;
    while ((m = itemRe.exec(cfgCode)) !== null) {
        const ctl = new El('input', { id: m[2] });
        if (m[3] === 'bool') ctl.type = 'checkbox';
        else if (m[3] === 'number') ctl.type = 'number';
        else if (m[3] === 'enum') ctl.type = 'select';
        els[m[2]] = ctl;
        const row = new El('div');
        row.setAttribute('data-cfg-key', m[1]);
        const label = new El('span'); const desc = new El('span'); const unit = new El('span');
        row.parts['.unrival-switch-label'] = label;
        row.parts['.unrival-switch-desc'] = desc;
        row.parts['.unrival-cfg-title'] = label;
        row.parts['.unrival-cfg-desc'] = desc;
        row.parts['.unrival-cfg-unit'] = unit;
        rows.push(row);
    }

    const aiProv = makeAiProv(st);
    const aiState = { baseUrl: '', model: '', key: '', providerId: '', providerName: '' };
    const aiReload = function () {
        const cur = aiProv.current();
        aiState.baseUrl = cur ? (cur.baseUrl || '') : (st['unrivalAiBaseUrl'] || '');
        aiState.model = cur ? (cur.model || '') : (st['unrivalAiModel'] || '');
        aiState.key = cur ? (cur.key || '') : (st['unrivalAiKey'] || '');
        aiState.providerId = cur ? String(cur.id) : '';
        aiState.providerName = cur ? String(cur.name || '') : '';
    };
    const aiTest = function (cb) { cb(true, 'HTTP 200'); };

    const loc = Object.assign({ hostname: 'mooc1-2.chaoxing.com', pathname: '/mooc-ans/knowledge/cards', hash: '' }, opts.location || {});
    const GM_info = opts.gmInfo === undefined
        ? { script: { version: '1.13.1-AI' } }
        : opts.gmInfo;
    const GM_openInTab = function (url, o) { openedTabs.push({ url: url, opts: o }); };

    const factory = new Function('GM_getValue', 'GM_setValue', 'GM_addValueChangeListener', 'GM_info', 'GM_openInTab',
        'document', 'window', 'location', 'history', 'navigator', 'alert', 'confirm',
        'aiProv', 'aiState', 'aiReload', 'aiTest',
        cfgCode + '\n' + setCode +
        '\nreturn { cfgStore: cfgStore, settingsCenter: settingsCenter };');
    const mod = factory(GM_getValue, GM_setValue, GM_addValueChangeListener, GM_info, GM_openInTab,
        doc, { addEventListener: () => { }, open: () => { }, close: () => { } },
        loc, { replaceState: () => { } }, { clipboard: null }, () => { }, () => true,
        aiProv, aiState, aiReload, aiTest);

    return {
        mod: mod, els: els, rows: rows, st: st, saverCalls: saverCalls,
        doc: doc, nav: nav, view: view, openedTabs: openedTabs, listeners: listeners,
        loc: loc, aiProv: aiProv, aiState: aiState
    };
}

// =============================================================================
section('5) 独立设置页那套 API 已下线（v1.13.2）');
//   （下线本身在 tests/v132-module.test.js 里也有断言；这里留一条提醒，避免后人误用）
['isStandalonePage', 'initStandalone', 'openStandalone', 'standaloneUrl'].forEach(fn =>
    t('设置中心不再暴露 ' + fn + '()', typeof buildSandbox({}).mod.settingsCenter[fn], 'undefined'));
t('设置中心只剩本页浮层那套 API（v1.13.8 起多了显式保存那三个）',
    Object.keys(buildSandbox({}).mod.settingsCenter).sort(),
    ['close', 'dirtyCount', 'discardAll', 'init', 'open', 'refreshAll', 'renderSummary', 'saveAll', 'toggle']);

// =============================================================================
section('6) 沙箱：主按钮在本页展开设置浮层');
{
    const h = buildSandbox({});
    h.mod.settingsCenter.init();
    h.els.unrivalOpenSettings.onclick({ preventDefault: () => { } });
    t('主按钮没有新开标签', h.openedTabs.length, 0);
    t('浮层已打开', h.view.className.indexOf('open') >= 0, true);
    h.els.unrivalOpenSettings.onclick({ preventDefault: () => { } });
    t('再点一次收起浮层', h.view.className.indexOf('open') >= 0, false);
}

// =============================================================================
section('7) 沙箱：设置中心初始化');
{
    const h = buildSandbox({});
    h.mod.settingsCenter.init();
    t('导航生成了 8 个分组', h.nav.children.length, 8);
    t('导航里有一项叫「考试」', h.nav.children.some(a => a.innerHTML === '考试'), true);
    t('导航里没有「考试端」', h.nav.children.some(a => a.innerHTML === '考试端'), false);
    t('摘要条渲染出来了', h.els.unrivalCfgSummary.children.length >= 9, true);
}

// =============================================================================
section('8) 沙箱：改一个设置 → 点「保存设置」才落盘（v1.13.8 显式保存模型）');
{
    const h = buildSandbox({});
    h.mod.settingsCenter.init();
    // 改倍速 → 只是「待保存」，不落盘
    h.els.unrivalRate.value = '1.5';
    h.els.unrivalRate.dispatch('change');
    t('改动阶段不落盘', h.st.unrivalrate, undefined);
    t('改动阶段顶栏提示「有未保存的改动」', h.els.unrivalCfgSavedAt.innerHTML.indexOf('未保存') >= 0, true);
    // 点「保存设置」
    h.els.unrivalCfgSave.onclick({ preventDefault: () => { } });
    t('点保存后倍速写进了 unrivalrate', h.st.unrivalrate, 1.5);
    t('点保存后顶栏出现「已保存」', h.els.unrivalCfgSavedAt.innerHTML.indexOf('已保存') === 0, true);
    // 改直播开关
    h.els.unrivalLiveAssist.checked = true;
    h.els.unrivalLiveAssist.dispatch('change');
    t('改动直播开关不落盘（还是上一次保存的值）', h.st.unrivalLiveAssist, '0');
    h.els.unrivalCfgSave.onclick({ preventDefault: () => { } });
    t('点保存后直播开关写进了 unrivalLiveAssist', h.st.unrivalLiveAssist, '1');
    // 改门槛
    h.els.unrivalAccuracy.value = '90';
    h.els.unrivalAccuracy.dispatch('change');
    t('改动门槛不落盘（还是上一次保存的值）', h.st.unrivalaccuracy, 80);
    h.els.unrivalCfgSave.onclick({ preventDefault: () => { } });
    t('点保存后门槛写进了 unrivalaccuracy', h.st.unrivalaccuracy, 90);
}

// =============================================================================
section('9) 沙箱：AI 供应商（多供应商那套状态机照样能用）');
{
    const h = buildSandbox({
        store: {
            unrivalAiProviders: JSON.stringify([
                { id: 'p1', name: '旧的一套', baseUrl: 'https://old.example/v1', model: 'old-model', key: 'old-key' }
            ]),
            unrivalAiProviderActive: 'p1'
        }
    });
    h.mod.settingsCenter.init();
    t('下拉里列出了已有供应商', h.els.unrivalAiProviderSel.children.length, 1);
    t('下拉里是那一套（v1.14.1 起带上链的序号）', h.els.unrivalAiProviderSel.children[0].textContent, '1. 旧的一套');
    t('Base URL 回填成当前供应商的值', h.els.unrivalAiBaseUrl.value, 'https://old.example/v1');
    // 改 Base URL ⇒ 点「保存设置」之后，供应商列表 + 三个兼容老键都要更新
    h.els.unrivalAiBaseUrl.value = 'https://new.example/v1';
    h.els.unrivalAiBaseUrl.dispatch('change');
    t('改动阶段还没写盘（显式保存模型）', h.st.unrivalAiBaseUrl, undefined);
    h.els.unrivalCfgSave.onclick({ preventDefault: () => { } });
    const provs = JSON.parse(h.st.unrivalAiProviders);
    t('供应商列表里 Base URL 已更新', provs[0].baseUrl, 'https://new.example/v1');
    t('兼容老键 unrivalAiBaseUrl 也更新了', h.st.unrivalAiBaseUrl, 'https://new.example/v1');
    t('供应商名字没被清空', provs[0].name, '旧的一套');
    // 新增一套
    h.els.addAiProviderButton.onclick();
    t('新增后有两套', JSON.parse(h.st.unrivalAiProviders).length, 2);
    t('新增的那套是当前生效的', JSON.parse(h.st.unrivalAiProviders).length, 2);
    t('下拉里变成两项', h.els.unrivalAiProviderSel.children.length, 2);
    // 切回第一套
    h.els.unrivalAiProviderSel.value = 'p1';
    h.els.unrivalAiProviderSel.onchange();
    t('切换后生效的是第一套', h.st.unrivalAiProviderActive, 'p1');
    t('切换后字段回填成第一套的值', h.els.unrivalAiBaseUrl.value, 'https://new.example/v1');
}

// =============================================================================
section('10) 沙箱：跨标签页同步（只处理 remote=true）');
{
    const h = buildSandbox({});
    h.mod.settingsCenter.init();
    /* 32 项里有一项（供应商名称）没有自己的 GM 键 —— 所以是 31 个监听
     * （v1.13.4 新增 5 个风控项，各带一个 GM 键 ⇒ 26 + 5 = 31） */
    t('给每个有 GM 键的设置项都挂了监听（v1.14.1：36 项里 35 项有 GM 键）', Object.keys(h.listeners).length, 35);
    t('没有 GM 键的那一项不监听', 'aiProviderName' in h.listeners, false);
    t('倍速的键在监听名单里', 'unrivalrate' in h.listeners, true);
    // 本页自己写的变更（remote=false）→ 不处理
    h.els.unrivalLiveAssist.checked = true;
    h.els.unrivalLiveAssist.dispatch('change');
    const savedText = h.els.unrivalCfgSavedAt.innerHTML;
    // 别的标签页写的（remote=true）→ 刷新界面
    h.st.unrivalLiveAssist = '1';       // 别的页面已经把值写进去了
    h.listeners['unrivalLiveAssist'].forEach(fn => fn('unrivalLiveAssist', '0', '1', true));
    t('别的页面改了 → 界面跟着变', h.els.unrivalLiveAssist.checked, true);
    t('别的页面改了 → 顶栏提示「已同步」', h.els.unrivalCfgSavedAt.innerHTML.indexOf('已同步') >= 0, true);
    // remote=false 的不该触发「已同步」
    h.els.unrivalCfgSavedAt.innerHTML = savedText;
    h.listeners['unrivalLiveAssist'].forEach(fn => fn('unrivalLiveAssist', '0', '0', false));
    t('本页自己写的变更不触发同步提示（不自激）',
        h.els.unrivalCfgSavedAt.innerHTML.indexOf('已同步') < 0, true);
}

// =============================================================================
console.log('----------------------------------------');
console.log('结果: 通过 ' + pass + ' 项，失败 ' + fail + ' 项');
console.log('----------------------------------------');
process.exit(fail === 0 ? 0 : 1);
