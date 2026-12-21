//==================== v1.14.0 答题来源策略（纯逻辑）开始 ====================
/* 【这个文件是什么】
 *   管「一题先问谁、谁连着失败了就不再问」这件事：
 *     · **顺序**：先查免费题库，还是先问 AI（用户可选）；
 *     · **熔断**：某个来源连着失败 N 次 ⇒ 本次考试（或指定时间内）不再用它。
 *
 * 【为什么单独一层】
 *   题库与 AI 是两个**来源**，它们的先后顺序、失败次数、什么时候该被跳过，
 *   属于同一件事 ⇒ 单独成层，业务层只问「下一题先问谁 / 这个来源还能用吗」。
 *
 * 【用户原话】
 *   「AI 模型，这个先后顺序有影响吗？可以设置先后顺序吗？比如说第一个先走这个，
 *     如果这个失败的话，再走下一个；如果比如说本次的时候它连着失败了两三次，
 *     连着失败三次吧，或者指定次数，那么本次这个考试或者本次这个课程就不用它了，
 *     或者半个小时、一个小时内暂时不用它。」
 *
 * 【两条边界（写死在代码里，避免误解）】
 *   ① **「题库没查到」不算失败** —— 那只是「这道题题库里没有」，
 *      不是题库坏了；只有**真的报错**（AI 请求失败 / 超时 / 返回没法解析）才计数。
 *   ② 熔断粒度 = **本次考试**（sessionStorage，按考试身份存）：
 *      换一场考试重新计数；「N 分钟内不用」用时间戳实现。
 *
 * 【分层约定】
 *   纯逻辑：吃什么（状态字典）吐什么（顺序 / 该不该跳过），
 *   不认识 DOM、不认识界面、不发请求 ⇒ 可以直接单测。
 */
(function () {
    'use strict';

    var SESSION_KEY = 'unrivalExamSources';   // 本次考试的来源状态（sessionStorage）

    function nowMs() {
        try { return (new Date()).getTime(); } catch (e) { return 0; }
    }

    /* ---------- 状态字典（纯逻辑，可单测） ---------- */
    function emptyState() { return { bank: null, ai: null }; }

    function slot(state, src) {
        if (!state) state = emptyState();
        if (!state[src]) state[src] = { n: 0, tripped: false, until: 0 };
        return state[src];
    }

    /* 这个来源现在该不该被跳过 */
    function isTripped(state, src, now) {
        var st = (state && state[src]) ? state[src] : null;
        if (!st || !st.tripped) return false;
        var until = Number(st.until || 0);
        if (until === 0) return true;              /* 0 = 本次考试内一直跳过 */
        return Number(now || nowMs()) < until;      /* 到点自动恢复 */
    }

    /* 失败一次：计数 +1；达到阈值就熔断 */
    function recordFail(state, src, failLimit, breakMins, now) {
        var st = slot(state, src);
        st.n = (Number(st.n || 0)) + 1;
        var lim = parseInt(failLimit, 10);
        if (!isNaN(lim) && lim > 0 && st.n >= lim) {
            st.tripped = true;
            var mins = parseInt(breakMins, 10);
            if (isNaN(mins) || mins <= 0) st.until = 0;              /* 本次考试内 */
            else st.until = Number(now || nowMs()) + mins * 60000;   /* N 分钟内 */
        }
        return st;
    }

    /* 成功一次：清零（不再累计） */
    function recordOk(state, src) {
        var st = slot(state, src);
        st.n = 0;
        st.tripped = false;
        st.until = 0;
        return st;
    }

    /* 顺序：'bank' ⇒ 题库优先；'ai' ⇒ AI 优先 */
    function plan(order) {
        var o = String(order === null || order === undefined ? '' : order).toLowerCase();
        if (o === 'ai') {
            return [{ src: 'ai', label: 'AI' }, { src: 'bank', label: '题库' }];
        }
        return [{ src: 'bank', label: '题库' }, { src: 'ai', label: 'AI' }];
    }

    /* ---------- 存储适配（默认：sessionStorage；测试可注入） ---------- */
    function defaultStore() {
        return {
            get: function (k) {
                try {
                    if (typeof sessionStorage === 'undefined') return null;
                    return sessionStorage.getItem(k);
                } catch (e) { return null; }
            },
            set: function (k, v) {
                try {
                    if (typeof sessionStorage === 'undefined') return;
                    sessionStorage.setItem(k, v);
                } catch (e) { }
            }
        };
    }

    function createApi(store) {
        var st = store || defaultStore();
        var cache = null;
        var scope = '';          /* 当前考试身份（换场考试 ⇒ 计数清零） */

        function load() {
            if (cache) return cache;
            cache = emptyState();
            try {
                var raw = st.get(SESSION_KEY);
                if (raw) {
                    var o = JSON.parse(String(raw));
                    if (o && typeof o === 'object') {
                        /* 换场考试 ⇒ 上一场的失败计数不带过来 */
                        if (!scope || o.ident === scope) {
                            cache = o;
                            cache.ident = o.ident || '';
                        }
                    }
                }
            } catch (e) { }
            return cache;
        }

        function save() {
            try {
                var o = cache || emptyState();
                o.ident = scope;
                st.set(SESSION_KEY, JSON.stringify(o));
            } catch (e) { }
        }

        return {
            SESSION_KEY: SESSION_KEY,
            /* 声明「现在是哪一场考试」—— 换场 ⇒ 失败计数清零 */
            scope: function (ident) {
                var id = String(ident || '');
                if (id !== scope) {
                    scope = id;
                    cache = null;
                    load();
                    save();
                }
                return scope;
            },
            /* 这一题的来源顺序 */
            plan: function (order) { return plan(order); },
            /* 这个来源现在还能不能用 */
            isTripped: function (src) { return isTripped(load(), src, nowMs()); },
            /* 失败 / 成功记账 */
            recordFail: function (src, failLimit, breakMins) {
                var s = recordFail(load(), src, failLimit, breakMins, nowMs());
                save();
                return s;
            },
            recordOk: function (src) {
                var s = recordOk(load(), src);
                save();
                return s;
            },
            /* 连续失败次数（给日志用） */
            failCount: function (src) {
                var s = load();
                return (s && s[src]) ? (Number(s[src].n || 0)) : 0;
            },
            /* 换场考试 / 重新开始 ⇒ 计数清零 */
            reset: function () {
                cache = emptyState();
                save();
            },
            /* 纯逻辑版本（给单测直接喂状态用） */
            _pure: {
                isTripped: isTripped,
                recordFail: recordFail,
                recordOk: recordOk,
                plan: plan,
                emptyState: emptyState
            }
        };
    }

    var api = createApi(null);

    if (typeof window !== 'undefined') {
        window.unrivalSources = api;
    } else if (typeof globalThis !== 'undefined') {
        globalThis.unrivalSources = api;
    }
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    }
})();
//==================== v1.14.0 答题来源策略（纯逻辑）结束 ====================
