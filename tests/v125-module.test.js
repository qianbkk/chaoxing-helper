// tests/v125-module.test.js —— v1.12.5「考试端多策略识别 + 只读 DOM 探针」断言
// 运行：node tests/v125-module.test.js
//
// 【背景】
//   v1.12.4 的考试端选择器全部来自**试卷详情页**（实测源码在
//   src/tools/exam-probe/exam-paper-detail.html）。但 2026-12-06 的静态取证显示
//   **答题页用的是另一套题面 DOM**：
//     · 选项是 .num_option（圆形=单选）/ .num_option_dx（方形=多选）/ .line_option
//       这些**字母块**，正文在 .line_option_answer / .judgment_option / .order_answer；
//     · 该样式包（newBuiltStudent.css）里**没有任何 input[type=radio|checkbox] 样式**
//       ⇒ 选项不是原生 input；
//     · 题干在 .stemText / .stem_con，答题卡在 .marking_content。
//   实测详情页源码里 .stem_con / .stemText / .num_option / .line_option /
//   .marking_content **各 0 命中**（它用的是 .questionLi / span.qtContent /
//   ul.mark_letter，各 50 命中）⇒ 两页不是同一套 DOM。
//
//   而答题页**进不去**（考试入口是通知→说明页→点「进入考试」才进，进一次就是一次机会），
//   所以真实 DOM 只能靠**只读探针**在用户自己那场考试里取证。
//
// 【本测试锁的东西】
//   1) 版本号与模块标记（v1.12.5 考试端模块在、v1.12.4 的已被整段替换）
//   2) 页面识别：三个只读页仍然不识别
//   3) 策略表：S1 详情页式 / S2 新版学生端式 / S3 结构启发式
//   4) S1 收题（夹具照抄实测详情页结构）
//   5) S2 收题（夹具照抄样式包推断出的结构）
//   6) 两套结构并存 → 题数不翻倍
//   7) 置信度校验：只读到字母的题、选项数异常的题、题型不支持的题 → 跳过
//   8) S3 启发式收题
//   9) 点击行为：点字母块、点击后回读、防重复点、多选取消
//  10) 探针：输出内容 + **一个元素都没点**
//  11) 探针开关：默认关闭、面板有开关、三种模式
//  12) 硬红线：没有交卷逻辑、探针不发网络请求
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { versionOf, cmpVersion, panelHtmlOf, blockIndex, blockCount, blockHtml, hasId, sliceModule } = require('./helpers/panel');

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
        const parts = part.split(/\s+/).filter(x => x !== '>');
        const matchFrom = (nodes, idx) => {
            const out = [];
            nodes.forEach(n => {
                if (idx < 0) { out.push(n); return; }
                const seg = parts[idx];
                if (idx === parts.length - 1) {
                    descendants(n).forEach(d => { if (matchSimple(d, seg)) out.push(d); });
                } else {
                    (n._children || []).filter(c => matchSimple(c, seg))
                        .forEach(c => { matchFrom([c], idx - 1).forEach(x2 => out.push(x2)); });
                }
            });
            return out;
        };
        matchFrom([root2], parts.length - 1).forEach(x3 => { if (res.indexOf(x3) < 0) res.push(x3); });
    });
    return res;
}
function allText(el) {
    let t = el._text || '';
    (el._children || []).forEach(c => { t += ' ' + allText(c); });
    return t;
}
function renderHtml(el) {
    let attrs = '';
    if (el._cls) attrs += ' class="' + el._cls + '"';
    for (const k in el._attrs) { if (Object.prototype.hasOwnProperty.call(el._attrs, k)) attrs += ' ' + k + '="' + el._attrs[k] + '"'; }
    const kids = (el._children || []).map(renderHtml).join('');
    const own = el._text || '';
    return '<' + el.tagName.toLowerCase() + attrs + '>' + own + kids + '</' + el.tagName.toLowerCase() + '>';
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
        get innerText() { return allText(this); },
        get textContent() { return allText(this); },
        get value() { return this._value; },
        get outerHTML() { return renderHtml(this); },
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
            // 模拟「点中之后页面加选中态」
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

// ---------------------------------------------------------------- 页面夹具
// A. 详情页式（**实测**结构：src/tools/exam-probe/exam-paper-detail.html）
function detailQuestion(idx, typeText, stem, options) {
    const lis = options.map(o => makeEl('li', { text: o }));
    return makeEl('div', {
        cls: 'marBom60 questionLi scroll_884939966',
        attrs: { id: 'question884939966' + idx, 'data': '884939966' + idx },
        children: [
            makeEl('div', {
                cls: 'aiArea', children: [
                    makeEl('div', {
                        cls: 'aiAreaContent', children: [
                            makeEl('h3', {
                                cls: 'mark_name colorDeep', children: [
                                    makeEl('span', { cls: 'colorShallow', text: typeText }),
                                    makeEl('span', { cls: 'qtContent', text: stem })
                                ]
                            }),
                            makeEl('ul', { cls: 'mark_letter colorDeep qtDetail', children: lis })
                        ]
                    })
                ]
            })
        ]
    });
}
function fixtureDetail() {
    const doc = newDoc();
    doc.body.appendChild(makeEl('div', { cls: 'fanyaMarking TiMu', children: [
        makeEl('h2', { cls: 'type_tit', text: '一. 单选题（共 1 题，2.0 分）' }),
        detailQuestion(1, '(单选题, 2.0 分)', '如果实验出现火情，要立即（）。',
            ['A. 停止加热,移开可燃物,切断电源', 'B. 以上都对'])
    ] }));
    doc.body.appendChild(detailQuestion(2, '(判断题, 2.0 分)', '实验室安全准入考试可以代考。',
        ['A. 正确', 'B. 错误']));
    return doc;
}

// B. 新版学生端式（**依样式包推断**：字母块 .num_option + 正文 .line_option_answer）
function newStuQuestion(typeText, stem, options) {
    const rows = options.map((o, i) => makeEl('div', {
        cls: 'optRow', children: [
            makeEl('span', { cls: 'num_option', text: String.fromCharCode(65 + i) }),
            makeEl('span', { cls: 'line_option_answer', text: o })
        ]
    }));
    return makeEl('div', {
        cls: 'stem_con', children: [
            makeEl('div', { cls: 'tit_number', children: [makeEl('span', { cls: 'qnoText', text: '1.' })] }),
            makeEl('div', {
                cls: 'stemText', children: [
                    makeEl('span', { text: stem }),
                    makeEl('span', { cls: 'typeTip', text: typeText })
                ]
            })
        ].concat(rows)
    });
}
function fixtureNewStu() {
    const doc = newDoc();
    doc.body.appendChild(makeEl('div', { cls: 'marking_content', children: [
        newStuQuestion('(单选题, 2.0 分)', '如果实验出现火情，要立即（）。',
            ['停止加热,移开可燃物,切断电源', '以上都对', '等待火情自行熄灭'])
    ] }));
    return doc;
}

// C. 两套结构并存（同一道题出现两次）→ 题数不能翻倍
function fixtureBoth() {
    const doc = newDoc();
    doc.body.appendChild(detailQuestion(1, '(单选题, 2.0 分)', '如果实验出现火情，要立即（）。',
        ['A. 停止加热,移开可燃物,切断电源', 'B. 以上都对']));
    doc.body.appendChild(newStuQuestion('(单选题, 2.0 分)', '如果实验出现火情，要立即（）。',
        ['停止加热,移开可燃物,切断电源', '以上都对', '等待火情自行熄灭']));
    return doc;
}

// D. 选项只剩字母（读不到正文）→ 必须跳过
function fixtureLettersOnly() {
    const doc = newDoc();
    const rows = ['A', 'B'].map((o, i) => makeEl('div', {
        cls: 'optRow', children: [
            makeEl('span', { cls: 'num_option', text: o }),
            makeEl('span', { cls: 'line_option_answer', text: o })
        ]
    }));
    doc.body.appendChild(makeEl('div', {
        cls: 'stem_con', children: [
            makeEl('div', { cls: 'stemText', children: [makeEl('span', { text: '这个选项正文丢了，只剩字母。' })] }),
            makeEl('span', { cls: 'typeTip', text: '(单选题, 2.0 分)' })
        ].concat(rows)
    }));
    return doc;
}

// E. 结构启发式：没有任何考试专用 class，只有「A.」「B.」文本 + 分组标题
function fixtureHeuristic() {
    const doc = newDoc();
    doc.body.appendChild(makeEl('div', { cls: 'wrap', children: [
        makeEl('h2', { cls: 'type_tit', text: '一. 单选题（共 1 题，2.0 分）' }),
        makeEl('div', { cls: 'plainQ', children: [
            makeEl('div', { cls: 'plainStem', text: '实验室安全准入考试可以代考。' }),
            makeEl('div', { children: [makeEl('span', { text: 'A. 正确' })] }),
            makeEl('div', { children: [makeEl('span', { text: 'B. 错误' })] })
        ] })
    ] }));
    return doc;
}

// F. 详情页式 + 选项带原生 input（超星有些页面会给 input）
function detailQuestionWithInput(idx, typeText, stem, options, inputType) {
    const lis = options.map((o, i) => makeEl('li', {
        text: 'ABCDEFGH'[i] + '. ' + o,
        children: [makeEl('input', { attrs: { type: inputType, name: 'q' + idx, value: 'ABCDEFGH'[i] } })]
    }));
    return makeEl('div', {
        cls: 'questionLi', attrs: { id: 'question' + idx }, children: [
            makeEl('div', {
                cls: 'aiAreaContent', children: [
                    makeEl('h3', {
                        cls: 'mark_name colorDeep', children: [
                            makeEl('span', { cls: 'colorShallow', text: typeText }),
                            makeEl('span', { cls: 'qtContent', text: stem })
                        ]
                    }),
                    makeEl('ul', { cls: 'mark_letter', children: lis })
                ]
            })
        ]
    });
}
function fixtureDetailWithInput() {
    const doc = newDoc();
    doc.body.appendChild(detailQuestionWithInput(1, '(单选题, 2.0 分)', '如果实验出现火情，要立即（）。',
        ['停止加热', '以上都对'], 'radio'));
    doc.body.appendChild(detailQuestionWithInput(2, '(多选题, 3.0 分)', '下列属于个人防护用品的有（）。',
        ['护目镜', '口罩', '拖鞋', '手套'], 'checkbox'));
    return doc;
}

// F2. 新版学生端式，但**选项是题干的兄弟节点**（不在 .stem_con 里面）
function fixtureNewStuSiblingOptions() {
    const doc = newDoc();
    doc.body.appendChild(makeEl('div', { cls: 'qWrap', children: [
        makeEl('div', { cls: 'stem_con', children: [
            makeEl('div', { cls: 'stemText', children: [
                makeEl('span', { text: '如果实验出现火情，要立即（）。' }),
                makeEl('span', { cls: 'typeTip', text: '(单选题, 2.0 分)' })
            ]})
        ]}),
        makeEl('div', { cls: 'optRow', children: [
            makeEl('span', { cls: 'num_option', text: 'A' }),
            makeEl('span', { cls: 'line_option_answer', text: '停止加热,移开可燃物' })
        ]}),
        makeEl('div', { cls: 'optRow', children: [
            makeEl('span', { cls: 'num_option', text: 'B' }),
            makeEl('span', { cls: 'line_option_answer', text: '以上都对' })
        ]})
    ] }));
    return doc;
}

// G. 旧版页面（v1.3 从上游移植的那套结构）
function buildOldQuestion(idx, stem) {
    const clear = makeEl('div', { cls: 'clearfix', text: stem });
    const title = makeEl('div', { cls: 'Cy_TItle', children: [clear] });
    const li1 = makeEl('li', { text: 'A. 对', children: [makeEl('input', { attrs: { type: 'radio', name: 'answer' + idx, value: 'A' } })] });
    const li2 = makeEl('li', { text: 'B. 错', children: [makeEl('input', { attrs: { type: 'radio', name: 'answer' + idx, value: 'B' } })] });
    return makeEl('div', { cls: 'TiMu', children: [title, makeEl('div', { cls: 'Cy_ulTop', children: [li1, li2] })] });
}
function fixtureOld() {
    const doc = newDoc();
    doc.body.appendChild(buildOldQuestion(1, '旧版题干一'));
    doc.body.appendChild(buildOldQuestion(2, '旧版题干二'));
    doc.body.appendChild(makeEl('input', { attrs: { name: 'type1' }, value: '0' }));
    return doc;
}

// ---------------------------------------------------------------- 载入模块
const ctState = { askResult: null, matchIdxs: [] };
// v1.13.8 起：模块标记里的版本号会随发布变 ⇒ 按「模块名」切片，不写死整行标记
const modCode = sliceModule(src, '考试端');
// 去掉注释后再查「有没有交卷逻辑」——注释里会提到 submitConfirmPop（说明为什么不做），
// 但代码里不能有
function stripComments(text) {
    return text
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .split('\n')
        .filter(line => !/^\s*\/\//.test(line))
        .join('\n');
}
const modCodeNoComment = stripComments(modCode);

const sandbox = {
    console: console,
    _d: newDoc(),
    _w: { top: {} },
    ctBank: {
        ask: function (q, t, cb) { cb(ctState.askResult ? { ok: true, data: ctState.askResult } : { ok: false }); },
        matchText: function () { return { idxs: ctState.matchIdxs }; }
    },
    aiState: { enable: false, baseUrl: '', model: '', key: '', timeout: 30000 },
    parseAnswerIndex: function () { return []; },
    GM_getValue: function (k, d) { return d; },
    GM_setValue: function () { },
    GM_xmlhttpRequest: function () { throw new Error('测试里不允许发请求'); },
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
t('存在考试端模块起始标记', modCode.indexOf('开始 ====================') >= 0, true);
t('存在考试端模块结束标记', modCode.indexOf('结束 ====================') >= 0, true);
t('v1.12.4 的考试端模块已被整段替换',
    src.includes('//==================== v1.12.4 考试端（按真实 DOM 重写）开始 ===================='), false);

// =============================================================================
section('2) 页面识别：三个只读页仍然不识别');
t('交卷成功页不识别', examDom.matchExamPage('/exam-ans/exam/test/look', 'https://mooc1.chaoxing.com/exam-ans/exam/test/look'), '');
t('试卷详情页不识别', examDom.matchExamPage('/exam-ans/exam/test/reVersionPaperMarkContentNew', 'https://x/reVersionPaperMarkContentNew'), '');
t('考试说明页认 examNotes（v1.13.9 起：进考试之前那一页也要挂上面板，只是不作答）', examDom.matchExamPage('/exam-ans/exam/test/examcode/examnotes', 'https://x/examnotes'), 'examNotes');
t('新版答题页判 examNew', examDom.matchExamPage('/exam-ans/exam/test/reVersionTestStartNew', 'https://x/reVersionTestStartNew'), 'examNew');
t('旧路径答题页判 examOld', examDom.matchExamPage('/exam/test/reVersionTestStartNew', 'https://x/reVersionTestStartNew'), 'examOld');
t('新版作业页判 workNew', examDom.matchExamPage('/mooc2/work/dowork', 'https://x/dowork'), 'workNew');
t('旧版作业页判 workOld', examDom.matchExamPage('/work/doHomeWorkNew', 'https://x/doHomeWorkNew'), 'workOld');
t('学习页不误判', examDom.matchExamPage('/mycourse/studentstudy', 'https://x/mycourse/studentstudy'), '');
t('mooc-ans 前缀也判 examNew', examDom.matchExamPage('/mooc-ans/exam/test/reVersionTestStartNew', 'https://x/mooc-ans/exam/test/reVersionTestStartNew'), 'examNew');
t('⚠️ 不再靠 newMooc=true 猜新旧（无前缀 + newMooc 仍是 examOld）',
    examDom.matchExamPage('/exam/test/reVersionTestStartNew', 'https://x/exam/test/reVersionTestStartNew?newMooc=true'), 'examOld');
//v1.12.8：整卷预览页（/mooc2/exam/preview）上面有全部题目，但它**不是答题页** ——
//单独识别成 examPreview，脚本在上面直接停手（不做题、不探针、不等超时）。
t('新版考试 preview 判 examPreview（v1.12.8 起单独识别）', examDom.matchExamPage('/mooc2/exam/preview', 'https://x/mooc2/exam/preview'), 'examPreview');
t('尾斜杠也认', examDom.matchExamPage('/exam-ans/exam/test/reVersionTestStartNew/', 'https://x/reVersionTestStartNew/'), 'examNew');

// =============================================================================
section('2b) parseExamType：题型从题干文字里解析');
t('单选题', examDom.parseExamType('(单选题, 2.0 分)'), '单选题');
t('多选题', examDom.parseExamType('(多选题, 3.0 分)'), '多选题');
t('判断题', examDom.parseExamType('(判断题, 2.0 分)'), '判断题');
t('填空题', examDom.parseExamType('(填空题, 4.0 分)'), '填空题');
t('简答题', examDom.parseExamType('(简答题, 10.0 分)'), '简答题');
t('认不出来返回空', examDom.parseExamType('随便什么'), '');
t('空串返回空', examDom.parseExamType(''), '');
t('题型标记能从题干里摘掉', examDom.stripExamTypeMark('(单选题, 2.0 分) 实验室安全'), '实验室安全');
t('摘掉标记后仍去掉题号', examDom.stripExamTypeMark('12. 实验室安全'), '实验室安全');

// =============================================================================
section('2c) normText / matchAnswerText / ctAsk');
t('去掉选项字母与空格', examDom.normText('A. 人民代表大会制度'), '人民代表大会制度');
t('去掉首尾空白', examDom.normText('  正确  '), '正确');
t('空串', examDom.normText(''), '');
ctState.matchIdxs = [0];
t('matchAnswerText 转发给 ctBank.matchText',
    examDom.matchAnswerText('人民代表大会制度', [{ text: 'A. 人民代表大会制度' }, { text: 'B. 政协' }]), [0]);
ctState.matchIdxs = [];
t('没匹配上返回空数组', examDom.matchAnswerText('完全不存在的答案', [{ text: 'A' }, { text: 'B' }]), []);
let ctCb = 'NOTCALLED';
ctState.askResult = '人民代表大会制度';
examDom.ctAsk('人民代表大会制度', '单选题', (v) => { ctCb = v; });
t('题库命中即回调答案', ctCb, '人民代表大会制度');
ctState.askResult = null;
ctCb = 'NOTCALLED';
examDom.ctAsk('题库里没有的题', '单选题', (v) => { ctCb = v; });
t('题库未收录返回 null（交给 AI）', ctCb, null);

// =============================================================================
section('3) 策略表');
const stratNew = examDom.examStrategies('examNew');
t('examNew 有两条选择器策略', stratNew.map(x => x.id), ['detail', 'newStu']);
t('detail 策略的题干选择器是 span.qtContent', stratNew[0].stem, 'span.qtContent');
t('detail 策略的选项容器是 ul.mark_letter', stratNew[0].optBox, 'ul.mark_letter');
t('newStu 策略的题干选择器是 .stemText', stratNew[1].stem, '.stemText');
t('newStu 策略的选项是字母块', stratNew[1].optItem, '.num_option,.num_option_dx,.line_option');
t('newStu 策略的选项正文选择器', stratNew[1].optText, '.line_option_answer,.judgment_option,.order_answer');
t('旧版页面走 legacy 策略', examDom.examStrategies('examOld').map(x => x.id), ['legacy']);
t('探针选择器表非空', examDom.PROBE_SELECTORS.length > 15, true);

// =============================================================================
section('4) S1 详情页式收题（夹具照抄实测结构）');
useDoc(fixtureDetail());
let r = examDom.collectExamQuestions('examNew');
t('详情页夹具识别到 2 道题', r.list.length, 2);
t('用的策略是 detail', r.strategies.indexOf('detail') >= 0, true);
t('第 1 题题型是单选题', r.list[0] && r.list[0].type, '单选题');
t('第 1 题题干不含题型标记', r.list[0] && r.list[0].question, '如果实验出现火情，要立即（）。');
t('第 1 题有 2 个选项', r.list[0] && r.list[0].options.length, 2);
t('第 1 题选项文本去掉字母前缀', r.list[0] && r.list[0].options[0].text, '停止加热,移开可燃物,切断电源');
t('第 2 题题型是判断题', r.list[1] && r.list[1].type, '判断题');
t('第 2 题题干正确', r.list[1] && r.list[1].question, '实验室安全准入考试可以代考。');

// =============================================================================
section('5) S2 新版学生端式收题（依样式包推断的结构）');
useDoc(fixtureNewStu());
r = examDom.collectExamQuestions('examNew');
t('新版学生端夹具识别到 1 道题', r.list.length, 1);
t('题型从题干里的标记解析出来', r.list[0] && r.list[0].type, '单选题');
t('题干去掉题型标记', r.list[0] && r.list[0].question, '如果实验出现火情，要立即（）。');
t('选项数是 3', r.list[0] && r.list[0].options.length, 3);
t('选项正文取自 .line_option_answer（不是字母）',
    r.list[0] && r.list[0].options[0].text, '停止加热,移开可燃物,切断电源');
t('选项没有变成纯字母',
    r.list[0] && r.list[0].options.every(o => !/^[A-Ha-h]$/.test(o.text)), true);
t('点击目标是字母块 .num_option',
    r.list[0] && r.list[0].options[0].click.className.indexOf('num_option') >= 0, true);

// =============================================================================
section('5b) S2：选项是题干的兄弟节点时也要能收到');
useDoc(fixtureNewStuSiblingOptions());
r = examDom.collectExamQuestions('examNew');
t('兄弟节点结构的选项也收到了题', r.list.length, 1);
t('兄弟节点结构的选项正文正确',
    r.list[0] && r.list[0].options[0].text, '停止加热,移开可燃物');
t('兄弟节点结构的题型正确', r.list[0] && r.list[0].type, '单选题');

// =============================================================================
section('6) 两套结构并存 → 题数不翻倍');
useDoc(fixtureBoth());
r = examDom.collectExamQuestions('examNew');
t('同一道题被两套策略都收到时只算一道', r.list.length, 1);

// =============================================================================
section('7) 置信度校验：认不准就跳过');
useDoc(fixtureLettersOnly());
r = examDom.collectExamQuestions('examNew');
t('只读到字母的题被跳过', r.list.length, 0);
t('跳过原因写明「只剩字母」',
    Object.keys(r.reasons).some(k => k.indexOf('只剩字母') >= 0), true);
t('校验函数对空题返回不通过', examDom.validateExamQuestion(null).ok, false);
t('校验函数对选项数 1 返回不通过',
    examDom.validateExamQuestion({ question: '这是一道足够长的题目', type: '单选题', options: [{ text: 'A' }] }).ok, false);
t('校验函数对填空题返回不通过',
    examDom.validateExamQuestion({ question: '这是一道足够长的题目', type: '填空题', options: [{ text: '甲' }, { text: '乙' }] }).ok, false);
t('校验函数对正常题返回通过',
    examDom.validateExamQuestion({ question: '这是一道足够长的题目', type: '单选题', options: [{ text: '甲乙丙' }, { text: '丁戊己' }] }).ok, true);
t('选项字母不连续（可能把两道题合并了）→ 不通过',
    examDom.validateExamQuestion({
        question: '这是一道足够长的题目', type: '单选题',
        options: [{ text: '甲乙丙', letter: 'A' }, { text: '丁戊己', letter: 'B' }, { text: '庚辛壬', letter: 'D' }]
    }).ok, false);
t('选项字母连续 → 通过',
    examDom.validateExamQuestion({
        question: '这是一道足够长的题目', type: '单选题',
        options: [{ text: '甲乙丙', letter: 'A' }, { text: '丁戊己', letter: 'B' }, { text: '庚辛壬', letter: 'C' }]
    }).ok, true);

// =============================================================================
section('8) S3 结构启发式收题（不依赖 class）');
useDoc(fixtureHeuristic());
r = examDom.collectExamQuestions('examNew');
t('启发式识别到 1 道题', r.list.length, 1);
t('启发式用的策略是 text', r.strategies.indexOf('text') >= 0, true);
t('启发式题型靠分组标题识别', r.list[0] && r.list[0].type, '单选题');
t('启发式选项文本去掉字母前缀', r.list[0] && r.list[0].options[0].text, '正确');

// =============================================================================
section('9) 点击行为');
useDoc(fixtureNewStu());
r = examDom.collectExamQuestions('examNew');
let q = r.list[0];
let res = examDom.applyExamAnswer(q, [1]);
t('点了 1 个选项', res.done, 1);
t('点的是第二个选项的字母块', q.options[1].click.clicked, 1);
t('没点第一个选项', q.options[0].click.clicked, 0);
t('点击后能读回选中态', examDom.isOptChecked(q.options[1]), true);
// 防重复点：再答一次同一个答案，不该重复点
res = examDom.applyExamAnswer(q, [1]);
t('重复作答不会重复点（防多选反复点）', q.options[1].click.clicked, 1);
t('重复作答 done 为 0', res.done, 0);
// 多选：没选的要点掉
useDoc(fixtureNewStu());
r = examDom.collectExamQuestions('examNew');
q = r.list[0];
q.type = '多选题';
examDom.applyExamAnswer(q, [0, 2]);
t('多选点了两个', q.options[0].click.clicked + q.options[2].click.clicked, 2);
t('多选没点的那个没被点', q.options[1].click.clicked, 0);
// 选中态识别
const selEl = makeEl('div', { cls: 'optRow selected' });
t('class 里有 selected 认作已选', examDom.isOptChecked({ el: selEl, row: selEl }), true);
const actEl = makeEl('div', { cls: 'num_option active' });
t('class 里有 active 认作已选', examDom.isOptChecked({ el: actEl, row: actEl }), true);
const ariaEl = makeEl('div', { cls: 'num_option', attrs: { 'aria-checked': 'true' } });
t('aria-checked=true 认作已选', examDom.isOptChecked({ el: ariaEl, row: ariaEl }), true);
const plainEl = makeEl('div', { cls: 'num_option' });
t('没有任何信号的元素认作未选', examDom.isOptChecked({ el: plainEl, row: plainEl }), false);

// =============================================================================
section('10) 探针：只读');
useDoc(fixtureNewStu());
const before = sandbox._d.querySelectorAll('*').reduce((n, el) => n + (el.clicked || 0), 0);
const rep = examDom.probeExamDom('examNew');
const after = sandbox._d.querySelectorAll('*').reduce((n, el) => n + (el.clicked || 0), 0);
t('探针没有点任何元素', after, before);
t('探针统计了 .num_option', rep.counts['.num_option'], 3);
t('探针统计了 .stemText', rep.counts['.stemText'], 1);
t('探针统计了 .questionLi（详情页结构，这里应为 0）', rep.counts['.questionLi'], 0);
t('探针给出了 class 清单', rep.classes.indexOf('num_option') >= 0 && rep.classes.indexOf('line_option_answer') >= 0, true);
t('探针给出了题型标记元素', rep.markers.length > 0, true);
t('题型标记元素带祖先链', typeof rep.markers[0].path === 'string' && rep.markers[0].path.length > 3, true);
t('探针给出了疑似题块 outerHTML', rep.samples.length > 0 && rep.samples[0].html.indexOf('stem_con') >= 0, true);
t('探针给出了选项样本', rep.options.length > 0, true);
t('探针摘要含关键信息', examDom.probeSummary(rep).indexOf('命中') >= 0, true);
t('探针摘要含 class 清单', examDom.probeSummary(rep).indexOf('num_option') >= 0, true);
t('探针没有发任何请求（探针函数体内不出现 GM_xmlhttpRequest）',
    (function () {
        var i = modCodeNoComment.indexOf('probeExamDom: function');
        var j = modCodeNoComment.indexOf('probeSummary: function');
        var body = modCodeNoComment.slice(i, j);
        return body.indexOf('GM_xmlhttpRequest') < 0;
    })(), true);
t('探针函数体内没有 click（不点任何元素）',
    (function () {
        var i = modCodeNoComment.indexOf('probeExamDom: function');
        var j = modCodeNoComment.indexOf('probeSummary: function');
        var body = modCodeNoComment.slice(i, j);
        return body.indexOf('.click(') < 0;
    })(), true);
t('整个探针链路（probeExamDom → runProbe）里没有 click 与请求接口',
    (function () {
        var i = modCodeNoComment.indexOf('probeExamDom: function');
        var j = modCodeNoComment.indexOf('//===== 考试页最小日志面板');
        var body = modCodeNoComment.slice(i, j);
        return body.indexOf('.click(') < 0 && body.indexOf('GM_xmlhttpRequest') < 0;
    })(), true);

// =============================================================================
section('11) 探针开关与模式');
t('cfg 里有 examProbe 且默认关闭', /examProbe: GM_getValue\('unrivalExExamProbe', '0'\) == '1'/.test(src), true);
t('面板有探针开关', src.includes('id="unrivalExExamProbe"'), true);
t('面板开关文案写明只读', src.indexOf('考试页结构探针（开发用，只读）') >= 0, true);
t('init 分支支持三种模式',
    /examMode = this\.cfg\.examProbe \? \(this\.cfg\.exam \? 'both' : 'probe'\) : 'answer'/.test(src), true);
// v1.13.8：考试页**一律**接管（不再被 cfg.exam / cfg.examProbe 门控）——
//   这样用户在考场里就能点开「考试设置」临时改开关。
//   「要不要真的作答」改由考试面板上的「开始」按钮 + 自动作答开关决定。
t('init 里考试分支不再被 cfg.exam / cfg.examProbe 门控',
    /if \(this\.cfg\.exam \|\| this\.cfg\.examProbe\)/.test(src), false);
t('init 里考试页一律交给 examDom.start',
    /var kind = examDom\.matchExamPage\(_l\.pathname, _l\.href\);\s*\n\s*if \(kind\) \{\s*\n\s*var examMode/.test(src), true);
t('探针存进 GM 键 unrivalExamProbe', src.includes("GM_setValue('unrivalExamProbe'"), true);
t('面板有复制探针结果的按钮', src.includes('unrivalExamProbeCopy'), true);

// =============================================================================
section('4b) 旧版页面：每个 .TiMu 各算一道题');
useDoc(fixtureOld());
r = examDom.collectExamQuestions('examOld');
t('旧版页面识别到 2 道题', r.list.length, 2);
t('旧版题干', r.list[0] && r.list[0].question, '旧版题干一');
t('旧版题型（回退 input[name^=type]）', r.list[0] && r.list[0].type, '单选题');
t('旧版选项数', r.list[0] && r.list[0].options.length, 2);
t('旧版选项文本', r.list[0] && r.list[0].options[0].text, '对');
useDoc(fixtureDetail());
// 注意：这里断言的是「legacy 选择器策略没把 .TiMu 当成一道题」；
// 结构启发式（S3）是另一条兜底路径，可能照样从「A.」「B.」文本里收到题，那是它的职责。
t('新版页面用 examOld 收题时 legacy 策略认不到题（.TiMu 只是外层容器）',
    examDom.collectExamQuestions('examOld').strategies.indexOf('legacy') >= 0, false);

// =============================================================================
section('4c) 选项带原生 input 时点 input');
useDoc(fixtureDetailWithInput());
r = examDom.collectExamQuestions('examNew');
t('带 input 的页面识别到 2 道题', r.list.length, 2);
t('选项带上了 input 控件', !!(r.list[0] && r.list[0].options[0].input), true);
let res2 = examDom.applyExamAnswer(r.list[0], [1]);
t('单选：点的是目标项的 input', r.list[0].options[1].input.clicked, 1);
t('单选：没点其它项', r.list[0].options[0].input.clicked || 0, 0);
t('单选：返回成功', res2.done, 1);
// 多选：取消没选中的
let q2m = r.list[1];
q2m.options[0].input.checked = true;
examDom.applyExamAnswer(q2m, [1, 2]);
t('多选：目标项被勾选', q2m.options[1].input.checked, true);
t('多选：未选项被取消', q2m.options[0].input.checked, false);
// 没有 input 时点选项本身
useDoc(fixtureDetailWithInput());
r = examDom.collectExamQuestions('examNew');
r.list[0].options.forEach(o => { o.input = null; });
res2 = examDom.applyExamAnswer(r.list[0], [0]);
t('无 input：点的是选项 li 本身', r.list[0].options[0].el.clicked, 1);
t('无 input：没点别的选项', r.list[0].options[1].el.clicked || 0, 0);

// =============================================================================
section('12) 硬红线');
t('考试端没有交卷逻辑（代码里无 submitConfirmPop）', modCodeNoComment.indexOf('submitConfirmPop'), -1);
t('考试端没有调交卷/提交接口', /submitExam|\.submit\(|clickSubmit|交卷按钮/.test(modCodeNoComment), false);
t('考试端没有读取答对/得分来判断交卷', /rightAnswer|stuAnswerContent/.test(modCodeNoComment), false);
t('探针只读：不修改 DOM', /\.remove\(\)/.test(modCodeNoComment.slice(modCodeNoComment.indexOf('probeExamDom'))), false);
t('考试端默认仍然关闭', src.includes("GM_getValue('unrivalExExam', '0') == '1'"), true);
// v1.14.0 起：兜底分支改成「两个来源都没结果」的统一出口，
// 写法从 `var pick = [0]; apply(pick, …)` 变成 `apply([0], '兜底', …)` —— 语义不变：只选第一项。
t('兜底只选第一项（不是多选全选）', /apply\(\[\s*0\s*\],\s*'兜底'/.test(modCodeNoComment), true);
t('代码里没有「把全部选项塞进 pick」的旧写法', modCodeNoComment.indexOf('pick.push(j)') >= 0, false);
t('面板项仍写明「不自动交卷」', src.includes('网页考试/作业自动作答（只作答，不自动交卷）'), true);
t('extras.init 里调的是 examDom.matchExamPage', src.includes('var kind = examDom.matchExamPage(_l.pathname, _l.href);'), true);
t('extras.init 里调的是 examDom.start', src.includes('examDom.start(kind, examMode);'), true);
t('旧的 extras.matchExamPage 调用已消失', src.includes('this.matchExamPage(_l.pathname, _l.href)'), false);
t('有最小日志面板（v1.13.9 起面板搬进 exampanel 层）', sliceModule(src, '考场面板').indexOf('unrivalExamLog') >= 0, true);
t('等 DOM 就绪（轮询等待）', /tries < 15/.test(modCodeNoComment), true);
t('提示切屏会被强制收卷', modCodeNoComment.indexOf('强制收卷') >= 0, true);

// =============================================================================
console.log('\n通过 ' + pass + ' / 失败 ' + fail);
process.exit(fail ? 1 : 0);
