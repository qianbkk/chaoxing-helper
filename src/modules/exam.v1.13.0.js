//==================== v1.13.0 考试端（按真实 DOM 重写）开始 ====================
// 【这一版为什么做】
//   2026-12-06 实测（用户 Edge 另一个账号**已交卷**的「实验室安全准入」考试，
//   取证归档：src/tools/exam-probe/）：超星的新版考试系统（mooc2 模板）的题面结构，
//   与 v1.3 从上游 GF530068 移植的那套选择器**完全对不上** ——
//     · 题目容器 = .questionLi                    （对上了）
//     · 题干     = h3 > span.qtContent             （脚本找的是 'h3 div'      → 找不到）
//     · 选项     = ul.mark_letter > li             （脚本找的是 input[type=radio] → 详情页没有 input）
//     · 题型     = 服务端渲染在题干里的「(单选题, 2.0 分)」
//                                                    （脚本找的是 input[name^=type] → 没有）
//   ⇒ v1.12.3 及之前，在真实新版考试页上**一道题都识别不到**：
//     判 examNew 会被「题干选择器 + 题型」卡死，判 examOld 会被「.TiMu 是外层容器」卡死，
//     最后只打一条「未识别到题目」就安静退出。
//
// 【这一版改了什么】
//   ① 页面识别：不再靠 href 里的 newMooc=true 猜新旧 ——
//      实测新版三个页面（交卷页 / 试卷详情页 / 考试说明页）**全是 /exam-ans/ 前缀**，
//      改用「有没有 /exam-ans/（或 /mooc-ans/）前缀」判断；
//      并**明确排除**三个只读页：脚本不该在交卷页/详情页/说明页上动作。
//   ② 收题：按实测 DOM 收 —— 题干 span.qtContent、选项 ul.mark_letter > li、
//      题型从题干的「(单选题, 2.0 分)」解析（input[name^=type] 仍作回退）。
//   ③ 选项可点：有 input 点 input；没有 input 就点选项本身（超星可能用事件委托）。
//   ④ 等 DOM 就绪：考试要先进「说明页 → 点进入考试」，原来一进门收不到题就放弃。
//   ⑤ 考试页给一个**最小日志面板**：原来考试页没有面板，aiLog 只会把消息塞进
//      top.unrivalWorkInfo —— 谁都看不到，等于盲跑。
//   ⑥ 兜底不再「多选全选」：超星多选**错选直接 0 分**，全选必然错选；
//      改成只选第一项（少选至少不违例；少选是否给部分分**未验证**）。
//   ⑦ 翻页：兼容「下一题」按钮与答题卡题号两种方式。
//
// 【安全边界（有意保留，不动）】
//   · 仍然**只作答、不自动交卷**：交卷是弹窗确认（#submitConfirmPop），
//     而且考试页「离开次数 / 切屏时长 / 多终端」任一超阈值都会**强制收卷**（实测存在），
//     自动交卷的风险远大于收益 —— 交卷仍然由人点。
//   · 默认仍然关闭（unrivalExExam），要手动在「附加功能」面板勾选。
//   · 只读页（交卷页 / 试卷详情页 / 考试说明页）一律不识别、不动作。
//
// 【未验证】
//   答题页（reVersionTestStartNew）的真实 DOM **从未看到** —— 不进考试就拿不到；
//   本模块对「新版题面」是按**同一套 mooc2 模板的详情页**写的，
//   并且对选项「有 input / 无 input」两种情况都做了兼容，
//   但答题页到底长什么样，仍需一次真实作答页才能坐实。
//==================== v1.13.0 考试端（按真实 DOM 重写）开始 ====================
var examDom = {
    //===== 考试/作业页面识别（纯函数，可单测）=====
    //  v1.13.0：实测（2026-12-06）超星新版考试系统的三个页面都是 /exam-ans/ 前缀：
    //    交卷成功页 /exam-ans/exam/test/look
    //    试卷详情页 /exam-ans/exam/test/reVersionPaperMarkContentNew
    //    考试说明页 /exam-ans/exam/test/examcode/examnotes
    //  ⇒ 新旧版改用「有没有 /exam-ans/（或 /mooc-ans/）前缀」判断，
    //    不再靠 href 里的 newMooc=true（那个参数在答题页到底在不在，**未验证**）。
    matchExamPage: function (pathname, href) {
        pathname = String(pathname || '');
        href = String(href || '');
        //三个只读页：一律不识别、不动作
        if (/\/exam\/test\/look\/?$/.test(pathname)) return '';
        if (/\/reVersionPaperMarkContentNew\/?$/.test(pathname)) return '';
        if (/\/examcode\/examnotes\/?$/.test(pathname)) return '';
        var newCp = /^\/(exam-ans|mooc-ans)\//.test(pathname);
        if (/\/exam\/test\/reVersionTestStartNew\/?$/.test(pathname)) {
            return newCp ? 'examNew' : 'examOld';
        }
        if (/\/mooc2\/exam\/preview\/?$/.test(pathname)) return 'examNew';
        if (/\/mooc2\/work\/dowork\/?$/.test(pathname)) return 'workNew';
        if (/\/work\/doHomeWorkNew\/?$/.test(pathname)) return 'workOld';
        return '';
    },
    //===== 各页面的 DOM 规则 =====
    //  examNew / workNew = 实测的新版 mooc2 题面结构（2026-12-06）
    //  examOld / workOld = v1.3 从上游移植的老结构（未在真实页验证）
    examProfile: function (kind) {
        var map = {
            examOld: {
                root: '.TiMu',
                question: '.Cy_TItle .clearfix',
                optInput: 'input[type=radio],input[type=checkbox]',
                typeInput: 'input[name^=type]'
            },
            examNew: {
                root: '.questionLi',
                question: 'span.qtContent',
                questionFallback: '.mark_name',
                optBox: 'ul.mark_letter',
                optItem: 'li',
                optInput: 'input[type=radio],input[type=checkbox]',
                typeInput: 'input[name^=type]',
                typeText: 'span.colorShallow'
            },
            workNew: {
                root: '.questionLi',
                question: 'span.qtContent',
                questionFallback: '.mark_name',
                optBox: 'ul.mark_letter',
                optItem: 'li',
                optInput: 'input[type=radio],input[type=checkbox]',
                typeInput: 'input[name^=type]',
                typeText: 'span.colorShallow'
            },
            workOld: {
                root: '.clearfix .TiMu',
                question: '.Zy_TItle .clearfix',
                optInput: 'input[type=radio],input[type=checkbox]',
                typeInput: 'input[name^=answertype]'
            }
        };
        return map[kind] || null;
    },
    //===== 题型解析（v1.13.0，纯函数，可单测）=====
    //  实测：题型是**服务端渲染在题干里的**，形如
    //  「(单选题, 2.0 分)」「(多选题, 3.0 分)」「(判断题, 2.0 分)」
    //  （见 src/tools/exam-probe/exam-paper-detail.html 的 h3.mark_name）
    parseExamType: function (text) {
        var t = String(text || '');
        if (!t) return '';
        if (/判断题|对错题/.test(t)) return '判断题';
        if (/多选题|不定项/.test(t)) return '多选题';
        if (/单选题/.test(t)) return '单选题';
        if (/填空题/.test(t)) return '填空题';
        if (/简答题|论述题|材料题/.test(t)) return '简答题';
        return '';
    },
    //===== 文本规范化（去空白/去选项字母前缀/去标点，可单测）=====
    normText: function (s) {
        if (!s) return '';
        return String(s)
            .replace(/\s+/g, '')
            .replace(/^[A-Ha-h][.、．)）:：]?/, '')
            .replace(/[，。！？；：、,.!?;:'"“”‘’（）()\[\]【】<>《》\-—_·]/g, '')
            .toLowerCase();
    },
    //===== 题库返回的是答案文字，按文字打分匹配选项（v1.11.3，可单测）=====
    //  单选题只返回一个下标（最高分那个），多选题返回多个；判断题走同义表。
    matchAnswerText: function (text, opts, typeName) {
        var m = ctBank.matchText(text, opts, typeName || '');
        return (m && m.idxs) ? m.idxs : [];
    },
    //===== 收集考试/作业页的题目（v1.13.0 按实测 DOM 重写）=====
    //  返回 { list: [...], skipped: N }：skipped = 题型不支持 / 没选项 / 读不出题干的题数
    collectExamQuestions: function (kind) {
        var p = this.examProfile(kind);
        var out = [];
        var skipped = 0;
        if (!p) return { list: out, skipped: skipped };
        var roots = [];
        try { roots = _d.querySelectorAll(p.root); } catch (e) { return { list: out, skipped: skipped }; }
        //旧版页面：.TiMu 可能是「包住所有题的外层容器」——
        //  必须内部确实命中题干选择器，才把它当成一道题
        //  （否则整卷会被当成 1 道题，这正是 v1.3 在新版页面上失败的原因之一）。
        if (p.root === '.TiMu' || p.root === '.clearfix .TiMu') {
            var real = [];
            for (var ri = 0; ri < roots.length; ri++) {
                var ok = false;
                try { ok = !!roots[ri].querySelector(p.question); } catch (e1) { }
                if (ok) real.push(roots[ri]);
            }
            roots = real;
        }
        var globalTypes = [];
        try { globalTypes = _d.querySelectorAll(p.typeInput || 'input[name^=type]'); } catch (e2) { }
        for (var i = 0; i < roots.length; i++) {
            var q = this.readExamQuestion(roots[i], p, globalTypes, i);
            if (!q) { skipped++; continue; }
            //填空/简答：脚本做不了（v1.3 就没实现，这里也明确跳过并计数）
            if (q.type !== '单选题' && q.type !== '多选题' && q.type !== '判断题') { skipped++; continue; }
            if (!q.options.length) { skipped++; continue; }
            out.push(q);
        }
        return { list: out, skipped: skipped };
    },
    //===== 读一道题（题干 / 题型 / 选项）=====
    readExamQuestion: function (root, p, globalTypes, idx) {
        var qEl = null, tEl = null, inputs = [];
        //题干：优先用实测的 span.qtContent，其次回退 .mark_name
        try { qEl = root.querySelector(p.question); } catch (e) { }
        if (!qEl && p.questionFallback) {
            try { qEl = root.querySelector(p.questionFallback); } catch (e1) { }
        }
        if (!qEl) return null;
        var question = String(qEl.innerText || qEl.textContent || '').replace(/\s+/g, ' ').trim();
        if (!question) return null;
        //题型：① 题干旁的「(单选题, 2.0 分)」（实测）；② 回退 input[name^=type] 的 value
        var type = '';
        if (p.typeText) {
            try {
                var tEl2 = root.querySelector(p.typeText);
                if (tEl2) type = this.parseExamType(String(tEl2.innerText || tEl2.textContent || ''));
            } catch (e2) { }
        }
        if (!type) {
            try { tEl = root.querySelector(p.typeInput); } catch (e3) { }
            if (!tEl && globalTypes && globalTypes.length) tEl = globalTypes[idx] || globalTypes[0];
            var typeVal = tEl ? String(tEl.value || '').trim() : '';
            type = { '0': '单选题', '1': '多选题', '3': '判断题' }[typeVal] || '';
        }
        if (!type) return null;
        //选项：优先 ul.mark_letter > li（实测），其次 input[type=radio/checkbox]
        var opts = [];
        var items = [];
        if (p.optBox && p.optItem) {
            try {
                var box = root.querySelector(p.optBox);
                if (box) items = Array.prototype.slice.call(box.querySelectorAll(p.optItem));
            } catch (e4) { }
        }
        for (var k = 0; k < items.length; k++) {
            var li = items[k];
            var txt = String(li.innerText || li.textContent || '').replace(/\s+/g, ' ').trim();
            if (!txt) continue;
            var inp = null;
            try { inp = li.querySelector(p.optInput); } catch (e5) { }
            opts.push({ 'input': inp, 'el': li, 'text': txt });
        }
        if (!opts.length) {
            try { inputs = root.querySelectorAll(p.optInput); } catch (e6) { }
            for (var m = 0; m < inputs.length; m++) {
                var inp2 = inputs[m];
                var txt2 = '', el = inp2;
                for (var up = 0; up < 4 && el; up++) {
                    var tt = String(el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
                    if (tt && tt.length > 1) { txt2 = tt; break; }
                    el = el.parentElement;
                }
                opts.push({ 'input': inp2, 'el': inp2, 'text': txt2 });
            }
        }
        return { 'question': question, 'type': type, 'options': opts };
    },
    //===== 选项是不是已经选上了 =====
    isOptChecked: function (opt) {
        if (!opt) return false;
        if (opt.input) {
            try { if (opt.input.checked) return true; } catch (e) { }
        }
        var el = opt.el;
        for (var i = 0; i < 3 && el; i++) {
            try {
                if (el.className && /selected|active|checked/i.test(String(el.className))) return true;
                if (el.getAttribute && (el.getAttribute('aria-checked') === 'true' || el.getAttribute('aria-selected') === 'true')) return true;
            } catch (e1) { }
            el = el.parentElement;
        }
        return false;
    },
    //===== 勾选选项（有 input 就点 input）=====
    clickOption: function (input, force) {
        try {
            //force=true 用于「取消勾选」：已勾选时也要点一次，否则多选题取消不掉
            if (input.checked && !force) return true;
            input.click();
            return true;
        } catch (e) { }
        try {
            var lab = input.closest ? input.closest('label') : null;
            if (lab) { lab.click(); return true; }
        } catch (e1) { }
        try { if (input.parentElement) input.parentElement.click(); } catch (e2) { }
        return false;
    },
    //===== 点一个选项：没有 input 就点它自己（超星可能用事件委托）=====
    clickOpt: function (opt, force) {
        if (!opt) return false;
        if (opt.input) return this.clickOption(opt.input, force);
        var el = opt.el;
        try {
            if (el && el.click) { el.click(); return true; }
        } catch (e) { }
        try {
            var a = el ? el.querySelector('a.after, a, label, span') : null;
            if (a) { a.click(); return true; }
        } catch (e1) { }
        return false;
    },
    //===== 把答案落到选项上 =====
    applyExamAnswer: function (q, idxs) {
        if (!q || !q.options || !q.options.length || !idxs || !idxs.length) return false;
        var multi = (q.type === '多选题');
        var done = 0;
        for (var i = 0; i < q.options.length; i++) {
            var want = idxs.indexOf(i) >= 0;
            var opt = q.options[i];
            try {
                if (want) {
                    if (!this.isOptChecked(opt)) this.clickOpt(opt);
                    done++;
                } else if (multi && this.isOptChecked(opt)) {
                    this.clickOpt(opt, true); //多选：取消没选中的
                }
            } catch (e) { }
        }
        return done > 0;
    },
    //===== 题库查询（多源免费题库，与学习端共用同一个客户端）=====
    ctAsk: function (question, typeName, cb) {
        try {
            ctBank.ask(question, typeName, function (r) {
                if (r && r.ok) { cb(String(r.data)); return; }
                cb(null);
            }, { id: (typeof wid !== 'undefined' ? wid : 1) });
        } catch (e) {
            cb(null);
        }
    },
    //===== AI 作答（复用 AI 模块的 aiState / parseAnswerIndex）=====
    examAiAsk: function (q, cb) {
        if (!aiState.enable || !aiState.baseUrl || !aiState.model || !aiState.key) { cb(null, 'AI未配置'); return; }
        var lines = [];
        for (var i = 0; i < q.options.length; i++) {
            var t = String(q.options[i].text || '').replace(/^\s*[A-Ha-h]\s*[.、．)）:：]?\s*/, '').trim();
            lines.push((i + 1) + '. ' + t);
        }
        var payload = {
            'model': aiState.model,
            'temperature': 0,
            //与 v1.1 主 AI 模块同步放宽输出上限（推理型模型的思考token计入max_tokens）
            'max_tokens': 8000,
            'messages': [{
                'role': 'system',
                'content': '你是一个严谨的考试答题助手。只输出一个JSON对象，不要解释，不要markdown代码块。格式：{"answers":[序号],"confidence":0.9}。answers是正确选项的序号数组（从1开始，按题目给出的选项顺序编号）；单选题和判断题只给一个序号，多选题可给多个；必须且只能使用给出的选项序号。'
            }, {
                'role': 'user',
                'content': '题型：' + q.type + '\n题目：' + q.question + '\n选项：\n' + lines.join('\n')
            }]
        };
        //与 v1.1 主 AI 模块一致，MiniMax 推理型模型降思考深度，避免思考吃满输出上限
        if (/minimax/i.test(aiState.baseUrl)) payload['reasoning_effort'] = 'low';
        try {
            GM_xmlhttpRequest({
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + aiState.key },
                url: aiState.baseUrl.replace(/\/+$/, '') + '/chat/completions',
                timeout: aiState.timeout,
                data: JSON.stringify(payload),
                onload: function (res) {
                    var body = (res && res.responseText) ? res.responseText : '';
                    var text = '';
                    var fin = '';
                    try {
                        var data = JSON.parse(body);
                        text = data.choices[0].message.content || '';
                        fin = data.choices[0].finish_reason || '';
                    } catch (e) { }
                    if (!text) { cb(null, 'AI返回为空' + (fin ? '（finish_reason=' + fin + '）' : '')); return; }
                    var idx = parseAnswerIndex(text, q.options.length);
                    if (!idx.length) { cb(null, 'AI返回无法解析'); return; }
                    cb(idx, 'AI');
                },
                onerror: function () { cb(null, 'AI请求失败'); },
                ontimeout: function () { cb(null, 'AI请求超时'); }
            });
        } catch (e) { cb(null, 'AI请求异常'); }
    },
    //===== 单题作答：题库 → AI → 兜底 =====
    answerExamQuestion: function (q, cb) {
        var self = this;
        this.ctAsk(q.question, q.type, function (text) {
            if (text) {
                var hit = self.matchAnswerText(text, q.options, q.type);
                if (hit.length) {
                    self.applyExamAnswer(q, hit);
                    cb(true, '题库');
                    return;
                }
            }
            self.examAiAsk(q, function (idxs) {
                if (idxs && idxs.length) {
                    var zero = [];
                    for (var i = 0; i < idxs.length; i++) zero.push(idxs[i] - 1);
                    self.applyExamAnswer(q, zero);
                    cb(true, 'AI');
                    return;
                }
                //兜底：只选第一项。
                //  v1.13.0 改：原来多选是「全选」—— 超星多选**错选直接 0 分**，
                //  全选必然错选；改成只选一项（少选至少不违例；
                //  少选是否给部分分**未验证**）。
                var pick = [0];
                self.applyExamAnswer(q, pick);
                cb(false, '兜底');
            });
        });
    },
    //===== 整页作答 =====
    answerExamPage: function (kind) {
        var self = this;
        this._examPages = (this._examPages || 0) + 1;
        if (this._examPages > 200) { this.log('[答题] 考试端：翻页次数超过上限，已停止', 'orange'); return; }
        var r = this.collectExamQuestions(kind);
        var qs = r.list;
        if (!qs.length) {
            this.log('[答题] 考试端：未识别到可作答的题目（跳过 ' + (r.skipped || 0) + ' 题）', 'orange');
            return;
        }
        this.log('[答题] 考试端：识别到 ' + qs.length + ' 道题（跳过 ' + (r.skipped || 0) + ' 题），开始作答', 'green');
        var i = 0, ok = 0;
        var step = function () {
            if (i >= qs.length) {
                self.log('[答题] 考试端：本轮作答完成（' + ok + '/' + qs.length + ' 题有依据）；请自行核对后**手动交卷**', 'green');
                self.examNextPage(kind);
                return;
            }
            var q = qs[i++];
            self.answerExamQuestion(q, function (good, src) {
                if (good) ok++;
                self.log('[答题] 考试端：' + (good ? ('已作答(' + src + ') ') : '兜底作答 ') + String(q.question).substring(0, 30), good ? 'green' : 'orange');
                setTimeout(step, 1200);
            });
        };
        step();
    },
    //===== 翻到下一题（不自动交卷）=====
    examNextPage: function (kind) {
        var self = this;
        //① 「下一题」按钮：必须唯一才点，避免误点
        var cands = [];
        try {
            var els = _d.querySelectorAll('a, button, .jb_btn, .btnBlue, li, span');
            for (var i = 0; i < els.length; i++) {
                var t = String(els[i].innerText || els[i].textContent || '').replace(/\s+/g, '');
                if (!t) continue;
                if (t.indexOf('下一题') === 0) cands.push(els[i]);
            }
        } catch (e) { }
        if (cands.length === 1) {
            try {
                cands[0].click();
                this.log('[答题] 考试端：已翻到下一题', 'green');
                setTimeout(function () { self.answerExamPage(kind); }, 2500);
                return;
            } catch (e1) { }
        }
        //② 答题卡：点当前题号的下一题
        if (this.examNextByCard()) {
            this.log('[答题] 考试端：已通过答题卡跳到下一题', 'green');
            setTimeout(function () { self.answerExamPage(kind); }, 2500);
            return;
        }
        this.log('[答题] 考试端：找不到「下一题」按钮，也点不动答题卡，已停在当前页；剩余题目需要手动作答', 'orange');
    },
    //===== 答题卡跳题（尽力而为：认不出当前题就不点）=====
    examNextByCard: function () {
        try {
            var card = _d.querySelector('.AnswerCard, .answerCard, .answer_card, .mark_card');
            if (!card) return false;
            var items = card.querySelectorAll('li, span, a, div');
            var cur = -1;
            for (var i = 0; i < items.length; i++) {
                var t = String(items[i].innerText || items[i].textContent || '').replace(/\s+/g, '');
                if (!/^\d+$/.test(t)) continue;
                var on = false;
                try {
                    on = /selected|active|current|done/i.test(String(items[i].className || '')) ||
                        (items[i].getAttribute && items[i].getAttribute('aria-current') === 'true');
                } catch (e) { }
                if (on) { cur = i; break; }
            }
            if (cur < 0) return false;   //认不出当前题 → 不点（避免跳到任意题）
            for (var j = cur + 1; j < items.length; j++) {
                var t2 = String(items[j].innerText || items[j].textContent || '').replace(/\s+/g, '');
                if (!/^\d+$/.test(t2)) continue;
                try { items[j].click(); return true; } catch (e1) { return false; }
            }
        } catch (e2) { }
        return false;
    },
    //===== 考试页最小日志面板（v1.13.0）=====
    //  原来考试页没有面板，aiLog 只会把消息塞进 top.unrivalWorkInfo —— 谁也看不到。
    panel: {
        id: 'unrivalExamLog',
        lines: [],
        init: function () {
            if (this._done) return;
            try {
                if (_d.getElementById(this.id)) { this._done = true; return; }
                var box = _d.createElement('div');
                box.id = this.id;
                box.style.cssText = 'position:fixed;right:8px;bottom:8px;z-index:2147483000;width:340px;max-height:220px;overflow:auto;background:rgba(255,255,255,.96);border:1px solid #c9dcf0;border-radius:6px;font:12px/1.6 "Microsoft YaHei",sans-serif;color:#333;padding:8px;box-shadow:0 2px 10px rgba(0,0,0,.18)';
                _d.body.appendChild(box);
                this._box = box;
                this._done = true;
            } catch (e) { }
        },
        add: function (html) {
            try {
                if (!this._box) this.init();
                if (!this._box) return;
                this.lines.push(html);
                if (this.lines.length > 40) this.lines.shift();
                this._box.innerHTML = this.lines.join('<br>');
                this._box.scrollTop = this._box.scrollHeight;
            } catch (e) { }
        }
    },
    //===== 考试端日志：写面板 + 写顶层变量（学习页能收到）=====
    log: function (msg, color) {
        var c = (color === 'green') ? '#1a7f37' : ((color === 'orange') ? '#b26a00' : '#333');
        try { this.panel.add('<span style="color:' + c + '">' + msg + '</span>'); } catch (e) { }
        try { _w.top.unrivalWorkInfo = msg; } catch (e1) { }
    },
    //===== 入口（v1.13.0）：等 DOM 就绪再开始 =====
    start: function (kind) {
        var self = this;
        this.panel.init();
        this.log('[答题] 考试端：已进入考试/作业页（' + kind + '），按题库→AI→兜底自动作答；**不会自动交卷**', 'green');
        this.log('[答题] 考试端：作答期间请勿切换窗口或标签页 —— 超星会统计离开次数与切屏时长，超阈值会**强制收卷**', 'orange');
        var tries = 0;
        var wait = function () {
            tries++;
            var r = self.collectExamQuestions(kind);
            if (r.list.length > 0) { self.answerExamPage(kind); return; }
            if (tries < 15) { setTimeout(wait, 1000); return; }
            self.log('[答题] 考试端：等待超时，页面里始终没有识别到可作答的题目（页面结构可能又变了）', 'orange');
        };
        setTimeout(wait, 800);
    }
};
//==================== v1.13.0 考试端（按真实 DOM 重写）结束 ====================
