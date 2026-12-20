// tests/v127-module.test.js —— v1.12.7「考试端按实测答题页重做」断言
// 运行：node tests/v127-module.test.js
//
// 【背景】
//   2026-12-20 终于在用户自建的测试卷里进了一次**真实答题页**（超星新版考试系统
//   /exam-ans/exam/test/reVersionTestStartNew），实测证明：
//   **试卷详情页和答题页是两套题面 DOM** —— 根容器 class 相同（都是 .questionLi），
//   题块内部完全不是一套。⇒ v1.12.5 之前的三套策略在真实答题页上「命中题块但读不出题」。
//
//   实测到的真实答题页结构（脱敏夹具见本文件）：
//     .questionLi[data=qid]
//       h2.type_tit                        题型分组标题
//       h3.mark_name > span.colorShallow   「(单选题, 5.0 分)」
//       h3.mark_name > div > p             题干
//       .stem_answer > div.answerBg        选项**行**（onclick=addChoice / addMultipleChoice）
//         span[data]                       字母（A/B/C/D；判断题 data="true"/"false"）
//         div.answer_p                     选项正文
//       input#typeName<qid>                题型中文名
//       input[name=type<qid>]              题型代码（0单选 1多选 2填空 3判断 4简答）
//       input#answer<qid>                  答案落点（单选/多选=字母串，判断=true/false）
//       textarea[name^=answerEditor<qid>]  填空用的 UEditor
//       textarea#answer<qid>               简答用的 UEditor
//     .nextDiv a.jb_btn                    「下一题」；**最后一题是「下一步」**
//     .Marking_right_280 ul.topicNumber_list li[data-asq]   答题卡（当前题 li.current）
//
// 【本测试锁的东西】
//   1) 版本号与模块标记（v1.12.7 考试端模块在、v1.12.5 的已被整段替换）
//   2) 页面识别：三个只读页仍然不识别（老规矩）
//   3) 答题页式收题：题型 / 题干 / 选项（字母 + 正文）全部读对
//   4) 判断题：字母是 A/B，但 data 是 true/false
//   5) 填空 / 简答：从「跳过」变成「认得出编辑器」
//   6) 题型代码兜底（没有 #typeName 时按 input[name=type<qid>] 解）
//   7) 已作答判定（服务端回渲染的选中态 / 答案落点）
//   8) 点击落点：点的是**行**，超星的 addChoice 语义（点已选项 = 取消）
//   9) 翻页：只点「下一题」；「下一步」（最后一题）**不点**
//  10) 填空 / 简答作答：AI 返回 → 写进 UEditor
//  11) 硬红线：代码里仍然没有交卷逻辑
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

