//==================== v1.13.9 考场面板（UI 层）开始 ====================
/* 【这个文件是什么】
 *   考试页上那个浮动面板的**全部界面逻辑**：长什么样、点一下干什么、
 *   拖到哪、日志怎么显示。它**不认识考试**，只认识「按钮点了要回调谁」。
 *
 * 【分层约定】
 *   UI 层（这个文件）  ←  只管显示与交互
 *     ↓ hooks.onStart / onPause / onSettingChange
 *   业务层（exam 模块）←  决定「点了之后该干嘛」
 *     ↓ 读 / 写
 *   设置层（examsettings）· 状态层（examstate）
 *
 *   ⇒ 面板里**不允许**出现任何业务判断（什么「自动作答没开就别开始」之类），
 *     那是业务层的活；面板只负责把状态显示对、把点击转出去。
 *
 * 【界面为什么长这样（v1.13.9 重做）】
 *   · **一个主按钮**：开始 / 暂停 / 继续，同一时刻只显示一个 ——
 *     之前两个按钮并排放，用户不知道现在该点哪个；
 *   · **状态一句话 + 一行提示**：现在在干嘛、要不要你管，一眼看完；
 *   · **日志默认只留最近 5 条**：之前的日志一屏全是技术词；
 *   · **设置区按 schema 自动渲染**（来自 examsettings 模块）：
 *     界面里出现的每一项，都是**真的会影响答题结果**的那一项。
 */
