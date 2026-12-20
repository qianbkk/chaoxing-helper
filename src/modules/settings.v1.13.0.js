//==================== v1.13.0 设置中心开始 ====================
/* v1.13.0：独立的设置页（脚本内全屏视图）。
 *
 * 【它是什么】
 *   一个**独立的设置页面**：整屏覆盖在运行面板之上，左侧是分组导航，
 *   右侧是分组内容。地址栏是 #/settings，可以收藏、可以后退。
 *   运行面板只留「跑起来需要的东西」（开始/暂停、当前配置、日志、任务列表），
 *   所有配置项都在这里管。
 *
 * 【三条设计原则】
 *   ① **文案与取值来自 schema** —— cfgStore.ITEMS 是唯一真相源：
 *      每个设置项写清「存哪个 GM 键、默认多少、怎么校验、谁负责落盘、
 *      界面上叫什么、开了会发生什么」。面板 HTML 只负责结构与控件，
 *      标题与说明由设置中心按 data-cfg-key 填进去 ——
 *      不再出现「HTML 写一套文案、代码里再写一套文案」的双份维护。
 *   ② **改动即时保存** —— 改一个开关就立刻落盘到本机浏览器，
 *      顶栏给出「已保存 · 时:分:秒」。不再需要「改完记得点对的那个保存」。
 *   ③ **落盘走旧逻辑** —— 真正写盘的是旧面板里那几个保存处理器
 *      （updateRateButton / saveCtButton / saveAiButton / saveWorkAutoButton /
 *      saveExButton / saveDbgButton）。设置中心只是**触发**它们，
 *      所以运行时全局变量、日志文案、副作用与改动前逐字一致。
 *      换句话说：这一版只改「界面与组织方式」，不改「功能行为」。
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
        { key: 'exExam', label: '考试端' }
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

    /* ================= 落盘 ================= */

    /* 触发旧面板的保存处理器：写盘 + 更新运行时全局 + 写日志，与改动前一致 */
    function applyItem(it) {
        var done = false;
        if (it.saver) {
            var btn = D().getElementById(it.saver);
            if (btn && typeof btn.onclick === 'function') {
                btn.onclick.call(btn);
                done = true;
            }
        }
        if (!done) {
            /* 兜底：旧处理器还没绑上（页面刚打开的头一瞬）时，自己写盘 */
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
//==================== v1.13.0 设置中心结束 ====================