// ---------------------------------------------------------------- fake DOM
// 支持：* / 标签 / .class / #id / [attr=v] / [attr^=v] / 后代 ' ' / 直接子 '>'
function matchSimple(el, sel) {
    sel = String(sel || '').trim();
    if (sel === '*') return true;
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
function queryAll(root2, sel) {
    const res = [];
    String(sel).split(',').map(x => x.trim()).filter(Boolean).forEach(part => {
        // 解析成 [{seg, combinator}]，combinator：' ' = 后代，'>' = 直接子元素
        const raw = part.split(/\s+/).filter(Boolean);
        const segs = [];
        let comb = ' ';
        raw.forEach(tok => {
            if (tok === '>') { comb = '>'; return; }
            segs.push({ seg: tok, combinator: comb });
            comb = ' ';
        });
        const matchFrom = (nodes, idx) => {
            const cur = segs[idx];
            const matched = nodes.filter(c => matchSimple(c, cur.seg));
            if (idx === segs.length - 1) return matched;
            // 下一层的候选集合 = 当前匹配项的孩子（'>'）或后代（' '）
            const nextComb = segs[idx + 1].combinator;
            const nextNodes = [];
            matched.forEach(c => {
                const pool = (nextComb === '>') ? (c._children || []) : descendants(c);
                pool.forEach(x => nextNodes.push(x));
            });
            return matchFrom(nextNodes, idx + 1);
        };
        matchFrom(descendants(root2), 0).forEach(x3 => { if (res.indexOf(x3) < 0) res.push(x3); });
    });
    return res;
}
function allText(el) {
    let t = el._text || '';
    (el._children || []).forEach(c => { t += ' ' + allText(c); });
    return t;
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
        clicked: 0,
        style: {},
        nodeType: 1,
        get className() { return this._cls; },
        get id() { return this._attrs.id || ''; },
        get innerText() { return allText(this); },
        get textContent() { return allText(this); },
        get value() { return this._value; },
        get outerHTML() { return '<' + this.tagName.toLowerCase() + '>' + allText(this) + '</' + this.tagName.toLowerCase() + '>'; },
        getAttribute(n) { return Object.prototype.hasOwnProperty.call(this._attrs, n) ? this._attrs[n] : null; },
        setAttribute(n, v) { this._attrs[n] = v; },
        removeAttribute(n) { delete this._attrs[n]; },
        appendChild(c) { this._children.push(c); c.parentElement = this; return c; },
        matches(sel) { return matchSimple(this, sel); },
        querySelector(sel) { const r = queryAll(this, sel); return r.length ? r[0] : null; },
        querySelectorAll(sel) { return queryAll(this, sel); },
        getElementsByTagName(t) { return descendants(this).filter(x => x.tagName === String(t).toUpperCase()); },
        closest(sel) {
            let cur = this;
            while (cur) { if (matchSimple(cur, sel)) return cur; cur = cur.parentElement; }
            return null;
        },
        click() {
            this.clicked++;
            if (this.tagName === 'INPUT') { this.checked = !this.checked; return; }
            this._cls = (this._cls ? this._cls + ' ' : '') + 'checked';
        }
    };
    (opts.children || []).forEach(c => el.appendChild(c));
    return el;
}
function newDoc() {
    const body = makeEl('body', {});
    return {
        body: body,
        querySelectorAll(sel) { return queryAll(body, sel); },
        querySelector(sel) { const r = queryAll(body, sel); return r.length ? r[0] : null; },
        getElementById(id) { const r = queryAll(body, '#' + id); return r.length ? r[0] : null; },
        createElement(tag) { return makeEl(tag, {}); },
        execCommand() { return true; }
    };
}

// ---------------------------------------------------------------- 答题页夹具
// 模拟超星页面的 addChoice / addMultipleChoice 语义：
//   点未选项 → 字母 span 加 check_answer（多选是 check_answer_dx）+ 写 #answer<qid>
//   点已选项 → **取消**（单选尤其重要：脚本绝不能重复点已选项）
// 另外模拟真实页面的一个坑（2026-12-20 真机实测）：
//   选项行带 role="radio" aria-checked="true"，而页面**从不更新 aria-checked**
//   （只改 span 的 class + 写答案域）⇒ aria-checked 会变成**服务端旧值**。
//   o.aria 用来指定这一行「渲染时的」aria-checked 值（默认随 checked 走）。
function makeRow(qid, data, letter, text, kind, checked, aria) {
    const spanCls = 'addChoice choice' + qid + ' ' + (kind === 'multi' ? 'num_option_dx fl' : 'num_option fl') +
        (checked ? (kind === 'multi' ? ' check_answer_dx' : ' check_answer') : '');
    const span = makeEl('span', { cls: spanCls, text: letter, attrs: { 'data': data, 'qid': qid } });
    const row = makeEl('div', {
        cls: 'clearfix answerBg' + (kind === 'single' ? ' singleoption' : (kind === 'judge' ? ' judgeoption' : '')),
        attrs: {
            onclick: kind === 'multi' ? 'addMultipleChoice(this);' : 'addChoice(this);',
            role: 'radio',
            'aria-checked': String(aria === undefined ? (checked ? 'true' : 'false') : aria)
        },
        children: [span, makeEl('div', { cls: 'fl answer_p', children: [makeEl('p', { text: text })] })]
    });
    row.click = function () {
        this.clicked++;
        const s = this._children[0];
        const isMulti = (kind === 'multi');
        const on = isMulti ? /check_answer_dx/.test(s._cls) : /check_answer/.test(s._cls);
        if (on) {
            s._cls = s._cls.replace(isMulti ? /\s*check_answer_dx/ : /\s*check_answer/, '');
        } else {
            if (!isMulti) {
                //单选：先清掉同题其它项
                const form = row.parentElement;
                const all = form ? form.querySelectorAll('.answerBg') : [];
                all.forEach(r => {
                    if (r === row) return;
                    const sp = r._children[0];
                    if (sp) sp._cls = sp._cls.replace(/\s*check_answer/, '');
                });
            }
            s._cls = s._cls + (isMulti ? ' check_answer_dx' : ' check_answer');
        }
        const form = row.parentElement;
        let v = '';
        if (form) {
            form.querySelectorAll('.answerBg').forEach(r => {
                const sp = r._children[0];
                if (sp && /check_answer/.test(sp._cls)) v += sp.getAttribute('data');
            });
        }
        const ans = (function () {
            //真实页面里 #answer<qid> 在 form 里、选项行在 form > .stem_answer 里 ⇒ 往上找
            let cur = row.parentElement, up = 0;
            while (cur && up < 4) {
                const hit = cur.querySelector ? cur.querySelector('#answer' + qid) : null;
                if (hit) return hit;
                cur = cur.parentElement; up++;
            }
            return null;
        })();
        if (ans) ans._value = v;
    };
    return row;
}

