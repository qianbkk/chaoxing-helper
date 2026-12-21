//==================== v1.14.0 设置中心开始 ====================
/* v1.14.0：修「在课程页点设置，往下滑会自动往上滑」。
 *
 * 【用户原话】
 *   「我在课程的时候点设置，然后设置页面，我往下滑的看下面东西的时候还是会自动往上滑」
 *
 * 【这一版改了三处（都是「去掉副作用 / 加守卫」，不改界面）】
 *   ① **不再改地址栏、也不再因为宿主页改 hash 就关掉设置页**
 *      （以前打开设置页会把地址改成 「…#/settings」，并监听 hashchange：
 *        hash 里没有 '/settings' 就 close()。
 *        而超星课程页自己就用 hash 路由 —— 切章节、播放器更新地址都会动 hash
 *        ⇒ 宿主页随便改一下 hash，**设置页就被关掉了**
 *        ⇒ 用户看到的就是「往下滑的时候页面自己弹回上面去了」。）
 *   ② **浮层开着时锁住背后的页面**（html/body overflow:hidden，关闭时还原）
 *      ⇒ 宿主页不会在背后偷偷滚，也不会被拽到顶部。
 *   ③ **滚动守卫**：用户最近没有任何滚轮/触摸/按键操作，
 *      滚动位置却自己往上跳 ⇒ 不是用户滚的 ⇒ 立刻还原到跳之前的位置。
 *
 * 【v1.13.8 的设置中心改成**显式保存**模型，并修掉三个真 bug。
 *
 * 【v1.13.8 相对 v1.13.2 改了什么】
 *
 *   ① **即时保存 → 显式保存**（用户原话：「我希望增加一个保存按钮，
 *      更改之后点击保存生效」）
 *      · v1.13.2 是「改一项就立刻触发旧面板的那个保存处理器」。
 *      · 这一版改成：改动只落在控件上并标记「有未保存的改动」，
 *        点右上角的「保存设置」才**一次性**落盘。
 *      · 落盘方式也换了：**按 schema 逐项写各自的 GM 键**
 *        （cfgStore.set），不再依赖「哪个按钮管哪几项」这种多对一的映射。
 *        ⇒ 这直接修掉了「改了没生效」的一类根因：
 *        风控那五项（随机延迟 / 每题间隔 / 每日时长上限 / 故意答错率 / 1:1）
 *        在 schema 里的 saver 是 saveAiButton，而**那个处理器根本不写这五个键**
 *        ⇒ 旧模型下改它们等于白改。现在它们由 schema 直接写盘。
 *      · 旧面板那 6 个保存处理器**仍然留着、仍然会被触发**：
 *        它们负责「更新运行时全局变量 + 写运行日志」这些副作用，
 *        触发时机从「每改一项」变成「点保存时按改动到的项触发（同一个只触发一次）」。
 *      · 旧面板绑在 5 个开关上的 onchange（复习模式 / 自动答题 / 自动提交 /
 *        自动保存 / 全程托管）**在初始化时摘下来**（保存原函数），
 *        改成「改动时只标记、保存时才原样调回去」——
 *        否则那 5 个开关仍然是「一点就落盘」，显式保存就名存实亡了。
 *
 *   ② **修「往下滑会莫名其妙自动向上」**
 *      · 根因一：v1.13.2 的 scrollToGroup() 向上找祖先时找的是 className 里
 *        带 'panel' 的元素，而新面板的分组 class 是 'unrival-group'，
 *        于是这个循环会一路走到 document，最后对分组调用 scrollIntoView()
 *        —— scrollIntoView 会**同时滚动所有可滚祖先**（设置浮层 + 背后的页面），
 *        背后那一页于是被拽到顶部。
 *      · 根因二：改一项就落盘 → 旧处理器写运行日志 → 日志区重建 innerHTML →
 *        页面高度变化 → 滚动位置漂移。
 *      · 修法：① 滚动改成**只滚设置浮层自己**（按 rect 差值算 scrollTop，
 *        绝不碰 document）；② 浮层加 overscroll-behavior:contain（滚到底不接力）；
 *        ③ 任何会重建 DOM 的动作（保存 / 跨标签页同步）前后**记住并还原滚动位置**；
 *        ④ 关闭再打开设置页时**还原上次的滚动位置**，不再回到顶部。
 *
 *   ③ **修「有些开关点了没反应」**
 *      · 根因在 CSS：开关的 input 是 absolute + opacity:0，
 *        轨道 track 是 relative，两边 z-index 都是 auto
 *        ⇒ 后出现的 track 画在 input 之上，鼠标点在可见的滑块上时
 *        命中的是 track 而不是 checkbox ⇒ 开关永远点不动。
 *      · 修法在面板样式里：把透明的 input 抬到 track 之上（z-index），
 *        兄弟选择器 input:checked + .unrival-switch-track 仍然成立
 *        （DOM 结构一个字没动）。
 *
 *   ④ **考试组默认收起**（用户要求：「正常设置页面默认挂起但是可以点开临时调整」）
 *      · 考试组默认带 unrival-group-collapsed（内容区与页脚都隐藏），
 *        右上角有「展开 / 收起」按钮。
 *
 * 【保留下来的三件事】
 *   ① **落盘走旧逻辑**：真正写盘的仍然是旧面板里那几个保存处理器
 *      （updateRateButton / saveCtButton / saveAiButton / saveWorkAutoButton /
 *      saveExButton / saveDbgButton）。它们作为「兼容层」留在 DOM 里但**不显示**
 *      （display:none）——**别删**：删了就得把运行时全局更新、日志文案、
 *      暂停态下的翻章模式处理重写一遍。
 *   ② **跨标签页同步**：同一浏览器里开了两个学习通标签页时，
 *      在一个标签里改了设置，另一个标签的面板会跟着刷新
 *      （靠 GM_addValueChangeListener，只处理 remote === true 的变更）。
 *   ③ **文案与取值的唯一真相源**
 *      cfgStore.ITEMS 是 schema —— 每个设置项写清「存哪个 GM 键、类型、默认值、
 *      归哪一组、界面上叫什么、开了会发生什么」。面板 HTML 只负责结构与控件，
 *      标题与说明由设置中心按 data-cfg-key 填进去。
 */
