// tests/v124-module.test.js —— v1.12.4 考试端（按实测 DOM 重写）的结构与行为断言
// 运行：node tests/v124-module.test.js
//
// 【背景】
//   2026-12-06 实测（用户 Edge 另一个账号**已交卷**的考试，两个**只读页**的源码，
//   取证归档 src/tools/exam-probe/）：超星新版考试系统（mooc2 模板）的题面结构与
//   v1.3 从上游移植的那套选择器完全对不上 ⇒ v1.12.3 及之前在真实考试页上
//   **一道题都识别不到**。v1.12.4 按实测 DOM 重写。
//
//   本测试的夹具**照抄实测结构**（见 src/tools/exam-probe/exam-paper-detail.html）：
//     .questionLi > .aiArea > .aiAreaContent > h3.mark_name
//         > span.colorShallow「(单选题, 2.0 分)」 + span.qtContent「题干」
//     ul.mark_letter > li「A. xxx」
//
// 【注意】
//   答题页（reVersionTestStartNew）的真实 DOM **从未看到** —— 不进考试就拿不到。
//   本测试锁的是「按实测详情页结构写的那套实现 + 对旧结构的兼容」。
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'dist', 'chaoxing-helper.user.js'), 'utf8');

const START = '//==================== v1.12.4 考试端（按真实 DOM 重写）开始 ====================';
const END = '//==================== v1.12.4 考试端（按真实 DOM 重写）结束 ====================';
const s = src.indexOf(START);
const e = src.indexOf(END);
if (s < 0 || e < 0) throw new Error('未找到 v1.12.4 考试端模块标记');
const mod = src.slice(s, e);

// ---------------------------------------------------------------- 断言脚手架
let pass = 0, fail = 0;
function t(name, actual, expect) {
    const a = JSON.stringify(actual), b = JSON.stringify(expect);
    if (a === b) { pass++; console.log('  [PASS] ' + name); }
    else { fail++; console.log('  [FAIL] ' + name + '\n         期望 ' + b + '\n         实际 ' + a); }
}
function section(t2) { console.log('\n=== ' + t2 + ' ==='); }