// 造一个真实答题页的题块
function answerPageQuestion(cfg) {
    const qid = cfg.qid || '886439067';
    const typeName = cfg.typeName === undefined ? '单选题' : cfg.typeName;
    const typeCode = cfg.typeCode === undefined ? '0' : cfg.typeCode;
    const rows = (cfg.options || []).map(o => makeRow(qid, o.data, o.letter, o.text, cfg.kind || 'single', o.checked, o.aria));
    const stemBox = makeEl('div', { children: [makeEl('p', { text: cfg.stem })] });
    const form = makeEl('form', {
        attrs: { id: 'submitTest' },
        children: [
            makeEl('input', { attrs: { id: 'questionId', name: 'questionId' }, value: qid }),
            makeEl('input', { attrs: { name: 'type' + qid }, value: typeCode }),
            makeEl('input', { attrs: { id: 'typeName' + qid, name: 'typeName' + qid }, value: typeName }),
            makeEl('input', { attrs: { id: 'answer' + qid, name: 'answers' + qid }, value: cfg.answerValue || '' }),
            makeEl('div', { cls: 'stem_answer', children: rows })
        ]
    });
    if (cfg.blankEditors) {
        const boxes = cfg.blankEditors.map((ed, i) => makeEl('div', {
            cls: 'Answer', children: [
                makeEl('span', { cls: 'tiankong fl', text: '第' + (i + 1) + '空' }),
                makeEl('div', { cls: 'divText fl', children: [
                    makeEl('div', { cls: 'textDIV subEditor', children: [
                        makeEl('textarea', { attrs: { id: ed, name: ed }, value: '' })
                    ] })
                ] })
            ]
        }));
        form.querySelector('.stem_answer')._children.push(...boxes);
    }
    if (cfg.essayEditor) {
        form.querySelector('.stem_answer')._children.push(
            makeEl('div', { cls: 'eidtDiv subEditor', children: [
                makeEl('textarea', { attrs: { id: cfg.essayEditor, name: cfg.essayEditor }, value: '' })
            ] })
        );
    }
    const nextBtn = makeEl('a', {
        cls: 'jb_btn jb_btn_92 fs14', text: cfg.nextText || '下一题',
        attrs: { onclick: cfg.nextText === '下一步' ? 'topreview();' : 'getTheNextQuestion(1);' }
    });
    return makeEl('div', {
        cls: 'whiteDiv questionLi singleQuesId ans-cc mainhet',
        attrs: { 'data': qid },
        children: [
            makeEl('div', {
                cls: 'noSplitBx', children: [
                    makeEl('div', {
                        cls: 'splitS-left', children: [
                            makeEl('h2', { cls: 'type_tit', text: cfg.typeTit || '一、 单选题 （共 2 题，10.0 分）' }),
                            makeEl('h3', {
                                cls: 'mark_name colorDeep', children: [
                                    makeEl('span', { cls: 'colorShallow', text: cfg.typeMark || '(单选题, 5.0 分)' }),
                                    stemBox
                                ]
                            })
                        ]
                    }),
                    makeEl('div', { cls: 'splitS-right', children: [form] })
                ]
            }),
            makeEl('div', { cls: 'nextDiv', children: [nextBtn] })
        ]
    });
}
function docWith(q, extra) {
    const doc = newDoc();
    doc.body.appendChild(q);
    if (extra) extra(doc);
    return doc;
}

