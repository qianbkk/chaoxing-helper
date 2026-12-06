// v1.3 附加模块隔离单测（fake DOM，不依赖超星页面）
// 运行：node tests/extras-module.test.js
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const file = path.join(root, 'dist', 'chaoxing-helper.user.js');
const src = fs.readFileSync(file, 'utf8');

// AI 模块 + v1.3 附加模块都在这段区间内
const s = src.indexOf('//==================== v1.1 AI 答题模块');
const e = src.indexOf('//==================== AI 答题模块结束');
if (s < 0 || e < 0) throw new Error('未找到模块标记');
const mod = src.slice(s, e);

// v1.11.3：考试端的查题与答案匹配都走「多源免费题库」模块
const cbS = src.indexOf('//==================== v1.11.3 多源免费题库开始 ====================');
const cbE = src.indexOf('//==================== v1.11.3 多源免费题库结束 ====================');
if (cbS < 0 || cbE < 0) throw new Error('未找到题库模块标记');
const ctBankMod = src.slice(cbS, cbE);

// ---------------- 极简 fake DOM（支持 tag/.class/#id/[attr] / [attr=v] / [attr^=v] 与后代链） ----------------
function matchSimple(el, sel) {
  sel = String(sel || '').trim();
  const m = /^([a-zA-Z][a-zA-Z0-9]*)?((?:[.#][\w-]+|\[[^\]]+\])*)$/.exec(sel);
  if (!m) return false;
  if (m[1] && el.tagName !== m[1].toUpperCase()) return false;
  const rest = m[2] || '';
  const re = /([.#])([\w-]+)|\[([\w-]+)(?:([~^$*|]?=)"?([^\]"]*)"?)?\]/g;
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
function descendants(root) {
  const out = [];
  (function walk(node) {
    (node._children || []).forEach(c => { out.push(c); walk(c); });
  })(root);
  return out;
}
function queryAll(root, sel) {
  const res = [];
  String(sel).split(',').map(x => x.trim()).filter(Boolean).forEach(part => {
    const chain = part.split(/\s+/);
    const last = chain[chain.length - 1];
    const anc = chain.slice(0, -1);
    descendants(root).forEach(el => {
      if (!matchSimple(el, last)) return;
      let ok = true, cur = el.parentElement;
      for (let i = anc.length - 1; i >= 0; i--) {
        let found = false;
        while (cur) {
          if (matchSimple(cur, anc[i])) { found = true; cur = cur.parentElement; break; }
          cur = cur.parentElement;
        }
        if (!found) { ok = false; break; }
      }
      if (ok && res.indexOf(el) < 0) res.push(el);
    });
  });
  return res;
}
function makeEl(tag, opts) {
  opts = opts || {};
  const e = {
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
    getElementsByTagName(t) {
      return descendants(this).filter(x => x.tagName === String(t).toUpperCase());
    },
    click() { this.clicked = (this.clicked || 0) + 1; this.checked = !this.checked; },
    scrollIntoView() { this.scrolled = (this.scrolled || 0) + 1; }
  };
  (opts.children || []).forEach(c => e.appendChild(c));
  return e;
}

// ---------------- 页面夹具 ----------------
function buildOldExamDom() {
  // 旧版考试：.TiMu > .Cy_TItle > .clearfix(题干)，.Cy_ulTop > li > label + input[type=radio]
  const q = makeEl('div', { cls: 'Cy_TItle', children: [makeEl('div', { cls: 'clearfix', text: '下列关于人民代表大会制度的说法正确的是' })] });
  const optA = makeEl('li', { text: 'A. 人民代表大会制度是根本政治制度', children: [makeEl('input', { attrs: { type: 'radio', name: 'answer1', value: 'A' } })] });
  const optB = makeEl('li', { text: 'B. 人民代表大会大会是最高国家权力机关', children: [makeEl('input', { attrs: { type: 'radio', name: 'answer1', value: 'B' } })] });
  const ul = makeEl('div', { cls: 'Cy_ulTop', children: [optA, optB] });
  const tiMu = makeEl('div', { cls: 'TiMu', children: [q, ul] });
  const typeInput = makeEl('input', { attrs: { name: 'type1' }, value: '0' });
  return makeEl('body', { children: [tiMu, typeInput] });
}

function buildNewExamDom() {
  // 新版考试：.questionLi > h3 > div(题干)，.answerBg 内含 radio
  const q = makeEl('h3', { children: [makeEl('div', { text: '中国的根本政治制度是' })] });
  const a1 = makeEl('div', { cls: 'answerBg', children: [makeEl('input', { attrs: { type: 'radio', name: 'q1' } })] });
  const a2 = makeEl('div', { cls: 'answerBg', children: [makeEl('input', { attrs: { type: 'checkbox', name: 'q1' } })] });
  const li = makeEl('div', { cls: 'questionLi', children: [q, a1, a2] });
  const typeInput = makeEl('input', { attrs: { name: 'type0' }, value: '1' });
  return makeEl('body', { children: [li, typeInput] });
}

// ---------------- 页面夹具 ----------------
// 共享同一个 body 根节点：模块里的 _d 在工厂创建时就绑定了，必须始终指向同一个对象
const doc = makeEl('body', { children: [] });
function useBody(bodyEl) {
  doc._children = [];
  (bodyEl._children || []).forEach(c => doc.appendChild(c));
}
useBody(buildOldExamDom());
const fakeTop = { document: doc, location: { href: '' } };
const fakeWin = { document: doc, top: fakeTop, location: { href: '', pathname: '/' }, scrollBy() { } };

let stored = {};
let lastReq = null;
const reqs = [];
const sandbox = {
  GM_getValue: (k, d) => (k in stored ? stored[k] : d),
  GM_setValue: (k, v) => { stored[k] = v; },
  GM_xmlhttpRequest: (opt) => { reqs.push(opt); lastReq = opt; },
  unsafeWindow: fakeWin,
  document: doc
};

const factory = new Function(
  'GM_getValue', 'GM_setValue', 'GM_xmlhttpRequest', 'unsafeWindow', 'document',
  '_d', '_w', 'aiEnable', 'aiBaseUrl', 'aiModel', 'aiKey', 'aiTimeout',
  'ctFailLimit', 'ctFailCooldown', 'ctFallbackEnable', 'questionNum',
  'randomDo', 'accuracy', 'ctUrl', 'token',
  ctBankMod + '\n' + mod + `
  return { extras, parseAnswerIndex, aiState, ctBank };`
);
const M = factory(
  sandbox.GM_getValue, sandbox.GM_setValue, sandbox.GM_xmlhttpRequest, sandbox.unsafeWindow, sandbox.document,
  doc, fakeWin,
  1, '', '', '', 60000, 3, 600000, 0, 5, 1, 80, 'https://cx.icodef.com/wyn-nb?v=4', ''
);
const X = M.extras;

let pass = 0, fail = 0;
function t(name, actual, expect) {
  const a = JSON.stringify(actual), b = JSON.stringify(expect);
  if (a === b) { pass++; console.log('  [PASS] ' + name); }
  else { fail++; console.log('  [FAIL] ' + name + '\n         期望 ' + b + '\n         实际 ' + a); }
}

// =============================================================================
// v1.12.4 起，考试/作业端的实现已整体搬到 examDom（见 src/modules/exam.v1.12.4.js），
//   本文件里与考试端有关的断言（页面识别 / DOM 规则 / 收题 / 勾选 / 题库查询 / 题型解析）
//   **已迁移到 tests/v124-module.test.js**（那里按 2026-12-06 的实测 DOM 建夹具）。
//   本文件只保留 v1.3 附加模块里**没有搬走**的部分：任务页保活识别、强制复制粘贴、默认开关。
// =============================================================================

console.log('\n=== 7) matchTaskPage：任务页识别 ===');
t('阅读正文页', X.matchTaskPage('https://mooc1-1.chaoxing.com/ztnodedetailcontroller/visitnodedetail?courseId=1', ''), 'reading');
t('阅读任务目录页', X.matchTaskPage('https://mooc1-1.chaoxing.com/mooc-ans/zt/portal/xxx', ''), 'readingCatalog');
t('课程 html 页', X.matchTaskPage('https://mooc1-1.chaoxing.com/course/12345.html', ''), 'readingCatalog');
t('自定义关键词命中', X.matchTaskPage('https://x/live/room/1', 'live,ztactivity'), 'custom');
t('关键词不命中', X.matchTaskPage('https://x/mycourse/studentstudy', 'live,ztactivity'), '');
t('无关键词', X.matchTaskPage('https://x/mycourse/studentstudy', ''), '');

console.log('\n=== 8) paste：解除元素限制 ===');
const inp = makeEl('input', { attrs: { onpaste: 'return false', readonly: 'readonly' } });
X.paste.removeElementRestrictions(inp);
t('onpaste 属性被移除', inp.getAttribute('onpaste'), null);
t('readonly 被移除', inp.getAttribute('readonly'), null);
t('user-select 恢复为 text', inp.style.userSelect, 'text');

console.log('\n=== 10) 默认开关状态（未开启即不生效） ===');
t('复制粘贴默认关闭', X.cfg.paste, false);
t('考试端默认关闭', X.cfg.exam, false);
t('任务页保活默认关闭', X.cfg.keep, false);

console.log('\n========================================');
console.log(`结果：${pass} 通过，${fail} 失败`);
console.log('========================================');
process.exit(fail > 0 ? 1 : 0);
