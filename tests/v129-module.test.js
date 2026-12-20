// tests/v129-module.test.js —— v1.12.9「失败原因可见 + 兜底可配 + 多供应商」断言
// 运行：node tests/v129-module.test.js
//
// 【背景】
//   2026-12-20 第 4 轮真机复测（v1.12.8 装进 ScriptCat 跑）查出三件事，v1.12.9 逐条处理：
//
//     H. **「AI 答不上」的真实原因只在服务端，日志却什么都不说** ——
//        那次 MiniMax 返回的是 **HTTP 429 / 错误码 2056「已达到 Token Plan 用量上限」**
//        （账号额度用尽；不是网络断、不是脚本坏、不是模型名错）。
//        但考试端日志只写「未能作答」四个字 —— 失败原因在 write() 里被丢掉了。
//        ⇒ v1.12.9 把**状态码 + 服务端文案**一路透传到日志。
//     I. **AI 不可用时的兜底会覆盖已答对的题** ——
//        旧兜底是「只选第一项」：在「强制重答」开启时会把服务端已有的正确答案覆盖掉；
//        多选更糟 —— 多勾一个错项就是 0 分（超星多选错选直接 0 分）。
//        ⇒ v1.12.9 把兜底策略**做成面板可配**（GM 键 unrivalAiFallback）：
//          'keep'（默认）= 不作答、保留原答案；'first' = 旧行为。
//     J. **AI 接口只支持一套配置** —— 用户手里可能有多套 Key / 多家服务。
//        ⇒ v1.12.9 面板支持**多供应商**：多套（名称 + Base URL + 模型 + Key），下拉切换。
//
// 【本测试锁的东西】
//   1) 版本号与模块标记（v1.12.9 考试端模块在、v1.12.8 的已被整段替换）
//   2) 失败原因：aiErrorText 抽服务端文案；非 2xx 一律带出状态码
//   3) 兜底策略：默认 keep（保留原答案，不覆盖）；'first' 才是旧行为
//   4) 多供应商：管理器 + 面板 UI + 老键兼容
//   5) 硬红线：代码里仍然没有交卷逻辑
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { versionOf, cmpVersion, panelHtmlOf, blockIndex, blockCount, blockHtml, hasId } = require('./helpers/panel');

const root = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'dist', 'chaoxing-helper.user.js'), 'utf8');

// ---------------------------------------------------------------- 断言脚手架
let pass = 0, fail = 0;
function t(name, actual, expect) {
    const a = JSON.stringify(actual), b = JSON.stringify(expect);
    if (a === b) { pass++; console.log('  [PASS] ' + name); }
    else { fail++; console.log('  [FAIL] ' + name + '\n         期望 ' + b + '\n         实际 ' + a); }
}
function section(t2) { console.log('\n=== ' + t2 + ' ==='); }

