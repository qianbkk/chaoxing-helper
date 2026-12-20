// =============================================================================
// v126-module.test.js —— v1.12.6「面板可用性改造」断言
//   ① 版面：四个老按钮改成开关、按钮分组、说明分层、主按钮唯一
//   ② 样式：新增的 CSS 类都在，bootstrap 压不住主按钮（.btn.unrival-primary）
//   ③ 行为：开关的存储键 / 运行时全局 / 日志文案与改造前等价（沙箱跑一遍）
//   ④ 不变量：一级区块顺序、面板标题原文、右栏职责、第二页面板没被误伤
// 运行：node tests/v126-module.test.js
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

if (!fs.existsSync(file)) {
    console.error('找不到发布件: ' + file + '\n请先运行 pwsh -File src/build.ps1');
    process.exit(1);
}
const src = fs.readFileSync(file, 'utf8');

// 章节列表页的面板 HTML（产物里是模板串，第二个反引号分号处结束）
// v1.13.1 起模板被抽成顶层变量 UNRIVAL_PANEL_HTML —— 两种形态都要能取到
const pmVar = src.match(/var UNRIVAL_PANEL_HTML = `([\s\S]*?)`;/);
const pmOld = src.match(/_d\.getElementsByTagName\("html"\)\[0\]\.innerHTML = `([\s\S]*?)`;/);
const pm = pmVar || pmOld;
t('能定位到章节列表页的面板 HTML', !!pm, true);
const panelHtml = pm ? pm[1] : '';
const inPanel = (s) => (panelHtml.match(new RegExp(s, 'g')) || []).length;

// =============================================================================
section('1) 版本与构建输入');
t('@version 为 1.13.1-AI', src.includes('// @version      1.13.1-AI'), true);
t('旧的 1.12.5 版本号已不存在', src.includes('// @version      1.12.5-AI'), false);
t('面板源码是独立的构建输入', fs.existsSync(path.join(root, 'src', 'modules', 'panel.v1.12.6.html')), true);
t('补丁脚本存在', fs.existsSync(path.join(root, 'src', 'patches', 'patch-v1.12.6.ps1')), true);

// =============================================================================
section('2) 四个老按钮改成开关（id 不变、行为等价）');
const OLD_TOGGLES = ['reviewModeButton', 'autoDoWorkButton', 'autoSubmitButton', 'autoSaveButton'];
OLD_TOGGLES.forEach(id => {
    t('面板里还有 ' + id, panelHtml.includes('id="' + id + '"'), true);
    t(id + ' 已经是 checkbox', new RegExp('<input type="checkbox" id="' + id + '">').test(panelHtml), true);
    t(id + ' 不再是 btn 按钮', panelHtml.includes('id="' + id + '" class="btn'), false);
    t(id + ' 套着 .unrival-switch 样式', new RegExp('<label class="unrival-switch">\\s*<input type="checkbox" id="' + id + '">').test(panelHtml), true);
});
t('四个开关都绑定了 onchange', OLD_TOGGLES.every(id => src.includes("_d.getElementById('" + id + "').onchange = function () {")), true);
t('四个开关都不再绑 onclick', OLD_TOGGLES.every(id => !src.includes("_d.getElementById('" + id + "').onclick = function () {")), true);
t('老写法「靠 class 全等比较判开关」已消失', src.includes("getAttribute('class') == 'btn btn-default'"), false);
t('新写法用 this.checked 判开关', src.includes('if (this.checked) {'), true);
t('状态回填改成回填 .checked', src.includes("_d.getElementById('reviewModeButton').checked = (_w.top.unrivalReviewMode == '1');"), true);
t('状态回填覆盖四个开关', ['reviewModeButton', 'autoDoWorkButton', 'autoSubmitButton', 'autoSaveButton']
    .every(id => src.includes("_d.getElementById('" + id + "').checked = (")), true);
t('状态回填不再改 class', src.includes("setAttribute('class', ['btn btn-default',"), false);

