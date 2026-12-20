// =============================================================================
// v131-module.test.js —— v1.13.1「独立设置页 + 考试端改名考试」断言
//   ① 版本与构建输入：v1.13.1 的三个模块文件 + 补丁脚本；v1.13.0 的文件仍在（审计痕迹）
//   ② 「考试端」→「考试」：分组名 / 摘要标签 / 说明文案；
//      **运行时日志文案一个字不许改**（考试模块的日志还是「考试端」）
//   ③ 独立设置页：
//      · @match 覆盖 jsDelivr；面板模板抽成顶层变量；独立页分支早退
//      · 判定逻辑（沙箱）：什么网址算独立设置页
//      · 独立页地址（沙箱）：tag 由脚本版本号推导
//      · 独立页初始化（沙箱）：只渲染设置中心、写的是同一份 GM 存储
//      · 跨标签页同步（沙箱）：只处理 remote=true 的变更
//   ④ 发布件红线：@updateURL/@downloadURL 不得指向 127.0.0.1
// 运行：node tests/v131-module.test.js
// =============================================================================
const fs = require('fs');
const path = require('path');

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
    const s = new RegExp('/\\/=+ v1\\.13\\.\\d+ ' + prefix + ' ?开始 =+').exec(src);
    const e = new RegExp('/\\/=+ v1\\.13\\.\\d+ ' + prefix + ' ?结束 =+').exec(src);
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
t('@version 为 1.13.1-AI', src.includes('// @version      1.13.1-AI'), true);
t('旧的 1.13.0-AI 已不存在', src.includes('// @version      1.13.0-AI'), false);
['cfg.v1.13.1.js', 'settings.v1.13.1.js', 'panel.v1.13.1.html'].forEach(f =>
    t('构建输入存在：src/modules/' + f, fs.existsSync(path.join(root, 'src', 'modules', f)), true));
t('补丁脚本存在', fs.existsSync(path.join(root, 'src', 'patches', 'patch-v1.13.1.ps1')), true);
// v1.13.0 的源文件**不许删**（审计痕迹：每一版的模块都留着）
['cfg.v1.13.0.js', 'settings.v1.13.0.js', 'panel.v1.13.0.html'].forEach(f =>
    t('上一版的源文件仍在：src/modules/' + f, fs.existsSync(path.join(root, 'src', 'modules', f)), true));
t('仓库根有独立设置页的静态壳 settings.html', fs.existsSync(path.join(root, 'settings.html')), true);
const shell = fs.existsSync(path.join(root, 'settings.html')) ? fs.readFileSync(path.join(root, 'settings.html'), 'utf8') : '';
t('静态壳里没有设置项（设置界面由脚本渲染，不会出现两份）',
    countOf(shell, 'data-cfg-key'), 0);
t('静态壳写明了怎么安装脚本', shell.includes('dist/chaoxing-helper.user.js'), true);

