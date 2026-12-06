//==================== v1.12.5 考试端（多策略识别 + 只读 DOM 探针）开始 ====================
// 【这一版为什么做】
//   v1.12.4 按「实测的**试卷详情页**」DOM 重写了考试端（.questionLi / span.qtContent /
//   ul.mark_letter>li）。但 2026-12-06 进一步静态取证发现：**详情页和答题页用的
//   根本不是同一套题面 DOM**（见本文件末尾「证据链」）：
//
//     · 详情页（我抓到的源码）：.questionLi ×50、span.qtContent ×50、ul.mark_letter ×50，
//       而 .stem_con / .stemText / .num_option / .line_option / .marking_content **全部 0 命中**；
//     · 考试系统样式包 newBuiltStudent.css（2026-11-03）里：选项是 **.num_option**
//       （圆形=单选）/ **.num_option_dx**（方形=多选）/ .line_option 字母块，
//       选项正文在 .line_option_answer / .judgment_option / .order_answer，
//       题干在 .stemText / .stem_con，答题卡在 .marking_content + .mark_table；
//     · 该样式包里**一个 input[type=radio] / input[type=checkbox] 的样式都没有**
//       ⇒ 选项**不是原生 input**，是 div/span 字母块 + 点击事件。
//
//   ⇒ v1.12.4 的选择器在**答题页**上大概率一道题都认不到。
//     而答题页进不去（考试入口是通知→说明页→点「进入考试」才进，进一次就是一次考试机会），
//     所以**拿不到真实 DOM**。
//
// 【这一版改了什么】
//   ① **多策略识别**：不再押注一套选择器，按优先级依次尝试，并把题目去重：
//      S1 详情页式（实测）→ S2 新版学生端式（依样式包**推断**）→ S3 结构启发式（不依赖 class）。
//   ② **选项正文不能只读到字母**：.num_option 只是字母块，正文在兄弟节点上；
//      读不到正文的题**直接跳过**（宁可不做，也不能拿 "A/B/C" 去匹配题库）。
//   ③ **点击后回读状态**：勾选后重新读一次 DOM 状态；页面不给选中信号时用内部标记
//      防止重复点（多选尤其怕重复点）。
//   ④ **只读 DOM 探针**（新增，默认关闭）：进考试页后**只读**页面结构 ——
//      关键选择器命中数、页面 class 清单、题型标记元素及其祖先链、疑似题块的 outerHTML ——
//      输出到考试页面板并存进 GM 存储（unrivalExamProbe）。**不点任何元素、不作答、
//      不发任何网络请求。** 这是「零额外消耗取证」的唯一现实办法：
//      取证发生在用户**本来就要考**的那场考试里。
//   ⑤ 自动作答**识别不到题**时自动跑一次探针（零成本，只是多读一遍 DOM）。
//
// 【安全边界（有意保留，不动）】
//   · 仍然**只作答、不自动交卷**：交卷是弹窗确认（#submitConfirmPop），
//     而且考试页「离开次数 / 切屏时长 / 多终端」任一超阈值都会**强制收卷**（实测存在）。
//   · 默认仍然关闭（unrivalExExam）；探针开关（unrivalExExamProbe）也默认关闭。
//   · 只读页（交卷页 / 试卷详情页 / 考试说明页）一律不识别、不动作。
//   · 探针模式**只读**：绝不 click、绝不请求。
//
// 【未验证】
//   答题页（reVersionTestStartNew）的真实 DOM **仍然从未看到** —— 不进考试就拿不到。
//   S2 策略是**依样式包推断**的，不是实测；S3 策略是**结构启发式**，没在任何真实页跑过。
//   坐实这两条的唯一办法 = 探针：用户自己考的那场考试里自动取证。
//
// 【证据链（2026-12-06）】
//   · 样式包原文（10 个 CSS，合计 ~130 KB）未入库，取证摘要见
//     src/tools/exam-probe/exam-css-evidence.md（附可复跑的原始 URL）。
//   · 原始页面源码：src/tools/exam-probe/exam-paper-detail.html（详情页）、
//     exam-look-page.html（交卷成功页）。
//==================== v1.12.5 考试端（多策略识别 + 只读 DOM 探针）开始 ====================
var examDom = {
    //===== 考试/作业页面识别（纯函数，可单测）=====
    //  实测（2026-12-06）超星新版考试系统的三个页面都是 /exam-ans/ 前缀：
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
    //===== 各页面的 DOM 策略表（按优先级；前面的先试）=====
    //  S1 detail  = 详情页式（**实测**：src/tools/exam-probe/exam-paper-detail.html）
    //  S2 newStu  = 新版学生端式（**依样式包推断**：newBuiltStudent.css，2026-11-03）
    //                题干 .stemText/.stem_con；选项字母块 .num_option/.num_option_dx/.line_option；
    //                选项正文 .line_option_answer/.judgment_option/.order_answer；答题卡 .marking_content
    //  S3 text    = 结构启发式（不依赖 class，按「A.」「B.」这类选项文本分组）
    //  examOld / workOld 仍是 v1.3 从上游移植的老结构（**未在真实页验证**）。
    examStrategies: function (kind) {
        var legacy = (kind === 'examOld' || kind === 'workOld');
        var arr = [];
        if (!legacy) {
            arr.push({
                id: 'detail',
                root: '.questionLi',
                stem: 'span.qtContent',
                stemFallback: '.mark_name',
                typeText: 'span.colorShallow',
                typeInput: 'input[name^=type]',
                optBox: 'ul.mark_letter',
                optItem: 'li',
                optIsInput: false,
                optInput: 'input[type=radio],input[type=checkbox]',
                optText: null
            });
            arr.push({
                id: 'newStu',
                root: '.stem_con',
                stem: '.stemText',
                stemFallback: '.stem_con',
                typeText: null,
                typeInput: 'input[name^=type]',
                optBox: null,
                optItem: '.num_option,.num_option_dx,.line_option',
                optIsInput: false,
                optInput: 'input[type=radio],input[type=checkbox]',
                optText: '.line_option_answer,.judgment_option,.order_answer'
            });
        } else {
            arr.push({
                id: 'legacy',
                root: '.TiMu',
                stem: '.Cy_TItle .clearfix',
                stemFallback: '.Zy_TItle .clearfix',
                typeText: null,
                //旧结构：考试页用 input[name^=type]，作业页用 input[name^=answertype]（v1.3 移植的那套）
                typeInput: (kind === 'workOld') ? 'input[name^=answertype]' : 'input[name^=type]',
                optBox: null,
                optItem: 'input[type=radio],input[type=checkbox]',
                optIsInput: true,
                optInput: 'input[type=radio],input[type=checkbox]',
                optText: null
            });
        }
        return arr;
    },
    //===== 题型解析（纯函数，可单测）=====
    //  实测（详情页）：题型是**服务端渲染在题干里的**，形如
    //  「(单选题, 2.0 分)」「(多选题, 3.0 分)」「(判断题, 2.0 分)」
    parseExamType: function (text) {
        var t = String(text || '');
        if (!t) return '';
        if (/判断题|对错题/.test(t)) return '判断题';
        if (/多选题|不定项|多项选择/.test(t)) return '多选题';
        if (/单选题/.test(t)) return '单选题';
        if (/填空题/.test(t)) return '填空题';
        if (/简答题|论述题|材料题/.test(t)) return '简答题';
        return '';
    },
    //===== 把题干里的题型标记摘掉（题干本身不含题型更利于题库匹配）=====
    stripExamTypeMark: function (s) {
        var t = String(s || '');
        //题型标记可能在前、也可能在后（详情页在题干旁的兄弟节点，新版页位置未知）
        t = t.replace(/[（(]\s*(单选题|多选题|判断题|填空题|简答题|不定项)[^）)]{0,24}[）)]/g, '');
        t = t.replace(/^\s*\d+\s*[.、．)）]\s*/, '');   // 去掉题号
        return t.replace(/\s+/g, ' ').trim();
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
    //===== 取元素文本（innerText 优先，回退 textContent）=====
    elText: function (el) {
        if (!el) return '';
        try {
            var t = el.innerText;
            if (t === undefined || t === null || t === '') t = el.textContent;
            return String(t || '');
        } catch (e) {
            return '';
        }
    },
    //===== 元素的祖先链（tag.class > tag.class …，最多 n 层）=====
    elPath: function (el, n) {
        var parts = [];
        var cur = el, i = 0;
        n = n || 6;
        while (cur && i < n) {
            var tag = String(cur.tagName || '?').toLowerCase();
            var cn = String(cur.className || '').trim();
            parts.push(cn ? (tag + '.' + cn.split(/\s+/).join('.')) : tag);
            cur = cur.parentElement;
            i++;
        }
        return parts.join(' > ');
    },
    //===== 收集考试/作业页的题目 =====
    //  返回 { list, skipped, strategies, reasons }
    //  skipped = 题型不支持 / 读不出题干 / 选项数异常 / 只读到字母的题数
    collectExamQuestions: function (kind) {
        var out = [], skipped = 0, reasons = {}, used = [];
        var strategies = this.examStrategies(kind);
        var globalTypes = [];
        try { globalTypes = _d.querySelectorAll('input[name^=type]'); } catch (e) { }
        var seen = {};
        for (var s = 0; s < strategies.length; s++) {
            var st = strategies[s];
            var roots = [];
            try { roots = _d.querySelectorAll(st.root); } catch (e1) { roots = []; }
            //旧结构里 .TiMu 可能是「包住所有题的外层容器」——
            //  必须内部确实命中题干选择器，才把它当成一道题
            //  （否则整卷会被当成 1 道题，这正是 v1.3 在新版页面上失败的原因之一）。
            if (st.root.indexOf('TiMu') >= 0) {
                var real = [];
                for (var ri = 0; ri < roots.length; ri++) {
                    var ok = false;
                    try { ok = !!roots[ri].querySelector(st.stem); } catch (e1b) { }
                    if (ok) real.push(roots[ri]);
                }
                roots = real;
            }
            for (var i = 0; i < roots.length; i++) {
                var q = this.readExamQuestion(roots[i], st, globalTypes, i);
                if (!q) { skipped++; continue; }
                //去重：同一道题可能被两套策略都收到（题数不能翻倍）
                //  只按题干去重 —— 两套结构里同一道题的选项数可能不一样（详情页 2 项、
                //  答题页 3 项），拿选项数当键会漏掉重复
                var key = this.normText(q.question).substring(0, 40);
                if (seen[key]) continue;
                var v = this.validateExamQuestion(q);
                if (!v.ok) {
                    skipped++;
                    reasons[v.why] = (reasons[v.why] || 0) + 1;
                    continue;
                }
                seen[key] = 1;
                q.strategy = st.id;
                out.push(q);
            }
            if (out.length) { used.push(st.id); }
        }
        //两套选择器策略都没收到题 → 结构启发式兜底（不依赖 class）
        if (!out.length) {
            var h = this.collectByTextHeuristic();
            out = h.list;
            skipped += h.skipped;
            if (h.list.length) used.push('text');
        }
        return { list: out, skipped: skipped, strategies: used, reasons: reasons };
    },
    //===== 在元素附近找题型（分组标题 / 题型标记）=====
    //  ① class 名字像题型标题的祖先（.type_tit / .tit / .h2_subject …）；
    //  ② 再退一步：祖先文本里带「单选题/多选题/判断题」标记
    //     （实测详情页的分组标题是「一. 单选题（共 30 题，60.0 分）」）。
    findTypeNearby: function (el) {
        var cur = el, up = 0, t = '';
        while (cur && up < 5) {
            var cn = String(cur.className || '');
            if (/type|subject|tit/i.test(cn)) {
                t = this.parseExamType(this.elText(cur));
                if (t) return t;
            }
            cur = cur.parentElement; up++;
        }
        cur = el; up = 0;
        while (cur && up < 5) {
            t = this.parseExamType(this.elText(cur));
            if (t) return t;
            cur = cur.parentElement; up++;
        }
        return '';
    },
    //===== 读一道题（题干 / 题型 / 选项）=====
    readExamQuestion: function (root, p, globalTypes, idx) {
        var qEl = null;
        try { qEl = root.querySelector(p.stem); } catch (e) { }
        if (!qEl && p.stemFallback) {
            try { qEl = root.querySelector(p.stemFallback); } catch (e1) { }
        }
        if (!qEl) return null;
        var raw = this.elText(qEl).replace(/\s+/g, ' ').trim();
        var question = this.stripExamTypeMark(raw);
        if (!question || question.length < 4) return null;
        //题型：① 题干旁的「(单选题, 2.0 分)」（实测）；② 题干里带标记；③ input[name^=type]
        var type = '';
        if (p.typeText) {
            try {
                var tEl2 = root.querySelector(p.typeText);
                if (tEl2) type = this.parseExamType(this.elText(tEl2));
            } catch (e2) { }
        }
        if (!type) type = this.parseExamType(raw);
        if (!type) {
            var tEl = null;
            try { tEl = root.querySelector(p.typeInput); } catch (e3) { }
            if (!tEl && globalTypes && globalTypes.length) tEl = globalTypes[idx] || globalTypes[0];
            var typeVal = tEl ? String(tEl.value || '').trim() : '';
            type = { '0': '单选题', '1': '多选题', '3': '判断题' }[typeVal] || '';
        }
        //题型也可能不在题干里（在题块里的别处，比如分组标题）
        if (!type) type = this.findTypeNearby(root);
        if (!type) return null;
        var opts = this.readExamOptions(root, p, this.findOptionScope(root, p, qEl));
        return { 'question': question, 'type': type, 'options': opts };
    },
    //===== 选项可能不在题块里，而是题干的**兄弟节点** → 往上找一层 =====
    //  从题干元素开始往上找「含着 2~12 个选项元素」的祖先；找不到就返回 null。
    findOptionScope: function (root, p, stemEl) {
        if (!stemEl) return null;
        var cur = stemEl, up = 0;
        while (cur && up < 5) {
            var n = 0;
            try { n = cur.querySelectorAll(p.optItem).length; } catch (e) { }
            if (n >= 2 && n <= 12) return cur;
            cur = cur.parentElement;
            up++;
        }
        return null;
    },
    //===== 读一道题的选项 =====
    //  每项：{ el, row, click, input, text }
    //    el    = 匹配到的节点（字母块或整行）
    //    row   = 选项行容器（字母块的父级，正文常是它的兄弟节点）
    //    click = 实际点击目标（优先字母块 —— 样式里它有 hover 态，说明可点）
    //    text  = 选项**正文**（不是字母！）
    //  scope = 题干元素的父级：**选项可能是题干的兄弟节点**而不是题干的子节点，
    //         这时往上一层找（选项数超过 12 会被校验拦下，不会误答）。
    readExamOptions: function (root, p, scope) {
        var out = [], items = [];
        if (p.optBox) {
            try {
                var box = root.querySelector(p.optBox);
                if (box) items = Array.prototype.slice.call(box.querySelectorAll(p.optItem));
            } catch (e) { }
        }
        if (!items.length) {
            try { items = Array.prototype.slice.call(root.querySelectorAll(p.optItem)); } catch (e1) { }
        }
        if (!items.length && scope && scope.querySelectorAll) {
            try { items = Array.prototype.slice.call(scope.querySelectorAll(p.optItem)); } catch (e1b) { }
        }        var seenRow = [];
        for (var k = 0; k < items.length; k++) {
            var it = items[k];
            var text = '';
            var row = it;
            if (p.optIsInput) {
                //老结构：item 就是 input，向上找有文字的祖先
                var el = it, up = 0;
                while (el && up < 4) {
                    var tt = this.elText(el).replace(/\s+/g, ' ').trim();
                    if (tt && tt.length > 1) { text = tt; break; }
                    el = el.parentElement; up++;
                }
                row = it.parentElement || it;
            } else if (p.optText) {
                //新版学生端：字母块（.num_option/.line_option）+ 兄弟节点上的正文
                var tEl = null;
                try { tEl = it.parentElement ? it.parentElement.querySelector(p.optText) : null; } catch (e2) { }
                if (tEl && tEl !== it) {
                    text = this.elText(tEl);
                    row = it.parentElement;
                } else {
                    var pt = it.parentElement ? this.elText(it.parentElement) : '';
                    text = pt;
                    row = it.parentElement || it;
                }
            } else {
                text = this.elText(it);
                row = it.parentElement || it;
            }
            text = String(text || '').replace(/\s+/g, ' ').trim();
            //选项字母（用于「是不是把两道题的选项合并了」这道保险）
            var rawText = text;
            var lm = /^\s*([A-Ha-h])\s*[.、．)）:：]/.exec(rawText);
            var letter = lm ? lm[1].toUpperCase() : (/^\s*([A-Ha-h])\s*$/.test(rawText) ? rawText.trim().toUpperCase() : '');
            text = text.replace(/^\s*[A-Ha-h]\s*[.、．)）:：]\s*/, '').trim();
            if (!text) continue;
            //去重：只有「字母块」那一路才按行去重（.num_option 与 .line_option 可能同时出现）；
            //  整行型（li）每个 li 就是一道选项，绝不能按父级去重（会把兄弟选项误删）
            var dedupeKey = p.optText ? row : it;
            if (seenRow.indexOf(dedupeKey) >= 0) continue;
            seenRow.push(dedupeKey);
            var inp = null;
            if (!p.optIsInput) {
                try { inp = it.querySelector(p.optInput); } catch (e3) { }
            } else {
                inp = it;
            }
            out.push({ 'el': it, 'row': row, 'click': it, 'input': inp, 'text': text, 'letter': letter });
        }
        return out;
    },
    //===== 置信度校验：认不准就不做（宁可不做，也不能乱点）=====
    validateExamQuestion: function (q) {
        if (!q) return { 'ok': false, 'why': '读不出题目' };
        if (q.type !== '单选题' && q.type !== '多选题' && q.type !== '判断题') {
            return { 'ok': false, 'why': '题型不支持：' + q.type };
        }
        if (!q.question || q.question.length < 4) return { 'ok': false, 'why': '题干太短' };
        var n = q.options.length;
        if (n < 2 || n > 12) return { 'ok': false, 'why': '选项数异常：' + n };
        //只读到字母（A/B/C）说明正文没取到 —— 拿这个去匹配题库必然错。
        //（判断题的「对/错」只有一个字，是正常的，不能按长度一刀切）
        var allLetters = true;
        for (var i = 0; i < n; i++) {
            if (!/^[A-Ha-h]$/.test(String(q.options[i].text || ''))) { allLetters = false; break; }
        }
        if (allLetters) return { 'ok': false, 'why': '选项只剩字母，读不到正文' };
        //选项字母必须连续（A、B、C…）：不连续说明可能把两道题的选项合在一起了
        var seq = [], last = -1;
        for (var j = 0; j < n; j++) {
            var lt = String(q.options[j].letter || '');
            if (!lt) continue;
            var code = lt.charCodeAt(0) - 65;
            if (last >= 0 && code !== last + 1) {
                return { 'ok': false, 'why': '选项字母不连续（可能串题）' };
            }
            last = code;
            seq.push(lt);
        }
        return { 'ok': true, 'why': '' };
    },
    //===== 结构启发式：按「A.」「B.」这类选项文本分组，不依赖 class =====
    collectByTextHeuristic: function () {
        var list = [], skipped = 0;
        var optRe = /^\s*[A-Ha-h]\s*[.、．)）:：]/;
        var optEls = [];
        var all = [];
        try { all = _d.querySelectorAll('*'); } catch (e) { }
        for (var i = 0; i < all.length; i++) {
            var el = all[i];
            var t = this.elText(el).replace(/\s+/g, ' ').trim();
            if (!t || t.length > 300) continue;
            if (!optRe.test(t)) continue;
            //只要最内层那个（子元素不再匹配）
            var deeper = false;
            var kids = [];
            try { kids = el.querySelectorAll ? el.querySelectorAll('*') : []; } catch (e1) { }
            for (var j = 0; j < kids.length; j++) {
                if (optRe.test(this.elText(kids[j]).replace(/\s+/g, ' ').trim())) { deeper = true; break; }
            }
            if (deeper) continue;
            optEls.push(el);
        }
        if (!optEls.length) return { list: list, skipped: skipped };
        //每个选项归到「最近的、下面有 ≥2 个选项的祖先」——那就是题块
        var blockOf = function (optEl) {
            var cur = optEl.parentElement, up = 0;
            while (cur && up < 8) {
                var cnt = 0;
                for (var m = 0; m < optEls.length; m++) {
                    if (this.isAncestor(cur, optEls[m])) cnt++;
                }
                if (cnt >= 2) return cur;
                cur = cur.parentElement; up++;
            }
            return optEl.parentElement || optEl;
        }.bind(this);
        var blocks = [], groups = [];
        for (var n = 0; n < optEls.length; n++) {
            var blk = blockOf(optEls[n]);
            var gi = -1;
            for (var g = 0; g < blocks.length; g++) { if (blocks[g] === blk) { gi = g; break; } }
            if (gi < 0) { blocks.push(blk); groups.push([]); gi = blocks.length - 1; }
            groups[gi].push(optEls[n]);
        }
        for (var b = 0; b < blocks.length; b++) {
            var bk = blocks[b];
            var opts = [], seenT = [];
            for (var o = 0; o < groups[b].length; o++) {
                var oe = groups[b][o];
                var full = this.elText(oe).replace(/\s+/g, ' ').trim();
                var txt = full.replace(/^\s*[A-Ha-h]\s*[.、．)）:：]\s*/, '').trim();
                if (!txt || seenT.indexOf(txt) >= 0) continue;
                seenT.push(txt);
                var inp = null;
                try { inp = oe.querySelector('input[type=radio],input[type=checkbox]'); } catch (e2) { }
                opts.push({ 'el': oe, 'row': oe.parentElement || oe, 'click': oe, 'input': inp, 'text': txt, 'full': full });
            }
            if (opts.length < 2) { skipped++; continue; }
            var stem = this.stemFromBlock(bk, groups[b]);
            if (!stem || stem.length < 4) {
                var par = bk.parentElement;
                if (par) stem = this.stemFromBlock(par, groups[b]);
            }
            var type = this.findTypeNearby(bk);
            if (!type && bk.parentElement) type = this.findTypeNearby(bk.parentElement);
            if (!type) {
                //按选项数猜：2 个选项且都是「对/错」样式 → 判断题；否则单选/多选分不清 → 不猜
                type = (opts.length === 2 && /^(对|错|正确|错误|√|×|T|F)$/i.test(opts[0].text + opts[1].text)) ? '判断题' : '';
            }
            var q = { 'question': stem, 'type': type, 'options': opts };
            var v = this.validateExamQuestion(q);
            if (!v.ok) { skipped++; continue; }
            q.strategy = 'text';
            list.push(q);
        }
        return { list: list, skipped: skipped };
    },
    //===== 从题块里取题干：只取**不含选项**的子节点文本 =====
    stemFromBlock: function (blk, optEls) {
        if (!blk) return '';
        var parts = [];
        var kids = blk._children || [];
        for (var i = 0; i < kids.length; i++) {
            var k = kids[i];
            var hasOpt = false;
            for (var j = 0; j < optEls.length; j++) {
                if (k === optEls[j] || this.isAncestor(k, optEls[j])) { hasOpt = true; break; }
            }
            if (hasOpt) continue;
            var cn = String(k.className || '');
            if (/(^|\s)(type|subject|tit)[_\-]?/i.test(cn)) continue;   // 跳过题型分组标题
            var t = this.elText(k).replace(/\s+/g, ' ').trim();
            if (t) parts.push(t);
        }
        if (!parts.length) return '';
        return this.stripExamTypeMark(parts.join(' '));
    },
    //===== a 是不是 b 的祖先 =====
    isAncestor: function (a, b) {
        if (!a || !b) return false;
        var cur = b.parentElement, up = 0;
        while (cur && up < 12) {
            if (cur === a) return true;
            cur = cur.parentElement; up++;
        }
        return false;
    },
    //===== 选项是不是已经选上了 =====
    //  只认**页面给的状态信号**；页面不给信号时靠内部标记（opt._clicked），
    //  避免「多选反复点」和「取消不掉」。
    isOptChecked: function (opt) {
        if (!opt) return false;
        if (opt.input) {
            try { if (opt.input.checked) return true; } catch (e) { }
        }
        var el = opt.el, i = 0;
        while (el && i < 4) {
            try {
                var cn = String(el.className || '');
                if (/(^|\s)(selected|active|checked|current|on)(\s|$)/i.test(cn)) return true;
                if (/(check_answer|check_dx|cur_answer|blue-border|is-check|is_checked|selected)/i.test(cn)) return true;
                if (el.getAttribute && (el.getAttribute('aria-checked') === 'true' ||
                    el.getAttribute('aria-selected') === 'true' ||
                    el.getAttribute('data-checked') === 'true')) return true;
            } catch (e1) { }
            el = el.parentElement;
            i++;
        }
        return false;
    },
    //===== 勾选选项（有 input 点 input；否则点字母块，再不行点整行）=====
    clickOpt: function (opt, force) {
        if (!opt) return false;
        var doClick = function (el) {
            try { if (el && el.click) { el.click(); return true; } } catch (e) { }
            return false;
        };
        if (opt.input) {
            try { if (opt.input.checked && !force) return true; } catch (e) { }
            if (doClick(opt.input)) return true;
            try {
                var lab = opt.input.closest ? opt.input.closest('label') : null;
                if (lab && doClick(lab)) return true;
            } catch (e1) { }
        }
        //优先点字母块（样式里它有 hover 态 → 可点）；事件会冒泡到整行
        if (doClick(opt.click)) return true;
        if (opt.row && opt.row !== opt.click && doClick(opt.row)) return true;
        return false;
    },
    //===== 把答案落到选项上（点击后回读状态）=====
    applyExamAnswer: function (q, idxs) {
        if (!q || !q.options || !q.options.length || !idxs || !idxs.length) return { 'done': 0 };
        var multi = (q.type === '多选题');
        var done = 0;
        for (var i = 0; i < q.options.length; i++) {
            var want = idxs.indexOf(i) >= 0;
            var opt = q.options[i];
            try {
                if (want) {
                    var on = this.isOptChecked(opt);
                    if (!on && !opt._clicked) {
                        if (this.clickOpt(opt)) { opt._clicked = true; done++; }
                    }
                } else if (multi) {
                    //多选：把没选中的（尤其是本脚本点上的）取消掉
                    if (this.isOptChecked(opt) || opt._clicked) {
                        if (this.clickOpt(opt, true)) opt._clicked = false;
                    }
                }
            } catch (e) { }
        }
        return { 'done': done };
    },
    //===== 题库返回的是答案文字，按文字打分匹配选项（v1.11.3，可单测）=====
    matchAnswerText: function (text, opts, typeName) {
        var m = ctBank.matchText(text, opts, typeName || '');
        return (m && m.idxs) ? m.idxs : [];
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
                //  超星多选**错选直接 0 分**，全选必然错选；只选一项（少选是否给部分分**未验证**）。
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
        this.log('[答题] 考试端：识别到 ' + qs.length + ' 道题（策略：' +
            ((r.strategies && r.strategies.length) ? r.strategies.join('/') : '未知') +
            '；跳过 ' + (r.skipped || 0) + ' 题），开始作答', 'green');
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
            //  ⚠️ 刻意**不**把 .marking_content / .marking_content 里的容器当答题卡：
            //  那个容器里混着题干文字，数字文本可能是「2.0 分」这种，
            //  点错元素的代价远大于不自动翻页 —— 认不出当前题就不点。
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
    //===== 只读 DOM 探针（v1.12.5 新增）=====
    //  **只读**：只 querySelectorAll + 读文本 + 读 outerHTML；
    //  绝不 click、绝不改 DOM、绝不发任何网络请求。
    //  这是「不消耗考试机会」前提下拿到答题页真实结构的唯一现实办法：
    //  取证发生在用户**本来就要考**的那场考试里。
    PROBE_SELECTORS: [
        '.questionLi', 'span.qtContent', 'ul.mark_letter', '.stem_con', '.stemText',
        '.num_option', '.num_option_dx', '.line_option', '.line_option_answer',
        '.judgment_option', '.order_answer', '.marking_content', '.mark_table',
        '.topicNumber_list', 'input[type=radio]', 'input[type=checkbox]', 'label',
        '[role=radio]', '[aria-checked]', '[data-question]', '[data-index]', 'input[name^=type]'
    ],
    probeExamDom: function (kind) {
        var rep = {
            'kind': String(kind || ''),
            'at': '',
            'counts': {},
            'classes': [],
            'markers': [],
            'samples': [],
            'options': []
        };
        try { rep.at = new Date().toISOString(); } catch (e0) { }
        //① 关键选择器命中数
        for (var i = 0; i < this.PROBE_SELECTORS.length; i++) {
            var sel = this.PROBE_SELECTORS[i], n = -1;
            try { n = _d.querySelectorAll(sel).length; } catch (e1) { }
            rep.counts[sel] = n;
        }
        //② 页面 class 清单（去重；剔掉本脚本自己注入的 unrival*）
        var all = [];
        try { all = _d.querySelectorAll('*'); } catch (e2) { }
        var cls = {}, clsCount = 0;
        for (var j = 0; j < all.length && clsCount < 800; j++) {
            var cn = String(all[j].className || '');
            if (!cn) continue;
            var parts = cn.split(/\s+/);
            for (var k = 0; k < parts.length; k++) {
                var p = parts[k];
                if (!p || p.length > 40) continue;
                if (/^unrival/i.test(p)) continue;
                if (!cls[p]) { cls[p] = 0; clsCount++; }
                cls[p]++;
            }
        }
        var names = [];
        for (var ck in cls) { if (cls.hasOwnProperty(ck)) names.push(ck); }
        names.sort();
        rep.classes = names;
        //③ 题型标记元素（最内层）+ 祖先链
        var markerRe = /(单选题|多选题|判断题|填空题|简答题|不定项)[^）)]{0,24}分/;
        var marks = [];
        for (var m = 0; m < all.length && marks.length < 5; m++) {
            var el = all[m];
            var txt = this.elText(el).replace(/\s+/g, ' ').trim();
            if (!txt || txt.length > 140) continue;
            if (!markerRe.test(txt)) continue;
            var kids = [];
            try { kids = el.querySelectorAll ? el.querySelectorAll('*') : []; } catch (e3) { }
            var deeper = false;
            for (var n2 = 0; n2 < kids.length; n2++) {
                if (markerRe.test(this.elText(kids[n2]))) { deeper = true; break; }
            }
            if (deeper) continue;
            marks.push({
                'text': txt.substring(0, 80),
                'cls': String(el.className || '').substring(0, 80),
                'path': this.elPath(el, 6)
            });
        }
        rep.markers = marks;
        //④ 疑似题块：标记元素上溯，找到挂着 ≥2 个「选项样式元素」的祖先
        var optSel = '.num_option,.num_option_dx,.line_option,.judgment_option,li,label';
        var samples = [];
        for (var s2 = 0; s2 < marks.length && samples.length < 2; s2++) {
            var me = null;
            for (var mm = 0; mm < all.length; mm++) {
                if (this.elPath(all[mm], 6) === marks[s2].path) { me = all[mm]; break; }
            }
            if (!me) continue;
            var cur = me.parentElement, up = 0, blk = null;
            while (cur && up < 8) {
                var cnt = 0;
                try { cnt = cur.querySelectorAll(optSel).length; } catch (e4) { }
                if (cnt >= 2) { blk = cur; break; }
                cur = cur.parentElement; up++;
            }
            if (!blk) continue;
            samples.push({
                'path': this.elPath(blk, 6),
                'html': this.outerHtmlOf(blk, 2000)
            });
        }
        rep.samples = samples;
        //⑤ 选项样本：前几个选项样式节点的 outerHTML + 祖先链
        var optEls = [];
        try { optEls = _d.querySelectorAll(optSel); } catch (e5) { }
        for (var o = 0; o < optEls.length && rep.options.length < 5; o++) {
            rep.options.push({
                'cls': String(optEls[o].className || '').substring(0, 60),
                'text': this.elText(optEls[o]).replace(/\s+/g, ' ').trim().substring(0, 80),
                'path': this.elPath(optEls[o], 4),
                'html': this.outerHtmlOf(optEls[o], 400)
            });
        }
        return rep;
    },
    //===== 取 outerHTML（截断）=====
    outerHtmlOf: function (el, max) {
        var h = '';
        try { h = String(el.outerHTML || ''); } catch (e) { h = ''; }
        if (!h) {
            try {
                h = '<' + String(el.tagName || 'div').toLowerCase() + ' class="' + String(el.className || '') + '">' +
                    this.elText(el).substring(0, 200) + '</' + String(el.tagName || 'div').toLowerCase() + '>';
            } catch (e1) { h = ''; }
        }
        max = max || 2000;
        return h.length > max ? (h.substring(0, max) + '…（已截断）') : h;
    },
    //===== 探针结果摘要（给人看的短文本）=====
    probeSummary: function (rep) {
        if (!rep) return '（没有探针结果）';
        var lines = [];
        lines.push('考试页 DOM 探针（只读）· ' + rep.kind + ' · ' + rep.at);
        var keys = [];
        for (var k in rep.counts) { if (rep.counts.hasOwnProperty(k) && rep.counts[k] > 0) keys.push(k + '=' + rep.counts[k]); }
        lines.push('命中：' + (keys.length ? keys.join('，') : '（关键选择器一个都没命中）'));
        lines.push('页面 class（' + rep.classes.length + ' 个）：' + rep.classes.join(' '));
        if (rep.markers.length) {
            lines.push('题型标记元素：');
            for (var m = 0; m < rep.markers.length; m++) {
                lines.push('  · 「' + rep.markers[m].text + '」 ← ' + rep.markers[m].path);
            }
        } else {
            lines.push('题型标记元素：（没找到「(单选题, x 分)」这类文本）');
        }
        if (rep.samples.length) {
            lines.push('疑似题块 outerHTML：');
            for (var s = 0; s < rep.samples.length; s++) {
                lines.push('  · ' + rep.samples[s].path);
                lines.push('    ' + rep.samples[s].html);
            }
        }
        if (rep.options.length) {
            lines.push('选项样本：');
            for (var o = 0; o < rep.options.length; o++) {
                lines.push('  · ' + rep.options[o].path + ' 「' + rep.options[o].text + '」 ' + rep.options[o].html);
            }
        }
        return lines.join('\n');
    },
    //===== 跑一次探针并展示（不点、不请求）=====
    runProbe: function (kind) {
        var rep = this.probeExamDom(kind);
        var txt = this.probeSummary(rep);
        //存进 GM 存储：翻页/刷新后还在，用户可以复制出来
        try { GM_setValue('unrivalExamProbe', JSON.stringify(rep)); } catch (e) { }
        try { this.panel.addText('[答题] 考试端：DOM 探针完成（只读，未作答）', txt); } catch (e1) { }
        this.log('[答题] 考试端：DOM 探针完成（只读，未作答）—— 结果见面板，可用「复制探针结果」取走', 'green');
        return rep;
    },
    //===== 考试页最小日志面板（v1.12.4 起，v1.12.5 加了文本块与复制按钮）=====
    panel: {
        id: 'unrivalExamLog',
        lines: [],
        texts: [],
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
                this.render();
            } catch (e) { }
        },
        render: function () {
            try {
                if (!this._box) return;
                var html = this.lines.join('<br>');
                if (this.texts.length) {
                    html += '<div style="margin-top:6px;border-top:1px solid #c9dcf0;padding-top:6px">' +
                        '<button id="unrivalExamProbeCopy" style="font-size:12px;cursor:pointer">复制探针结果</button>' +
                        this.texts.map(function (t) {
                            return '<pre style="white-space:pre-wrap;word-break:break-all;max-height:220px;overflow:auto;background:#f7fbff;border:1px solid #dceaf7;padding:6px;margin:6px 0 0">' +
                                String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') + '</pre>';
                        }).join('') + '</div>';
                }
                this._box.innerHTML = html;
                this._box.scrollTop = this._box.scrollHeight;
                var btn = _d.getElementById('unrivalExamProbeCopy');
                if (btn) {
                    btn.onclick = function () {
                        var payload = '';
                        try { payload = String(GM_getValue('unrivalExamProbe', '')); } catch (e) { }
                        if (!payload) payload = '（没有探针结果）';
                        var ta = _d.createElement('textarea');
                        ta.value = payload;
                        ta.style.cssText = 'position:fixed;left:-9999px';
                        _d.body.appendChild(ta);
                        ta.select();
                        try { _d.execCommand('copy'); } catch (e1) { }
                        try { _d.body.removeChild(ta); } catch (e2) { }
                        btn.innerHTML = '已复制（' + payload.length + ' 字节）';
                    };
                }
            } catch (e) { }
        },
        add: function (html) {
            try {
                if (!this._box) this.init();
                if (!this._box) return;
                this.lines.push(html);
                if (this.lines.length > 40) this.lines.shift();
                this.render();
            } catch (e) { }
        },
        addText: function (title, text) {
            try {
                if (!this._box) this.init();
                if (!this._box) return;
                this.texts.push(title + '\n' + text);
                if (this.texts.length > 3) this.texts.shift();
                this.render();
            } catch (e) { }
        }
    },
    //===== 考试端日志：写面板 + 写顶层变量（学习页能收到）=====
    log: function (msg, color) {
        var c = (color === 'green') ? '#1a7f37' : ((color === 'orange') ? '#b26a00' : '#333');
        try { this.panel.add('<span style="color:' + c + '">' + msg + '</span>'); } catch (e) { }
        try { _w.top.unrivalWorkInfo = msg; } catch (e1) { }
    },
    //===== 入口（v1.12.5）：mode = 'probe'（只读）/ 'answer'（作答）/ 'both'（先探针再作答）=====
    start: function (kind, mode) {
        var self = this;
        mode = mode || 'answer';
        this.panel.init();
        if (mode === 'probe' || mode === 'both') {
            //只读探针：等页面渲染一会儿再读，然后什么都不点
            this.log('[答题] 考试端：DOM 探针模式（只读）—— **不点任何选项、不作答**', 'green');
            var pt = 0;
            var pwait = function () {
                pt++;
                if (pt >= 6) {
                    try { self.runProbe(kind); } catch (e) { }
                    if (mode === 'probe') return;   //纯探针：到此为止
                    self.startAnswer(kind);          //both：探针完了再作答
                    return;
                }
                setTimeout(pwait, 1000);
            };
            setTimeout(pwait, 1000);
            return;
        }
        this.startAnswer(kind);
    },
    //===== 作答流程（不自动交卷）=====
    startAnswer: function (kind) {
        var self = this;
        this.log('[答题] 考试端：已进入考试/作业页（' + kind + '），按题库→AI→兜底自动作答；**不会自动交卷**', 'green');
        this.log('[答题] 考试端：作答期间请勿切换窗口或标签页 —— 超星会统计离开次数与切屏时长，超阈值会**强制收卷**', 'orange');
        var tries = 0;
        var wait = function () {
            tries++;
            var r = self.collectExamQuestions(kind);
            if (r.list.length > 0) { self.answerExamPage(kind); return; }
            if (tries < 15) { setTimeout(wait, 1000); return; }
            self.log('[答题] 考试端：等待超时，页面里始终没有识别到可作答的题目（页面结构可能又变了）；已自动跑一次只读探针，结果见面板', 'orange');
            try { self.runProbe(kind); } catch (e1) { }
        };
        setTimeout(wait, 800);
    }
};
//==================== v1.12.5 考试端（多策略识别 + 只读 DOM 探针）结束 ====================