(function () {
    'use strict';

    var BOX_ID = 'unrivalExamLog';
    var HD_ID = 'unrivalExamLogHd';
    var BODY_ID = 'unrivalExamLogBody';
    var CFG_ID = 'unrivalExamCfgBox';
    var POS_KEY = 'unrivalExamPanelPos';
    var LOG_KEEP = 5;              // 默认显示最近几条日志

    var doc = (typeof document !== 'undefined') ? document : null;
    var win = (typeof window !== 'undefined') ? window : null;

    /* ---------- 小工具 ---------- */
    function el(id) {
        try { return doc ? doc.getElementById(id) : null; } catch (e) { return null; }
    }
    function gmGet(key, def) {
        try {
            if (typeof GM_getValue === 'function') {
                var v = GM_getValue(key, def);
                if (v !== undefined && v !== null) return v;
            }
        } catch (e) { }
        return def;
    }
    function gmSet(key, val) {
        try { if (typeof GM_setValue === 'function') GM_setValue(key, val); } catch (e) { }
    }
    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }
    /* 派生控件 id：exam → unrivalExamCfgExam */
    function ctrlId(key) {
        return 'unrivalExamCfg' + String(key || '').charAt(0).toUpperCase() + String(key || '').slice(1);
    }

    var panel = {
        id: BOX_ID,
        lines: [],
        texts: [],
        hooks: {},
        _box: null,
        _body: null,
        _done: false,
        _logFull: false,
        _state: 'ready',

        /* ---------- 建面板 ---------- */
        init: function (hooks) {
            if (hooks) this.hooks = hooks;
            if (this._done) { this._bind(); return; }
            if (!doc) return;
            try {
                var exist = el(this.id);
                if (exist) {
                    this._done = true;
                    this._box = exist;
                    this._body = el(BODY_ID);
                    this._bind();
                    this.render();
                    return;
                }
                var box = doc.createElement('div');
                box.id = this.id;
                box.style.cssText = 'position:fixed;right:8px;bottom:8px;z-index:2147483000;width:300px;' +
                    'max-height:calc(100vh - 16px);display:flex;flex-direction:column;overflow:hidden;' +
                    'background:rgba(255,255,255,.97);border:1px solid #c9dcf0;border-radius:8px;' +
                    'font:13px/1.6 "Microsoft YaHei",sans-serif;color:#333;padding:8px;' +
                    'box-shadow:0 2px 12px rgba(0,0,0,.18)';

                /* 标题条 = 拖手 */
                var hd = doc.createElement('div');
                hd.id = HD_ID;
                hd.title = '按住这里可以拖动面板';
                hd.style.cssText = 'display:flex;align-items:center;gap:6px;cursor:move;user-select:none;' +
                    '-webkit-user-select:none;padding:0 2px 6px;border-bottom:1px solid #e3eef9;' +
                    'font-weight:600;color:#1b2b3a';
                hd.innerHTML = '<span>超星考试助手</span>' +
                    '<span id="unrivalExamDragTip" style="margin-left:auto;font-weight:400;color:#9aa6b3;font-size:11px">可拖动</span>';

                /* 状态区：状态一句话 + 一行提示 */
                var st = doc.createElement('div');
                st.id = 'unrivalExamStateBox';
                st.style.cssText = 'padding:8px 2px 2px';
                st.innerHTML = '<div id="unrivalExamState" style="font-size:15px;font-weight:700;color:#33475c">就绪 · 未开始</div>' +
                    '<div id="unrivalExamHint" style="color:#6b7a8c;font-size:12px;margin-top:2px">点「开始作答」后，脚本会一路答到最后一题（不会自动交卷）</div>' +
                    '<div id="unrivalExamProgress" style="color:#2f9e63;font-size:12px;margin-top:2px"></div>';

                /* 工具条：一个主按钮（开始/暂停/继续，同一时刻只显示一个）+ 设置 + 日志 */
                var bar = doc.createElement('div');
                bar.id = 'unrivalExamBar';
                bar.style.cssText = 'display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding:6px 2px';
                var bs = 'font:13px/1.5 "Microsoft YaHei",sans-serif;cursor:pointer;padding:5px 12px;' +
                    'border:1px solid #c9dcf0;border-radius:5px;background:#fff;color:#33475c';
                var bsOk = bs + ';background:#2f9e63;border-color:#2f9e63;color:#fff;font-weight:600';
                var bsStop = bs + ';background:#d0483c;border-color:#d0483c;color:#fff;font-weight:600';
                bar.innerHTML = '<button type="button" id="unrivalExamStart" style="' + bsOk + '">开始作答</button>' +
                    '<button type="button" id="unrivalExamPause" style="' + bsStop + ';display:none">暂停</button>' +
                    '<button type="button" id="unrivalExamCfgBtn" style="' + bs + '">设置</button>' +
                    '<button type="button" id="unrivalExamLogToggle" style="' + bs + '">全部日志</button>';

                /* 日志正文 */
                var body = doc.createElement('div');
                body.id = BODY_ID;
                body.style.cssText = 'flex:1 1 auto;min-height:44px;max-height:170px;overflow:auto;' +
                    'padding:2px;font-size:12px;line-height:1.7';

                /* 设置区（默认收起，内容由 schema 渲染） */
                var cfg = doc.createElement('div');
                cfg.id = CFG_ID;
                cfg.style.cssText = 'display:none;border-top:1px solid #e3eef9;margin-top:6px;padding-top:6px;' +
                    'flex:0 0 auto;max-height:260px;overflow:auto';

                box.appendChild(hd);
                box.appendChild(st);
                box.appendChild(bar);
                box.appendChild(body);
                box.appendChild(cfg);
                doc.body.appendChild(box);

                this._box = box;
                this._body = body;
                this._done = true;
                this._restorePos();
                this._bind();
                this.render();
            } catch (e) { }
        },

        /* ---------- 绑定交互 ---------- */
        _bind: function () {
            var self = this;
            try {
                var bStart = el('unrivalExamStart');
                if (bStart) {
                    bStart.onclick = function () {
                        try { if (self.hooks && self.hooks.onStart) self.hooks.onStart(); } catch (e) { }
                    };
                }
                var bPause = el('unrivalExamPause');
                if (bPause) {
                    bPause.onclick = function () {
                        try { if (self.hooks && self.hooks.onPause) self.hooks.onPause(); } catch (e) { }
                    };
                }
                var bCfg = el('unrivalExamCfgBtn');
                if (bCfg) {
                    bCfg.onclick = function () {
                        try { self.toggleCfgBox(); } catch (e) { }
                    };
                }
                var bLog = el('unrivalExamLogToggle');
                if (bLog) {
                    bLog.onclick = function () {
                        try {
                            self._logFull = !self._logFull;
                            bLog.innerHTML = self._logFull ? '收起日志' : '全部日志';
                            self.render();
                        } catch (e) { }
                    };
                }
            } catch (e) { }
            this._bindDrag();
            this._bindCfg();
        },

        /* 设置区：按 schema 渲染 + 绑定（不再手写 HTML） */
        _bindCfg: function () {
            var self = this;
            try {
                var schema = (this.hooks && this.hooks.schema) ? this.hooks.schema : null;
                if (!schema || !schema.length) return;
                var box = el(CFG_ID);
                if (!box) return;
                var html = '<div style="font-weight:600;margin-bottom:4px;color:#33475c">考试设置' +
                    '<span style="font-weight:400;color:#8a97a5">（只对这次考试有效，不动全局设置）</span></div>';
                for (var i = 0; i < schema.length; i++) {
                    var it = schema[i];
                    var id = ctrlId(it.key);
                    var desc = '<div style="color:#8a97a5;font-size:11px;margin:0 0 4px 22px">' + esc(it.desc || '') + '</div>';
                    if (it.type === 'bool') {
                        html += '<label style="display:block;margin:4px 0">' +
                            '<input type="checkbox" id="' + id + '"> ' + esc(it.label) + '</label>' + desc;
                    } else if (it.type === 'enum') {
                        var opts = '';
                        for (var j = 0; j < (it.options || []).length; j++) {
                            opts += '<option value="' + esc(it.options[j].v) + '">' + esc(it.options[j].t) + '</option>';
                        }
                        html += '<label style="display:block;margin:4px 0">' + esc(it.label) +
                            '<select id="' + id + '" style="font:12px/1.4 sans-serif;margin-left:4px">' + opts + '</select></label>' + desc;
                    }
                }
                box.innerHTML = html;

                for (var k = 0; k < schema.length; k++) {
                    (function (item) {
                        var node = el(ctrlId(item.key));
                        if (!node) return;
                        var fire = function (v) {
                            try {
                                if (self.hooks && self.hooks.onSettingChange) self.hooks.onSettingChange(item.key, v);
                            } catch (e) { }
                        };
                        if (item.type === 'bool') {
                            node.onchange = function () { fire(!!node.checked); };
                        } else {
                            node.onchange = function () { fire(String(node.value || '')); };
                        }
                    })(schema[k]);
                }
            } catch (e) { }
        },

        /* ---------- 拖动 ---------- */
        _bindDrag: function () {
            var self = this;
            try {
                var hd = el(HD_ID);
                if (!hd || !this._box) return;
                var dragging = false, sx = 0, sy = 0, ox = 0, oy = 0;
                hd.onmousedown = function (e) {
                    try {
                        if (!e) return;
                        dragging = true;
                        sx = e.clientX; sy = e.clientY;
                        var r = self._box.getBoundingClientRect();
                        ox = r.left; oy = r.top;
                        self._box.style.right = 'auto';
                        self._box.style.bottom = 'auto';
                        self._box.style.left = ox + 'px';
                        self._box.style.top = oy + 'px';
                        if (e.preventDefault) e.preventDefault();
                    } catch (e1) { }
                };
                doc.addEventListener('mousemove', function (e) {
                    if (!dragging || !e) return;
                    try {
                        var nx = ox + (e.clientX - sx);
                        var ny = oy + (e.clientY - sy);
                        if (nx < 0) nx = 0;
                        if (ny < 0) ny = 0;
                        try {
                            var vw = win.innerWidth || 1280;
                            var vh = win.innerHeight || 800;
                            if (nx > vw - 80) nx = vw - 80;
                            if (ny > vh - 80) ny = vh - 80;
                        } catch (e3) { }
                        self._box.style.left = nx + 'px';
                        self._box.style.top = ny + 'px';
                    } catch (e2) { }
                }, false);
                doc.addEventListener('mouseup', function () {
                    if (!dragging) return;
                    dragging = false;
                    self._savePos();
                }, false);
            } catch (e) { }
        },
        _savePos: function () {
            try {
                if (!this._box) return;
                var r = this._box.getBoundingClientRect();
                if (!r) return;
                gmSet(POS_KEY, JSON.stringify({ l: Math.round(r.left), t: Math.round(r.top) }));
            } catch (e) { }
        },
        _restorePos: function () {
            try {
                var raw = gmGet(POS_KEY, '');
                if (!raw) return;
                var p = JSON.parse(String(raw));
                if (!p) return;
                if (typeof p.l !== 'number' || typeof p.t !== 'number') return;
                this._box.style.right = 'auto';
                this._box.style.bottom = 'auto';
                this._box.style.left = p.l + 'px';
                this._box.style.top = p.t + 'px';
            } catch (e) { }
        },

        /* ---------- 显示 ---------- */
        setState: function (txt, state) {
            try {
                var node = el('unrivalExamState');
                if (node) node.innerHTML = String(txt || '');
            } catch (e) { }
            try {
                if (state) this._state = state;
                this.syncButtons();
            } catch (e1) { }
        },
        setHint: function (txt) {
            try {
                var node = el('unrivalExamHint');
                if (node) node.innerHTML = String(txt || '');
            } catch (e) { }
        },
        /* 已答题数（进度） */
        setProgress: function (n) {
            try {
                var node = el('unrivalExamProgress');
                if (node) node.innerHTML = '已答 ' + (parseInt(n, 10) || 0) + ' 题';
            } catch (e) { }
        },
        /* 开始 / 暂停 / 继续，同一时刻只显示一个 */
        syncButtons: function () {
            try {
                var st = String(this._state || '');
                var bS = el('unrivalExamStart');
                var bP = el('unrivalExamPause');
                if (bS) {
                    bS.style.display = (st === 'running') ? 'none' : '';
                    bS.innerHTML = (st === 'paused') ? '继续作答' : '开始作答';
                }
                if (bP) bP.style.display = (st === 'running') ? '' : 'none';
            } catch (e) { }
        },
        /* 日志正文：默认只留最近几条 */
        add: function (html) {
            try {
                if (!this._box) this.init();
                if (!this._box) return;
                this.lines.push(html);
                if (this.lines.length > 200) this.lines.shift();
                this.render();
            } catch (e) { }
        },
        /* 文本块（探针结果这类） */
        addText: function (title, text) {
            try {
                if (!this._box) this.init();
                if (!this._box) return;
                this.texts.push(title + '\n' + text);
                if (this.texts.length > 3) this.texts.shift();
                this.render();
            } catch (e) { }
        },
        render: function () {
            try {
                var target = this._body || this._box;
                if (!target) return;
                var ls = this.lines;
                var hidden = 0;
                if (!this._logFull && ls.length > LOG_KEEP) {
                    hidden = ls.length - LOG_KEEP;
                    ls = ls.slice(ls.length - LOG_KEEP);
                }
                var html = '';
                if (hidden > 0) {
                    html += '<div style="color:#9aa6b3">（上面还有 ' + hidden + ' 条，点「全部日志」看全部）</div>';
                }
                html += ls.join('<br>');
                if (this.texts.length) {
                    html += '<div style="margin-top:6px;border-top:1px solid #c9dcf0;padding-top:6px">' +
                        '<button id="unrivalExamProbeCopy" style="font-size:12px;cursor:pointer">复制探针结果</button>' +
                        this.texts.map(function (t) {
                            return '<pre style="white-space:pre-wrap;word-break:break-all;max-height:220px;overflow:auto;' +
                                'background:#f7fbff;border:1px solid #dceaf7;padding:6px;margin:6px 0 0">' +
                                esc(t) + '</pre>';
                        }).join('') + '</div>';
                }
                target.innerHTML = html;
                target.scrollTop = target.scrollHeight;
                var btn = el('unrivalExamProbeCopy');
                if (btn) {
                    btn.onclick = function () {
                        var payload = '';
                        try { payload = String(GM_getValue('unrivalExamProbe', '')); } catch (e) { }
                        if (!payload) payload = '（没有探针结果）';
                        var ta = doc.createElement('textarea');
                        ta.value = payload;
                        ta.style.cssText = 'position:fixed;left:-9999px';
                        doc.body.appendChild(ta);
                        ta.select();
                        try { doc.execCommand('copy'); } catch (e1) { }
                        try { doc.body.removeChild(ta); } catch (e2) { }
                        btn.innerHTML = '已复制（' + payload.length + ' 字节）';
                    };
                }
            } catch (e) { }
        },

        /* ---------- 设置区开关 ---------- */
        toggleCfgBox: function () {
            try {
                var box = el(CFG_ID);
                if (!box) return;
                var on = (box.style.display === 'none' || !box.style.display);
                box.style.display = on ? 'block' : 'none';
                if (on) this.fillCfgBox();
            } catch (e) { }
        },
        /* 把生效值回填到控件上（override 优先） */
        fillCfgBox: function () {
            try {
                var schema = (this.hooks && this.hooks.schema) ? this.hooks.schema : null;
                if (!schema || !schema.length) return;
                var get = (this.hooks && this.hooks.getSettingValue) ? this.hooks.getSettingValue : function () { return null; };
                for (var i = 0; i < schema.length; i++) {
                    var item = schema[i];
                    var node = el(ctrlId(item.key));
                    if (!node) continue;
                    var v = get(item.key);
                    if (item.type === 'bool') node.checked = !!v;
                    else node.value = String(v == null ? '' : v);
                }
            } catch (e) { }
        }
    };

    if (typeof window !== 'undefined') {
        window.unrivalExamPanel = panel;
    } else if (typeof globalThis !== 'undefined') {
        globalThis.unrivalExamPanel = panel;
    }
})();
//==================== v1.13.9 考场面板（UI 层）结束 ====================