// =============================================================================
section('2) 「考试端」→「考试」（只动界面文案）');
// 2.1 分组名
t('schema 里分组叫「考试」', /\{ id: 'exam', title: '考试', desc:/.test(cfgCode), true);
t('schema 里没有叫「考试端」的分组', /\{ id: 'exam', title: '考试端'/.test(cfgCode), false);
t('分组说明写明「只管网页端」', /desc: '[^']*只管网页端/.test(cfgCode), true);
t('分组说明写明「App 客户端的考试不在范围内」', cfgCode.includes('学习通 App 客户端的考试不在范围内'), true);
// 2.2 面板标题
t('面板里没有「考试端」这个分组标题', panelHtml.includes('<div class="panel-heading">考试端</div>'), false);
t('面板里的分组标题是「考试」', panelHtml.includes('<div class="panel-heading">考试</div>'), true);
t('面板引导句写明只管网页端', panelHtml.includes('只管<b>网页端</b>的考试与作业'), true);
// 2.3 摘要标签
t('摘要标签是「考试」', /\{ key: 'exExam', label: '考试' \}/.test(setCode), true);
t('摘要标签里没有「考试端」', /\{ key: 'exExam', label: '考试端' \}/.test(setCode), false);
// 2.4 设置项文案
t('设置项标题写明「网页考试」', cfgCode.includes('网页考试/作业自动作答（只作答，不自动交卷）'), true);
t('设置项说明写明「只对**网页端**的考试/作业页生效」', cfgCode.includes('只对**网页端**的考试/作业页生效'), true);
// 2.5 **运行时日志文案一个字不许改**
const examSrc = fs.readFileSync(path.join(root, 'src', 'modules', 'exam.v1.12.9.js'), 'utf8');
t('产物里的「[答题] 考试端：」日志条数 == 考试模块源码里的条数（一个字都没改）',
    countOf(src, '[答题] 考试端：'), countOf(examSrc, '[答题] 考试端：'));
t('产物里仍有「[答题] 考试端：」这类日志（不是把日志也改名了）', countOf(src, '[答题] 考试端：') > 10, true);

// =============================================================================
section('3) 独立设置页：接线');
// 3.1 @match
t('@match 覆盖 jsDelivr 上的仓库路径', src.includes('// @match        *://cdn.jsdelivr.net/gh/qianbkk/chaoxing-helper*'), true);
// 3.2 面板模板抽成顶层变量（一份 HTML，两个地方用）
t('面板模板被抽成顶层变量 UNRIVAL_PANEL_HTML', src.includes('var UNRIVAL_PANEL_HTML ='), true);
t('UNRIVAL_PANEL_HTML 只声明了一次', countOf(src, 'var UNRIVAL_PANEL_HTML ='), 1);
t('章节列表页改用变量赋值', src.includes('_d.getElementsByTagName("html")[0].innerHTML = UNRIVAL_PANEL_HTML;'), true);
t('赋值语句出现两次（独立页 + 章节列表页）',
    countOf(src, '_d.getElementsByTagName("html")[0].innerHTML = UNRIVAL_PANEL_HTML;'), 2);
t('面板模板里没有第二份 HTML（没有把整个面板复制一遍）',
    countOf(src, '<div class="panel panel-info" id="examPanel">'), 1);
// 3.3 独立页分支
t('有独立页分支', src.includes('if (settingsCenter.isStandalonePage()) {'), true);
const brIdx = src.indexOf('if (settingsCenter.isStandalonePage()) {');
const exIdx = src.indexOf('var extras = {');
const modEndIdx = src.indexOf('//==================== v1.13.1 设置中心结束 ====================');
t('独立页分支在设置中心模块之后', modEndIdx > 0 && brIdx > modEndIdx, true);
t('独立页分支早于任何超星相关初始化（var extras 之前）', exIdx > brIdx, true);
t('独立页分支里有早退（return）', /if \(settingsCenter\.isStandalonePage\(\)\) \{[\s\S]{0,400}?return;[\s\S]{0,40}?\}/.test(src), true);
// 3.4 面板上的两个入口
t('面板有「打开设置中心」按钮', panelHtml.includes('id="unrivalOpenSettings"'), true);
t('面板有「本页设置」小链接', panelHtml.includes('id="unrivalOpenSettingsLocal"'), true);
t('主按钮用 GM_openInTab 开新标签', setCode.includes('GM_openInTab(url, { active: true, insert: true, setParent: true })'), true);
t('小链接走本页浮层 toggle()', setCode.includes("getElementById(LOCAL_ID)"), true);
// 3.5 跨标签页同步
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
section('5) 沙箱：什么网址算「独立设置页」');
{
    const cases = [
        ['cdn.jsdelivr.net', '/gh/qianbkk/chaoxing-helper@v1.13.1/settings.html', true],
        ['cdn.jsdelivr.net', '/gh/qianbkk/chaoxing-helper@v1.13.1/settings.html', true],
        ['fastly.jsdelivr.net', '/gh/qianbkk/chaoxing-helper@v1.13.1/settings.html', true],
        ['cdn.jsdelivr.net', '/gh/qianbkk/chaoxing-helper@v1.13.1/index.html', false],
        ['cdn.jsdelivr.net', '/gh/qianbkk/chaoxing-helper@v1.13.1/dist/chaoxing-helper.user.js', false],
        ['mooc1-2.chaoxing.com', '/mooc-ans/knowledge/cards', false],
        ['example.com', '/settings.html', false],
        ['127.0.0.1', '/settings.html', true],
        ['localhost', '/settings.html', true]
    ];
    cases.forEach(c => {
        const h = buildSandbox({ location: { hostname: c[0], pathname: c[1] } });
        t('独立页判定：' + c[0] + c[1] + ' → ' + c[2], h.mod.settingsCenter.isStandalonePage(), c[2]);
    });
}

// =============================================================================
section('6) 沙箱：独立页地址（tag 由脚本自己的版本号推导）');
{
    const h1 = buildSandbox({});
    t('1.13.1-AI → @v1.13.1',
        h1.mod.settingsCenter.standaloneUrl(),
        'https://cdn.jsdelivr.net/gh/qianbkk/chaoxing-helper@v1.13.1/settings.html');
    const h2 = buildSandbox({ gmInfo: { script: { version: '1.13.0-AI' } } });
    t('1.13.0-AI → @v1.13.0',
        h2.mod.settingsCenter.standaloneUrl(),
        'https://cdn.jsdelivr.net/gh/qianbkk/chaoxing-helper@v1.13.0/settings.html');
    const h3 = buildSandbox({ gmInfo: null });
    t('拿不到版本号 → @latest',
        h3.mod.settingsCenter.standaloneUrl(),
        'https://cdn.jsdelivr.net/gh/qianbkk/chaoxing-helper@latest/settings.html');
}

// =============================================================================
section('7) 沙箱：主按钮新开标签、小链接走本页浮层');
{
    const h = buildSandbox({});
    h.mod.settingsCenter.init();
    h.els.unrivalOpenSettings.onclick({ preventDefault: () => { } });
    t('主按钮调了 GM_openInTab', h.openedTabs.length, 1);
    t('开的就是独立设置页地址', h.openedTabs[0].url,
        'https://cdn.jsdelivr.net/gh/qianbkk/chaoxing-helper@v1.13.1/settings.html');
    t('开的是新标签（active=true）', h.openedTabs[0].opts.active, true);
    h.els.unrivalOpenSettingsLocal.onclick({ preventDefault: () => { } });
    t('小链接在本页展开浮层（不新开标签）', h.openedTabs.length, 1);
    t('浮层已打开', h.view.className.indexOf('open') >= 0, true);
}

// =============================================================================
section('8) 沙箱：独立页初始化（只渲染设置中心）');
{
    const h = buildSandbox({
        withLegacy: false,
        location: { hostname: 'cdn.jsdelivr.net', pathname: '/gh/qianbkk/chaoxing-helper@v1.13.1/settings.html' }
    });
    h.mod.settingsCenter.initStandalone();
    t('设置视图已打开', h.view.className.indexOf('open') >= 0, true);
    t('「返回运行面板」改成了「关闭本页」', h.els.unrivalCloseSettings.innerHTML, '关闭本页');
    t('body 打了 unrival-standalone 标记', h.doc.body.className.indexOf('unrival-standalone') >= 0, true);
    t('页面标题改成设置中心', h.doc.title, '超星学习通小助手 · 设置中心');
    t('导航生成了 8 个分组', h.nav.children.length, 8);
    t('导航里有一项叫「考试」', h.nav.children.some(a => a.innerHTML === '考试'), true);
    t('导航里没有「考试端」', h.nav.children.some(a => a.innerHTML === '考试端'), false);
    t('摘要条渲染出来了', h.els.unrivalCfgSummary.children.length >= 9, true);
}

// =============================================================================
section('9) 沙箱：独立页上的「兜底写盘」写的是同一批 GM 键');
{
    const h = buildSandbox({
        withLegacy: false,
        location: { hostname: 'cdn.jsdelivr.net', pathname: '/gh/qianbkk/chaoxing-helper@v1.13.1/settings.html' }
    });
    h.mod.settingsCenter.initStandalone();
    // 改倍速 → 独立页没有旧处理器 ⇒ 走兜底写盘 ⇒ 写的是同一个键
    h.els.unrivalRate.value = '1.5';
    h.els.unrivalRate.dispatch('change');
    t('倍速写进了 unrivalrate', h.st.unrivalrate, 1.5);
    t('顶栏出现「已保存」', h.els.unrivalCfgSavedAt.innerHTML.indexOf('已保存') === 0, true);
    // 改直播开关
    h.els.unrivalLiveAssist.checked = true;
    h.els.unrivalLiveAssist.dispatch('change');
    t('直播开关写进了 unrivalLiveAssist', h.st.unrivalLiveAssist, '1');
    // 改门槛
    h.els.unrivalAccuracy.value = '90';
    h.els.unrivalAccuracy.dispatch('change');
    t('门槛写进了 unrivalaccuracy', h.st.unrivalaccuracy, 90);
}

// =============================================================================
section('10) 沙箱：独立页上的 AI 供应商（多供应商那套状态机照样能用）');
{
    const h = buildSandbox({
        withLegacy: false,
        location: { hostname: 'cdn.jsdelivr.net', pathname: '/gh/qianbkk/chaoxing-helper@v1.13.1/settings.html' },
        store: {
            unrivalAiProviders: JSON.stringify([
                { id: 'p1', name: '旧的一套', baseUrl: 'https://old.example/v1', model: 'old-model', key: 'old-key' }
            ]),
            unrivalAiProviderActive: 'p1'
        }
    });
    h.mod.settingsCenter.initStandalone();
    t('下拉里列出了已有供应商', h.els.unrivalAiProviderSel.children.length, 1);
    t('下拉里是那一套', h.els.unrivalAiProviderSel.children[0].textContent, '旧的一套');
    t('Base URL 回填成当前供应商的值', h.els.unrivalAiBaseUrl.value, 'https://old.example/v1');
    // 改 Base URL ⇒ 供应商列表 + 三个兼容老键都要更新
    h.els.unrivalAiBaseUrl.value = 'https://new.example/v1';
    h.els.unrivalAiBaseUrl.dispatch('change');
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
section('11) 沙箱：跨标签页同步（只处理 remote=true）');
{
    const h = buildSandbox({});
    h.mod.settingsCenter.init();
    /* 27 项里有一项（供应商名称）没有自己的 GM 键 —— 所以是 26 个监听 */
    t('给每个有 GM 键的设置项都挂了监听', Object.keys(h.listeners).length, 26);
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
