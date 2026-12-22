// =============================================================================
// v139-module.test.js —— v1.13.9「考试端分层 + 续跑 + 人话日志 + 只留真影响项」断言
//   ① 版本与构建输入
//   ② 分层四件套（状态层 / 设置层 / 面板层 / 业务层）都在、挂载点唯一
//   ③ 状态层**纯逻辑单测**（身份判定 / 已授权开始 / 暂停 / 计数）
//   ④ 设置层：schema 只有三项，且**只有真影响答题结果的**
//   ⑤ 面板层：一个主按钮 / 日志默认 5 条 / 设置区按 schema 渲染
//   ⑥ 业务层：续跑分支 / 进考试前的页面也挂面板 / 探针改 URL 触发 / 日志人话
//   ⑦ 产物层面：三个状态键都在
// 运行：node tests/v139-module.test.js
// =============================================================================
const fs = require('fs');
const path = require('path');
const { versionOf, cmpVersion, sliceModule } = require('./helpers/panel');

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

// =============================================================================
section('1) 版本与构建输入');
t('@version 不低于 1.13.9', cmpVersion(versionOf(src), [1, 13, 9]) >= 0, true);
t('@version 当前值', /@version\s+(\S+)/.exec(src)[1], '1.14.1-AI');
['src/modules/examstate.v1.13.9.js', 'src/modules/examsettings.v1.14.0.js',
    'src/modules/exampanel.v1.14.0.js', 'src/modules/exam.v1.14.0.js',
    'src/modules/examinfo.v1.14.0.js', 'src/modules/sources.v1.14.0.js',
    'src/modules/settings.v1.14.0.js', 'src/modules/panel.v1.14.0.html',
    'src/modules/cfg.v1.13.9.js', 'src/patches/patch-v1.14.0.ps1'].forEach(f =>
    t('构建输入存在：' + f, fs.existsSync(path.join(root, f.replace(/\//g, path.sep))), true));
t('构建脚本已接入 v1.14.0', fs.readFileSync(path.join(root, 'src', 'build.ps1'), 'utf8').includes('patch-v1.14.0.ps1'), true);

// =============================================================================
section('2) 分层四件套');
const stateCode = sliceModule(src, '考试状态');
const cfgLayerCode = sliceModule(src, '考场临时设置');
const panelCode = sliceModule(src, '考场面板');
const examCode = sliceModule(src, '考试端');

/* 去掉注释（只看真代码） */
function stripComments(text) {
    return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

t('状态层挂到 window.unrivalExamState', stateCode.includes('window.unrivalExamState = api'), true);
t('设置层挂到 window.unrivalExamSettings', cfgLayerCode.includes('window.unrivalExamSettings = api'), true);
t('面板层挂到 window.unrivalExamPanel', panelCode.includes('window.unrivalExamPanel = panel'), true);
t('四个挂载点在产物里各出现一次',
    ['window.unrivalExamState = api', 'window.unrivalExamSettings = api', 'window.unrivalExamPanel = panel']
        .every(m => (src.split(m).length - 1) === 1), true);
t('业务层不自己建面板 DOM（面板搬走了）', /panel:\s*\{\s*\n\s*init:\s*function/.test(examCode), true);
t('业务层通过 hooks 回调给面板层', examCode.includes('EXAM_PANEL_HOOKS'), true);
t('面板层不认识考试（没有 examDom 字样）', panelCode.includes('examDom'), false);
t('状态层不认识 DOM（没有 document.）', stateCode.includes('document.'), false);
t('设置层不认识 DOM（没有 document.）', cfgLayerCode.includes('document.'), false);

// =============================================================================
section('3) 状态层：纯逻辑单测（同一场 / 换一场 / 暂停 / 计数）');
/* 沙箱：注入假的 sessionStorage 与 window.location，然后跑状态模块 */
const store = {};
globalThis.sessionStorage = {
    getItem: k => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: k => { delete store[k]; },
    clear: () => { for (const k in store) delete store[k]; }
};
globalThis.window = { location: { search: '?tId=111&id=222&courseId=9&classId=8' } };
(0, eval)(stateCode);
const ST = globalThis.unrivalExamState || (globalThis.window && globalThis.window.unrivalExamState);
t('状态层在沙箱里可用', !!ST, true);

t('身份解析：tId / id / courseId / classId', ST.identity('?tId=111&id=222&courseId=9&classId=8'), '111|222|9|8');
t('身份解析：没有 tId 时留空', ST.identity('?courseId=9&classId=8'), '||9|8');
t('同一场考试（四个字段都一样）算同一场', ST.isSameExam('111|222|9|8', '111|222|9|8'), true);
t('考试 ID 不同 = 另一场', ST.isSameExam('111|222|9|8', '333|444|9|8'), false);
t('答卷号不同 = 又开了一场', ST.isSameExam('111|222|9|8', '111|555|9|8'), false);
t('入口页没有考试 ID ⇒ 先当同一场（靠答题页那一侧把关）', ST.isSameExam('||9|8', '111|222|9|8'), true);

/* 已授权开始 */
store['unrivalExamStarted'] = '';
t('没点过开始 ⇒ 没授权', ST.isStarted(), false);
ST.setStarted();
t('点过开始 ⇒ 同一场考试里认得出来', ST.isStarted(), true);
t('「已授权开始」落在 sessionStorage', !!store['unrivalExamStarted'], true);
t('「已授权开始」带身份与时间戳', /^\d+\|\d+\|\d+\|\d+#\d+$/.test(store['unrivalExamStarted']), true);
/* 换一场考试 */
globalThis.window.location.search = '?tId=333&id=444&courseId=9&classId=8';
t('换一场考试 ⇒ 不认（不会自动开跑）', ST.isStarted(), false);
globalThis.window.location.search = '?tId=111&id=222&courseId=9&classId=8';
t('换回原来那场 ⇒ 仍然认得', ST.isStarted(), true);
/* 时间窗 */
const old = store['unrivalExamStarted'];
store['unrivalExamStarted'] = old.split('#')[0] + '#' + (Date.now() - 5 * 3600 * 1000);
t('超过 4 小时 ⇒ 视为过期（隔天开新考试不会误续跑）', ST.isStarted(), false);
store['unrivalExamStarted'] = old;

/* 暂停 */
t('默认不暂停', ST.isPaused(), false);
ST.setPaused(true);
t('暂停后认得出来', ST.isPaused(), true);
t('暂停状态落在 sessionStorage', store['unrivalExamPaused'], '1');
ST.setPaused(false);
t('取消暂停', ST.isPaused(), false);

/* 已答题数 */
t('计数从 0 开始', ST.doneCount(), 0);
t('累加 3 题', ST.addDone(3), 3);
t('再累加 2 题', ST.addDone(2), 5);
t('计数落在 sessionStorage', store['unrivalExamDone'], '5');
/* 换一场考试 ⇒ 计数归零 */
ST.setStarted();
globalThis.window.location.search = '?tId=999&id=1000&courseId=9&classId=8';
ST.setStarted();
t('换一场考试 ⇒ 已答题数归零', ST.doneCount(), 0);

// =============================================================================
section('4) 设置层：只有真正影响答题结果的项（v1.14.0 起从 3 项扩到 8 项）');
t('schema 恰好八项', cfgLayerCode.split("key: '").length - 1, 8);
t('① 自动作答', cfgLayerCode.includes("key: 'exam'"), true);
t('② 强制重答', cfgLayerCode.includes("key: 'examForce'"), true);
t('③ AI 答不上时怎么办', cfgLayerCode.includes("key: 'aiFallback'"), true);
t('④ 先查什么（题库 / AI 顺序）', cfgLayerCode.includes("key: 'examSource'"), true);
t('⑤ 连着失败几次就跳过', cfgLayerCode.includes("key: 'examSourceFail'"), true);
t('⑥ 跳过多长时间', cfgLayerCode.includes("key: 'examSourceBreak'"), true);
t('⑦ 随机抖动（考试端也生效了）', cfgLayerCode.includes("key: 'guardRandomDelay'"), true);
t('⑧ 每题间隔（考试端也生效了）', cfgLayerCode.includes("key: 'guardPerQDelay'"), true);
t('复制粘贴不进考场（不影响自动作答）', cfgLayerCode.includes('examPaste'), false);
t('DOM 探针不进考场（对答题零影响）', cfgLayerCode.includes('examProbe'), false);
t('设置项都有中文标签', /label: '自动作答'/.test(cfgLayerCode) && /label: '强制重答'/.test(cfgLayerCode), true);
t('每项都有说明', (cfgLayerCode.match(/desc: '/g) || []).length >= 8, true);

// =============================================================================
section('5) 面板层：简洁 + schema 驱动');
t('主按钮只有两个（开始/暂停），按状态只显示一个', panelCode.includes("bS.style.display = (st === 'running') ? 'none' : ''"), true);
t('暂停键在运行态才显示', panelCode.includes("bP.style.display = (st === 'running') ? '' : 'none'"), true);
t('继续时主按钮文案是「继续作答」', panelCode.includes("'继续作答'"), true);
t('日志默认只留最近 3 条（v1.14.0 瘦身：5 → 3）', panelCode.includes('LOG_KEEP = 3'), true);
t('有「全部日志」开关', panelCode.includes('unrivalExamLogToggle'), true);
t('设置区按 schema 渲染（不再手写 checkbox）', panelCode.includes('this.hooks.schema'), true);
t('设置区有状态区（状态大字 + 提示 + 进度）',
    panelCode.includes('unrivalExamState') && panelCode.includes('unrivalExamHint') && panelCode.includes('unrivalExamProgress'), true);
t('面板仍然可拖动（位置存 GM 键）', panelCode.includes('unrivalExamPanelPos'), true);
t('探针结果复制按钮还在', panelCode.includes('unrivalExamProbeCopy'), true);

// =============================================================================
section('6) 业务层：续跑 / 进考试前的页面 / 人话日志');
t('start() 会看「这场是不是已经点过开始」', examCode.includes('if (this.isStarted())'), true);
t('续跑时走 runAuto（不是让用户再点一次）', /isStarted\(\)\)\s*\{[\s\S]{0,400}runAuto\(/.test(examCode), true);
t('runAuto() 里真正启动作答', examCode.includes('this.startAnswer(kind)'), true);
t('begin() 会记下「已授权开始」', examCode.includes('this.setStarted()'), true);
t('pause() 会记下暂停', examCode.includes('this.setPaused(true)'), true);
t('考试入口页被识别（examEntry）', examCode.includes("return 'examEntry'"), true);
t('考试说明页被识别（examNotes）', examCode.includes("return 'examNotes'"), true);
t('入口页/说明页只挂面板、不作答', examCode.includes("kind === 'examEntry' || kind === 'examNotes'"), true);
t('探针改成网址触发（?unrivalprobe=1）', examCode.includes('unrivalprobe=1'), true);
t('日志没有「考试端：」前缀', examCode.includes('[答题] 考试端：'), false);
t('日志没有内部策略名', examCode.includes("'策略："), false);
t('日志没有 markdown 星号', stripComments(examCode).includes('**'), false);
t('切屏提醒改成人话（仍含「强制收卷」）', examCode.includes('强制收卷'), true);

// =============================================================================
section('7) 产物层面：三个状态键');
['unrivalExamPaused', 'unrivalExamStarted', 'unrivalExamDone'].forEach(k =>
    t('状态键存在：' + k, src.includes("'" + k + "'"), true));
t('面板位置键还在', src.includes('unrivalExamPanelPos'), true);
t('全局 GM 键一个都没少', ['unrivalExExam', 'unrivalExExamProbe', 'unrivalExExamForce', 'unrivalExPaste',
    'unrivalGuardRandomDelay', 'unrivalGuardPerQDelay', 'unrivalGuardDailyLimit',
    'unrivalGuardWrongRate', 'unrivalGuardRealTime'].every(k => src.includes("'" + k + "'")), true);

console.log('\n结果: ' + (fail === 0 ? '通过' : '失败') + ' ' + (pass + fail) + ' 项，失败 ' + fail + ' 项');
if (fail) process.exit(1);
