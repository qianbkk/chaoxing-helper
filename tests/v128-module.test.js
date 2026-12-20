// tests/v128-module.test.js —— v1.12.8「考试端按实际情况处理」断言
// 运行：node tests/v128-module.test.js
//
// 【背景】
//   2026-12-20 第 3 轮真机复测（用户把 v1.12.7 真装进 ScriptCat，在自建测试卷
//   「新建试卷20261220130643」上连跑三轮）又暴露三件事，v1.12.8 逐条处理：
//
//     E. **重考会把上一次的作答带回来** —— 服务端按「学生 + 试卷」保留答案，新一轮进场时
//        上一轮的选中态/答案域照样渲染；脚本「已作答就跳过」于是把整卷 10 题全跳了。
//        ⇒ 面板新增开关「考试端强制重答」（GM 键 unrivalExExamForce，**默认关**）：
//          开启后已作答的题也重新作答并覆盖（只覆盖答案，仍然不自动交卷）。
//     F. **交卷限制是每场考试自己的设置，不是固定 10 分钟** —— 页面里有
//        input#submitLimitTime（开考后多少分钟内服务端拒绝交卷，分钟），
//        另有 groupLimitTimeType/groupMinLimitTime（分组限制）。
//        ⇒ 改成读页面上的实际值再提示；页面没设限制时不再说「10 分钟」。
//     G. **整卷预览页被当成了答题页** —— /mooc2/exam/preview 上有全部题目，但它不是答题页；
//        脚本在上面等满 15 秒超时，还自动跑了只读探针，报「页面结构可能又变了」（误导）。
//        ⇒ 单独识别成 examPreview：**直接停手**（不识别题、不探针、不作答）。
//
// 【本测试锁的东西】
//   1) 版本号与模块标记（v1.12.8 考试端模块在、v1.12.7 的已被整段替换）
//   2) 页面识别：整卷预览页 = examPreview；三个只读页仍然不识别
//   3) 交卷限制读页面实际值（submitLimitTime / groupMinLimitTime / 没设置）
//   4) 强制重答开关：默认关；面板接线完整；开启后**真的覆盖**已有答案
//   5) 整卷预览页直接停手（不收题、不探针、不作答）
//   6) 硬红线：代码里仍然没有交卷逻辑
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
// 模拟超星 addChoice 语义：点未选项 → 字母 span 加 check_answer + 写 #answer<qid>；
// 点已选项 → **取消**（单选尤其致命）。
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
            makeEl('input', { attrs: { id: 'answer' + qid, name: 'answer' + qid }, value: cfg.answerValue || '' }),
            makeEl('div', { cls: 'stem_answer', children: rows })
        ]
    });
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
                            makeEl('div', {
                                cls: 'splitS-right', children: [form]
                            })
                        ]
                    }),
                    makeEl('div', {
                        cls: 'noSplitBx', children: [
                            makeEl('h2', { cls: 'type_tit', text: cfg.typeTit || '一、 单选题 （共 2 题，10.0 分）' }),
                            makeEl('h3', {
                                cls: 'mark_name colorDeep', children: [
                                    makeEl('span', { cls: 'colorShallow', text: cfg.typeMark || '(单选题, 5.0 分)' }),
                                    stemBox
                                ]
                            })
                        ]
                    })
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
let aiReply = '';
let aiCalled = 0;
const gmStore = {};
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
    _w: { top: {}, UE: { getEditor: function () { return null; } } },
    ctBank: {
        ask: function (q, t, cb) { cb(ctState.askResult ? { ok: true, data: ctState.askResult } : { ok: false }); },
        matchText: function () { return { idxs: ctState.matchIdxs }; }
    },
    aiState: aiState,
    parseAnswerIndex: function (txt) {
        //v1.12.9：真实的 parseAnswerIndex 认得带引号的序号（["1"]），替身也要认
        const m = /"answers"\s*:\s*\[\s*"?(\d+)/.exec(String(txt || ''));
        return m ? [parseInt(m[1], 10)] : [];
    },
    setTimeout: setTimeout,
    clearTimeout: clearTimeout,
    setInterval: setInterval,
    clearInterval: clearInterval,
    GM_getValue: function (k, d) { return Object.prototype.hasOwnProperty.call(gmStore, k) ? gmStore[k] : d; },
    GM_setValue: function (k, v) { gmStore[k] = v; },
    GM_xmlhttpRequest: function (opts) {
        aiCalled++;
        opts.onload({
            responseText: JSON.stringify({
                choices: [{ message: { content: aiReply }, finish_reason: 'stop' }]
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
//面板替身：只收集日志，不碰 DOM
examDom.panel = { init: function () { }, add: function () { }, addText: function () { }, render: function () { } };
examDom.log = function (m) { logs.push(String(m)); };

// =============================================================================
section('1) 版本号与模块标记');
t('@version 不低于 1.13.1-AI（发版时不用再改这个断言）', cmpVersion(versionOf(src), [1, 13, 1]) >= 0, true);
t('旧的 1.12.7-AI 版本号已不存在', src.includes('// @version      1.12.7-AI'), false);
t('v1.12.8 考试端模块在', modCode.length > 1000, true);
t('v1.12.7 的旧模块标记已被整段替换', src.includes('v1.12.7 考试端（真实答题页适配 + 填空/简答）开始'), false);
t('模块里有强制重答开关读取', typeof examDom.forceReAnswerEnabled === 'function', true);
t('模块里有交卷限制读取', typeof examDom.examSubmitLimitMinutes === 'function', true);
t('模块里有交卷限制文案', typeof examDom.examSubmitLimitText === 'function', true);

// =============================================================================
section('2) 页面识别：整卷预览页单独识别；只读页仍然不识别');
t('整卷预览页 → examPreview', examDom.matchExamPage('/mooc2/exam/preview', 'https://x/mooc2/exam/preview'), 'examPreview');
t('整卷预览页（带尾斜杠）→ examPreview', examDom.matchExamPage('/exam-ans/mooc2/exam/preview/', 'https://x/'), 'examPreview');
t('新版答题页 → examNew', examDom.matchExamPage('/exam-ans/exam/test/reVersionTestStartNew', 'https://x/exam/test/reVersionTestStartNew'), 'examNew');
t('旧版答题页 → examOld', examDom.matchExamPage('/exam/test/reVersionTestStartNew', 'https://x/exam/test/reVersionTestStartNew'), 'examOld');
t('交卷页不识别', examDom.matchExamPage('/exam-ans/exam/test/look', 'https://x/'), '');
t('试卷详情页不识别', examDom.matchExamPage('/exam-ans/exam/test/reVersionPaperMarkContentNew', 'https://x/'), '');
t('考试说明页不识别', examDom.matchExamPage('/exam-ans/exam/test/examcode/examnotes', 'https://x/'), '');

// =============================================================================
section('3) 交卷限制读页面实际设置（不写死 10 分钟）');
function limitDoc(fields) {
    const doc = newDoc();
    Object.keys(fields).forEach(k => {
        doc.body.appendChild(makeEl('input', { attrs: { id: k }, value: String(fields[k]) }));
    });
    return doc;
}
useDoc(limitDoc({ submitLimitTime: 10 }));
t('页面写 10 分钟 → 读到 10', examDom.examSubmitLimitMinutes(), 10);
t('提示文案里带 10', /10/.test(examDom.examSubmitLimitText()), true);
useDoc(limitDoc({ submitLimitTime: 1 }));
t('页面写 1 分钟 → 读到 1', examDom.examSubmitLimitMinutes(), 1);
useDoc(limitDoc({ submitLimitTime: 2 }));
t('页面写 2 分钟 → 读到 2', examDom.examSubmitLimitMinutes(), 2);
useDoc(limitDoc({}));
t('页面没这个字段 → 0（本场没设限制）', examDom.examSubmitLimitMinutes(), 0);
t('没设限制时文案不说 10 分钟', examDom.examSubmitLimitText().indexOf('10 分钟') < 0, true);
t('没设限制时文案说没设置', /没有设置/.test(examDom.examSubmitLimitText()), true);
useDoc(limitDoc({ groupLimitTimeType: 1, groupMinLimitTime: 5 }));
t('分组限制生效 → 读到 5', examDom.examSubmitLimitMinutes(), 5);
useDoc(limitDoc({ submitLimitTime: 0, groupLimitTimeType: 0, groupMinLimitTime: '' }));
t('两个字段都是 0 → 没有限制', examDom.examSubmitLimitMinutes(), 0);
t('代码里没有写死「10 分钟」', modCodeNoComment.indexOf('10 分钟') < 0, true);

// =============================================================================
section('4) 强制重答开关：默认关 + 面板接线 + 真的覆盖已有答案');
t('默认关闭（GM 里没有这个键）', examDom.forceReAnswerEnabled(), false);
gmStore['unrivalExExamForce'] = '1';
t('GM 键为 1 时开启', examDom.forceReAnswerEnabled(), true);
delete gmStore['unrivalExExamForce'];

// —— 面板接线（发布件里必须四件套齐全）——
t('面板有 unrivalExExamForce 复选框', src.includes('id="unrivalExExamForce"'), true);
t('cfg 读 GM 键', src.includes("examForce: GM_getValue('unrivalExExamForce', '0') == '1'"), true);
t('保存时写 GM 键', src.includes("GM_setValue('unrivalExExamForce', extras.cfg.examForce ? '1' : '0')"), true);
t('面板回填', src.includes("_exForceEl.checked = extras.cfg.examForce"), true);
t('状态文案里有「强制重答」', src.includes("on.push('强制重答')"), true);

// —— 行为：已作答的题，默认跳过；开了强制重答就覆盖重答 ——
const answeredQ = answerPageQuestion({
    qid: '886439067', typeName: '单选题', typeCode: '0', stem: '服务端已经作答过的题',
    answerValue: 'C',
    options: [
        { data: 'A', letter: 'A', text: '甲' },
        { data: 'B', letter: 'B', text: '乙' },
        { data: 'C', letter: 'C', text: '丙', checked: true }
    ]
});
useDoc(docWith(answeredQ));
logs.length = 0; aiCalled = 0;
aiState.enable = true; aiState.baseUrl = 'https://api.example.com/v1'; aiState.model = 'm'; aiState.key = 'k';
aiReply = '{"answers":["1"]}';   //AI 答 A
examDom.answerExamPage('examNew');
t('默认：已作答的题被跳过', logs.join('|').indexOf('已经作答过') >= 0, true);
t('默认：没有调用 AI', aiCalled, 0);
t('默认：答案域保持服务端的旧答案 C', sandbox._d.getElementById('answer886439067').value, 'C');

gmStore['unrivalExExamForce'] = '1';
logs.length = 0; aiCalled = 0;
examDom.answerExamPage('examNew');
t('强制重答：日志里明确说明已开启', logs.join('|').indexOf('强制重答已开启') >= 0, true);
t('强制重答：调用了 AI', aiCalled > 0, true);
t('强制重答：把旧的 C 覆盖成 A', sandbox._d.getElementById('answer886439067').value, 'A');
delete gmStore['unrivalExExamForce'];

// —— v1.12.9：AI 不可用时的兜底策略（默认保留原答案）——
//  这一段在 v1.12.9 才成立：v1.12.8 的兜底是「只选第一项」，AI 失败时也会覆盖旧答案。
//  注意：题面替身会被点击改写，所以这里要**重新造一个**（不能复用上面那个）。
const answeredQ2 = answerPageQuestion({
    qid: '886439067', typeName: '单选题', typeCode: '0', stem: '服务端已经作答过的题',
    answerValue: 'C',
    options: [
        { data: 'A', letter: 'A', text: '甲' },
        { data: 'B', letter: 'B', text: '乙' },
        { data: 'C', letter: 'C', text: '丙', checked: true }
    ]
});
useDoc(docWith(answeredQ2));   //把答案域恢复成服务端原来的 C
aiReply = '这不是 JSON';    //AI 返回无法解析 ⇒ 走兜底分支
gmStore['unrivalExExamForce'] = '1';
logs.length = 0; aiCalled = 0;
examDom.answerExamPage('examNew');
t('兜底默认策略：不再覆盖已有的正确答案 C', sandbox._d.getElementById('answer886439067').value, 'C');
t('兜底默认策略：日志写明失败原因', logs.join('|').indexOf('AI返回无法解析') >= 0, true);
t('兜底默认策略：日志写明保留原答案', logs.join('|').indexOf('保留原答案') >= 0, true);
gmStore['unrivalAiFallback'] = 'first';
logs.length = 0; aiCalled = 0;
examDom.answerExamPage('examNew');
t('兜底策略 first：仍然只选第一项（旧行为）', sandbox._d.getElementById('answer886439067').value, 'A');
delete gmStore['unrivalAiFallback'];
delete gmStore['unrivalExExamForce'];
aiReply = '{"answers":["1"]}';

// =============================================================================
section('5) 整卷预览页：直接停手（不收题、不探针、不作答）');
let collectCalls = 0;
const realCollect = examDom.collectExamQuestions;
examDom.collectExamQuestions = function () { collectCalls++; return realCollect.apply(this, arguments); };
logs.length = 0;
examDom.start('examPreview', 'answer');
t('预览页没有去收题', collectCalls, 0);
t('预览页给了一句说明', logs.join('|').indexOf('整卷预览页') >= 0, true);
t('预览页没有开始作答', logs.join('|').indexOf('识别到') < 0, true);
t('预览页没有跑探针', logs.join('|').indexOf('DOM 探针') < 0, true);
examDom.collectExamQuestions = realCollect;

// =============================================================================
section('6) 硬红线：代码里仍然没有交卷逻辑');
const forbidden = ['submitConfirmPop', 'answerDirectSubmit', 'finalSubmitTest', 'submitForm('];
forbidden.forEach(f => {
    t('代码里没有 ' + f, modCodeNoComment.indexOf(f) >= 0, false);
});
t('跳过条件带强制重答判断', modCodeNoComment.indexOf('isQuestionAnswered(q) && !self.forceReAnswer') >= 0, true);

// =============================================================================
console.log('\n----------------------------------------');
console.log('结果: 通过 ' + pass + ' 项，失败 ' + fail + ' 项');
console.log('----------------------------------------');
process.exit(fail ? 1 : 0);