// =============================================================================
section('3) 按钮分组与说明分层');
t('不再有 &nbsp;|&nbsp; 文本分隔符', inPanel('&nbsp;\\|&nbsp;'), 0);
t('有按钮组样式 .unrival-actions', src.includes('.unrival-actions {'), true);
t('按钮组用 gap 排间距', src.includes('.unrival-actions { display:flex; flex-wrap:wrap; align-items:center; gap:8px; }'), true);
t('有说明文字样式 .unrival-hint', src.includes('.unrival-hint {'), true);
t('有面板引导句样式 .unrival-lead', src.includes('.unrival-lead {'), true);
t('有分组小标题样式 .unrival-subhead', src.includes('.unrival-subhead {'), true);
t('有开关样式 .unrival-switch', src.includes('.unrival-switch {'), true);
t('有开关滑块样式 .unrival-switch-box', src.includes('.unrival-switch-box {'), true);
t('有开关说明样式 .unrival-switch-desc', src.includes('.unrival-switch-desc {'), true);
t('有状态行样式 .unrival-status', src.includes('.unrival-status {'), true);
// v1.13.0：设置中心有 8 个分组，每组一句引导句（播放/题库/AI/章节测验/
// 直播/阅读/考试端/高级与调试）
t('引导句出现 8 次（设置中心 8 个分组各一句）', inPanel('class="unrival-lead"'), 8);
// v1.13.0：改成「改动即时保存」，所以引导句要写明这一点 —— 不能笼统说「不用点保存」
t('顶部引导句写明改动即时保存', panelHtml.includes('即时保存'), true);
t('引导句不再说「倍速要另外点保存」（已经改成即时保存）', panelHtml.includes('倍速要另外点「保存倍速」'), false);
t('开关说明出现多次', inPanel('unrival-switch-desc') >= 8, true);
t('主按钮样式写成 .btn.unrival-primary（压得住 bootstrap）', src.includes('.btn.unrival-primary {'), true);
// v1.13.0：界面上只剩 1 个可见主按钮（设置中心的「返回运行面板」）；
// 旧面板那 6 个保存按钮作为「即时保存的兼容层」留在 DOM 里，但不再显示。
t('可见主按钮只有 1 个（返回运行面板）', inPanel('class="btn btn-default unrival-primary"'), 1);
t('旧保存按钮 6 个仍在 DOM 里（作为即时保存的兼容层）',
    ['updateRateButton', 'saveCtButton', 'saveAiButton', 'saveWorkAutoButton', 'saveExButton', 'saveDbgButton']
        .every(id => panelHtml.includes("id='" + id + "'")), true);
t('旧保存按钮所在的兼容层是隐藏的', panelHtml.includes('class="unrival-legacy-save" style="display:none;"'), true);
// —— 「后台挂机」：产物里 backGround 恒为 0 ⇒ 那个按钮运行时永远不显示，
//    所以它必须**默认隐藏**，文案也不能说成「装了那个脚本就会出现」。
t('未接通的「后台挂机」入口默认隐藏', /id='fuckMeModeButton'[^>]*style="display:none;"/.test(panelHtml), true);
t('「后台挂机」文案写明当前版本没有接通', panelHtml.includes('当前版本没有接通'), true);
t('没有夸大成「装了脚本就会出现」', panelHtml.includes('没装那个脚本时这个按钮不显示'), false);

// =============================================================================
section('4) 不变量：区块顺序、标题原文、右栏职责');
// v1.13.0：运行视图（运行日志 + 任务列表）在前，设置中心 8 个分组在后
const HEADS = [
    '运行日志', '任务列表', '播放与刷课', '题库', 'AI 接口',
    // v1.13.1：「考试端」改名「考试」（本脚本只管网页端，App 客户端的考试不在范围内）
    '章节测验与作业', '直播任务点', '阅读助手', '考试', '高级与调试'
];
const idx = HEADS.map(h => panelHtml.indexOf('<div class="panel-heading">' + h + '</div>'));
HEADS.forEach((h, i) => t('存在区块：' + h, idx[i] > 0, true));
for (let i = 1; i < idx.length; i++) {
    t('顺序正确：' + HEADS[i - 1] + ' 在 ' + HEADS[i] + ' 之前', idx[i - 1] < idx[i], true);
}
t('高级与调试后面只剩两个默认隐藏面板', panelHtml.indexOf('<div class="panel-heading">学习进度</div>') > idx[9], true);
t('章节测试面板保留在最后', panelHtml.indexOf('<div class="panel-heading">章节测试</div>') >
    panelHtml.indexOf('<div class="panel-heading">学习进度</div>'), true);
