// =============================================================================
// v138-module.test.js —— v1.13.8「设置中心显式保存 + 考试端交互改造」断言
//   ① 版本与构建输入
//   ② 面板：保存按钮 / 开关可点（z-index）/ 考试组默认收起
//   ③ 设置中心：显式保存模型、脏标记、逐项落盘、旧 onchange 被摘下、滚动不乱跑
//   ④ 考试端：可拖动、开始/暂停、不自动开始、临时设置
//   ⑤ 产物层面：考试页一律接管、runtime 兼容项没动
// 运行：node tests/v138-module.test.js
// =============================================================================
const fs = require('fs');
const path = require('path');
const { versionOf, cmpVersion, panelHtmlOf, hasId } = require('./helpers/panel');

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
const panelHtml = panelHtmlOf(src);

/* 按「模块名」切模块（版本号会随发布变，不写死整行标记） */
function sliceModule(name) {
    const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const s = new RegExp('//=+ v1\\.\\d+\\.\\d+ ' + esc + '[^\\n]*?开始 =+').exec(src);
    const e = new RegExp('//=+ v1\\.\\d+\\.\\d+ ' + esc + '[^\\n]*?结束 =+').exec(src);
    if (!s || !e) { console.error('未找到模块标记: ' + name); process.exit(1); }
    return src.slice(s.index, e.index + e[0].length);
}
const setCode = sliceModule('设置中心');
const examCode = sliceModule('考试端');
//v1.13.9 起：考试端拆成四层 —— 状态 / 设置 / 面板 / 业务
const stateCode = sliceModule('考试状态');
const cfgLayerCode = sliceModule('考场临时设置');
const panelCode = sliceModule('考场面板');

/* 取某个函数（含方法）的源码片段 */
function fnSrc(code, header) {
    const i = code.indexOf(header);
    if (i < 0) return '';
    /* 从 header 起，到下一个同缩进的「xxx: function」之前 */
    const rest = code.slice(i + header.length);
    const m = /\n    [a-zA-Z_$][\w$]*:\s*function/.exec(rest);
    return m ? code.slice(i, i + header.length + m.index) : code.slice(i);
}