// ---------------------------------------------------------------- fake DOM
// 支持：标签 / .class / #id / [attr=v] / [attr^=v] / 后代 ' ' / 直接子 '>'
function matchSimple(el, sel) {
    sel = String(sel || '').trim();
    const m = /^([a-zA-Z][a-zA-Z0-9]*)?((?:[.#][\w-]+|\[[^\]]+\])*)$/.exec(sel);
    if (!m) return false;
    if (m[1] && el.tagName !== m[1].toUpperCase()) return false;
    const rest = m[2] || '';
    const re = /([.#])([\w-]+)|\[([\w-]+)(?:([~^$*|]?=)"?([^\]]*?)"?)?\]/g;
    let x;
    while ((x = re.exec(rest))) {
        if (x[1] === '.') {
            if (!String(el._cls || '').split(/\s+/).includes(x[2])) return false;
        } else if (x[1] === '#') {
            if (el.getAttribute('id') !== x[2]) return false;
        } else {
            const attr = x[3], op = x[4], val = x[5];
            const cur = el.getAttribute(attr);
            if (cur === null || cur === undefined) return false;
            if (op === '=') { if (String(cur) !== String(val)) return false; }
            else if (op === '^=') { if (String(cur).indexOf(String(val)) !== 0) return false; }
            else if (op === '*=') { if (String(cur).indexOf(String(val)) < 0) return false; }
        }
    }
    return true;
}
function descendants(root2) {
    const out = [];
    (function walk(node) { (node._children || []).forEach(c => { out.push(c); walk(c); }); })(root2);
    return out;
}
// 组合子：' '（后代）与 '>'（直接子）
function queryAll(root2, sel) {
    const res = [];
    String(sel).split(',').map(x => x.trim()).filter(Boolean).forEach(part => {
        const parts = part.split(/\s+/).filter(x => x !== '>');
        // 从右往左逐段匹配
        const matchFrom = (nodes, idx) => {
            const out = [];
            nodes.forEach(n => {
                if (idx < 0) { out.push(n); return; }
                const seg = parts[idx];
                const childOf = idx === parts.length - 1
                    ? descendants(n)                                   // 最后一段：任意后代
                    : (n._children || []).filter(c => matchSimple(c, seg)); // 中间段：直接子
                if (idx === parts.length - 1) {
                    descendants(n).forEach(d => { if (matchSimple(d, seg)) out.push(d); });
                } else {
                    childOf.forEach(c => { matchFrom([c], idx - 1).forEach(x2 => out.push(x2)); });
                }
            });
            return out;
        };
        matchFrom([root2], parts.length - 1).forEach(x3 => { if (res.indexOf(x3) < 0) res.push(x3); });
    });
    return res;
}
function makeEl(tag, opts) {
    opts = opts || {};
    const el = {
        tagName: String(tag || 'div').toUpperCase(),
        _cls: opts.cls || '',
        _attrs: Object.assign({}, opts.attrs || {}),
        _text: opts.text || '',
        _value: opts.value,
        _children: [],
        parentElement: null,
        checked: !!opts.checked,
        style: {},
        nodeType: 1,
        get innerText() { return this._text; },
        get textContent() { return this._text; },
        get value() { return this._value; },
        getAttribute(n) { return Object.prototype.hasOwnProperty.call(this._attrs, n) ? this._attrs[n] : null; },
        setAttribute(n, v) { this._attrs[n] = v; },
        removeAttribute(n) { delete this._attrs[n]; },
        appendChild(c) { this._children.push(c); c.parentElement = this; return c; },
        matches(sel) { return matchSimple(this, sel); },
        querySelector(sel) { const r = queryAll(this, sel); return r.length ? r[0] : null; },
        querySelectorAll(sel) { return queryAll(this, sel); },
        getElementsByTagName(t) { return descendants(this).filter(x => x.tagName === String(t).toUpperCase()); },
        click() { this.clicked = (this.clicked || 0) + 1; this.checked = !this.checked; },
        scrollIntoView() { this.scrolled = (this.scrolled || 0) + 1; }
    };
    (opts.children || []).forEach(c => el.appendChild(c));
    return el;
}

// ---------------------------------------------------------------- 页面夹具
// 照抄实测结构：.questionLi > .aiArea > .aiAreaContent > h3.mark_name{span.colorShallow, span.qtContent}
//                                                     ul.mark_letter > li
function buildNewQuestion(idx, typeText, stem, opts) {
    opts = opts || {};
    const typeSpan = makeEl('span', { cls: 'colorShallow', text: typeText });
    const stemSpan = makeEl('span', { cls: 'qtContent', text: stem });
    const h3 = makeEl('h3', { cls: 'mark_name colorDeep', text: (idx + '. ' + typeText + '  ' + stem), children: [typeSpan, stemSpan] });
    const lis = (opts.options || []).map((txt, i) => {
        const kids = [];
        if (opts.withInput) {
            kids.push(makeEl('input', { attrs: { type: opts.withInput === 'checkbox' ? 'checkbox' : 'radio', name: 'q' + idx, value: 'ABCDEFGH'[i] } }));
        }
        return makeEl('li', { text: 'ABCDEFGH'[i] + '. ' + txt, children: kids });
    });
    const ul = makeEl('ul', { cls: 'mark_letter colorDeep qtDetail', children: lis });
    const inner = makeEl('div', { cls: 'aiAreaContent', children: [h3, ul] });
    const area = makeEl('div', { cls: 'aiArea', children: [inner] });
    return makeEl('div', { cls: 'marBom60 questionLi scroll_' + idx, attrs: { id: 'question' + idx }, children: [area] });
}
function buildNewPaper() {
    // 外层 .TiMu（实测：它包住所有题目，**不是**一道题的容器）
    const qs = [
        buildNewQuestion(1, '(单选题, 2.0 分)', '如果实验出现火情，要立即（）。', { options: ['停止加热', '以上都对', '打开实验室门', '用干毛巾覆盖'], withInput: 'radio' }),
        buildNewQuestion(2, '(多选题, 3.0 分)', '下列属于个人防护用品的有（）。', { options: ['护目镜', '口罩', '拖鞋', '手套'], withInput: 'checkbox' }),
        buildNewQuestion(3, '(判断题, 2.0 分)', '实验室内可以随意饮食。', { options: ['正确', '错误'], withInput: 'radio' })
    ];
    return makeEl('body', { children: [makeEl('div', { cls: 'fanyaMarking TiMu', children: qs })] });
}
function buildOldQuestion(idx, stem) {
    const clear = makeEl('div', { cls: 'clearfix', text: stem });
    const title = makeEl('div', { cls: 'Cy_TItle', children: [clear] });
    const li1 = makeEl('li', { text: 'A. 对', children: [makeEl('input', { attrs: { type: 'radio', name: 'answer' + idx, value: 'A' } })] });
    const li2 = makeEl('li', { text: 'B. 错', children: [makeEl('input', { attrs: { type: 'radio', name: 'answer' + idx, value: 'B' } })] });
    const ul = makeEl('div', { cls: 'Cy_ulTop', children: [li1, li2] });
    return makeEl('div', { cls: 'TiMu', children: [title, ul] });
}
function buildOldPaper() {
    // 旧版页面的题型是全局 input[name^=type]（v1.3 的结构）
    const typeInput = makeEl('input', { attrs: { name: 'type1' }, value: '0' });
    return makeEl('body', { children: [buildOldQuestion(1, '旧版题干一'), buildOldQuestion(2, '旧版题干二'), typeInput] });
}

// 共享 body（模块里的 _d 在工厂创建时就绑定了）
const doc = makeEl('body', { children: [] });
function useBody(b) { doc._children = []; (b._children || []).forEach(c => doc.appendChild(c)); }
useBody(buildNewPaper());
const fakeTop = { document: doc, location: { href: '' } };
const fakeWin = { document: doc, top: fakeTop, location: { href: '', pathname: '/' }, scrollBy() { } };

// 可控的题库替身
let ctAskResult = null;      // null = 未收录
let ctMatchIdxs = [];
const fakeCtBank = {
    ask: function (q, t, cb) { cb(ctAskResult ? { ok: true, data: ctAskResult } : { ok: false }); },
    matchText: function () { return { idxs: ctMatchIdxs }; },
    MIN_INTERVAL: 0,
    cacheClear: function () { }
};
const fakeAiState = { enable: false, baseUrl: '', model: '', key: '', timeout: 60000 };
let aiAsked = 0;
const fakeParseAnswerIndex = function (text, n) { aiAsked++; return [1]; };

const factory = new Function(
    'GM_getValue', 'GM_setValue', 'GM_xmlhttpRequest', 'unsafeWindow', 'document',
    '_d', '_w', 'aiState', 'parseAnswerIndex', 'ctBank',
    mod + '\n  return { examDom: examDom };'
);
const M = factory(
    (k, d) => (k in {} ? {}[k] : d), () => { }, () => { },
    fakeWin, doc, doc, fakeWin, fakeAiState, fakeParseAnswerIndex, fakeCtBank
);
const X = M.examDom;

// ---------------------------------------------------------------- 1
section('1) 版本与模块标记');
t('@version 为 1.12.4-AI', src.includes('// @version      1.12.4-AI'), true);
t('存在 v1.12.4 考试端起始标记', src.includes(START), true);
t('存在 v1.12.4 考试端结束标记', src.includes(END), true);
t('旧的 1.12.3-AI 版本号已不存在', src.includes('// @version      1.12.3-AI'), false);

// ---------------------------------------------------------------- 2
section('2) matchExamPage：只读页一律不识别');
t('交卷成功页 look 不识别', X.matchExamPage('/exam-ans/exam/test/look', 'https://mooc1.chaoxing.com/exam-ans/exam/test/look?examId=8034707'), '');
t('试卷详情页不识别', X.matchExamPage('/exam-ans/exam/test/reVersionPaperMarkContentNew', 'https://mooc1.chaoxing.com/exam-ans/exam/test/reVersionPaperMarkContentNew?newMooc=true'), '');
t('考试说明页 examnotes 不识别', X.matchExamPage('/exam-ans/exam/test/examcode/examnotes', 'https://mooc1.chaoxing.com/exam-ans/exam/test/examcode/examnotes?examId=8034707'), '');
t('学习页不误判', X.matchExamPage('/mycourse/studentstudy', 'https://x/mycourse/studentstudy'), '');

// ---------------------------------------------------------------- 3
section('3) matchExamPage：新旧版改用 /exam-ans/ 前缀判断');
t('新版答题页（/exam-ans/ 前缀）判 examNew', X.matchExamPage('/exam-ans/exam/test/reVersionTestStartNew', 'https://x/exam-ans/exam/test/reVersionTestStartNew'), 'examNew');
t('新版答题页（/mooc-ans/ 前缀）判 examNew', X.matchExamPage('/mooc-ans/exam/test/reVersionTestStartNew', 'https://x/mooc-ans/exam/test/reVersionTestStartNew'), 'examNew');
t('旧版答题页（无前缀）判 examOld', X.matchExamPage('/exam/test/reVersionTestStartNew', 'https://x/exam/test/reVersionTestStartNew'), 'examOld');
t('⚠️ 不再靠 newMooc=true 猜新旧（无前缀 + newMooc 仍是 examOld）', X.matchExamPage('/exam/test/reVersionTestStartNew', 'https://x/exam/test/reVersionTestStartNew?newMooc=true'), 'examOld');
t('新版考试 preview 判 examNew', X.matchExamPage('/mooc2/exam/preview', 'https://x/mooc2/exam/preview'), 'examNew');
t('新版作业判 workNew', X.matchExamPage('/mooc2/work/dowork', 'https://x/mooc2/work/dowork'), 'workNew');
t('旧版作业判 workOld', X.matchExamPage('/work/doHomeWorkNew', 'https://x/work/doHomeWorkNew'), 'workOld');
t('尾斜杠也认', X.matchExamPage('/exam-ans/exam/test/reVersionTestStartNew/', 'https://x/exam-ans/exam/test/reVersionTestStartNew/'), 'examNew');

// ---------------------------------------------------------------- 4
section('4) parseExamType：题型从题干文字里解析');
t('单选题', X.parseExamType('(单选题, 2.0 分)'), '单选题');
t('多选题', X.parseExamType('(多选题, 3.0 分)'), '多选题');
t('判断题', X.parseExamType('(判断题, 2.0 分)'), '判断题');
t('填空题', X.parseExamType('(填空题, 4.0 分)'), '填空题');
t('简答题', X.parseExamType('(简答题, 10.0 分)'), '简答题');
t('认不出来返回空', X.parseExamType('随便什么'), '');
t('空串返回空', X.parseExamType(''), '');

// ---------------------------------------------------------------- 5
section('5) examProfile：新版选择器是实测那套');
t('新版题目根节点', X.examProfile('examNew').root, '.questionLi');
t('新版题干选择器', X.examProfile('examNew').question, 'span.qtContent');
t('新版题干回退', X.examProfile('examNew').questionFallback, '.mark_name');
t('新版选项容器', X.examProfile('examNew').optBox, 'ul.mark_letter');
t('新版题型文字来源', X.examProfile('examNew').typeText, 'span.colorShallow');
t('旧版题目根节点', X.examProfile('examOld').root, '.TiMu');
t('未知类型返回 null', X.examProfile('nope'), null);

// ---------------------------------------------------------------- 5b
section('5b) normText / matchAnswerText / ctAsk（从 v1.3 迁移过来）');
t('去掉选项字母与空格', X.normText('A. 人民代表大会制度'), '人民代表大会制度');
t('去掉首尾空白', X.normText('  正确  '), '正确');
t('空串', X.normText(''), '');
ctMatchIdxs = [0];
t('matchAnswerText 转发给 ctBank.matchText', X.matchAnswerText('人民代表大会制度', [{ text: 'A. 人民代表大会制度' }, { text: 'B. 政协' }]), [0]);
ctMatchIdxs = [];
t('没匹配上返回空数组', X.matchAnswerText('完全不存在的答案', [{ text: 'A' }, { text: 'B' }]), []);
let ctCb = 'NOTCALLED';
ctAskResult = '人民代表大会制度';
X.ctAsk('人民代表大会制度', '单选题', (v) => { ctCb = v; });
t('题库命中即回调答案', ctCb, '人民代表大会制度');
ctAskResult = null;
ctCb = 'NOTCALLED';
X.ctAsk('题库里没有的题', '单选题', (v) => { ctCb = v; });
t('题库未收录返回 null（交给 AI）', ctCb, null);

// ---------------------------------------------------------------- 6
section('6) collectExamQuestions：按实测 DOM 收题');
useBody(buildNewPaper());
let r = X.collectExamQuestions('examNew');
t('识别到 3 道题', r.list.length, 3);
t('跳过 0 题', r.skipped, 0);
t('第 1 题题干（来自 span.qtContent，不含题型标记）', r.list[0].question, '如果实验出现火情，要立即（）。');
t('第 1 题题型（来自 span.colorShallow）', r.list[0].type, '单选题');
t('第 1 题选项数', r.list[0].options.length, 4);
t('第 1 题选项 1 文字', r.list[0].options[0].text, 'A. 停止加热');
t('第 2 题题型', r.list[1].type, '多选题');
t('第 3 题题型', r.list[2].type, '判断题');
t('选项带上了 input 控件', !!r.list[0].options[0].input, true);

// 外层 .TiMu 不该被当成一道题（examOld 分支的守卫）
useBody(buildNewPaper());
t('新版页面用 examOld 收题时认不到题（.TiMu 只是外层容器）', X.collectExamQuestions('examOld').list.length, 0);

// 旧版页面：每个 .TiMu 各算一道题
useBody(buildOldPaper());
r = X.collectExamQuestions('examOld');
t('旧版页面识别到 2 道题', r.list.length, 2);
t('旧版题干', r.list[0].question, '旧版题干一');
t('旧版题型（回退 input[name^=type]）', r.list[0].type, '单选题');

// ---------------------------------------------------------------- 7
section('7) applyExamAnswer：有 input 点 input，没有就点选项本身');
useBody(buildNewPaper());
r = X.collectExamQuestions('examNew');
let q = r.list[0];
let ok = X.applyExamAnswer(q, [1]);
t('单选：返回成功', ok, true);
t('单选：只点了目标项', q.options[1].input.clicked, 1);
t('单选：没点其它项', q.options[0].input.clicked || 0, 0);

// 多选：取消没选中的
q = r.list[1];
q.options[0].input.checked = true;
X.applyExamAnswer(q, [1, 2]);
t('多选：目标项被勾选', q.options[1].input.checked, true);
t('多选：未选项被取消', q.options[0].input.checked, false);

// 无 input 的选项（超星可能用事件委托）：点 li 本身
useBody(buildNewPaper());
const noInputPaper = buildNewPaper();
useBody(noInputPaper);
r = X.collectExamQuestions('examNew');
// 把第一题的 input 去掉，模拟「只有 li 可点」
r.list[0].options.forEach(o => { o.input = null; });
ok = X.applyExamAnswer(r.list[0], [0]);
t('无 input：仍返回成功', ok, true);
t('无 input：点了选项 li 本身', r.list[0].options[0].el.clicked, 1);
t('无 input：没点别的选项', r.list[0].options[1].el.clicked || 0, 0);

// ---------------------------------------------------------------- 8
section('8) 安全边界：仍然只作答、不自动交卷');
// 注意：模块**注释**里会提到 #submitConfirmPop（说明为什么不自动交卷），
// 所以断言只查「代码里有没有拿它当选择器 / 有没有点它」。
t('代码里没有把交卷弹窗当选择器用', mod.includes("'#submitConfirmPop'") || mod.includes('"#submitConfirmPop"'), false);
t('代码里没有点交卷弹窗', /submitConfirmPop[\s\S]{0,120}?\.click\(/.test(mod), false);
t('模块里没有「交卷」按钮的点击逻辑', /click[^\n]*交卷/.test(mod), false);
t('默认开关仍然是关的（unrivalExExam）', src.includes("exam: GM_getValue('unrivalExExam', '0') == '1'"), true);
t('面板项仍写明「不自动交卷」', src.includes('考试/作业端自动作答（只作答，不自动交卷）'), true);

// ---------------------------------------------------------------- 9
section('9) 兜底不再「多选全选」');
// 注释里会解释「原来多选是全选」，所以断言只查旧代码本身。
t('代码里没有「把全部选项塞进 pick」的旧写法', mod.includes('pick.push(j)'), false);
t('兜底只选第一项', mod.includes('var pick = [0];'), true);

// ---------------------------------------------------------------- 10
section('10) 考试页最小日志面板 + 等 DOM 就绪');
t('有最小日志面板', mod.includes('unrivalExamLog'), true);
t('等 DOM 就绪（轮询等待）', /tries < 15/.test(mod), true);
t('提示切屏会被强制收卷', mod.includes('强制收卷'), true);

// ---------------------------------------------------------------- 11
section('11) extras.init 已改调 examDom');
t('extras.init 里调的是 examDom.matchExamPage', src.includes('var kind = examDom.matchExamPage(_l.pathname, _l.href);'), true);
t('extras.init 里调的是 examDom.start', src.includes('if (kind) examDom.start(kind);'), true);
t('旧的 extras.matchExamPage 调用已消失', src.includes('this.matchExamPage(_l.pathname, _l.href)'), false);

console.log('\n========================================');
console.log(`结果：${pass} 通过，${fail} 失败`);
console.log('========================================');
process.exit(fail > 0 ? 1 : 0);
