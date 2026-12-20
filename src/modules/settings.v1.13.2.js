//==================== v1.13.2 设置中心开始 ====================
/* v1.13.2：设置中心**只在学习通页面内的浮层里**做，不再有独立的浏览器页面。
 *
 * 【v1.13.2 相对 v1.13.1 改了什么】
 *   起因（用户原话）：「那个设置的界面，他单独那个页面一直都没有加载出来，
 *   我按照那个要求，然后而且刷新了，也一直不行只有纯文本，
 *   而且进入这个页面也要开代理，我觉得这个不然就删掉吧，保持在本页设置这里。」
 *
 *   事实依据（2026-12-21 实测）：
 *     · jsDelivr 把 .html 一律按 Content-Type: text/plain 发
 *       （外加 X-Content-Type-Options: nosniff）——
 *       所以不装脚本时，那一页永远显示成「HTML 源码文本」而不是排版好的页面；
 *     · 独立页托管在 cdn.jsdelivr.net 上，而该域名在**国内直连不通**
 *       （实测直连 SSL 握手失败；jsd.onmicrosoft.cn 才是国内可直连的那个）。
 *
 *   ⇒ 这一版把独立设置页**整条下线**：
 *     · 删掉 isStandalonePage() / initStandalone() / openStandalone() /
 *       standaloneUrl()，以及对应的 STANDALONE_BASE / STANDALONE_FILE；
 *     · 面板上的入口从两个（「打开设置中心」新开标签 + 「本页设置」小链接）
 *       收成**一个**「设置」按钮 —— 点开就是本页的整屏浮层；
 *     · 产物元数据里的 @match *://cdn.jsdelivr.net/gh/qianbkk/chaoxing-helper*
 *       一并删掉（没有独立页了，脚本不需要在那个网址上启动）；
 *     · 仓库根的 settings.html 静态壳一并删除。
 *
 *   **功能一个没少**：27 项设置、供应商管理、导入导出、恢复默认，
 *   全部还在本页浮层里；读写的是同一份 ScriptCat 本地存储。
 *
 * 【保留下来的三件事】
 *   ① **即时保存**：改一个开关就立刻落盘到本机浏览器，顶栏给出「已保存 · 时:分:秒」。
 *   ② **落盘走旧逻辑**：真正写盘的是旧面板里那几个保存处理器
 *      （updateRateButton / saveCtButton / saveAiButton / saveWorkAutoButton /
 *      saveExButton / saveDbgButton）。设置中心只是**触发**它们，
 *      所以运行时全局变量、日志文案、副作用与改动前逐字一致。
 *      那 6 个按钮作为「兼容层」留在 DOM 里但**不显示**（display:none）——
 *      **别删**：删了就得把运行时全局更新、日志文案、暂停态下的翻章模式处理重写一遍。
 *   ③ **跨标签页同步**：同一浏览器里开了两个学习通标签页时，
 *      在一个标签里改了设置，另一个标签的面板会跟着刷新
 *      （靠 GM_addValueChangeListener，只处理 remote === true 的变更，
 *        本页自己写的变更 remote 是 false，动了会自己触发自己、越改越乱）。
 *
 * 【文案与取值的唯一真相源】
 *   cfgStore.ITEMS 是 schema —— 每个设置项写清「存哪个 GM 键、类型、默认值、
 *   归哪一组、界面上叫什么、开了会发生什么」。面板 HTML 只负责结构与控件，
 *   标题与说明由设置中心按 data-cfg-key 填进去 ——
 *   不再出现「HTML 写一套文案、代码里再写一套文案」的双份维护。
 */