var settingsCenter = (function () {
    'use strict';

    var VIEW_ID = 'unrivalSettingsView';
    var NAV_ID = 'unrivalSettingsNav';
    var SUMMARY_ID = 'unrivalCfgSummary';
    var SAVED_ID = 'unrivalCfgSavedAt';
    var OPEN_ID = 'unrivalOpenSettings';
    var CLOSE_ID = 'unrivalCloseSettings';
    var SAVE_ID = 'unrivalCfgSave';
    var EXAM_TOGGLE_ID = 'unrivalExamGroupToggle';
    var EXAM_GROUP_ID = 'examPanel';

    var inited = false;
    var baseUrl = null;

    /* v1.13.8：改过但还没保存的项（key -> true） */
    var dirty = {};
    /* v1.13.8：设置页的滚动位置（关掉再打开要还原，不再回到顶部） */
    var lastScroll = 0;

    /* 运行面板摘要条上要显示的开关（顺序 = 用户关心的顺序） */
    var SUMMARY_SWITCHES = [
        { key: 'doWork', label: '自动答题' },
        { key: 'autoSubmit', label: '自动提交' },
        { key: 'autoRun', label: '全程托管' },
        { key: 'liveAssist', label: '直播' },
        { key: 'readAssist', label: '阅读' },
        { key: 'exExam', label: '考试' }
    ];
    /* 摘要条上要显示的数值 */
    var SUMMARY_VALUES = [
        { key: 'rate', label: '倍速' },
        { key: 'accuracy', label: '门槛' },
        { key: 'jumpType', label: '翻章' }
    ];

    function D() { return document; }

    function mk(tag, cls, html) {
        var e = D().createElement(tag);
        if (cls) e.className = cls;
        if (html != null) e.innerHTML = html;
        return e;
    }

    function q(root, sel) {
        try { return root.querySelector(sel); } catch (e) { return null; }
    }

    function elVal(id) {
        var el = D().getElementById(id);
        if (!el) return '';
        var v = el.value;
        return (v === undefined || v === null) ? '' : String(v);
    }

    function setVal(id, v) {
        var el = D().getElementById(id);
        if (el) el.value = (v === undefined || v === null) ? '' : String(v);
    }

    function nowText() {
        var d = new Date();
        var hh = ('0' + d.getHours()).slice(-2);
        var mm = ('0' + d.getMinutes()).slice(-2);
        var ss = ('0' + d.getSeconds()).slice(-2);
        return hh + ':' + mm + ':' + ss;
    }

    /* ================= 把 schema 的文案与取值填进行里 ================= */

    function fillRowText(row, it) {
        var lab = q(row, '.unrival-switch-label');
        if (!lab) lab = q(row, '.unrival-cfg-title');
        if (lab) lab.innerHTML = it.label;
        var desc = q(row, '.unrival-switch-desc');
        if (!desc) desc = q(row, '.unrival-cfg-desc');
        if (desc) desc.innerHTML = it.desc;
        var unit = q(row, '.unrival-cfg-unit');
        if (unit) unit.innerHTML = it.unit || '';
    }

    function fillRowValue(it) {
        /* 供应商字段的值以「当前供应商」为准（由 aiState 回填），这里不碰 */
        if (it.scope === 'provider') return;
        var el = D().getElementById(it.id);
        if (!el) return;
        var v = cfgStore.get(it.key);
        if (it.type === 'bool') el.checked = !!v;
        else el.value = (v === undefined || v === null) ? '' : String(v);
    }

    /* ================= AI 供应商（多套配置，随时切换） ================= */

    function aiApi() {
        try {
            if (typeof aiProv !== 'undefined' && aiProv && typeof aiProv.list === 'function') return aiProv;
        } catch (e) { }
        return null;
    }

    function aiList() {
        var api = aiApi();
        if (!api) return [];
        try { return api.list() || []; } catch (e) { return []; }
    }

    function aiSaveList(arr) {
        var api = aiApi();
        if (!api) return;
        try { api.save(arr || []); } catch (e) { }
    }

    function aiSetActive(id) {
        var api = aiApi();
        if (!api) return;
        try { api.setActive(String(id || '')); } catch (e) { }
    }

    function aiActiveId() {
        var api = aiApi();
        if (!api) return '';
        try { return String(api.activeId() || ''); } catch (e) { return ''; }
    }

    function aiNewId() {
        var api = aiApi();
        if (api) { try { return api.newId(); } catch (e) { } }
        return 'p' + (new Date()).getTime().toString(36);
    }

    function aiById(id) {
        var arr = aiList();
        for (var i = 0; i < arr.length; i++) {
            if (String(arr[i].id) === String(id)) return arr[i];
        }
        return null;
    }

    function aiFillProviderSel() {
        var sel = D().getElementById('unrivalAiProviderSel');
        if (!sel) return;
        var arr = aiList();
        sel.innerHTML = '';
        if (!arr.length) {
            var op0 = D().createElement('option');
            op0.value = '';
            op0.textContent = '（还没有供应商 —— 填好下面的字段会自动新建一套）';
            sel.appendChild(op0);
            return;
        }
        for (var i = 0; i < arr.length; i++) {
            var op = D().createElement('option');
            op.value = String(arr[i].id);
            op.textContent = String(arr[i].name || ('供应商 ' + (i + 1)));
            sel.appendChild(op);
        }
        var act = aiActiveId();
        var pick = '';
        for (var j = 0; j < arr.length; j++) {
            if (String(arr[j].id) === act) { pick = act; break; }
        }
        sel.value = pick || String(arr[0].id);
    }

    function aiStatus(b, m, k, n) {
        var st = D().getElementById('aiStatusText');
        if (!st) return;
        var pfx = n ? ('当前供应商「' + n + '」：') : '';
        st.innerHTML = (b && m && k)
            ? (pfx + '已配置：' + m + ' @ ' + b)
            : (pfx + '未配置（退回纯题库模式）');
    }

    function aiFillFields() {
        var arr = aiList();
        var sel = D().getElementById('unrivalAiProviderSel');
        var id = sel ? String(sel.value || '') : '';
        var hit = null;
        for (var i = 0; i < arr.length; i++) {
            if (String(arr[i].id) === id) { hit = arr[i]; break; }
        }
        if (!hit && arr.length) hit = arr[0];
        var b = '', m = '', k = '', n = '';
        if (hit) {
            b = hit.baseUrl || ''; m = hit.model || ''; k = hit.key || ''; n = hit.name || '';
        } else {
            try { b = String(GM_getValue('unrivalAiBaseUrl', '') || ''); } catch (e) { }
            try { m = String(GM_getValue('unrivalAiModel', '') || ''); } catch (e) { }
            try { k = String(GM_getValue('unrivalAiKey', '') || ''); } catch (e) { }
        }
        setVal('unrivalAiProviderName', n);
        setVal('unrivalAiBaseUrl', b);
        setVal('unrivalAiModel', m);
        setVal('unrivalAiKey', k);
        aiStatus(b, m, k, n);
    }

    /* 把界面上的四个字段写进「当前供应商」，并同步三个兼容老键 */
    function aiSaveCurrent() {
        var arr = aiList();
        var sel = D().getElementById('unrivalAiProviderSel');
        var id = sel ? String(sel.value || '') : '';
        /* 注意：必须在 **arr 里面**找那一项 —— aiList() 每次都是重新解析 JSON，
           拿到的对象跟 arr 里的不是同一个；改了「另一个对象」再存回去等于没改。 */
        var hit = null;
        for (var i = 0; i < arr.length; i++) {
            if (String(arr[i].id) === id) { hit = arr[i]; break; }
        }
        if (!hit) {
            if (!arr.length) {
                hit = { id: aiNewId(), name: '默认', baseUrl: '', model: '', key: '' };
                arr.push(hit);
            } else {
                hit = arr[0];
            }
        }
        hit.name = elVal('unrivalAiProviderName') || hit.name || '默认';
        hit.baseUrl = elVal('unrivalAiBaseUrl');
        hit.model = elVal('unrivalAiModel');
        hit.key = elVal('unrivalAiKey');
        aiSaveList(arr);
        aiSetActive(String(hit.id));
        try { GM_setValue('unrivalAiBaseUrl', hit.baseUrl); } catch (e) { }
        try { GM_setValue('unrivalAiModel', hit.model); } catch (e) { }
        try { GM_setValue('unrivalAiKey', hit.key); } catch (e) { }
        try { if (typeof aiReload === 'function') aiReload(); } catch (e2) { }
        aiFillProviderSel();
        aiFillFields();
        return hit;
    }

    function aiBind() {
        aiFillProviderSel();
        aiFillFields();
        var sel = D().getElementById('unrivalAiProviderSel');
        if (sel) {
            sel.onchange = function () {
                var id = String(this.value || '');
                var hit = aiById(id);
                if (!hit) return;
                aiSetActive(id);
                aiFillFields();
                /* v1.13.8：切换供应商仍然立即生效（它切的是「当前用哪一套」，
                   不是改配置本身），但供应商的字段改动要等点「保存设置」才落盘。 */
                markDirty({ key: 'aiProviderName', id: 'unrivalAiProviderName', type: 'text' });
            };
        }
        var addBtn = D().getElementById('addAiProviderButton');
        if (addBtn) {
            addBtn.onclick = function () {
                var arr = aiList();
                var nid = aiNewId();
                arr.push({ id: nid, name: '新供应商', baseUrl: '', model: '', key: '' });
                aiSaveList(arr);
                aiSetActive(nid);
                aiFillProviderSel();
                var s2 = D().getElementById('unrivalAiProviderSel');
                if (s2) s2.value = nid;
                aiFillFields();
                markDirty({ key: 'aiProviderName', id: 'unrivalAiProviderName', type: 'text' });
            };
        }
        var delBtn = D().getElementById('delAiProviderButton');
        if (delBtn) {
            delBtn.onclick = function () {
                var arr = aiList();
                if (arr.length <= 1) { alert('至少保留一套供应商配置，未删除'); return; }
                var sel2 = D().getElementById('unrivalAiProviderSel');
                var did = sel2 ? String(sel2.value || '') : '';
                var hit = aiById(did);
                var keep = [];
                for (var i = 0; i < arr.length; i++) {
                    if (String(arr[i].id) !== did) keep.push(arr[i]);
                }
                if (!confirm('确定删除供应商「' + ((hit && hit.name) || '') + '」？该供应商的 Key 会一起删掉。')) return;
                aiSaveList(keep);
                aiSetActive(keep.length ? String(keep[0].id) : '');
                aiFillProviderSel();
                aiFillFields();
                markDirty({ key: 'aiProviderName', id: 'unrivalAiProviderName', type: 'text' });
            };
        }
        var testBtn = D().getElementById('testAiButton');
        if (testBtn) {
            testBtn.onclick = function () {
                aiSaveCurrent();
                try {
                    if (typeof aiTest === 'function') {
                        aiTest(function (ok, msg) {
                            var st = D().getElementById('aiStatusText');
                            if (st) st.innerHTML = ok ? ('连通性正常（' + msg + '）') : ('连通性测试失败：' + msg);
                        });
                    }
                } catch (e) { }
            };
        }
    }

    /* ================= 滚动（v1.13.8 修「莫名其妙自动向上」，v1.14.0 加守卫） ================= */

    function viewScrollTop() {
        try {
            var v = D().getElementById(VIEW_ID);
            return v ? (v.scrollTop || 0) : 0;
        } catch (e) { return 0; }
    }

    function setViewScrollTop(top) {
        try {
            var v = D().getElementById(VIEW_ID);
            if (v) v.scrollTop = top;
        } catch (e) { }
    }

    /* v1.14.0：滚动守卫 ——
     *   用户反馈：「往下滑看下面东西的时候还是会自动往上滑」（在课程页上）。
     *   这个守卫处理的是**宿主页抢滚动**这一类情况：
     *   用户最近没有做任何滚轮/触摸/按键操作，滚动位置却突然往上跳
     *   ⇒ 不是用户滚的 ⇒ 立刻还原到跳之前的位置。
     *   （用户自己往上滚时，滚轮/键盘事件会先刷新 lastGesture ⇒ 不会被拦。） */
    var lastGesture = 0;          // 用户最近一次操作的时间戳
    var guardTop = 0;             // 跳之前的滚动位置
    var guardTimer = null;

    function nowMs() {
        try { return (new Date()).getTime(); } catch (e) { return 0; }
    }

    function onViewScroll() {
        var top = viewScrollTop();
        var moved = top - guardTop;
        var noGesture = (nowMs() - lastGesture) > 260;
        if (moved < -40 && noGesture) {
            /* 没人操作却往上跳 ⇒ 被抢了 ⇒ 还原 */
            setViewScrollTop(guardTop);
            return;
        }
        guardTop = top;
        lastScroll = top;
        /* 每 400ms 再核对一次（有些抢滚动是渐进的，不会立刻触发 scroll） */
        try {
            if (guardTimer) clearTimeout(guardTimer);
            guardTimer = setTimeout(function () {
                try {
                    var v = D().getElementById(VIEW_ID);
                    if (!v || v.className.indexOf('open') < 0) return;
                    var now = viewScrollTop();
                    if (now < guardTop - 40 && (nowMs() - lastGesture) > 400) {
                        setViewScrollTop(guardTop);
                    } else {
                        guardTop = now;
                    }
                } catch (e) { }
            }, 400);
        } catch (e1) { }
    }

    /* 会重建 DOM 的动作前后，把滚动位置记住再还原 */
    function keepScroll(fn) {
        var top = viewScrollTop();
        try { fn(); } catch (e) { }
        setViewScrollTop(top);
        guardTop = top;
    }

    /* ================= 未保存的改动 ================= */

    function dirtyCount() {
        var n = 0;
        for (var k in dirty) {
            if (!Object.prototype.hasOwnProperty.call(dirty, k)) continue;
            if (dirty[k]) n++;
        }
        return n;
    }

    function markDirty(it) {
        if (it && it.key) dirty[it.key] = true;
        var el = D().getElementById(SAVED_ID);
        if (el) {
            el.innerHTML = '有未保存的改动 · ' + nowText();
            el.className = 'unrival-saved warn';
        }
        var btn = D().getElementById(SAVE_ID);
        if (btn) {
            var n = dirtyCount();
            btn.innerHTML = n ? ('保存设置（' + n + ' 项待保存）') : '保存设置';
        }
    }

    function markSaved() {
        var el = D().getElementById(SAVED_ID);
        if (el) {
            el.innerHTML = '已保存 · ' + nowText();
            el.className = 'unrival-saved ok';
        }
        var btn = D().getElementById(SAVE_ID);
        if (btn) btn.innerHTML = '保存设置';
    }

    /* 别的标签页改了设置 → 这里刷新一下 */
    function markSynced() {
        var el = D().getElementById(SAVED_ID);
        if (!el) return;
        el.innerHTML = '已同步其他页面的改动 · ' + nowText();
        el.className = 'unrival-saved ok';
        var btn = D().getElementById(SAVE_ID);
        if (btn) btn.innerHTML = '保存设置';
    }

    /* ================= 落盘（v1.13.8：显式保存） ================= */

    /* 触发旧面板的保存处理器：写盘 + 更新运行时全局 + 写日志，与改动前一致 */
    function fireSaver(saverId) {
        try {
            var btn = D().getElementById(saverId);
            if (btn && typeof btn.onclick === 'function') { btn.onclick.call(btn); return true; }
        } catch (e) { }
        return false;
    }

    /* v1.13.8：把「改动」变成「待保存」。
     *   · 不落盘、不触发旧处理器；
     *   · 只改控件上原有的 onchange（那 5 个开关的旧处理器先摘下来存着，
     *     保存时再原样调回去 ⇒ 它们也不会「一点就落盘」了）。 */
    function bindItem(it) {
        var el = D().getElementById(it.id);
        if (!el) return;
        /* 旧面板绑在控件上的 onchange（复习模式 / 自动答题 / 自动提交 /
           自动保存 / 全程托管）先摘下来 —— 显式保存模型下它们不能在改动时落盘。 */
        if (typeof el.onchange === 'function' && !el.__unrivalOrigOnchange) {
            el.__unrivalOrigOnchange = el.onchange;
        }
        el.onchange = function () { markDirty(it); };
        if (el.addEventListener) {
            el.addEventListener('change', function () { markDirty(it); }, false);
            /* 文本 / 数值框：边打字边标记（仍然不落盘） */
            if (it.type !== 'bool') {
                el.addEventListener('input', function () { markDirty(it); }, false);
            }
        }
    }

    /* 点「保存设置」：一次性把当前界面上的值全部落盘 */
    function saveAll() {
        var items = cfgStore.ITEMS;
        var changed = [];
        var savers = [];
        var providerDirty = false;
        var i, it, el, raw, before, after, same;

        /* 第一步：按 schema 逐项写各自的 GM 键，并把归一化后的值回填到控件上。
         *   这一步保证「每一项都写到自己的键上」——
         *   风控那五项的 saver（saveAiButton）根本不写它们，靠这一步才落得下去。 */
        for (i = 0; i < items.length; i++) {
            it = items[i];
            el = D().getElementById(it.id);
            if (!el) continue;
            raw = (it.type === 'bool') ? !!el.checked : el.value;
            before = cfgStore.get(it.key);
            after = cfgStore.set(it.key, raw);
            if (it.scope === 'provider') { providerDirty = true; continue; }
            same = (typeof before === 'boolean') ? (!!before === !!after) : (String(before) === String(after));
            if (!same) changed.push(it);
            /* 回填：空值 / 越界值按 schema 归一化后写回控件，
               免得旧处理器读到一个非法值（比如倍速写成 NaN）。 */
            var norm = cfgStore.get(it.key);
            if (it.type === 'bool') el.checked = !!norm;
            else setVal(it.id, norm);
        }

        /* 第二步：供应商那四个字段是一整套（列表 + 三个兼容老键） */
        if (providerDirty) {
            try { aiSaveCurrent(); } catch (e) { }
        }

        /* 第三步：旧处理器（负责运行时全局 + 日志文案）。
         *   · 只触发「改动到的项」对应的那几个，同一个只触发一次；
         *   · saveAiButton **不写**风控那五个键（它的职责只有 AI 四件套），
         *     所以非 provider 的项一律不走它（那些键第一步已经写好了）。 */
        for (i = 0; i < changed.length; i++) {
            it = changed[i];
            /* 有旧 onchange 的（那 5 个开关）：原样调回去 */
            var cel = D().getElementById(it.id);
            if (cel && typeof cel.__unrivalOrigOnchange === 'function') {
                try { cel.__unrivalOrigOnchange.call(cel); } catch (e) { }
                continue;
            }
            var sv = it.saver;
            if (!sv) continue;
            if (sv === 'saveAiButton') continue;
            if (savers.indexOf(sv) < 0) savers.push(sv);
        }
        for (i = 0; i < savers.length; i++) fireSaver(savers[i]);

        /* 第四步：清掉「未保存」标记 + 刷新摘要（刷新会重建 DOM ⇒ 保住滚动位置） */
        dirty = {};
        keepScroll(function () {
            markSaved();
            renderSummary();
        });
        try {
            if (typeof logs !== 'undefined' && logs && typeof logs.addLog === 'function') {
                logs.addLog('[设置] 已保存 ' + changed.length + ' 项改动到本机浏览器', 'green');
            }
        } catch (e2) { }
        return changed.length;
    }

    /* 放弃未保存的改动：把控件上的值还原成存储里的值 */
    function discardAll() {
        var items = cfgStore.ITEMS;
        for (var i = 0; i < items.length; i++) {
            try { fillRowValue(items[i]); } catch (e) { }
        }
        dirty = {};
        markSaved();
    }

    function watchRemote() {
        try {
            cfgStore.watchRemoteChanges(function (it) {
                keepScroll(function () {
                    try { fillRowValue(it); } catch (e) { }
                    try { renderSummary(); } catch (e2) { }
                });
                try { markSynced(); } catch (e3) { }
            });
        } catch (e) { }
    }

    /* ================= 导航 ================= */

    function buildNav() {
        var nav = D().getElementById(NAV_ID);
        if (!nav) return;
        nav.innerHTML = '';
        var groups = cfgStore.groups();
        for (var i = 0; i < groups.length; i++) {
            var g = groups[i];
            var a = mk('a', i === 0 ? 'active' : '', g.title);
            a.href = '#';
            a.setAttribute('data-cfg-group', g.id);
            a.title = g.desc;
            a.onclick = function (e) {
                if (e && e.preventDefault) e.preventDefault();
                scrollToGroup(this.getAttribute('data-cfg-group'));
            };
            nav.appendChild(a);
        }
    }

    /* v1.13.8：**必须选分组区块，不能选导航栏里那个链接**。
     *   导航项 <a data-cfg-group="..."> 与分组区块 <section data-cfg-group="...">
     *   用的是同一个属性名，而导航在 DOM 里排在前面 ——
     *   v1.13.2 的 querySelector('[data-cfg-group="x"]') 选中的其实是**导航链接**，
     *   接着 scrollIntoView(导航链接) ⇒ 设置页被滚回**顶部**。
     *   ⇒ 这就是「往下滑有时候会莫名其妙自动向上」的真正根因。
     *   修法：按 class（unrival-group）认出哪个才是分组区块。 */
    function findGroupBox(gid) {
        var sel = '[data-cfg-group="' + gid + '"]';
        var one = null;
        try { one = D().querySelector(sel); } catch (e) { }
        if (one && String(one.className || '').indexOf('unrival-group') >= 0) return one;
        var list = [];
        try { list = D().querySelectorAll(sel) || []; } catch (e2) { }
        for (var i = 0; i < list.length; i++) {
            if (String(list[i].className || '').indexOf('unrival-group') >= 0) return list[i];
        }
        return one;
    }

    /* v1.13.8：只滚设置浮层自己。
     *   旧写法是「向上找 className 带 'panel' 的祖先，找不到就退到 document，
     *   然后 scrollIntoView」—— 那会把**背后的页面**也一起滚到顶部，
     *   表现就是「往下滑有时候会莫名其妙自动向上」。 */
    function scrollToGroup(gid) {
        var box = findGroupBox(gid);
        if (!box) return;
        var view = D().getElementById(VIEW_ID);
        var done = false;
        try {
            if (view && view.getBoundingClientRect && box.getBoundingClientRect) {
                var vr = view.getBoundingClientRect();
                var br = box.getBoundingClientRect();
                var delta = (br.top - vr.top) - 74;   /* 74 = 顶栏 + 导航的高度 */
                view.scrollTop = (view.scrollTop || 0) + delta;
                done = true;
            }
        } catch (e) { }
        if (!done) {
            /* 没有几何信息（老浏览器 / 假 DOM）：退回到只滚自己，不碰 document */
            try { if (view) view.scrollTop = 0; } catch (e2) { }
        }
        var links = D().querySelectorAll('#' + NAV_ID + ' a');
        for (var i = 0; i < links.length; i++) {
            links[i].className = (links[i].getAttribute('data-cfg-group') === gid) ? 'active' : '';
        }
    }

    /* ================= 摘要（运行面板右侧） ================= */

    function chip(label, value, on, group) {
        var c = mk('span', 'unrival-chip' + (on === null ? '' : (on ? ' on' : ' off')), '');
        c.innerHTML = label + ' <b>' + value + '</b>';
        c.setAttribute('data-cfg-group', group || '');
        c.onclick = function () { open(c.getAttribute('data-cfg-group')); };
        return c;
    }

    function renderSummary() {
        var box = D().getElementById(SUMMARY_ID);
        if (!box) return;
        box.innerHTML = '';
        for (var i = 0; i < SUMMARY_SWITCHES.length; i++) {
            var sw = SUMMARY_SWITCHES[i];
            var it = cfgStore.itemOf(sw.key);
            if (!it) continue;
            box.appendChild(chip(sw.label, cfgStore.display(sw.key), !!cfgStore.get(sw.key), it.group));
        }
        for (var j = 0; j < SUMMARY_VALUES.length; j++) {
            var sv = SUMMARY_VALUES[j];
            var it2 = cfgStore.itemOf(sv.key);
            if (!it2) continue;
            box.appendChild(chip(sv.label, cfgStore.display(sv.key), null, it2.group));
        }
        /* AI 一栏：读运行时的 aiState（题库查不到时的兜底作答） */
        try {
            var aiTxt = '未配置';
            if (typeof aiState !== 'undefined' && aiState && aiState.baseUrl && aiState.model && aiState.key) {
                aiTxt = '已配置';
            }
            box.appendChild(chip('AI', aiTxt, null, 'ai'));
        } catch (e) { }
    }

    /* ================= 打开 / 关闭 ================= */

    /* v1.14.0：**不再改地址栏**。
     *   以前打开设置页会把地址改成 「…#/settings」，并且**监听 hashchange**：
     *   一旦地址里的 hash 不是 '/settings' 就把设置页关掉。
     *   ⇒ 超星课程页自己也在用 hash 路由（切章节、播放器更新地址都会动 hash），
     *     宿主页随便改一下 hash，**我们的设置页就被关掉了** ——
     *     用户看到的就是「页面自己跳回去了 / 往下滑就弹回上面」。
     *   现在：地址栏一律不动；hashchange 只用来「打开」，**永远不因为宿主页改 hash 而关闭**。 */
    function setUrl(on) {
        /* v1.14.0：保留函数名与调用点（避免动其它模块），但**什么都不做**。 */
        try { return; } catch (e) { }
    }

    /* v1.14.0：浮层开着的时候**锁住背后的页面**。
     *   宿主页（超星课程页）自己也在滚动，有些页面还带平滑滚动；
     *   一旦背后的页面被滚动/被抢滚动，用户就会觉得「设置页自己往上跑」。
     *   ⇒ 打开时把 html/body 的滚动锁掉，关闭时原样还原。 */
    var lockSaved = null;
    function lockPageScroll(on) {
        try {
            if (on) {
                if (lockSaved) return;
                var de = D().documentElement, bd = D().body;
                lockSaved = {
                    de: de ? de.style.overflow : '',
                    bd: bd ? bd.style.overflow : ''
                };
                if (de) de.style.overflow = 'hidden';
                if (bd) bd.style.overflow = 'hidden';
            } else {
                if (!lockSaved) return;
                var de2 = D().documentElement, bd2 = D().body;
                if (de2) de2.style.overflow = lockSaved.de;
                if (bd2) bd2.style.overflow = lockSaved.bd;
                lockSaved = null;
            }
        } catch (e) { }
    }

    function open(groupId) {
        var view = D().getElementById(VIEW_ID);
        if (!view) return;
        if (view.className.indexOf('open') < 0) view.className = view.className + ' open';
        setUrl(true);
        lockPageScroll(true);
        /* v1.13.8：还原上次的滚动位置（不再每次打开都回到顶部） */
        try { setViewScrollTop(lastScroll); } catch (e) { }
        /* v1.14.0：守卫的基准位置同步成「刚打开时在哪」 */
        guardTop = viewScrollTop();
        if (groupId) scrollToGroup(groupId);
    }

    function close() {
        var view = D().getElementById(VIEW_ID);
        if (!view) return;
        view.className = view.className.replace(/\s*open\b/g, '');
        setUrl(false);
        lockPageScroll(false);
        try { if (guardTimer) { clearTimeout(guardTimer); guardTimer = null; } } catch (e) { }
    }

    function toggle() {
        var view = D().getElementById(VIEW_ID);
        if (!view) return;
        if (view.className.indexOf('open') >= 0) close(); else open('');
    }

    /* ================= 导入 / 导出 / 恢复默认 ================= */

    function showIO(on) {
        var box = D().getElementById('unrivalCfgIo');
        if (!box) return;
        box.style.display = on ? 'block' : 'none';
    }

    function bindIO() {
        var btnExport = D().getElementById('unrivalCfgExport');
        if (btnExport) {
            btnExport.onclick = function () {
                var ta = D().getElementById('unrivalCfgText');
                if (!ta) return;
                try { ta.value = cfgStore.exportText(); } catch (e) { ta.value = ''; }
                showIO(true);
                try { ta.focus(); ta.select(); } catch (e2) { }
            };
        }
        var btnImport = D().getElementById('unrivalCfgImport');
        if (btnImport) {
            btnImport.onclick = function () { showIO(true); };
        }
        var btnDoImport = D().getElementById('unrivalCfgDoImport');
        if (btnDoImport) {
            btnDoImport.onclick = function () {
                var ta = D().getElementById('unrivalCfgText');
                if (!ta) return;
                var r = cfgStore.importText(ta.value);
                if (!r.ok) {
                    alert('导入失败：' + r.error);
                    return;
                }
                keepScroll(function () { refreshAll(); });
                markSaved();
                alert('导入完成：已应用 ' + r.applied.length + ' 项' +
                    (r.skipped.length ? ('，忽略了 ' + r.skipped.length + ' 个不认识的项') : ''));
            };
        }
        var btnCopy = D().getElementById('unrivalCfgCopy');
        if (btnCopy) {
            btnCopy.onclick = function () {
                var ta = D().getElementById('unrivalCfgText');
                if (!ta) return;
                try { ta.focus(); ta.select(); } catch (e) { }
                var ok = false;
                try { ok = document.execCommand('copy'); } catch (e2) { }
                if (!ok && navigator && navigator.clipboard) {
                    try { navigator.clipboard.writeText(ta.value); ok = true; } catch (e3) { }
                }
                btnCopy.innerHTML = ok ? '已复制' : '请手动复制';
            };
        }
        var btnIoClose = D().getElementById('unrivalCfgIoClose');
        if (btnIoClose) {
            btnIoClose.onclick = function () { showIO(false); };
        }
        var btnReset = D().getElementById('unrivalCfgReset');
        if (btnReset) {
            btnReset.onclick = function () {
                if (!confirm('把全部设置恢复成默认值？当前配置会被覆盖。')) return;
                cfgStore.reset('');
                keepScroll(function () { refreshAll(); });
                markSaved();
            };
        }
    }

    /* 界面全部重画（导入 / 恢复默认之后） */
    function refreshAll() {
        var items = cfgStore.ITEMS;
        for (var i = 0; i < items.length; i++) fillRowValue(items[i]);
        try { aiFillProviderSel(); aiFillFields(); } catch (e) { }
        renderSummary();
    }

    /* ================= 考试组：默认收起，可点开 ================= */

    function bindExamToggle() {
        var btn = D().getElementById(EXAM_TOGGLE_ID);
        var sec = D().getElementById(EXAM_GROUP_ID);
        if (!btn || !sec) return;
        var label = function () {
            var collapsed = String(sec.className || '').indexOf('unrival-group-collapsed') >= 0;
            btn.innerHTML = collapsed ? '展开 / 收起' : '收起';
            btn.setAttribute('title', collapsed ? '展开考试相关设置' : '收起考试相关设置');
        };
        btn.onclick = function (e) {
            if (e && e.preventDefault) e.preventDefault();
            var collapsed = String(sec.className || '').indexOf('unrival-group-collapsed') >= 0;
            if (collapsed) {
                sec.className = String(sec.className || '').replace(/\s*unrival-group-collapsed/g, '');
            } else {
                sec.className = String(sec.className || '') + ' unrival-group-collapsed';
            }
            label();
        };
        label();
    }

    /* ================= 初始化 ================= */

    function init() {
        if (inited) return;
        var view = D().getElementById(VIEW_ID);
        if (!view) return;
        inited = true;

        /* 1) 按 data-cfg-key 把 schema 的文案与当前值填进行里，并绑「改动」 */
        var rows = D().querySelectorAll('[data-cfg-key]');
        for (var i = 0; i < rows.length; i++) {
            var row = rows[i];
            var it = cfgStore.itemOf(row.getAttribute('data-cfg-key'));
            if (!it) continue;
            fillRowText(row, it);
            fillRowValue(it);
            bindItem(it);
        }

        /* 2) 导航 / 打开关闭 / 导入导出 */
        buildNav();
        bindIO();
        /* 2.1) AI 供应商那套（多供应商下拉 / 新增 / 删除 / 测试连通性） */
        aiBind();
        /* 2.2) 考试组默认收起，可点开 */
        bindExamToggle();
        /* 2.3) 记录设置页的滚动位置（关掉再打开要还原）+ **滚动守卫** */
        try {
            if (view.addEventListener) {
                view.addEventListener('scroll', function () { onViewScroll(); }, false);
                /* v1.14.0：看门狗 —— 用户没在动鼠标/滚轮/键盘时，
                   滚动位置却自己往上跳 ⇒ 是宿主页抢了滚动 ⇒ 立刻还原。
                   （用户原话：「我往下滑的看下面东西的时候还是会自动往上滑」） */
                ['wheel', 'touchstart', 'touchmove', 'keydown', 'mousedown'].forEach(function (ev) {
                    view.addEventListener(ev, function () { lastGesture = nowMs(); }, false);
                });
            }
        } catch (e) { }
        /* 唯一入口：在本页展开整屏设置 */
        var openBtn = D().getElementById(OPEN_ID);
        if (openBtn) openBtn.onclick = function (e) { if (e && e.preventDefault) e.preventDefault(); toggle(); };
        var closeBtn = D().getElementById(CLOSE_ID);
        if (closeBtn) {
            closeBtn.onclick = function (e) {
                if (e && e.preventDefault) e.preventDefault();
                /* v1.13.8：还有未保存的改动时先问一句（别让用户白改） */
                if (dirtyCount() > 0) {
                    var okSave = false;
                    try { okSave = confirm('有 ' + dirtyCount() + ' 项改动还没保存。要现在保存吗？（取消 = 放弃改动并返回）'); }
                    catch (e4) { okSave = false; }
                    if (okSave) saveAll();
                    else discardAll();
                }
                close();
            };
        }
        /* 2.4) 「保存设置」按钮（v1.13.8 新增） */
        var saveBtn = D().getElementById(SAVE_ID);
        if (saveBtn) {
            saveBtn.onclick = function (e) {
                if (e && e.preventDefault) e.preventDefault();
                saveAll();
            };
        }
        try {
            /* v1.14.0：**只负责开，不负责关**。
               以前是「hash 里没有 /settings 就 close()」——
               而超星课程页自己就用 hash 路由（切章节、播放器更新地址都会动 hash），
               宿主页随便改一下 hash，我们的设置页就被关掉了 ⇒ 用户看到的是
               「页面自己跳回上面去了」。现在宿主页怎么改 hash 都跟我们无关。 */
            window.addEventListener('hashchange', function () {
                var h = String(location.hash || '');
                if (h.indexOf('/settings') >= 0) open('');
            }, false);
        } catch (e) { }
        try {
            if (String(location.hash || '').indexOf('/settings') >= 0) open('');
        } catch (e2) { }

        /* 3) 运行面板上的配置摘要 */
        renderSummary();

        /* 4) 跨标签页同步（另一个学习通标签页改了设置，这里跟着变） */
        watchRemote();
    }

    return {
        init: init,
        open: open,
        close: close,
        toggle: toggle,
        refreshAll: refreshAll,
        renderSummary: renderSummary,
        /* v1.13.8：给外部用（考试页的临时设置面板要复用「逐项写盘」那套） */
        saveAll: saveAll,
        discardAll: discardAll,
        dirtyCount: dirtyCount
    };
})();
//==================== v1.14.0 设置中心结束 ====================
