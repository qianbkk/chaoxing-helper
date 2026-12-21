//==================== v1.15.0 AI 链（纯逻辑）开始 ====================
/* 【这个文件是什么】
 *   管「一题问到 AI 时，先问哪一家、这家不行就换下一家、哪家连着失败就不用了」。
 *   链 = 设置中心里那几套供应商**按列表顺序**排成的队列。
 *
 * 【用户原话（这一版的由来）】
 *   「我第一个 AI 失败之后，他不会用第二个 AI 直接就跳过了，
 *     我就出现情况就是有道题题库没搜到，然后第一个 AI 它额度超时，
 *     结果第二个 AI 它直接就没用就直接跳过了」
 *   「默认超时几次改下一个 AI，并且本场考试就都跳过」
 *
 * 【v1.14.0 为什么没做到】
 *   v1.14.0 的「来源顺序」只有**两个来源**：题库 与 AI。
 *   而 AI 那一个来源内部**只有一套**（aiState = 当前生效的那套供应商）⇒
 *   第一套超时 ⇒ 这一路没有第二家可试 ⇒ 整题直接没答上。
 *   ⇒ 本层把「AI」这个来源**展开成一条链**（多套供应商，按顺序试）。
 *
 * 【三条边界（写死在代码里）】
 *   ① **只有真的失败才算失败**：请求失败 / 超时 / 返回没法解析。
 *      「这家没有这道题的答案」不是失败（那是这家答得不对，不是这家坏了）。
 *   ② **熔断粒度 = 本次考试**（sessionStorage，按考试身份分桶）：
 *      换一场考试重新计数；「N 分钟内不用」用时间戳实现，到点自动恢复。
 *   ③ **链的顺序 = 设置中心里供应商列表的顺序**（可以上下移调整）。
 *      没有配置任何供应商时，退回老的三件套（unrivalAiBaseUrl/Model/Key）。
 *
 * 【分层约定】
 *   纯逻辑：吃什么（供应商列表 + 熔断状态）吐什么（这一题该问哪一家）。
 *   不认识 DOM、不认识界面、不发请求 ⇒ 可以直接单测。
 */