var settingsCenter = (function () {
    'use strict';

    var VIEW_ID = 'unrivalSettingsView';
    var NAV_ID = 'unrivalSettingsNav';
    var SUMMARY_ID = 'unrivalCfgSummary';
    var SAVED_ID = 'unrivalCfgSavedAt';
    var OPEN_ID = 'unrivalOpenSettings';
    var CLOSE_ID = 'unrivalCloseSettings';

    var inited = false;
    var baseUrl = null;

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
                markSaved();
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
                markSaved();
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
                markSaved();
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

    /* ================= 落盘 ================= */

    /* 触发旧面板的保存处理器：写盘 + 更新运行时全局 + 写日志，与改动前一致 */
    function applyItem(it) {
        var done = false;
        /* 供应商那四个字段是**一整套**：写盘要同时更新供应商列表 + 三个兼容老键。
         * ⚠️ v1.13.2 补上的（这是个真 bug）：这一条必须在**旧处理器之前**做 ——
         *   旧处理器（saveAiButton）只写那三个兼容老键，**不碰供应商列表**；
         *   而运行时（aiState / aiReload）读的是「当前供应商」（aiProv.current()），
         *   只写老键的话供应商列表没更新 ⇒ 改动等于没改。
         *   v1.13.0~v1.13.1 里独立设置页没有旧处理器，走的是「兜底写盘」分支，
         *   所以那个分支是对的、但本页浮层走的是旧处理器分支 —— 一直有这个坑。
         *   现在独立页下线了，本页浮层是唯一入口 ⇒ 必须在这里补上。 */
        if (it.scope === 'provider') {
            aiSaveCurrent();
        }
        if (it.saver) {
            var btn = D().getElementById(it.saver);
            if (btn && typeof btn.onclick === 'function') {
                btn.onclick.call(btn);
                done = true;
            }
        }
        if (!done && it.scope !== 'provider') {
            /* 兜底：旧处理器还没绑上时，自己写盘（写的还是同一批 GM 键） */
            var el = D().getElementById(it.id);
            var v = el ? ((it.type === 'bool') ? el.checked : el.value) : it.def;
            cfgStore.set(it.key, v);
        }
        markSaved();
        renderSummary();
    }

    function bindItem(it) {
        var el = D().getElementById(it.id);
        if (!el || !el.addEventListener) return;
        el.addEventListener('change', function () { applyItem(it); }, false);
    }

    function markSaved() {
        var el = D().getElementById(SAVED_ID);
        if (!el) return;
        var d = new Date();
        var hh = ('0' + d.getHours()).slice(-2);
        var mm = ('0' + d.getMinutes()).slice(-2);
        var ss = ('0' + d.getSeconds()).slice(-2);
        el.innerHTML = '已保存 · ' + hh + ':' + mm + ':' + ss;
        el.className = 'unrival-saved ok';
    }

    /* 别的标签页改了设置 → 这里刷新一下 */
    function markSynced() {
        var el = D().getElementById(SAVED_ID);
        if (!el) return;
        var d = new Date();
        var hh = ('0' + d.getHours()).slice(-2);
        var mm = ('0' + d.getMinutes()).slice(-2);
        var ss = ('0' + d.getSeconds()).slice(-2);
        el.innerHTML = '已同步其他页面的改动 · ' + hh + ':' + mm + ':' + ss;
        el.className = 'unrival-saved ok';
    }

    function watchRemote() {
        try {
            cfgStore.watchRemoteChanges(function (it) {
                try { fillRowValue(it); } catch (e) { }
                try { renderSummary(); } catch (e2) { }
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

    function scrollToGroup(gid) {
        var box = D().querySelector('[data-cfg-group="' + gid + '"]');
        if (!box) return;
        var target = box;
        while (target && (!target.className || target.className.indexOf('panel') < 0)) {
            target = target.parentNode;
        }
        try { (target || box).scrollIntoView({ block: 'start' }); } catch (e) { }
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

    function setUrl(on) {
        try {
            if (typeof history === 'undefined' || !history.replaceState) return;
            if (on) {
                if (baseUrl === null) baseUrl = location.href.split('#')[0];
                history.replaceState(null, '', baseUrl + '#/settings');
            } else if (baseUrl) {
                history.replaceState(null, '', baseUrl);
            }
        } catch (e) { }
    }

    function open(groupId) {
        var view = D().getElementById(VIEW_ID);
        if (!view) return;
        if (view.className.indexOf('open') < 0) view.className = view.className + ' open';
        setUrl(true);
        if (groupId) scrollToGroup(groupId);
    }

    function close() {
        var view = D().getElementById(VIEW_ID);
        if (!view) return;
        view.className = view.className.replace(/\s*open\b/g, '');
        setUrl(false);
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
                refreshAll();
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
                refreshAll();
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

    /* ================= 初始化 ================= */

    function init() {
        if (inited) return;
        var view = D().getElementById(VIEW_ID);
        if (!view) return;
        inited = true;

        /* 1) 按 data-cfg-key 把 schema 的文案与当前值填进行里，并绑即时保存 */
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
        /* 2.1) AI 供应商那套（多供应商下拉 / 新增 / 删除 / 测试连通性）
         *   ⚠️ v1.13.2 补上的：v1.13.0~v1.13.1 里 aiBind() **只在独立设置页**
         *   （initStandalone）里调用过 —— 也就是说**本页浮层里的供应商下拉、
         *   新增、删除、测试连通性这四个控件从来就没接过**（字段本身能存，
         *   但切不了供应商、按钮点了没反应）。独立设置页下线后，
         *   这里就是设置界面唯一的入口 ⇒ 必须在这里接线。 */
        aiBind();
        /* 唯一入口：在本页展开整屏设置（v1.13.2：不再新开标签页） */
        var openBtn = D().getElementById(OPEN_ID);
        if (openBtn) openBtn.onclick = function (e) { if (e && e.preventDefault) e.preventDefault(); toggle(); };
        var closeBtn = D().getElementById(CLOSE_ID);
        if (closeBtn) closeBtn.onclick = function (e) { if (e && e.preventDefault) e.preventDefault(); close(); };
        try {
            window.addEventListener('hashchange', function () {
                var h = String(location.hash || '');
                if (h.indexOf('/settings') >= 0) open(''); else close();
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
        renderSummary: renderSummary
    };
})();
//==================== v1.13.2 设置中心结束 ====================
