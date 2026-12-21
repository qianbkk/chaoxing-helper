//==================== v1.13.4 风控挂钩开始 ====================
/* v1.13.4：把「风控与节奏」模块（guard.v1.13.4.js）接到运行时的几个点上。
 *
 * 【为什么要单独一个文件】
 *   guard.v1.13.4.js 是**纯逻辑**（算延迟、判风控、掷概率），不碰运行时；
 *   这个文件是**挂钩层**：它知道运行时怎么用 guard，但自己也不直接改页面。
 *   分成两个是为了各自能单测 —— 逻辑层可独立测，挂钩层可用假对象测。
 *
 * 【铁律：默认配置下影响必须是零】
 *   B 档（随机延迟 / 每题间隔 / 每日上限 / 故意答错 / 1:1）**默认全是关 / 0**；
 *   关着时下面每个函数要么返回原值、要么返回 0、要么原样返回入参
 *   ⇒ 产物在默认配置下与 v1.13.3 **逐字等价**（由 tests/v134-module.test.js 断言）。
 *
 * 【红线】
 *   · 不自动绕过验证码 —— 这里只**识别**风控信号，识别到就交给调用方停手；
 *   · 不用 guard.isRiskText 的宽泛判据（它含 captcha / verify 子串，可能误判），
 *     这里只用**三个明确的中文/数字信号**；
 *   · 故意答错只作用于**单选题**，且必须由调用方在日志里写明。
 */
(function () {
    'use strict';

    function G() {
        return (typeof window !== 'undefined' && window.unrivalGuard) ? window.unrivalGuard : null;
    }

    /* ---- ① 1:1：开启时把视频倍速强制为 1（不快进） ---- */
    function forceRealTime(v) {
        var g = G();
        try {
            if (g && g.realTime && g.realTime()) return '1';
        } catch (e) { }
        return v;
    }

    /* ---- ② 每题调度追加的延迟（毫秒）：随机延迟 + 每题间隔 ---- */
    function extraDelay() {
        var g = G();
        if (!g) return 0;
        var d = 0;
        try { d += g.randomDelayMs() || 0; } catch (e) { }
        try { d += g.perQDelayMs() || 0; } catch (e) { }
        d = Math.floor(d);
        return d > 0 ? d : 0;
    }

    /* ---- ③ 故意答错（只对单选题；入参 idxs 原样返回 = 不改任何行为） ----
     * idxs 是 1 起的选项序号数组（与 applyByIndex 的约定一致）。
     * opts 是该题的选项数组（长度 = 选项数）。
     */
    function maybeWrong(qu, idxs, opts) {
        var g = G();
        if (!g || !idxs || !idxs.length || !opts || opts.length < 2) return idxs;
        try {
            if (String(qu && qu['type']) !== '单选题') return idxs;
            if (!g.wrongRate || g.wrongRate() <= 0) return idxs;
            if (!g.shouldBeWrong()) return idxs;
            var right = Number(idxs[0]);
            if (!right || right < 1) return idxs;
            var cand = [];
            for (var i = 1; i <= opts.length; i++) {
                if (i !== right) cand.push(i);
            }
            if (!cand.length) return idxs;
            return [cand[Math.floor(Math.random() * cand.length)]];
        } catch (e) {
            return idxs;
        }
    }

    /* ---- ④ 风控识别：只认三个明确信号（不用 guard.isRiskText 的宽泛判据） ---- */
    function isRisk(text) {
        if (!text) return false;
        var t = String(text);
        return t.indexOf('验证码') >= 0 || t.indexOf('操作异常') >= 0 || t.indexOf('9010') >= 0;
    }

    /* ---- ⑤ 每日时长上限是否已用尽 ---- */
    function dailyHit() {
        var g = G();
        if (!g) return false;
        try { return !!g.dailyExceeded(); } catch (e) { return false; }
    }

    if (typeof window !== 'undefined') {
        window.unrivalGuardHooks = {
            forceRealTime: forceRealTime,
            extraDelay: extraDelay,
            maybeWrong: maybeWrong,
            isRisk: isRisk,
            dailyHit: dailyHit
        };
    }
})();
//==================== v1.13.4 风控挂钩结束 ====================