// ---------------------------------------------------------------- 载入考试端模块
const START = '//==================== v1.12.9 考试端（失败原因可见 + 兜底可配）开始 ====================';
const END = '//==================== v1.12.9 考试端（失败原因可见 + 兜底可配）结束 ====================';
const s = src.indexOf(START), e = src.indexOf(END);
if (s < 0 || e < 0) throw new Error('未找到 v1.12.9 考试端模块标记');
const modCode = src.slice(s, e);
function stripComments(text) {
    return text.replace(/\/\*[\s\S]*?\*\//g, '')
        .split('\n').filter(line => !/^\s*\/\//.test(line)).join('\n');
}
const modCodeNoComment = stripComments(modCode);

const gmStore = {};
let lastXhr = null;
let aiState = { enable: true, baseUrl: 'https://api.example.com/v1', model: 'm', key: 'k', timeout: 30000 };
const sandbox = {
    console: console,
    _d: { getElementById: function () { return null; }, querySelectorAll: function () { return []; } },
    _w: { top: {}, UE: { getEditor: function () { return null; } } },
    aiState: aiState,
    parseAnswerIndex: function (txt) {
        const m = /"answers"\s*:\s*\[\s*"?(\d+)/.exec(String(txt || ''));
        return m ? [parseInt(m[1], 10)] : [];
    },
    ctBank: { ask: function () { }, matchText: function () { return { idxs: [] }; } },
    extras: { cfg: {} },
    GM_getValue: function (k, d) { return Object.prototype.hasOwnProperty.call(gmStore, k) ? gmStore[k] : d; },
    GM_setValue: function (k, v) { gmStore[k] = v; },
    GM_xmlhttpRequest: function (opts) { lastXhr = opts; },
    setTimeout: setTimeout, clearTimeout: clearTimeout,
    setInterval: setInterval, clearInterval: clearInterval
};
vm.createContext(sandbox);
vm.runInContext(modCode, sandbox);
const examDom = sandbox.examDom;
if (!examDom) throw new Error('模块没有定义 examDom');
examDom.log = function () { };

// ---------------------------------------------------------------- 1) 版本号与模块标记
section('1) 版本号与模块标记');
t('@version 不低于 1.13.1-AI（发版时不用再改这个断言）', cmpVersion(versionOf(src), [1, 13, 1]) >= 0, true);
t('旧的 1.12.8-AI 版本号已不存在', src.includes('// @version      1.12.8-AI'), false);
t('v1.12.9 考试端模块在', modCode.length > 1000, true);
t('v1.12.8 的旧模块标记已被整段替换', src.includes('v1.12.8 考试端（面板可控 + 预览页停手）开始'), false);
t('考试端模块里有失败原因抽取函数', typeof examDom.aiErrorText === 'function', true);
t('考试端模块里有兜底策略读取函数', typeof examDom.fallbackMode === 'function', true);

// ---------------------------------------------------------------- 2) 失败原因
section('2) AI 失败原因：状态码 + 服务端文案');
const miniMax429 = JSON.stringify({
    type: 'error',
    error: { type: 'rate_limit_error', message: '已达到 Token Plan 用量上限：请升级 Token Plan 套餐或购买积分补充用量。 (2056)', http_code: '429' },
    request_id: '0776bb19c65c12bf71842373e14c470c'
});
const txt429 = examDom.aiErrorText(429, miniMax429);
t('状态码带出来了', txt429.indexOf('HTTP 429') >= 0, true);
t('服务端的额度文案带出来了', txt429.indexOf('Token Plan') >= 0, true);
t('错误码 2056 带出来了', txt429.indexOf('2056') >= 0, true);
const txt401 = examDom.aiErrorText(401, JSON.stringify({ error: { message: 'invalid api key' } }));
t('OpenAI 风格的 error.message 也认', txt401.indexOf('invalid api key') >= 0, true);
const txt500 = examDom.aiErrorText(500, 'oops');
t('不是 JSON 的响应体也带出来（截断）', txt500.indexOf('HTTP 500') >= 0 && txt500.indexOf('oops') >= 0, true);
t('没有响应体时只给状态码', examDom.aiErrorText(503, ''), 'HTTP 503');
t('base_resp 风格也认', examDom.aiErrorText(429, JSON.stringify({ base_resp: { status_code: 2056, status_msg: '用量上限' } })).indexOf('用量上限') >= 0, true);

// 客观题：非 2xx → 回调里带出状态码
let askReason = null;
examDom.examAiAsk({ type: '单选题', question: '测试题', options: [{ text: '甲' }, { text: '乙' }] }, function (idxs, reason) {
    askReason = (idxs && idxs.length) ? null : reason;
});
lastXhr.onload({ status: 429, responseText: miniMax429 });
t('客观题 AI 非 2xx 时回调带出 HTTP 429', String(askReason).indexOf('HTTP 429') >= 0, true);
t('客观题 AI 非 2xx 时回调带出额度文案', String(askReason).indexOf('Token Plan') >= 0, true);

// 主观题：非 2xx → 回调里带出状态码
let textReason = null;
examDom.examAiTextAsk({ type: '简答题', question: '简述 TCP 三次握手' }, 1, function (texts, reason) {
    textReason = (texts && texts.length) ? null : reason;
});
lastXhr.onload({ status: 429, responseText: miniMax429 });
t('主观题 AI 非 2xx 时回调带出 HTTP 429', String(textReason).indexOf('HTTP 429') >= 0, true);

// 2xx 时照常解析
let okIdx = null;
examDom.examAiAsk({ type: '单选题', question: '测试题', options: [{ text: '甲' }, { text: '乙' }] }, function (idxs) { okIdx = idxs; });
lastXhr.onload({ status: 200, responseText: JSON.stringify({ choices: [{ message: { content: '{"answers":["2"]}' } }] }) });
t('2xx 时照常解析出选项序号', okIdx && okIdx.length === 1 ? okIdx[0] : null, 2);

// ---------------------------------------------------------------- 3) 兜底策略
section('3) AI 不可用时的兜底策略（默认保留原答案）');
t('默认兜底策略是 keep', examDom.fallbackMode(), 'keep');
gmStore['unrivalAiFallback'] = 'first';
t('设成 first 时是 first', examDom.fallbackMode(), 'first');
gmStore['unrivalAiFallback'] = '乱填';
t('非法值回落成 keep', examDom.fallbackMode(), 'keep');
delete gmStore['unrivalAiFallback'];
t('模块里兜底默认值写的是 keep', modCodeNoComment.indexOf("GM_getValue('unrivalAiFallback', 'keep')") >= 0, true);
t('面板有兜底策略下拉', src.includes('id="unrivalAiFallback"'), true);
t('下拉里有 keep 选项', src.includes('<option value="keep">'), true);
t('下拉里有 first 选项', src.includes('<option value="first">'), true);
t('默认兜底不再写答案（保留原答案）', modCodeNoComment.indexOf("cb(false, '未作答', err || 'AI 不可用');") >= 0, true);
t('first 分支仍然只选第一项', modCodeNoComment.indexOf('var pick = [0];') >= 0, true);
t('日志文案写明保留原答案', src.includes('按面板设置**保留原答案**'), true);

// ---------------------------------------------------------------- 4) 多供应商
section('4) 多供应商（多套 Key / 多家服务）');
t('有供应商列表的 GM 键', src.includes("'unrivalAiProviders'"), true);
t('有当前生效供应商的 GM 键', src.includes("'unrivalAiProviderActive'"), true);
t('面板有供应商下拉', src.includes('id="unrivalAiProviderSel"'), true);
t('面板有供应商名称输入框', src.includes('id="unrivalAiProviderName"'), true);
t('面板有新增供应商按钮', src.includes('id="addAiProviderButton"'), true);
t('面板有删除供应商按钮', src.includes('id="delAiProviderButton"'), true);
t('AI 状态文案带当前供应商名', src.includes('当前供应商「'), true);
t('aiState 优先取当前生效的供应商', src.includes('_aiProvNow && _aiProvNow.baseUrl'), true);
t('aiReload 也优先取当前生效的供应商', src.includes('_p && _p.baseUrl'), true);
t('保存时同步写老键（兼容旧用户）', src.includes("GM_setValue('unrivalAiBaseUrl', _aiB);"), true);
t('老键仍然被读取（没有供应商时退回）', src.includes("GM_getValue('unrivalAiBaseUrl', '')"), true);
t('老键那套会被收编成第一个供应商', src.includes('adoptLegacy: function'), true);
t('删除供应商前要确认', src.includes('window.confirm('), true);
t('附加功能状态文案按当前设置回填', src.includes('_exSt.innerHTML = _on0.length'), true);

// ---------------------------------------------------------------- 5) 硬红线
section('5) 硬红线：代码里仍然没有交卷逻辑');
const forbidden = ['submitConfirmPop', 'answerDirectSubmit', 'finalSubmitTest', 'submitForm('];
forbidden.forEach(f => {
    t('考试端模块代码里没有 ' + f, modCodeNoComment.indexOf(f) >= 0, false);
});
t('题库与 AI 仍然各存各的（两个保存按钮都在）', /id\s*=\s*["']saveCtButton["']/.test(src) && /id\s*=\s*["']saveAiButton["']/.test(src), true);
t('考试端默认仍然关闭', src.includes("GM_getValue('unrivalExExam', '0') == '1'"), true);
t('强制重答仍然默认关闭', src.includes("GM_getValue('unrivalExExamForce', '0') == '1'"), true);

// ---------------------------------------------------------------- 6) 第 5 轮真机复核的两处修补
//  2026-12-20 第 5 轮真机复核（v1.12.9 装进 ScriptCat 后在面板上点出来的两处漏网）：
//    · 面板「测试连通性」失败时**只写「HTTP 429」**，服务端那句「Token Plan 用量上限 (2056)」
//      看不到 —— 而这正是用户排查时最先点的地方。
//    · 载入时的「附加功能状态」清单**漏了三项**（考试页探针 / 阅读助手 / 直播任务点），
//      与「保存附加功能」时写的那一份对不上。
section('6) 第 5 轮真机复核：连通性测试带原因 + 状态清单补齐');
t('共享的失败原因函数提到模块级', modCode.includes('var aiErrorText = function'), true);
t('模块仍然导出 aiErrorText', typeof examDom.aiErrorText === 'function', true);
t('连通性测试失败时调用 aiErrorText', src.includes('aiErrorText(res.status, res.responseText)'), true);
t('载入时状态清单含考试页探针', src.includes("if (extras.cfg.examProbe) _on0.push('考试页探针');"), true);
t('载入时状态清单含阅读助手', src.includes("if (readAssist.enabled()) _on0.push('阅读助手');"), true);
t('载入时状态清单含直播任务点', src.includes("if (liveAssist.enabled()) _on0.push('直播任务点');"), true);

// 真跑一次 aiTest 的 onload：非 2xx 必须带出服务端文案（不是只带状态码）
{
    const aiIdx = src.indexOf('var aiTest = function (cb) {');
    t('发布件里找得到 aiTest', aiIdx >= 0, true);
    if (aiIdx >= 0) {
        let depth = 0, end = -1, started = false;
        for (let k = aiIdx; k < src.length; k++) {
            const ch = src[k];
            if (ch === '{') { depth++; started = true; }
            else if (ch === '}') { depth--; if (started && depth === 0) { end = k + 1; break; } }
        }
        const fnSrc = src.slice(aiIdx, end);
        let cbMsg = null;
        const box = {
            aiState: { baseUrl: 'https://api.example.com/v1', model: 'm', key: 'k', timeout: 30000 },
            aiErrorText: examDom.aiErrorText,
            GM_xmlhttpRequest: function (opts) { opts.onload({ status: 429, responseText: miniMax429 }); }
        };
        vm.createContext(box);
        vm.runInContext(fnSrc, box);
        box.aiTest(function (ok, msg) { cbMsg = { ok: ok, msg: msg }; });
        t('连通性测试非 2xx 时判定为失败', cbMsg && cbMsg.ok === false, true);
        t('连通性测试失败文案带出状态码', cbMsg && String(cbMsg.msg).indexOf('HTTP 429') >= 0, true);
        t('连通性测试失败文案带出服务端文案', cbMsg && String(cbMsg.msg).indexOf('Token Plan') >= 0, true);
    }
}

// ---------------------------------------------------------------- 收尾
console.log('\n----------------------------------------');
console.log('结果: 通过 ' + pass + ' 项，失败 ' + fail + ' 项');
console.log('----------------------------------------');
process.exit(fail ? 1 : 0);