// ---------------------------------------------------------------- 载入模块
const ctState = { askResult: null, matchIdxs: [] };
const aiState = { enable: false, baseUrl: '', model: '', key: '', timeout: 30000 };
let aiReply = '';          // AI 返回的正文
let aiCalled = 0;
const editorState = {};     // UEditor 实例（模拟页面里的 UE.getEditor）
const START = '//==================== v1.12.9 考试端（失败原因可见 + 兜底可配）开始 ====================';
const END = '//==================== v1.12.9 考试端（失败原因可见 + 兜底可配）结束 ====================';
const s = src.indexOf(START), e = src.indexOf(END);
if (s < 0 || e < 0) throw new Error('未找到 v1.12.8 考试端模块标记');
const modCode = src.slice(s, e);
function stripComments(text) {
    return text.replace(/\/\*[\s\S]*?\*\//g, '')
        .split('\n').filter(line => !/^\s*\/\//.test(line)).join('\n');
}
const modCodeNoComment = stripComments(modCode);

const logs = [];
const sandbox = {
    console: console,
    _d: newDoc(),
    _w: {
        top: {},
        UE: {
            getEditor: function (id) {
                if (!editorState[id]) {
                    editorState[id] = {
                        _c: '',
                        setContent: function (v) { this._c = String(v); },
                        getContent: function () { return this._c; },
                        sync: function () { }
                    };
                }
                return editorState[id];
            }
        }
    },
    ctBank: {
        ask: function (q, t, cb) { cb(ctState.askResult ? { ok: true, data: ctState.askResult } : { ok: false }); },
        matchText: function () { return { idxs: ctState.matchIdxs }; }
    },
    aiState: aiState,
    parseAnswerIndex: function () { return []; },
    GM_getValue: function (k, d) { return d; },
    GM_setValue: function () { },
    GM_xmlhttpRequest: function (opts) {
        aiCalled++;
        const body = JSON.parse(opts.data);
        const userMsg = body.messages[body.messages.length - 1].content;
        opts.onload({
            responseText: JSON.stringify({
                choices: [{ message: { content: aiReply.replace('%题目%', userMsg) }, finish_reason: 'stop' }]
            })
        });
    },
    wid: 1
};
vm.createContext(sandbox);
vm.runInContext(modCode, sandbox);
const examDom = sandbox.examDom;
if (!examDom) throw new Error('模块没有定义 examDom');
function useDoc(doc) { sandbox._d = doc; }

// =============================================================================
section('1) 版本号与模块标记');
t('@version 不低于 1.13.1-AI（发版时不用再改这个断言）', cmpVersion(versionOf(src), [1, 13, 1]) >= 0, true);
t('v1.12.7 考试端模块在', modCode.length > 1000, true);
t('v1.12.5 的旧标记已整段替换', src.includes('v1.12.5 考试端（多策略识别 + 只读 DOM 探针）开始'), false);
t('模块里有答题页式策略', typeof examDom.answerPageStrategy === 'object', true);
t('答题页式策略的选项行选择器', examDom.answerPageStrategy.optRow, '.stem_answer .answerBg');

// =============================================================================
section('2) 页面识别：三个只读页仍然不识别');
t('交卷成功页不识别', examDom.matchExamPage('/exam-ans/exam/test/look', 'https://x/look'), '');
t('试卷详情页不识别', examDom.matchExamPage('/exam-ans/exam/test/reVersionPaperMarkContentNew', 'https://x/d'), '');
t('考试说明页不识别', examDom.matchExamPage('/exam-ans/exam/test/examcode/examnotes', 'https://x/n'), '');
t('真实答题页判 examNew', examDom.matchExamPage('/exam-ans/exam/test/reVersionTestStartNew', 'https://x/s'), 'examNew');

// =============================================================================
section('3) 答题页式收题（夹具照抄 2026-12-20 实测结构）');
const singleQ = answerPageQuestion({
    qid: '886439067', typeName: '单选题', typeCode: '0', stem: '测试单选题，选择字数最多的一个',
    options: [
        { data: 'A', letter: 'A', text: '支持' },
        { data: 'B', letter: 'B', text: '正常' },
        { data: 'C', letter: 'C', text: '支持支持支持正常' },
        { data: 'D', letter: 'D', text: '选我' }
    ]
});
useDoc(docWith(singleQ));
let r = examDom.collectExamQuestions('examNew');
t('识别到 1 道题', r.list.length, 1);
t('用的策略是 answerPage', r.strategies.indexOf('answerPage') >= 0, true);
t('题型是单选题', r.list[0] && r.list[0].type, '单选题');
t('题干不含题型标记', r.list[0] && r.list[0].question, '测试单选题，选择字数最多的一个');
t('有 4 个选项', r.list[0] && r.list[0].options.length, 4);
t('选项字母', r.list[0] && r.list[0].options.map(o => o.letter), ['A', 'B', 'C', 'D']);
t('选项正文取自 .answer_p', r.list[0] && r.list[0].options[2].text, '支持支持支持正常');
t('题号记下来了', r.list[0] && r.list[0].qid, '886439067');

// =============================================================================
section('4) 判断题：显示字母是 A/B，但 data 是 true/false');
const judgeQ = answerPageQuestion({
    qid: '886439072', typeName: '判断题', typeCode: '3', kind: 'judge',
    typeMark: '(判断题, 5.0 分)', stem: '判断题测试111，本题是正确的',
    options: [
        { data: 'true', letter: 'A', text: '对' },
        { data: 'false', letter: 'B', text: '错' }
    ]
});
useDoc(docWith(judgeQ));
r = examDom.collectExamQuestions('examNew');
t('判断题识别到 1 道', r.list.length, 1);
t('题型是判断题', r.list[0].type, '判断题');
t('选项 data 是 true/false', r.list[0].options.map(o => o.data), ['true', 'false']);
t('选项字母仍是 A/B', r.list[0].options.map(o => o.letter), ['A', 'B']);
t('选项正文是 对/错', r.list[0].options.map(o => o.text), ['对', '错']);

// =============================================================================
section('5) 多选题：字母块是 num_option_dx');
const multiQ = answerPageQuestion({
    qid: '886439069', typeName: '多选题', typeCode: '1', kind: 'multi',
    typeMark: '(多选题, 5.0 分)', stem: '测试多选题，选择包含数字的选项',
    options: [
        { data: 'A', letter: 'A', text: '吃饭' },
        { data: 'B', letter: 'B', text: '2' },
        { data: 'C', letter: 'C', text: '3' },
        { data: 'D', letter: 'D', text: '4' }
    ]
});
useDoc(docWith(multiQ));
r = examDom.collectExamQuestions('examNew');
t('多选题识别到 1 道', r.list.length, 1);
t('题型是多选题', r.list[0].type, '多选题');
t('字母块 class 是 num_option_dx', /num_option_dx/.test(r.list[0].options[0].el.className), true);

// =============================================================================
section('6) 填空 / 简答：认得出 UEditor');
const fillQ = answerPageQuestion({
    qid: '886439071', typeName: '填空题', typeCode: '2',
    typeMark: '(填空题, 5.0 分)', stem: '输入数字“1”作为答案',
    blankEditors: ['answerEditor8864390711']
});
useDoc(docWith(fillQ));
r = examDom.collectExamQuestions('examNew');
t('填空题识别到 1 道', r.list.length, 1);
t('题型是填空题', r.list[0].type, '填空题');
t('填空题没有选项', r.list[0].options.length, 0);
t('读到 1 个填空编辑器', r.list[0].textEditors.length, 1);
t('编辑器 id 是 answerEditor<qid><空号>', r.list[0].textEditors[0].id, 'answerEditor8864390711');

const essayQ = answerPageQuestion({
    qid: '886439076', typeName: '简答题', typeCode: '4',
    typeMark: '(简答题, 5.0 分)', stem: '简述 TCP 三次握手的过程及其主要目的。',
    essayEditor: 'answer886439076'
});
useDoc(docWith(essayQ));
r = examDom.collectExamQuestions('examNew');
t('简答题识别到 1 道', r.list.length, 1);
t('题型是简答题', r.list[0].type, '简答题');
t('读到 1 个简答编辑器', r.list[0].textEditors.length, 1);
t('编辑器 id 是 answer<qid>', r.list[0].textEditors[0].id, 'answer886439076');

// =============================================================================
section('7) 题型代码兜底（页面没有 #typeName 时按 input[name=type<qid>] 解）');
const noTypeNameQ = answerPageQuestion({
    qid: '886439074', typeName: '', typeCode: '3', kind: 'judge',
    typeMark: '(判断题, 5.0 分)', stem: '判断题测试22，世界上有七个大洋',
    options: [
        { data: 'true', letter: 'A', text: '对' },
        { data: 'false', letter: 'B', text: '错' }
    ]
});
useDoc(docWith(noTypeNameQ));
r = examDom.collectExamQuestions('examNew');
t('按代码 3 解出判断题', r.list.length === 1 ? r.list[0].type : '', '判断题');

// =============================================================================
section('8) 已作答判定（服务端回渲染的选中态 / 答案落点）');
const answeredQ = answerPageQuestion({
    qid: '886439067', typeName: '单选题', typeCode: '0', stem: '测试单选题，选择字数最多的一个',
    answerValue: 'C',
    options: [
        { data: 'A', letter: 'A', text: '支持' },
        { data: 'B', letter: 'B', text: '正常' },
        { data: 'C', letter: 'C', text: '支持支持支持正常', checked: true },
        { data: 'D', letter: 'D', text: '选我' }
    ]
});
useDoc(docWith(answeredQ));
r = examDom.collectExamQuestions('examNew');
t('已勾选的题认作已作答', examDom.isQuestionAnswered(r.list[0]), true);
const freshQ = answerPageQuestion({
    qid: '886439068', typeName: '单选题', typeCode: '0', stem: '另一道还没作答的题目',
    options: [
        { data: 'A', letter: 'A', text: '甲' },
        { data: 'B', letter: 'B', text: '乙' }
    ]
});
useDoc(docWith(freshQ));
r = examDom.collectExamQuestions('examNew');
t('没勾选的题认作未作答', examDom.isQuestionAnswered(r.list[0]), false);

// =============================================================================
section('9) 作答：点的是「行」，单选点已选项 = 取消（所以不能重复点）');
useDoc(docWith(singleQ));
r = examDom.collectExamQuestions('examNew');
const q1 = r.list[0];
const res = examDom.applyExamAnswer(q1, [2]);   // 想选 C
const rowC = q1.options[2].row;
t('点击落在选项行上', rowC.clicked, 1);
t('点完 C 的字母块带上 check_answer', /check_answer/.test(q1.options[2].el.className), true);
t('答案落点写成 C', sandbox._d.getElementById('answer886439067').value, 'C');
// 再点一次同一个 → 超星语义是取消
q1.options[2].row.click();
t('重复点会取消（所以脚本只点一次）', /check_answer/.test(q1.options[2].el.className), false);

// =============================================================================
// 9b) 真机回归（2026-12-20 第 2 次进场实测发现的坑）：
//     选项行上的 role="radio" aria-checked="true" 是**服务端旧值**，页面从不更新
//     ⇒ 判「这题/这个选项是不是已选」时**不能信 aria-checked**，只看字母 span 的 class。
section('9b) aria-checked 旧值不得影响「已选」判定（真实答题页实测）');
const staleQ = answerPageQuestion({
    qid: '886439079', typeName: '单选题', typeCode: '0', stem: 'aria 旧值回归测试题目',
    options: [
        { data: 'A', letter: 'A', text: '甲' },
        //服务端渲染时选的是 B ⇒ B 行的 aria-checked 一直是旧值 true
        { data: 'B', letter: 'B', text: '乙', checked: true },
        //后来脚本点了 A ⇒ C 行仍留着**旧值** aria-checked="true"，但 C 其实没选
        { data: 'C', letter: 'C', text: '丙', aria: 'true' }
    ]
});
useDoc(docWith(staleQ));
r = examDom.collectExamQuestions('examNew');
const sq = r.list[0];
t('夹具里 C 行的 aria-checked 确实是旧值 true', sq.options[2].row.getAttribute('aria-checked'), 'true');
t('按 span class 判定：C 没被选中', examDom.isOptChecked(sq.options[2]), false);
t('按 span class 判定：B 是选中的', examDom.isOptChecked(sq.options[1]), true);
//想选 C：旧逻辑会以为「C 已选」而不点 ⇒ 答案落不下去
const staleRes = examDom.applyExamAnswer(sq, [2]);
t('选中 C 时脚本点了 C 的行', sq.options[2].row.clicked, 1);
t('答案域回读为 C', sandbox._d.getElementById('answer886439079').value, 'C');
t('回读校验判定通过', staleRes.verified && staleRes.verified.ok, true);
//再选一次 C：已选就不该再点（再点会被页面取消）
const staleAgain = examDom.applyExamAnswer(sq, [2]);
t('已选的选项不会被再点一次', sq.options[2].row.clicked, 1);
t('答案域仍是 C', sandbox._d.getElementById('answer886439079').value, 'C');
t('回读校验仍然通过', staleAgain.verified && staleAgain.verified.ok, true);
//点了但页面没反应（真机上出现过）⇒ 回读必须发现「没落上」
const noopQ = answerPageQuestion({
    qid: '886439080', typeName: '单选题', typeCode: '0', stem: '点了没落上回归测试题目',
    options: [
        { data: 'A', letter: 'A', text: '甲' },
        { data: 'B', letter: 'B', text: '乙' }
    ]
});
useDoc(docWith(noopQ));
r = examDom.collectExamQuestions('examNew');
const nq = r.list[0];
nq.options[1].row.click = function () { this.clicked++; };   //模拟「点了但页面没反应」
const noopRes = examDom.applyExamAnswer(nq, [1]);
t('点了但没落上 ⇒ 回读判定为失败', noopRes.verified && noopRes.verified.ok === false, true);
t('失败时指出缺的是哪个选项', (noopRes.verified.missing || []).join(','), 'B');

//真机复现 D：选 C → 别的路径把选择顶成 A → 再想选回 C，必须还能点得动
const latchQ = answerPageQuestion({
    qid: '886439081', typeName: '单选题', typeCode: '0', stem: '选择被顶掉后要能选回来的题目',
    options: [
        { data: 'A', letter: 'A', text: '甲' },
        { data: 'B', letter: 'B', text: '乙' },
        { data: 'C', letter: 'C', text: '丙' }
    ]
});
useDoc(docWith(latchQ));
r = examDom.collectExamQuestions('examNew');
const lq = r.list[0];
examDom.applyExamAnswer(lq, [2]);                       //先选 C
t('先选 C 落上了', sandbox._d.getElementById('answer886439081').value, 'C');
examDom.applyExamAnswer(lq, [0]);                       //再改成 A（C 被顶掉）
t('改成 A 后答案域是 A', sandbox._d.getElementById('answer886439081').value, 'A');
const backRes = examDom.applyExamAnswer(lq, [2]);       //再选回 C —— 旧锁存会点不动
t('被顶掉后还能选回来（锁存不能当点击条件）', sandbox._d.getElementById('answer886439081').value, 'C');
t('选回来后回读校验通过', backRes.verified && backRes.verified.ok, true);

// =============================================================================
section('10) 翻页：只点「下一题」；「下一步」（最后一题）不点');
const nextQ = answerPageQuestion({
    qid: '886439068', typeName: '单选题', typeCode: '0', stem: '第二道题', nextText: '下一题',
    options: [
        { data: 'A', letter: 'A', text: '甲' },
        { data: 'B', letter: 'B', text: '乙' }
    ]
});
useDoc(docWith(nextQ));
examDom.examNextPage('examNew');
const clickedNext = nextQ.querySelector('.nextDiv a').clicked;
t('「下一题」被点了', clickedNext > 0, true);

const lastQ = answerPageQuestion({
    qid: '886439077', typeName: '简答题', typeCode: '4', stem: '最后一题', nextText: '下一步',
    essayEditor: 'answer886439077'
});
useDoc(docWith(lastQ));
logs.length = 0;
examDom.log = function (m) { logs.push(m); };
examDom.examNextPage('examNew');
t('「下一步」没被点（那是整卷预览，不是交卷）', lastQ.querySelector('.nextDiv a').clicked, 0);
t('停手提示写进日志了', logs.join('|').indexOf('最后一题') >= 0, true);

// =============================================================================
section('11) 填空 / 简答作答：AI 返回 → 写进 UEditor');
useDoc(docWith(fillQ));
r = examDom.collectExamQuestions('examNew');
aiState.enable = true; aiState.baseUrl = 'https://api.example.com/v1'; aiState.model = 'm'; aiState.key = 'k';
aiReply = '{"answers":["1"]}';
aiCalled = 0;
let done = null;
examDom.answerTextQuestion(r.list[0], function (good, src) { done = { good: good, src: src }; });
t('填空题走了 AI', aiCalled > 0, true);
t('填空题作答成功', done && done.good, true);
t('答案写进了 UEditor', editorState['answerEditor8864390711'].getContent(), '1');

useDoc(docWith(essayQ));
r = examDom.collectExamQuestions('examNew');
aiReply = '{"answers":["三次握手：SYN → SYN+ACK → ACK，用于确认双方收发能力并同步初始序列号。"]}';
aiCalled = 0;
done = null;
examDom.answerTextQuestion(r.list[0], function (good, src) { done = { good: good, src: src }; });
t('简答题走了 AI', aiCalled > 0, true);
t('简答题作答成功', done && done.good, true);
t('简答答案写进了 UEditor', /三次握手/.test(editorState['answer886439076'].getContent()), true);

// =============================================================================
section('12) 硬红线：代码里仍然没有交卷逻辑');
const forbidden = ['submitConfirmPop', 'answerDirectSubmit', 'finalSubmitTest', 'submitForm('];
forbidden.forEach(f => {
    t('代码里没有 ' + f, modCodeNoComment.indexOf(f) >= 0, false);
});
t('探针选择器覆盖了真实答题页', examDom.PROBE_SELECTORS.indexOf('.stem_answer') >= 0 &&
    examDom.PROBE_SELECTORS.indexOf('.answerBg') >= 0 &&
    examDom.PROBE_SELECTORS.indexOf('.answer_p') >= 0, true);

// =============================================================================
console.log('\n----------------------------------------');
console.log('结果: 通过 ' + pass + ' 项，失败 ' + fail + ' 项');
console.log('----------------------------------------');
process.exit(fail ? 1 : 0);