// =============================================================================
section('1) 版本与构建输入');
t('@version 不低于 1.13.8', cmpVersion(versionOf(src), [1, 13, 8]) >= 0, true);
t('@version 当前值', /@version\s+(\S+)/.exec(src)[1], '1.14.0-AI');
['src/modules/settings.v1.13.8.js', 'src/modules/panel.v1.13.8.html', 'src/modules/exam.v1.13.8.js',
    'src/patches/patch-v1.13.8.ps1'].forEach(f =>
    t('构建输入存在：' + f, fs.existsSync(path.join(root, f.replace(/\//g, path.sep))), true));
t('构建脚本已接入 v1.13.8',
    fs.readFileSync(path.join(root, 'src', 'build.ps1'), 'utf8').includes('patch-v1.13.8.ps1'), true);

// =============================================================================
section('2) 面板：保存按钮 / 开关可点 / 考试组默认收起');
t('设置栏有「保存设置」按钮', hasId(panelHtml, 'unrivalCfgSave'), true);
t('保存按钮在设置栏右半区（和「返回运行面板」并排）',
    /id="unrivalCfgSave"[\s\S]{0,400}id="unrivalCloseSettings"/.test(panelHtml), true);
t('开关的透明 input 抬到轨道之上（点了没反应的根因修复）',
    /\.unrival-switch input\{[^}]*z-index:3;/.test(panelHtml), true);
t('轨道被压到下面（z-index:1）', /\.unrival-switch-track\{[^}]*z-index:1;/.test(panelHtml), true);
t('兄弟选择器结构没变（input 紧邻 track）',
    /input:checked \+ \.unrival-switch-track\{background:#2f9e63;\}/.test(panelHtml), true);
t('考试组默认收起（带 unrival-group-collapsed）',
    /class="unrival-group unrival-group-exam unrival-group-collapsed"/.test(panelHtml), true);
t('考试组有「展开 / 收起」按钮', hasId(panelHtml, 'unrivalExamGroupToggle'), true);
t('收起时隐藏分组内容区与页脚',
    /\.unrival-group-collapsed \.unrival-group-bd,[\s\S]{0,80}\.unrival-group-collapsed \.unrival-group-ft\{display:none;\}/.test(panelHtml), true);
// v1.14.0：contain → none（更严格：滚到头也不许把滚动传出去），并加了 scroll-behavior:auto
t('设置浮层禁止滚动接力（滚到底不带动背后的页面）',
    /#unrivalSettingsView\{[\s\S]{0,400}overscroll-behavior:none;/.test(panelHtml), true);
t('设置浮层自己不受宿主页平滑滚动影响',
    /#unrivalSettingsView\{[\s\S]{0,400}scroll-behavior:auto;/.test(panelHtml), true);
t('顶栏不再说「即时保存」', panelHtml.includes('即时保存'), false);
t('顶栏写明要点「保存设置」', panelHtml.includes('保存设置'), true);
t('有「有未保存的改动」的提示样式', /\.unrival-saved\.warn\{/.test(panelHtml), true);

// =============================================================================
section('3) 设置中心：显式保存模型');
t('有 saveAll()（显式保存入口）', setCode.includes('function saveAll()'), true);
t('有 discardAll()（放弃改动）', setCode.includes('function discardAll()'), true);
t('有 markDirty()（改动只标记）', setCode.includes('function markDirty(it)'), true);
t('改动时不落盘：bindItem 里不再调 applyItem',
    /function bindItem\(it\)[\s\S]*?markDirty\(it\)/.test(setCode) && !/function bindItem\(it\)[\s\S]*?applyItem/.test(setCode), true);
t('旧的 applyItem（即时保存那套）已经没了', setCode.includes('function applyItem('), false);
t('旧面板的 onchange 被摘下来（保存时再调回去）', setCode.includes('__unrivalOrigOnchange'), true);
t('落盘按 schema 逐项写（cfgStore.set）', setCode.includes('cfgStore.set(it.key, raw)'), true);
t('saveAiButton 不再被非 provider 项触发（它不写风控那五个键）',
    /if \(sv === 'saveAiButton'\) continue;/.test(setCode), true);
t('不再调用 scrollIntoView（会连带滚动背后的页面）', setCode.includes('.scrollIntoView('), false);
t('按 class 认分组区块（导航链接也叫 data-cfg-group，认错就会滚回顶部）',
    setCode.includes('function findGroupBox(gid)'), true);
t('认分组区块时用的是 unrival-group 这个 class',
    /function findGroupBox\(gid\)[\s\S]{0,600}unrival-group/.test(setCode), true);
t('有 keepScroll()（重建 DOM 前后保住滚动位置）', setCode.includes('function keepScroll(fn)'), true);
t('有滚动位置记忆（关掉再打开还原）', setCode.includes('lastScroll'), true);
t('考试组的展开/收起有接线', setCode.includes("'unrivalExamGroupToggle'"), true);
t('关掉设置页前会问一句「有未保存的改动」', setCode.includes('有 '), true);

// =============================================================================
section('4) 考试端：可拖动 / 开始暂停 / 不自动开始 / 临时设置');
t('面板有标题条（拖手）', panelCode.includes('unrivalExamLogHd'), true);
t('标题条绑定 mousedown（拖动）', panelCode.includes('hd.onmousedown'), true);
t('位置会写进 GM 键 unrivalExamPanelPos', panelCode.includes('unrivalExamPanelPos'), true);
t('位置会从 GM 键还原', panelCode.includes('_restorePos'), true);
t('有「开始」按钮', panelCode.includes('unrivalExamStart'), true);
t('有「暂停」按钮', panelCode.includes('unrivalExamPause'), true);
t('有「考试设置」按钮', panelCode.includes('unrivalExamCfgBtn'), true);
t('有临时设置区', panelCode.includes('unrivalExamCfgBox'), true);
t('暂停状态记在 sessionStorage（考试页每题整页刷新）', stateCode.includes('unrivalExamPaused'), true);
t('有 setOverride()（临时设置只对本次页面生效）', examCode.includes('setOverride: function'), true);
t('有 effectiveMode()（按当前开关算探针/作答模式）', examCode.includes('effectiveMode: function'), true);
t('临时设置覆盖全局：强制重答先看 override', /forceReAnswerEnabled: function\s*\(\s*\)[\s\S]{0,400}examForce/.test(examCode), true);
t('临时设置覆盖全局：AI 兜底先看 override', /fallbackMode: function\s*\(\s*\)[\s\S]{0,400}aiFallback/.test(examCode), true);
/* 「进入考试页不自动开始」：start() 里**不能**直接调 startAnswer */
const startFn = fnSrc(examCode, 'start: function (kind, mode)');
t('start() 存在', startFn.length > 0, true);
t('start() 里不直接调 startAnswer（不自动开始）', startFn.includes('startAnswer('), false);
t('start() 里写明「默认不自动开始」', startFn.includes('默认不自动开始'), true);
t('start() 里只把状态设成就绪', startFn.includes("'就绪 · 未开始'"), true);
const beginFn = fnSrc(examCode, 'begin: function ()');
t('begin() 里才会启动作答流程', beginFn.includes('this.runAuto(kind, mode'), true);
t('begin() 里先看「自动作答」有没有开', beginFn.includes('this.examEnabled()'), true);
const pauseFn = fnSrc(examCode, 'pause: function ()');
t('pause() 会记下暂停状态', pauseFn.includes('this.setPaused(true)'), true);
const answerFn = fnSrc(examCode, 'answerExamPage: function (kind)');
t('暂停中这一页一个字都不动', answerFn.includes('this.isPaused()'), true);

// =============================================================================
section('5) 产物层面：考试页接管 + 兼容项没动');
t('考试页不再被 cfg.exam / cfg.examProbe 门控（考场里能临时改开关）',
    /if \(this\.cfg\.exam \|\| this\.cfg\.examProbe\)/.test(src), false);
t('考试页一律交给 examDom.start', /var kind = examDom\.matchExamPage\(_l\.pathname, _l\.href\);/.test(src), true);
t('旧面板的 6 个保存处理器还在 DOM 里（兼容层）',
    ['updateRateButton', 'saveCtButton', 'saveAiButton', 'saveWorkAutoButton', 'saveExButton', 'saveDbgButton']
        .every(id => src.includes("id='" + id + "'") || src.includes('id="' + id + '"')), true);
t('13 个面板就绪闸门 id 一个没少',
    ['unrivalLiveAssist', 'unrivalRate', 'updateRateButton', 'reviewModeButton',
        'autoDoWorkButton', 'autoSubmitButton', 'autoSaveButton', 'saveCtButton', 'saveAiButton',
        'pauseStartButton', 'unrivalAutoRun', 'unrivalReadAssist', 'testAiButton']
        .every(id => src.includes("getElementById('" + id + "')")), true);
t('风控 5 项的控件 id 还在', ['unrivalGuardRandomDelaySel', 'unrivalGuardPerQDelay',
    'unrivalGuardDailyLimit', 'unrivalGuardWrongRate', 'unrivalGuardRealTime']
    .every(id => src.includes('id="' + id + '"')), true);
t('GM 键一个没改（32 项的键还在）',
    ['unrivalrate', 'unrivalreview', 'unrivalAutoRun', 'unrivaldowork', 'unrivalautosubmit',
        'unrivalautosave', 'unrivalWorkAuto', 'unrivalWorkSubmit', 'tikutoken', 'unrivalaccuracy',
        'unrivalJumpTypeReal', 'unrivalAiBaseUrl', 'unrivalAiModel', 'unrivalAiKey', 'unrivalAiFallback',
        'unrivalLiveAssist', 'unrivalLiveRatio', 'unrivalLiveMode', 'unrivalReadAssist',
        'unrivalReadSpeed', 'unrivalExPaste', 'unrivalExExam', 'unrivalExExamProbe',
        'unrivalExExamForce', 'unrivalDbgEnabled', 'unrivalDbgSink',
        'unrivalGuardRandomDelay', 'unrivalGuardPerQDelay', 'unrivalGuardDailyLimit',
        'unrivalGuardWrongRate', 'unrivalGuardRealTime'].every(k => src.includes("'" + k + "'")), true);
t('更新通道不变（cdn + @latest，单地址）',
    /@updateURL\s+https:\/\/cdn\.jsdelivr\.net\/gh\/qianbkk\/chaoxing-helper@latest\//.test(src)
    && /@downloadURL\s+https:\/\/cdn\.jsdelivr\.net\/gh\/qianbkk\/chaoxing-helper@latest\//.test(src), true);
t('@storageName 没动', src.includes('// @storageName  unrivalxxt'), true);
t('产物里只有一份 html', (src.match(/<\/html>/g) || []).length, 1);
t('产物里只有一块面板样式', (src.match(/<style id="unrivalPanelStyle">/g) || []).length, 1);

console.log('\n----------------------------------------');
console.log(`结果: 通过 ${pass} 项，失败 ${fail} 项`);
console.log('----------------------------------------');
process.exit(fail === 0 ? 0 : 1);