(function () {
    'use strict';

    var SESSION_KEY = 'unrivalAiChain';     // 熔断状态（sessionStorage，按考试分桶）
    var PROVIDERS_KEY = 'unrivalAiProviders';       // 供应商列表（JSON 数组）
    var LEGACY_BASE = 'unrivalAiBaseUrl';
    var LEGACY_MODEL = 'unrivalAiModel';
    var LEGACY_KEY = 'unrivalAiKey';
    var TIMEOUT_KEY = 'unrivalAiTimeout';   // 全局默认超时（秒）
    var DEFAULT_TIMEOUT_MS = 30000;         // 没配就用 30 秒

    function nowMs() {
        try { return (new Date()).getTime(); } catch (e) { return 0; }
    }

    /* ---------- 纯逻辑：把供应商列表规整成「链」 ---------- */
    /* 规则：
     *   · 缺 baseUrl / model / key 的**跳过**（没配全的问了也是白问）；
     *   · enabled === false 的**跳过**（用户手动关掉的）；
     *   · 超时：这一套自己配了就用它自己的，否则用全局默认（秒 → 毫秒）。
     *   顺序 = 列表顺序（用户在设置中心上下移调整的就是这个顺序）。 */
    function normalize(list, defTimeoutMs) {
        var out = [];
        var arr = (list && list.length) ? list : [];
        var base = Number(defTimeoutMs || 0) || DEFAULT_TIMEOUT_MS;
        for (var i = 0; i < arr.length; i++) {
            var p = arr[i] || {};
            var u = String(p.baseUrl || '').trim();
            var m = String(p.model || '').trim();
            var k = String(p.key || '').trim();
            if (!u || !m || !k) continue;
            if (p.enabled === false) continue;
            var t = parseInt(p.timeout, 10);
            if (isNaN(t) || t <= 0) t = base;
            out.push({
                id: String(p.id || ('p' + i)),
                name: String(p.name || ('AI ' + (i + 1))),
                baseUrl: u.replace(/\/+$/, ''),
                model: m,
                key: k,
                timeout: t
            });
        }
        return out;
    }

    /* ---------- 纯逻辑：熔断状态 ---------- */
    function emptyState() { return { p: {} }; }

    function slot(state, id) {
        if (!state) state = emptyState();
        if (!state.p) state.p = {};
        if (!state.p[id]) state.p[id] = { n: 0, tripped: false, until: 0 };
        return state.p[id];
    }

    /* 这一家现在该不该被跳过 */
    function isTripped(state, id, now) {
        var st = (state && state.p && state.p[id]) ? state.p[id] : null;
        if (!st || !st.tripped) return false;
        var until = Number(st.until || 0);
        if (until === 0) return true;              /* 0 = 本次考试内一直跳过 */
        return Number(now || nowMs()) < until;      /* 到点自动恢复 */
    }

    /* 失败一次：计数 +1；达到阈值就熔断这一家 */
    function recordFail(state, id, failLimit, breakMins, now) {
        var st = slot(state, id);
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
    function recordOk(state, id) {
        var st = slot(state, id);
        st.n = 0;
        st.tripped = false;
        st.until = 0;
        return st;
    }

    /* ---------- 存储适配 ---------- */
    function gmGet(key, def) {
        try {
            if (typeof GM_getValue === 'function') {
                var v = GM_getValue(key, def);
                if (v !== undefined && v !== null) return v;
            }
        } catch (e) { }
        return def;
    }

    function defaultSession() {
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

    function createApi(session) {
        var st = session || defaultSession();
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
                            if (!cache.p) cache.p = {};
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

        /* 读供应商列表（没有列表就用老的三件套收编成一家） */
        function rawProviders() {
            var arr = [];
            try {
                var raw = gmGet(PROVIDERS_KEY, '');
                /* 存储里可能是 JSON 字符串（ScriptCat 存字符串），
                   也可能已经是数组（有的管理器直接存对象）—— 两种都认。 */
                if (typeof raw === 'string' && raw) {
                    var o = JSON.parse(String(raw));
                    if (o && o.length) arr = o;
                } else if (raw && raw.length) {
                    arr = raw;
                }
            } catch (e) { }
            if (arr.length) return arr;
            var b = String(gmGet(LEGACY_BASE, '') || '').trim();
            var m = String(gmGet(LEGACY_MODEL, '') || '').trim();
            var k = String(gmGet(LEGACY_KEY, '') || '').trim();
            if (b || m || k) return [{ id: 'legacy', name: '默认', baseUrl: b, model: m, key: k }];
            /* 兜底：运行时**当前那套**（aiState）——
               列表与老键都没有时，至少还能用运行时手上有的那一套
               （老版本脚本、别的入口写入的状态也能认）。 */
            try {
                if (typeof aiState !== 'undefined' && aiState && aiState.baseUrl && aiState.model && aiState.key) {
                    return [{
                        id: 'runtime',
                        name: String(aiState.providerName || 'AI'),
                        baseUrl: String(aiState.baseUrl),
                        model: String(aiState.model),
                        key: String(aiState.key),
                        timeout: aiState.timeout
                    }];
                }
            } catch (e) { }
            return [];
        }

        function defaultTimeoutMs() {
            var sec = parseInt(gmGet(TIMEOUT_KEY, ''), 10);
            if (isNaN(sec) || sec <= 0) return DEFAULT_TIMEOUT_MS;
            return sec * 1000;
        }

        return {
            SESSION_KEY: SESSION_KEY,
            PROVIDERS_KEY: PROVIDERS_KEY,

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

            /* 这一题的链（顺序 = 供应商列表顺序） */
            chain: function () { return normalize(rawProviders(), defaultTimeoutMs()); },

            /* 兼容叫法：providers() === chain() */
            providers: function () { return this.chain(); },

            /* 这一家现在还能不能用 */
            isTripped: function (id) { return isTripped(load(), String(id || ''), nowMs()); },

            /* 失败 / 成功记账（只记**这一家**，不影响链上其他家） */
            recordFail: function (id, failLimit, breakMins) {
                var s = recordFail(load(), String(id || ''), failLimit, breakMins, nowMs());
                save();
                return s;
            },
            recordOk: function (id) {
                var s = recordOk(load(), String(id || ''));
                save();
                return s;
            },
            /* 连续失败次数（给日志用） */
            failCount: function (id) {
                var s = load();
                var st = (s && s.p) ? s.p[String(id || '')] : null;
                return st ? (Number(st.n || 0)) : 0;
            },
            /* 换场考试 / 重新开始 ⇒ 计数清零 */
            reset: function () {
                cache = emptyState();
                save();
            },
            /* 纯逻辑版本（给单测直接喂状态用） */
            _pure: {
                normalize: normalize,
                isTripped: isTripped,
                recordFail: recordFail,
                recordOk: recordOk,
                emptyState: emptyState,
                DEFAULT_TIMEOUT_MS: DEFAULT_TIMEOUT_MS
            }
        };
    }

    var api = createApi(null);

    if (typeof window !== 'undefined') {
        window.unrivalAiChain = api;
    } else if (typeof globalThis !== 'undefined') {
        globalThis.unrivalAiChain = api;
    }
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    }
})();
//==================== v1.15.0 AI 链（纯逻辑）结束 ====================
