//==================== v1.13.9 考试状态（纯逻辑）开始 ====================
/* 【这个文件是什么】
 *   考试端**唯一**的状态与持久化层，只管三件事：
 *     ① 「这场考试是不是已经点过开始」—— 决定翻页后要不要自动接着做；
 *     ② 「是不是暂停着」—— 决定这一页动不动题目；
 *     ③ 「已经答了几题」—— 面板上显示进度。
 *
 * 【为什么必须落盘、落在哪】
 *   考试页**一屏一题，翻页是整页刷新**（实测）⇒ 刷新后脚本被重新注入、
 *   内存变量全丢 ⇒ 状态必须写到 sessionStorage（同源同标签页，刷新不丢、
 *   关掉标签页就没了，不会带到别的考试去）。
 *
 * 【为什么要判「是不是同一场考试」】
 *   「已授权开始」不能是一面永久的旗子，否则**下一场考试也会自动开跑**
 *   （那就违背了「默认不自动开始」这条底线）。
 *   同一场考试翻页时，答题页 URL 里的 tId(考试ID) / id(答卷号) / courseId / classId
 *   都不变 ⇒ 拿它们当身份就能认出「还是这一场」；
 *   换一场考试（考试 ID 或答卷号变了）⇒ 认不出 ⇒ 回到「就绪 · 未开始」。
 *   另有 4 小时时间窗兜底：隔天再开一场新考试时不会误续跑。
 *
 * 【工程约定】
 *   · 本文件是**纯逻辑**：不碰 DOM、不发请求、不读页面 ⇒ 可以直接单测；
 *   · 对外只有一个挂载点 window.unrivalExamState，别的模块只认这一个；
 *   · 存储键名集中在本文件顶部，改一处就够。
 */
(function () {
    'use strict';

    /* ---------- 存储键（改这里就够） ---------- */
    var KEY_PAUSED = 'unrivalExamPaused';   // '1' = 暂停中
    var KEY_STARTED = 'unrivalExamStarted'; // '<考试身份>#<时间戳>'
    var KEY_DONE = 'unrivalExamDone';       // 已答题数

    /* 「已授权开始」的最长有效期：4 小时。考试一般 ≤ 2 小时，
       超过就当过期 —— 免得隔天开新考试时误续跑。 */
    var MAX_AGE = 4 * 3600 * 1000;

    function store() {
        try {
            if (typeof sessionStorage !== 'undefined' && sessionStorage) return sessionStorage;
        } catch (e) { }
        return null;
    }

    function now() {
        try { return (new Date()).getTime(); } catch (e) { return 0; }
    }

    /* 从 query 串里取参数。
       不用 URLSearchParams：用户脚本环境与老浏览器里都可能没有。 */
    function param(search, key) {
        try {
            var m = new RegExp('[?&]' + key + '=([^&]*)').exec(String(search || ''));
            return m ? decodeURIComponent(m[1]) : '';
        } catch (e) { return ''; }
    }

    /* ---------- 考试身份 ----------
     * 答题页 URL 实测：
     *   /exam-ans/exam/test/reVersionTestStartNew?courseId=..&classId=..&tId={考试ID}
     *       &id={答卷号}&p=1&tag=1&enc=..&cpi=..&openc=..&newMooc=true
     * 考试入口页（/exam-ans/exam/test?courseId=..）没有 tId/id ⇒ 身份退化成
     * courseId|classId，此时靠 isSameExam 的兜底规则处理。
     */
    function identity(search) {
        var q = String(search || '');
        var t = param(q, 'tId') || param(q, 'examId') || '';       // 考试 ID
        var a = param(q, 'id') || param(q, 'examAnswerId') || '';  // 答卷号
        var c = param(q, 'courseId') || '';
        var k = param(q, 'classId') || '';
        return t + '|' + a + '|' + c + '|' + k;
    }

    /* 两个身份是不是同一场考试 */
    function isSameExam(oldId, newId) {
        if (!oldId || !newId) return false;
        var o = String(oldId).split('|'), n = String(newId).split('|');
        var ot = o[0] || '', nt = n[0] || '';
        if (ot && nt) {
            if (ot !== nt) return false;                    // 考试 ID 不同 = 另一场
            if (o[1] && n[1] && o[1] !== n[1]) return false; // 答卷号不同 = 又开了一场
            return true;
        }
        /* 两边都拿不到考试 ID（入口页就是这样）⇒ 先当同一场；
           真正的把关交给答题页那一侧（那边有 tId，一比就知道）＋ 时间窗。 */
        return true;
    }

    function currentSearch() {
        try {
            var loc = (typeof window !== 'undefined' && window.location) ? window.location : null;
            return loc ? String(loc.search || '') : '';
        } catch (e) { return ''; }
    }

    var api = {
        KEY_PAUSED: KEY_PAUSED,
        KEY_STARTED: KEY_STARTED,
        KEY_DONE: KEY_DONE,
        MAX_AGE: MAX_AGE,

        /* 身份（纯函数，方便单测） */
        identity: identity,
        isSameExam: isSameExam,
        currentIdentity: function () { return identity(currentSearch()); },

        /* 暂停 */
        isPaused: function () {
            var s = store();
            if (!s) return false;
            try { return s.getItem(KEY_PAUSED) === '1'; } catch (e) { return false; }
        },
        setPaused: function (on) {
            var s = store();
            if (!s) return;
            try { s.setItem(KEY_PAUSED, on ? '1' : '0'); } catch (e) { }
        },

        /* 已授权开始 */
        isStarted: function () {
            var s = store();
            if (!s) return false;
            var raw = '';
            try { raw = String(s.getItem(KEY_STARTED) || ''); } catch (e) { return false; }
            if (!raw) return false;
            var p = raw.split('#');
            var ts = parseInt(p[1], 10) || 0;
            if (!ts) return false;
            if (now() - ts > MAX_AGE) return false;
            return isSameExam(p[0] || '', identity(currentSearch()));
        },
        setStarted: function () {
            var s = store();
            if (!s) return;
            var id = identity(currentSearch());
            try {
                var old = String(s.getItem(KEY_STARTED) || '');
                var oldId = old.split('#')[0] || '';
                if (!isSameExam(oldId, id)) s.removeItem(KEY_DONE);   // 换了一场 ⇒ 计数归零
                s.setItem(KEY_STARTED, id + '#' + now());
            } catch (e) { }
        },

        /* 已答题数 */
        doneCount: function () {
            var s = store();
            if (!s) return 0;
            try { return parseInt(s.getItem(KEY_DONE) || '0', 10) || 0; } catch (e) { return 0; }
        },
        addDone: function (n) {
            var s = store();
            if (!s) return 0;
            var cur = 0;
            try {
                cur = parseInt(s.getItem(KEY_DONE) || '0', 10) || 0;
                cur += (n > 0 ? n : 0);
                s.setItem(KEY_DONE, String(cur));
            } catch (e) { }
            return cur;
        }
    };

    if (typeof window !== 'undefined') {
        window.unrivalExamState = api;
    } else if (typeof globalThis !== 'undefined') {
        globalThis.unrivalExamState = api;
    }
})();
//==================== v1.13.9 考试状态（纯逻辑）结束 ====================
