// =============================================================================
// v132-module.test.js —— v1.13.2「修更新通道 + 独立设置页下线 + 设置界面重做」断言
//   ① 版本与构建输入
//   ② 更新通道：换到 fastly.jsdelivr.net（会前进的那个节点），三条铁律仍然成立
//   ③ 独立设置页下线：@match / 分支 / 模块 API / 静态壳 / 「本页设置」小链接，全部清干净
//   ④ 面板能力完整性：能力清单里的每个 id、27 个 data-cfg-key、8 个 data-cfg-group 一个都不能少
//   ⑤ 面板模板串约束：不能出现反引号与 ${}；div 必须配平
// 运行：node tests/v132-module.test.js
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
const meta = fs.existsSync(path.join(root, 'dist', 'chaoxing-helper.meta.js'))
    ? fs.readFileSync(path.join(root, 'dist', 'chaoxing-helper.meta.js'), 'utf8') : '';

// 面板模板（顶层变量 UNRIVAL_PANEL_HTML 的模板串内容）
const pmVar = src.match(/var UNRIVAL_PANEL_HTML = `([\s\S]*?)`;/);
const panelHtml = pmVar ? pmVar[1] : '';

// =============================================================================
section('1) 版本与构建输入');
// v1.13.3 起不再钉死具体版本号（发版不该要求改测试文件）—— 断言「不低于 1.13.2-AI」
t('@version 不低于 1.13.2-AI',
    (src.match(/@version\s+(\d+)\.(\d+)\.(\d+)/) || []).slice(1).join('.').localeCompare('1.13.2', undefined, { numeric: true }) >= 0, true);
['settings.v1.13.2.js', 'panel.v1.13.2.html'].forEach(f =>
    t('构建输入存在：src/modules/' + f, fs.existsSync(path.join(root, 'src', 'modules', f)), true));
t('补丁脚本存在：src/patches/patch-v1.13.2.ps1', fs.existsSync(path.join(root, 'src', 'patches', 'patch-v1.13.2.ps1')), true);
// 上一版的构建输入**不许删**（审计痕迹）
['settings.v1.13.1.js', 'panel.v1.13.1.html'].forEach(f =>
    t('v1.13.1 的构建输入仍在：src/modules/' + f, fs.existsSync(path.join(root, 'src', 'modules', f)), true));
t('能力清单文档在：docs/设置界面能力清单.md',
    fs.existsSync(path.join(root, 'docs', '设置界面能力清单.md')), true);

// =============================================================================
section('2) 更新通道：换到 cdn.jsdelivr.net + @latest（v1.13.7 定型）');
// 背景（2026-12-21 实测，见 src/patches/patch-v1.13.2.ps1 顶部注释）：
//   jsd.onmicrosoft.cn 的 @latest 是毒化缓存（Age 恒 0、EO-Cache-Status HIT、
//   同一小时内返回过 1.11.7 与 1.12.6 —— 会倒退），
//   ⇒ 用户点「检查更新」永远停在 1.12.6。
//
// ⚠️ **v1.13.5 更正**：ref 从 @latest 换成 @main。
//   2026-12-21 16:30 逐节点实测打脸了「@latest 会前进」这个判断：
//   gcore@latest 停在 1.13.2、jsd@latest 停在 1.12.6（而 cdn/fastly/testingcf 已是 1.13.4），
//   官方 purge 刷不到 gcore / 大陆镜像这两层接入 ⇒ 用 @latest 用户永远升不到新版本。
//   @main（分支）有 GitHub webhook 失效机制 ⇒ push 后几分钟内前进。详见
//   src/patches/patch-v1.13.5.ps1 顶部注释与 tests/release-meta.test.js。
const NEW_BASE = 'https://cdn.jsdelivr.net/gh/qianbkk/chaoxing-helper@latest/dist';
const ulLine = (src.split('\n').find((l) => l.includes('@updateURL')) || '');
const dlLine = (src.split('\n').find((l) => l.includes('@downloadURL')) || '');
const ulUrl = ulLine.replace(/^\s*\/\/\s*@updateURL\s+/, '').trim();
const dlUrl = dlLine.replace(/^\s*\/\/\s*@downloadURL\s+/, '').trim();