t('运行日志面板里没有开始/继续按钮', panelHtml.slice(idx[0], idx[1]).includes('pauseStartButton'), false);
t('运行日志面板里没有暂停按钮', panelHtml.slice(idx[0], idx[1]).includes('pauseToggleButton'), false);
t('运行控制面板排在任务列表之后（右栏在主栏右边）',
    panelHtml.indexOf('<div class="panel panel-primary" id="runCtlPanel">') > idx[1], true);
t('右栏仍是运行控制面板', src.includes('class="panel panel-primary" id="runCtlPanel"'), true);
t('右栏仍只有开始/继续 + 暂停', (panelHtml.match(/id='pause(Start|Toggle)Button'/g) || []).length, 2);
t('题库与 AI 仍然各存各的', src.includes("id='saveCtButton'") && src.includes("id='saveAiButton'"), true);
t('面板 HTML 标签闭合平衡', (panelHtml.match(/<div\b/g) || []).length, (panelHtml.match(/<\/div>/g) || []).length);
t('面板 HTML 里没有 ${ 或反引号', /\$\{|\`/.test(panelHtml), false);

// —— 第二页面板（挂机小助手页）没被误伤 ——
t('第二页面板还在（col-md-6 col-md-offset-3）', (src.match(/col-md-6 col-md-offset-3/g) || []).length, 1);
t('两页面板各一个 </html>', (src.match(/<\/html>/g) || []).length, 2);
t('第二页的「任务列表」面板还在', (src.match(/<div class="panel-heading">任务列表<\/div>/g) || []).length, 2);

// =============================================================================
section('5) 沙箱：开关的行为与改造前等价');
const TS = src.indexOf("_d.getElementById('reviewModeButton').onchange = function () {");
const TE = src.indexOf("_d.getElementById('videoTimeButton').onclick = function () {");
t('能定位到四个开关的处理器', TS > 0 && TE > TS, true);
const toggleCode = src.slice(TS, TE);

function makeToggleSandbox() {
    const st = {};
    const logs = [];
    const els = {};
    ['reviewModeButton', 'autoDoWorkButton', 'autoSubmitButton', 'autoSaveButton'].forEach(id => {
        els[id] = { id: id, checked: false, onchange: null };
    });
    const _d = { getElementById: (id) => (id in els ? els[id] : null) };
    const _w = { top: null };
    _w.top = _w;
    const GM_setValue = (k, v) => { st[k] = v; };
    const factory = new Function('_d', '_w', 'logs', 'GM_setValue', toggleCode + '\nreturn _d;');
    factory(_d, _w, { addLog: (m, c) => logs.push([m, c]) }, GM_setValue);
    return { els: els, st: st, logs: logs, win: _w };
}

// 5.1 复习模式
{
    const h = makeToggleSandbox();
    h.els.reviewModeButton.checked = true;
    h.els.reviewModeButton.onchange.call(h.els.reviewModeButton);
    t('复习模式开：写 unrivalreview=1', h.st.unrivalreview, '1');
    t('复习模式开：运行时全局置 1', h.win.top.unrivalReviewMode, '1');
    t('复习模式开：日志文案逐字保留', h.logs[0][0], '[设置] 复习模式已开启：遇到已完成的视频任务不会跳过');
    h.els.reviewModeButton.checked = false;
    h.els.reviewModeButton.onchange.call(h.els.reviewModeButton);
    t('复习模式关：写 unrivalreview=0', h.st.unrivalreview, '0');
    t('复习模式关：运行时全局置 0', h.win.top.unrivalReviewMode, '0');
    t('复习模式关：日志文案逐字保留', h.logs[1][0], '[设置] 复习模式已关闭：遇到已完成的视频任务会自动跳过');
}
// 5.2 章节测试自动作答
{
    const h = makeToggleSandbox();
    h.els.autoDoWorkButton.checked = true;
    h.els.autoDoWorkButton.onchange.call(h.els.autoDoWorkButton);
    t('自动答题开：写 unrivaldowork=1', h.st.unrivaldowork, '1');
    t('自动答题开：运行时全局置 1', h.win.top.unrivalDoWork, '1');
    t('自动答题开：日志文案逐字保留', h.logs[0][0], '[设置] 章节测试自动作答已开启');
    h.els.autoDoWorkButton.checked = false;
    h.els.autoDoWorkButton.onchange.call(h.els.autoDoWorkButton);
    t('自动答题关：写 unrivaldowork=0', h.st.unrivaldowork, '0');
    t('自动答题关：日志文案逐字保留', h.logs[1][0], '[设置] 章节测试自动作答已关闭');
}
// 5.3 自动提交
{
    const h = makeToggleSandbox();
    h.els.autoSubmitButton.checked = true;
    h.els.autoSubmitButton.onchange.call(h.els.autoSubmitButton);
    t('自动提交开：写 unrivalautosubmit=1', h.st.unrivalautosubmit, '1');
    t('自动提交开：运行时全局置 1', h.win.top.unrivalAutoSubmit, '1');
    h.els.autoSubmitButton.checked = false;
    h.els.autoSubmitButton.onchange.call(h.els.autoSubmitButton);
    t('自动提交关：写 unrivalautosubmit=0', h.st.unrivalautosubmit, '0');
}
// 5.4 自动保存
{
    const h = makeToggleSandbox();
    h.els.autoSaveButton.checked = true;
    h.els.autoSaveButton.onchange.call(h.els.autoSaveButton);
    t('自动保存开：写 unrivalautosave=1', h.st.unrivalautosave, '1');
    t('自动保存开：运行时全局置 1', h.win.top.unrivalAutoSave, '1');
    h.els.autoSaveButton.checked = false;
    h.els.autoSaveButton.onchange.call(h.els.autoSaveButton);
    t('自动保存关：写 unrivalautosave=0', h.st.unrivalautosave, '0');
    t('自动保存关：运行时全局置 0', h.win.top.unrivalAutoSave, '0');
    t('自动保存关：日志文案逐字保留', h.logs[1][0], '[设置] 不符合提交标准的章节测试不自动保存，请自行操作');
}
// 5.5 日志文案在产物里各只出现一次（v112 也在盯，这里再钉一遍）
t('「复习模式已开启」只出现一次', (src.match(/'\[设置\] 复习模式已开启/g) || []).length, 1);
t('「章节测试自动作答已开启」只出现一次', (src.match(/'\[设置\] 章节测试自动作答已开启/g) || []).length, 1);
t('日志都带合法标签前缀', (src.match(/logs\.addLog\('\[设置\]/g) || []).length >= 8, true);

// =============================================================================
section('6) 其它控件 id 全部保留');
['unrivalRate', 'updateRateButton', 'videoTimeButton', 'backGround', 'fuckMeModeButton',
    'unrivalAutoRun', 'unrivalCtToken', 'unrivalAccuracy', 'unrivalJumpType', 'ctStatusText',
    'unrivalAiBaseUrl', 'unrivalAiModel', 'unrivalAiKey', 'aiStatusText', 'unrivalWorkAuto',
    'unrivalWorkSubmit', 'workAutoStatusText', 'unrivalExPaste', 'unrivalExExam',
    'unrivalExExamProbe', 'unrivalReadAssist', 'unrivalReadSpeed', 'unrivalLiveAssist',
    'unrivalLiveRatio', 'unrivalLiveMode', 'exStatusText', 'unrivalDbgEnabled', 'unrivalDbgSink',
    'dbgStatusText', 'clearLogButton', 'log', 'result', 'joblist'
].forEach(id => t('控件 id 保留：' + id, panelHtml.includes('id="' + id + '"') || panelHtml.includes("id='" + id + "'"), true));

console.log('\n----------------------------------------');
console.log(`结果: 通过 ${pass} 项，失败 ${fail} 项`);
console.log('----------------------------------------');
process.exit(fail === 0 ? 0 : 1);