t('@updateURL 指向 cdn 的 @latest 完整脚本', ulUrl, NEW_BASE + '/chaoxing-helper.user.js');
t('@downloadURL 指向同一个地址（铁律一：单地址，检查与下载不可能错配）', dlUrl, ulUrl);
t('两个字段都存在', !!(ulLine && dlLine), true);
// 铁律二：地址必须会前进
t('用的是 @latest（可变引用 ⇒ 会前进；不可变 tag 钉死后就不再更新）', ulUrl.includes('@latest'), true);
t('没有钉死版本号或 SHA', /@(v?\d+\.\d+(\.\d+)?|[0-9a-f]{7,40})\//.test(ulUrl), false);
t('不用 @main（分支→commit 映射同样滞后，实测 cdn@main 停在 1.13.5）', ulUrl.includes('@main'), false);
// 铁律三：不以「必须能连 GitHub」为前提
t('不依赖 GitHub', /github\.com|githubusercontent\.com/.test(ulUrl), false);
// 回归守卫：不许再指向毒化的大陆镜像
t('不再指向 jsd.onmicrosoft.cn（那个镜像的 @latest 是毒化缓存）', ulUrl.includes('jsd.onmicrosoft.cn'), false);
t('正式版不指向 127.0.0.1', /@updateURL\s+http:\/\/127\.0\.0\.1/.test(src), false);
t('元数据块里的 @updateURL 与脚本一致',
    (meta.match(/@updateURL\s+(\S+)/) || [])[1], ulUrl);
t('元数据块里的 @downloadURL 与脚本一致',
    (meta.match(/@downloadURL\s+(\S+)/) || [])[1], dlUrl);

// =============================================================================
section('3) 独立设置页已下线');
t('@match 不再覆盖 jsDelivr 上的仓库路径',
    src.includes('// @match        *://*.jsdelivr.net/gh/qianbkk/chaoxing-helper*'), false);
// 只认**代码形态**（函数调用 / 函数定义 / 变量声明 / 类名）——
// 注释里提到这些名字是正常的说明文字，不算残留。
['settingsCenter.isStandalonePage', 'settingsCenter.initStandalone',
    'settingsCenter.openStandalone', 'settingsCenter.standaloneUrl',
    'function isStandalonePage(', 'function initStandalone(',
    'function openStandalone(', 'function standaloneUrl(',
    'var STANDALONE_BASE', 'var STANDALONE_FILE',
    'unrival-standalone', 'unrivalOpenSettingsLocal'].forEach(k =>
    t('产物里没有 ' + k, src.includes(k), false));
t('产物里没有独立页分支', src.includes('if (settingsCenter.isStandalonePage()) {'), false);
t('仓库根的 settings.html 静态壳已删除', fs.existsSync(path.join(root, 'settings.html')), false);
// 面板上仍然有唯一的设置入口
t('面板上有设置入口 unrivalOpenSettings', panelHtml.includes('id="unrivalOpenSettings"'), true);
t('设置入口在本页展开（toggle）而不是新开标签',
    /getElementById\(OPEN_ID\)[\s\S]{0,200}?toggle\(\)/.test(src), true);

// =============================================================================
section('4) 面板能力完整性（一个都不能少）');
// 4.1 面板就绪闸门靠的 13 个 id（htmlHook）
const GATE_IDS = [
    'unrivalLiveAssist', 'unrivalRate', 'updateRateButton', 'reviewModeButton',
    'autoDoWorkButton', 'autoSubmitButton', 'autoSaveButton', 'saveCtButton', 'saveAiButton',
    'pauseStartButton', 'unrivalAutoRun', 'unrivalReadAssist', 'testAiButton'
];
GATE_IDS.forEach(id => t('闸门 id 在产物里被引用：' + id, src.includes("getElementById('" + id + "')"), true));

// 4.2 27 项设置各自的控件 id（schema 的 id 字段）
const ITEM_IDS = [
    'unrivalRate', 'reviewModeButton', 'unrivalAutoRun',
    'autoDoWorkButton', 'autoSubmitButton', 'autoSaveButton', 'unrivalWorkAuto', 'unrivalWorkSubmit',
    'unrivalCtToken', 'unrivalAccuracy', 'unrivalJumpType',
    'unrivalAiProviderName', 'unrivalAiBaseUrl', 'unrivalAiModel', 'unrivalAiKey', 'unrivalAiFallback',
    'unrivalLiveAssist', 'unrivalLiveRatio', 'unrivalLiveMode',
    'unrivalReadAssist', 'unrivalReadSpeed',
    'unrivalExExam', 'unrivalExExamProbe', 'unrivalExExamForce', 'unrivalExPaste',
    'unrivalDbgEnabled', 'unrivalDbgSink'
];
ITEM_IDS.forEach(id => t('设置项控件 id 在面板里存在：' + id, panelHtml.includes('id="' + id + '"'), true));

// 4.3 其余能力清单里出现的 id
const OTHER_IDS = [
    // 运行视图
    'pauseToggleButton', 'pauseStatusText', 'clearLogButton', 'videoTimeButton', 'backGround',
    'unrivalTitle', 'unrivalVer', 'onlineNum', 'result', 'log', 'joblist', 'unrivalCfgSummary',
    // 设置中心骨架
    'unrivalSettingsView', 'unrivalSettingsNav', 'unrivalCfgSavedAt',
    'unrivalCloseSettings', 'unrivalCfgIo', 'unrivalCfgText',
    // 导入导出
    'unrivalCfgExport', 'unrivalCfgImport', 'unrivalCfgDoImport', 'unrivalCfgCopy',
    'unrivalCfgIoClose', 'unrivalCfgReset',
    // AI 供应商
    'unrivalAiProviderSel', 'addAiProviderButton', 'delAiProviderButton', 'testAiButton', 'aiStatusText',
    // 隐藏兼容层
    'updateRateButton', 'saveCtButton', 'saveAiButton', 'saveWorkAutoButton', 'saveExButton',
    'saveDbgButton', 'fuckMeModeButton',
    // 状态文本与两个 iframe 面板
    'ctStatusText', 'workAutoStatusText', 'exStatusText', 'dbgStatusText',
    'videoTime', 'videoTimeContent', 'workPanel', 'frame_content'
];
OTHER_IDS.forEach(id => t('能力 id 在面板里存在：' + id, panelHtml.includes('id="' + id + '"'), true));

// 4.4 27 项设置都要有 data-cfg-key
const CFG_KEYS = [
    'rate', 'review', 'autoRun',
    'doWork', 'autoSubmit', 'autoSave', 'workAuto', 'workSubmit',
    'ctToken', 'accuracy', 'jumpType',
    'aiProviderName', 'aiBaseUrl', 'aiModel', 'aiKey', 'aiFallback',
    'liveAssist', 'liveRatio', 'liveMode',
    'readAssist', 'readSpeed',
    'exExam', 'exExamProbe', 'exExamForce', 'exPaste',
    'dbgEnabled', 'dbgSink'
];
CFG_KEYS.forEach(k => t('设置项 ' + k + ' 有 data-cfg-key', panelHtml.includes('data-cfg-key="' + k + '"'), true));
// v1.13.4：27 → 32（新增 5 个风控开关，默认全关；旧 27 个 key 逐字未变，上面的逐条断言盯着）
t('data-cfg-key 一共 36 个（v1.15.0：+aiTimeout +examSource +examSourceFail +examSourceBreak）', countOf(panelHtml, 'data-cfg-key="'), 36);

// 4.5 8 个分组都要有 data-cfg-group
const GROUPS = ['play', 'bank', 'ai', 'quiz', 'live', 'read', 'exam', 'dev'];
GROUPS.forEach(g => t('分组 ' + g + ' 有 data-cfg-group', panelHtml.includes('data-cfg-group="' + g + '"'), true));

// 4.6 JS 写死的 class 名，样式必须由面板提供
['unrival-chip', 'unrival-saved', 'unrival-status', 'unrival-clickable', 'unrival-arrow',
    'unrival-collapsed'].forEach(c => t('面板里有 .' + c + ' 的样式定义', panelHtml.includes('.' + c), true));
// 设置项文案容器：标题 / 说明 / 单位三套类名至少各有一个
t('面板里有设置项标题的类名（.unrival-switch-label 或 .unrival-cfg-title）',
    panelHtml.includes('.unrival-switch-label') || panelHtml.includes('.unrival-cfg-title'), true);
t('面板里有设置项说明的类名（.unrival-switch-desc 或 .unrival-cfg-desc）',
    panelHtml.includes('.unrival-switch-desc') || panelHtml.includes('.unrival-cfg-desc'), true);
t('面板里有设置项单位的类名（.unrival-cfg-unit）', panelHtml.includes('.unrival-cfg-unit'), true);
// 桌面端两栏不许换行（v1.11.4 踩过的坑）
t('左右两栏是 nowrap（不换行）', /\.unrival-mainrow[^{]*\{[^}]*flex-wrap\s*:\s*nowrap/.test(panelHtml), true);

// =============================================================================
section('5) 面板模板串的技术约束');
t('面板里没有反引号', panelHtml.indexOf('`') < 0, true);
t('面板里没有 ${', panelHtml.indexOf('${') < 0, true);
// 产物里的模板体是配平的（外层 row 的开标签在基线里、闭标签在面板文件末尾）
const tOpen = countOf(panelHtml, '<div');
const tClose = countOf(panelHtml, '</div>');
t('模板体的 div 配平', tClose - tOpen, 0);
// 构建输入文件本身：闭标签比开标签多 1 个（那个多出来的是关闭外层 row 的）
const panelSrc = fs.readFileSync(path.join(root, 'src', 'modules', 'panel.v1.13.2.html'), 'utf8');
const sOpen = countOf(panelSrc, '<div');
const sClose = countOf(panelSrc, '</div>');
t('构建输入的 div 多闭 1 个（外层 row 在本文件之外打开）', sClose - sOpen, 1);
t('构建输入里没有反引号', panelSrc.indexOf('`') < 0, true);
t('构建输入里没有 ${', panelSrc.indexOf('${') < 0, true);

// =============================================================================
console.log('----------------------------------------');
console.log('结果: 通过 ' + pass + ' 项，失败 ' + fail + ' 项');
console.log('----------------------------------------');
process.exit(fail === 0 ? 0 : 1);
