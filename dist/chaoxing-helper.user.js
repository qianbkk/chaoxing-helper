// ==UserScript==
// @name          超星学习通小助手（AI 版）
// @namespace    https://github.com/qianbkk/chaoxing-helper
// @version      1.15.0-AI
// @description  超星学习通小助手（AI 版）：自动刷视频/文档，自动做章节测验与作业。章节测验先用免费题库作答（多源并发 + 打分匹配），查不到再自动降级到 AI（任何 OpenAI 兼容接口）；超星加密字体自动解密，题干与选项都能正常识别。完全免费开源：无广告、无挖矿、不上传任何数据，API Key 只存在你自己的浏览器里。全部设置在本页浮层，改完即生效。
// @name:en      Chaoxing Learning Assistant (AI Edition)
// @description:en  Auto-play videos/documents and auto-answer chapter quizzes and assignments on Chaoxing. Quizzes are answered by free question banks first (multi-source with similarity scoring) and fall back to AI (any OpenAI-compatible endpoint); Chaoxing encrypted fonts are decoded automatically. Free and open source: no ads, no mining, nothing is uploaded, and your API key never leaves your browser. Every setting lives in an in-page panel and applies instantly.
// @author       qianbkk
// @run-at       document-end
// @storageName  unrivalxxt
// @match        *://*.chaoxing.com/*
// @match        *://*.edu.cn/*
// @match        *://*.nbdlib.cn/*
// @match        *://*.hnsyu.net/*
// @match        *://*.ac.cn/*
// @icon         https://cdn.jsdelivr.net/gh/qianbkk/chaoxing-helper@main/src/assets/icon.png
// @updateURL    https://cdn.jsdelivr.net/gh/qianbkk/chaoxing-helper@latest/dist/chaoxing-helper.user.js
// @downloadURL  https://cdn.jsdelivr.net/gh/qianbkk/chaoxing-helper@latest/dist/chaoxing-helper.user.js
// @grant        unsafeWindow
// @grant        GM_xmlhttpRequest
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_addValueChangeListener
// @grant        GM_info
// @grant        GM_openInTab
// @connect      mooc1-1.chaoxing.com
// @connect      mooc1.chaoxing.com
// @connect      mooc1-2.chaoxing.com
// @connect      passport2-api.chaoxing.com

// @connect      cx.icodef.com
// @connect      q.icodef.com
// @connect      easylearn.baidu.com
// @connect      *
// @license      GPL-3.0-or-later
// @homepageURL  https://github.com/qianbkk/chaoxing-helper
// @supportURL  https://github.com/qianbkk/chaoxing-helper/issues
// @original-script https://scriptcat.org/script-show-page/878/
// @original-author unrival
// @original-license GPL-3.0-or-later
//如果脚本提示添加安全网址，请将脚本提示内容填写到下方区域，一行一个，如果不会，请加群询问



//安全网址请填写在上方空白区域
// ==/UserScript==
(() => {
//==================== v1.13.4 防检测与稳健性（纯逻辑）开始 ====================
/* v1.13.4：「防检测与稳健性」的**纯逻辑部分**。
 *
 * 【这个文件是什么】
 *   规格见 docs/防检测与稳健性设计.md。它把那套能力拆成两档：
 *     · A 档 = 稳健性常备项（默认开，不给用户开关）：统一风控识别（A1）、
 *       统一指数退避（A2）等；
 *     · B 档 = 拟人化与限速开关（放在设置页，**默认全关**）：随机延迟、每题间隔、
 *       每日时长上限、故意答错率、1:1 时长模拟。
 *   本文件只负责「**算什么、读什么、返回什么**」，
 *   具体「什么时候停、怎么提示、要不要重试」由调用方（进度上报 / 题库 / AI 三处）
 *   自己决定 —— 所以这里没有定时器、没有 DOM、没有网络请求，好单测。
 *
 * 【红线：不做验证码识别与绕过】
 *   isRiskText() 只回答「这个响应是不是风控/异常」，**只认明确信号，不猜**。
 *   识别出来之后的处置（停手、提示人工）是调用方的事，本文件里
 *   **没有**任何「自动填验证码」「自动重试到成功」的逻辑 ——
 *   人机验证是平台明确的人工环节，绕过它不在本项目立场内。
 *
 * 【为什么 B 档默认全关】
 *   默认全关时，本模块对运行时行为的影响必须是**零**：
 *   随机延迟区间 [0,0]、每题间隔 0、每日上限 0（不限）、故意答错率 0、
 *   1:1 模拟关 —— 调用方拿到的全是「不等待 / 不限制 / 不改答案」，
 *   行为与 v1.13.3 逐字等价（这是设计文档里的验收硬指标）。
 *
 * 【环境约定】
 *   · 只用浏览器原生 API；不 import、不 require、不依赖仓库里任何其它模块；
 *   · GM_getValue / GM_setValue 在用户脚本环境里是全局的；
 *     但本文件也可能在普通网页环境（没有 GM）被加载 ⇒ 全部包 try/catch，
 *     并用内存对象兜底，**GM 不存在时不能崩**。
 *   · 文件里**不能出现反引号**（会破坏产物里的模板串，补丁脚本会硬性检查）。
 */
(function () {
    'use strict';

    var VERSION = '1.13.4';

    /* ================= 存储层：GM 优先，没有 GM 就用内存兜底 ================= */

    /* 内存兜底：普通网页环境（无 GM）下也能跑，行为退化成「本次会话内有效」 */
    var memStore = {};

    function hasOwn(obj, key) {
        return Object.prototype.hasOwnProperty.call(obj, key);
    }

    /* 读一个 GM 键；取不到 / 非法一律交给调用方回落默认值 */
    function gmGet(key, def) {
        try {
            if (typeof GM_getValue === 'function') {
                var v = GM_getValue(key, undefined);
                if (v !== undefined && v !== null) return v;
                return def;
            }
        } catch (e) { }
        return hasOwn(memStore, key) ? memStore[key] : def;
    }

    /* 写一个 GM 键；没有 GM 时只写内存，不抛异常（GM 不存在不崩） */
    function gmSet(key, val) {
        memStore[key] = val;
        try {
            if (typeof GM_setValue === 'function') GM_setValue(key, val);
        } catch (e) { }
    }

    /* ================= 小工具：取值 / 钳制 / 日期 ================= */

    /* 宽松转数字：支持数字与数字字符串；空串、NaN、Infinity 一律回落默认值 */
    function toNum(v, def) {
        if (typeof v === 'number') return isFinite(v) ? v : def;
        if (typeof v === 'string') {
            var s = v.trim();
            if (s === '') return def;
            var n = Number(s);
            return isFinite(n) ? n : def;
        }
        return def;
    }

    function clampNum(v, min, max) {
        if (v < min) return min;
        if (v > max) return max;
        return v;
    }

    /* 本地日期 YYYY-MM-DD（本地时区：跨天以用户所在时区为准，不做 UTC 换算） */
    function todayKey() {
        var d = new Date();
        var y = d.getFullYear();
        var m = ('0' + (d.getMonth() + 1)).slice(-2);
        var dd = ('0' + d.getDate()).slice(-2);
        return y + '-' + m + '-' + dd;
    }

    /* ================= A1 统一的风控识别 ================= */

    /* 只认明确信号，不猜：
     *   · 「验证码」「操作异常」「9010」是超星接口的风控返回；
     *   · 「captcha」「verify」是英文站/接口的风控返回。
     * 命中与否只做判断，**处置交给调用方**（停手 + 提示人工），本模块不绕过。 */
    var RISK_PATTERNS = ['验证码', '操作异常', '9010', 'captcha', 'verify'];

    function isRiskText(text) {
        if (text === null || text === undefined) return false;
        var s = String(text);
        if (s === '') return false;
        var low = s.toLowerCase();
        for (var i = 0; i < RISK_PATTERNS.length; i++) {
            if (low.indexOf(RISK_PATTERNS[i]) >= 0) return true;
        }
        return false;
    }

    /* HTTP 状态分类：
     *   429 → 'rate'（被限速，退避重试）
     *   401/403 → 'auth'（登录态/权限问题，退避没用，交给调用方处理）
     *   >=500 → 'server'（平台侧故障，退避重试）
     *   其余（含无法判断）→ ''（正常或未知，按正常处理） */
    function classifyStatus(status) {
        var code = toNum(status, NaN);
        if (!isFinite(code)) return '';
        if (code === 429) return 'rate';
        if (code === 401 || code === 403) return 'auth';
        if (code >= 500) return 'server';
        return '';
    }

    /* ================= A2 统一退避 ================= */

    /* 最多重试 5 次；退避封顶 16 秒 */
    var MAX_ATTEMPTS = 5;
    var MAX_BACKOFF_MS = 16000;
    var BASE_BACKOFF_MS = 1000;

    /* attempt 从 1 开始：1→1000, 2→2000, 3→4000, 4→8000, 5→16000, >5→16000（毫秒）
     * 超过 5 次还返回 16 秒，是为了让调用方「按自己的重试上限」停下来，
     * 而不是让本模块替它决定停不停 —— 停止条件属于调用方的策略。 */
    function backoffDelay(attempt) {
        var n = Math.floor(toNum(attempt, 1));
        if (!isFinite(n) || n < 1) n = 1;
        if (n > MAX_ATTEMPTS) return MAX_BACKOFF_MS;
        return BASE_BACKOFF_MS * Math.pow(2, n - 1);
    }

    /* ================= B 档设置项 ================= */

    /* GM 键名（与 docs/防检测与稳健性设计.md §3 的 schema 表一致，
     * 一个字都不能改：改了用户在设置页看到的值就存不下来了） */
    var SETTINGS = {
        randomDelay: 'unrivalGuardRandomDelay',
        perQDelay: 'unrivalGuardPerQDelay',
        dailyLimit: 'unrivalGuardDailyLimit',
        wrongRate: 'unrivalGuardWrongRate',
        realTime: 'unrivalGuardRealTime'
    };

    /* 默认值：**全部关 / 全部 0**。
     * 默认全关 ⇒ 随机延迟 [0,0]、每题间隔 0、每日上限不限、故意答错率 0、
     * 1:1 模拟关 ⇒ 对运行时行为影响为零。 */
    var DEFAULT_SETTINGS = {
        randomDelay: 'off',
        perQDelay: 0,
        dailyLimit: 0,
        wrongRate: 0,
        realTime: false
    };

    /* 随机延迟档位 → 毫秒区间 */
    var DELAY_LEVELS = {
        off: [0, 0],
        low: [1000, 3000],
        mid: [3000, 8000],
        high: [8000, 20000]
    };

    /* 数值项的取值边界（非法值一律钳到边界内） */
    var PER_Q_LIMIT = [0, 120];      /* 秒 */
    var DAILY_LIMIT = [0, 1440];     /* 分钟 */
    var WRONG_RATE_LIMIT = [0, 30];  /* 百分比 */

    /* 读全部 B 档设置；GM 键不存在或非法 ⇒ 用默认值 */
    function getSettings() {
        /* 档位只认 off/low/mid/high 四个合法值，非法值当 off */
        var lvl = String(gmGet(SETTINGS.randomDelay, DEFAULT_SETTINGS.randomDelay));
        lvl = lvl.toLowerCase();
        if (!hasOwn(DELAY_LEVELS, lvl)) lvl = DEFAULT_SETTINGS.randomDelay;

        var perQ = clampNum(toNum(gmGet(SETTINGS.perQDelay, DEFAULT_SETTINGS.perQDelay), DEFAULT_SETTINGS.perQDelay),
            PER_Q_LIMIT[0], PER_Q_LIMIT[1]);
        var daily = clampNum(toNum(gmGet(SETTINGS.dailyLimit, DEFAULT_SETTINGS.dailyLimit), DEFAULT_SETTINGS.dailyLimit),
            DAILY_LIMIT[0], DAILY_LIMIT[1]);
        var wrong = clampNum(toNum(gmGet(SETTINGS.wrongRate, DEFAULT_SETTINGS.wrongRate), DEFAULT_SETTINGS.wrongRate),
            WRONG_RATE_LIMIT[0], WRONG_RATE_LIMIT[1]);

        /* 开关存的是 '0' / '1' 字符串 */
        var rt = gmGet(SETTINGS.realTime, '0');
        var realTime = (rt === true) || (String(rt) === '1');

        return {
            randomDelay: lvl,
            perQDelay: perQ,
            dailyLimit: daily,
            wrongRate: wrong,
            realTime: realTime
        };
    }

    /* ================= B1 随机延迟 ================= */

    /* 档位 → [min,max] 毫秒；非法档位当 off */
    function randomDelayRange(level) {
        var lvl = String(level === null || level === undefined ? '' : level).toLowerCase();
        if (!hasOwn(DELAY_LEVELS, lvl)) lvl = 'off';
        var r = DELAY_LEVELS[lvl];
        return [r[0], r[1]];
    }

    /* 在当前档位的区间内随机取一个整数毫秒；off ⇒ 恒为 0（不等待） */
    function randomDelayMs() {
        var r = randomDelayRange(getSettings().randomDelay);
        var min = r[0], max = r[1];
        if (max <= min) return min;
        return min + Math.floor(Math.random() * (max - min + 1));
    }

    /* ================= B2 每题间隔 ================= */

    /* 每题间隔（毫秒）；0 ⇒ 0（不等待） */
    function perQDelayMs() {
        return getSettings().perQDelay * 1000;
    }

    /* ================= B3 每日时长上限 ================= */

    /* 每日时长上限（毫秒）；0 ⇒ 0（不限） */
    function dailyLimitMs() {
        return getSettings().dailyLimit * 60000;
    }

    /* 当天已用时长的存储键：存「日期|毫秒数」，跨天自动清零 */
    var DAILY_USED_KEY = 'unrivalGuardDailyUsed';

    /* 当天已用时长（毫秒）：读 GM 键，日期不是今天 ⇒ 视为 0（跨天自动清零） */
    function dailyUsedMs() {
        var raw = gmGet(DAILY_USED_KEY, '');
        if (raw === null || raw === undefined) return 0;
        var s = String(raw);
        var p = s.indexOf('|');
        if (p < 0) return 0;
        var date = s.slice(0, p);
        var ms = toNum(s.slice(p + 1), 0);
        if (date !== todayKey()) return 0;
        if (ms < 0) return 0;
        return ms;
    }

    /* 剩余可用时长（毫秒）；不限时返回 0；已超限时也返回 0（不再给负数） */
    function dailyRemainingMs() {
        var limit = dailyLimitMs();
        if (limit <= 0) return 0;
        var left = limit - dailyUsedMs();
        return left > 0 ? left : 0;
    }

    /* 是否已到/超过每日上限 ⇒ true（调用方据此暂停任务）。
     * 用 >= 而不是 >：到达上限就该停，不该多跑一分钟。 */
    function dailyExceeded() {
        var limit = dailyLimitMs();
        if (limit <= 0) return false;
        return dailyUsedMs() >= limit;
    }

    /* 累加当天已用时长（毫秒）；跨天时从 0 起算 */
    function addDailyUsed(ms) {
        var add = toNum(ms, 0);
        if (add < 0) add = 0;
        var cur = dailyUsedMs();
        gmSet(DAILY_USED_KEY, todayKey() + '|' + (cur + add));
        return cur + add;
    }

    /* ================= B4 故意答错率 ================= */

    /* 故意答错率：0~30（百分比）→ 0~0.3 的概率 */
    function wrongRate() {
        return getSettings().wrongRate / 100;
    }

    /* 按概率决定这一题是否故意答错；概率为 0 ⇒ 恒 false（默认关） */
    function shouldBeWrong() {
        var r = wrongRate();
        if (r <= 0) return false;
        if (r >= 1) return true;
        return Math.random() < r;
    }

    /* ================= B5 1:1 时长模拟 ================= */

    /* 1:1 时长模拟开关；默认关 */
    function realTime() {
        return getSettings().realTime === true;
    }

    /* ================= 对外接口 ================= */

    var api = {
        VERSION: VERSION,

        /* A1 风控识别 */
        isRiskText: isRiskText,
        classifyStatus: classifyStatus,

        /* A2 统一退避 */
        MAX_ATTEMPTS: MAX_ATTEMPTS,
        backoffDelay: backoffDelay,

        /* B 档设置读取（默认全关 / 全 0） */
        SETTINGS: SETTINGS,
        getSettings: getSettings,

        /* B1 随机延迟 */
        randomDelayRange: randomDelayRange,
        randomDelayMs: randomDelayMs,

        /* B2 每题间隔 */
        perQDelayMs: perQDelayMs,

        /* B3 每日时长上限 */
        dailyLimitMs: dailyLimitMs,
        dailyUsedMs: dailyUsedMs,
        dailyRemainingMs: dailyRemainingMs,
        dailyExceeded: dailyExceeded,
        addDailyUsed: addDailyUsed,

        /* B4 故意答错率 */
        wrongRate: wrongRate,
        shouldBeWrong: shouldBeWrong,

        /* B5 1:1 时长模拟 */
        realTime: realTime
    };

    if (typeof window !== 'undefined') {
        window.unrivalGuard = api;
    } else if (typeof globalThis !== 'undefined') {
        globalThis.unrivalGuard = api;
    }
})();
//==================== v1.13.4 防检测与稳健性（纯逻辑）结束 ====================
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

//==================== v1.11.3 多源免费题库开始 ====================
    // 【这一版为什么做】
    //   v1.11.2 之前，题库只有一条路：POST https://cx.icodef.com/wyn-nb?v=4。
    //   2026-11-25 把这条链路逐条量了一遍，量出五个硬伤：
    //
    //   ① **限流被当成失败**。icodef 是「1 并发」限制（实测：间隔 1.0 秒连发，
    //      第二次就返回 code:-2「触发流控限制」；间隔 1.5 秒以上稳定）。
    //      而老代码把 code:-2（流控）**和** code:-1（题库没收录）都算进
    //      「题库查题失败」→ 连续 3 次就熔断 10 分钟。
    //      结果：题库里没有这道题（很正常）也算失败，3 道没收录的题
    //      就能把题库整个关掉 10 分钟，后面全靠 AI 或随机兜底。
    //   ② **答不全**。icodef 返回的常常是**整句**（如「我国的根本政治制度是
    //      人民代表大会制度。」），老代码按「首个包含匹配」选；单选题一旦句子里
    //      出现多个选项文字就会勾错，多选还把 `#` 分隔的**多条答案陈述**
    //      当成「全部正确选项」一起勾上。
    //   ③ **判断题同义没覆盖**。返回「正确/错/√/×/对/否」，而选项写「错误」时
    //      就失配，掉进随机兜底。
    //   ④ **只有一个源**。源挂了、限流了、没收录，就只能等 AI；没有 AI 时
    //      整条链路基本废掉。
    //   ⑤ **查过的题还反复查**。同一个知识点在多章、多套卷子里重复出现，
    //      每一次都重新走一遍网络，还把限流额度一次次耗掉。
    //
    // 【这一版怎么做】
    //   · **三个免费源一起查**，主源并行、备用源兜底：
    //       - icodef（cx.icodef.com）—— 主源，实测**匿名可用，不需要 token**；
    //       - 百度不挂科（easylearn.baidu.com）—— **零密钥**，覆盖全学科；
    //       - icodef（q.icodef.com）—— 同一服务的另一个 host，
    //         **只在主源全败后才试**（实测它与主源共享 IP 每日限额，
    //         并行去查会白白吃掉主源的额度，所以降级成备用）。
    //   · **答案 → 选项改成打分制**：不再「首个包含就算命中」，而是给每个选项
    //     打分（完全相等 1.0 / 包含按长度占比 / 相似度按字符重合），
    //     低于阈值不算命中；单选题只取最高分那一个（修掉「勾多个」）；
    //   · **判断题走同义表**（正确/对/√/是/true ↔ 错误/错/×/否/false）；
    //   · **失败分类**：未收录(-1) 不算失败、流控(-2) 退避重试而不是熔断、
    //     只有网络错误/超时才计入熔断；
    //   · **每源限流节流**（默认 2 秒，实测 1.5 秒以上才稳）与**命中缓存**
    //     （同题不重复问，跨章节/重做都复用，GM 存储 400 条）。
    //
    // 【边界】
    //   · 这三个源都是**第三方搜题服务**，不是超星官方题库，也不提供任何
    //     「完成上报」—— 本模块只负责把答案**找回来**，对不上的题照样交给
    //     AI 或随机兜底。
    //   · 题库 Token 现在是**选填**：实测不带 token 也能查到（token 只影响
    //     并发额度），面板里也照旧可以填。
    //   · 只读查询：不写超星任何数据，不替用户提交。
    var ctBank = {
        VERSION: 'v1.11.3',
        //===== 三个免费源（都不需要付费凭证）=====
        //primary=true 的并行查；primary=false 的只在主源全败后兜底
        SOURCES: [
            { id: 'icodef-cx', name: 'icodef', kind: 'icodef', url: 'https://cx.icodef.com/wyn-nb?v=4', primary: true },
            { id: 'baidu', name: '百度不挂科', kind: 'baidu', url: 'https://easylearn.baidu.com/edu-web-go/bgk/searchlist', primary: true },
            { id: 'icodef-q', name: 'icodef备用', kind: 'icodef', url: 'https://q.icodef.com/wyn-nb?v=4', primary: false }
        ],
        //===== 节流与超时 =====
        MIN_INTERVAL: 2000,      // 单源最小请求间隔（毫秒）—— 实测 <1.5s 会撞 1 并发限制
        TIMEOUT: 8000,           // 单次请求超时（毫秒）
        THROTTLE_RETRY: 2,       // 流控后的重试次数
        BACKOFF: [2500, 6000],   // 流控重试的退避间隔（毫秒）
        //===== 熔断（只有网络错误/超时才触发，未收录不触发）=====
        BRK_LIMIT: 3,            // 连续真失败次数
        BRK_COOLDOWN: 600000,    // 熔断时长（毫秒）
        //===== 匹配阈值 =====
        MATCH_MIN: 0.62,         // 选项匹配置信度下限，低于它算「没匹配上」
        STEM_MIN: 0.70,          // 题干相似度初筛下限（百度源噪声大，靠这个先挡一轮）
        //===== 缓存 =====
        CACHE_KEY: 'unrivalCtCache',
        CACHE_MAX: 400,
        FAIL_KEY: 'unrivalCtBankFail',
        OFF_KEY: 'unrivalCtBankOffUntil',
        _cache: null,
        _lastAt: {},             // 每源上次请求时间
        _failStreak: 0,          // 连续网络失败次数
        _offUntil: 0,            // 熔断截止时间
        lastSource: '',          // 最近一次命中的源名（日志用）
        //===== 统计（调试状态用）=====
        stats: { hit: 0, miss: 0, throttle: 0, error: 0, cacheHit: 0, off: 0 },
        //==================== 初始化（熔断状态持久化）====================
        init: function () {
            try {
                this._failStreak = parseInt(GM_getValue(this.FAIL_KEY, '0'), 10) || 0;
                this._offUntil = parseInt(GM_getValue(this.OFF_KEY, '0'), 10) || 0;
            } catch (e) { }
            return this;
        },
        //==================== 文本工具（纯函数，可单测）====================
        //全角转半角
        toHalf: function (s) {
            return String(s == null ? '' : s).replace(/[\uFF01-\uFF5E]/g, function (ch) {
                return String.fromCharCode(ch.charCodeAt(0) - 0xFEE0);
            }).replace(/\u3000/g, ' ');
        },
        //归一化：去空白、去题型前缀、去序号前缀、去标点、小写
        norm: function (s) {
            if (s == null) return '';
            var t = this.toHalf(s);
            t = String(t).replace(/\s+/g, '');
            t = t.replace(/^【[^】]*】/, '');            // 【单选题】
            t = t.replace(/^[A-Ha-h][.、．)）:：]\s*/, '');  // A. / B、 / C)
            t = t.replace(/^[（(]\s*[A-Ha-h]\s*[)）]\s*/, ''); // (A)
            t = t.replace(/^[0-9]{1,2}[.、．)）]\s*/, '');      // 1. / 2、
            t = t.replace(/[“”‘’"'「」『』《》〈〉【】（）()\[\]{}，。！？；：、,.!?;:\-—_·…]/g, '');
            return t.toLowerCase();
        },
        //相似度 0~1：包含关系给高分，否则用二元组 Dice 与长度比
        sim: function (a, b) {
            var x = this.norm(a), y = this.norm(b);
            if (!x || !y) return 0;
            if (x === y) return 1;
            if (x.indexOf(y) >= 0 || y.indexOf(x) >= 0) {
                return 0.90 + 0.10 * (Math.min(x.length, y.length) / Math.max(x.length, y.length));
            }
            //二元组 Dice：common = 两个串都出现过的相邻字符对数量（按出现次数配对）
            var cnt = {}, i, g, inter = 0;
            for (i = 0; i < x.length - 1; i++) { g = x.substr(i, 2); cnt[g] = (cnt[g] || 0) + 1; }
            for (i = 0; i < y.length - 1; i++) {
                g = y.substr(i, 2);
                if (cnt[g] > 0) { inter++; cnt[g]--; }
            }
            var total = Math.max(1, (x.length - 1) + (y.length - 1));
            var dice = (2 * inter) / total;
            var lenRatio = Math.min(x.length, y.length) / Math.max(x.length, y.length);
            return Math.max(dice * 0.9, dice * lenRatio);
        },
        //极性词：true / false / null（「正确」与「错误」不能互相命中）
        polarity: function (t) {
            if (/^(不正确|不对|不是|错误|错|否|×|x|false|no|f|n)$/.test(t)) return 'false';
            if (/^(正确|对|是|√|true|yes|t|y)$/.test(t)) return 'true';
            return null;
        },
        //否定词前缀：{neg:是否带否定, core:去掉否定词后的核心文字}
        negCore: function (t) {
            var m = /^(不|非|无|没|未)/.exec(t);
            if (!m) return { neg: false, core: t };
            return { neg: true, core: t.slice(m[0].length) };
        },
        //选项文本 vs 答案文本的置信度（0~1）
        scoreOption: function (optText, ansText) {
            var o = this.norm(optText), a = this.norm(ansText);
            if (!o || !a) return 0;
            if (o === a) return 1;
            //极性冲突：一个说「对」一个说「错」 → 一律不算命中
            var pA = this.polarity(a), pO = this.polarity(o);
            if (pA && pO && pA !== pO) return 0;
            //否定词防护：核心文字相同、一个带否定一个不带 → 不算命中
            var nA = this.negCore(a), nO = this.negCore(o);
            if (nA.neg !== nO.neg && nA.core && nO.core &&
                (nA.core === nO.core || nA.core.indexOf(nO.core) >= 0 || nO.core.indexOf(nA.core) >= 0)) return 0;
            if (a.indexOf(o) >= 0) {
                //答案句里包含选项文字：选项越长占比越高越可信
                return 0.70 + 0.25 * (o.length / a.length);
            }
            if (o.indexOf(a) >= 0) {
                //选项比答案长（如答案"1921"、选项"1921年"）
                return 0.62 + 0.20 * (a.length / o.length);
            }
            return this.sim(o, a) * 0.80;
        },
        //判断题：答案文本 → 'true' / 'false' / null
        judgeVal: function (ansText) {
            var t = this.norm(ansText);
            if (!t) return null;
            //完整同义词（先判「错」再判「对」，避免「不正确」被当成「正确」）
            if (/^(错误|错|否|不正确|不对|不是|×|x|false|no|f|n)$/.test(t)) return 'false';
            if (/^(正确|对|是|√|true|yes|t|y)$/.test(t)) return 'true';
            //含关键词（"说法正确" / "说法错误"）
            if (/不正确|不对|不是|错误|错|×/.test(t)) return 'false';
            if (/正确|说法对/.test(t)) return 'true';
            return null;
        },
        //把题库返回的多段答案拆开（# 是「多条答案陈述」，不是「全部正确选项」）
        splitAnswers: function (data) {
            var parts = String(data == null ? '' : data).split('#');
            var out = [];
            for (var i = 0; i < parts.length; i++) {
                var p = String(parts[i] || '').trim();
                if (p) out.push(p);
            }
            return out;
        },
        //==================== 答案 → 选项（打分制，纯函数，可单测）====================
        //返回 {idxs:[下标], score:最高分, how:'text'|'judge'}
        matchText: function (ansText, options, typeName) {
            var res = { idxs: [], score: 0, how: '' };
            if (!ansText || !options || !options.length) return res;
            //判断题：先走同义表
            if (typeName === '判断题') {
                var jv = this.judgeVal(ansText);
                if (jv) {
                    var hitJ = -1;
                    for (var i = 0; i < options.length; i++) {
                        var o = options[i] || {};
                        var ot = this.norm(o.text || '');
                        var val = this.norm(o.val || '');      // val-param：true/false
                        if (val && val === jv) { hitJ = i; break; }
                        if (jv === 'true' && /^(正确|对|是|√|true|yes|t|y)$/.test(ot)) { hitJ = i; break; }
                        if (jv === 'false' && /^(错误|错|否|×|false|no|f|n)$/.test(ot)) { hitJ = i; break; }
                    }
                    if (hitJ >= 0) { res.idxs = [hitJ]; res.score = 1; res.how = 'judge'; return res; }
                    //没有同义选项就退回文本匹配
                }
            }
            return this._matchByText(ansText, options, typeName);
        },
        //按文本打分匹配（多段答案分别映射；单选只取最高分那一个）
        _matchByText: function (ansText, options, typeName) {
            var res = { idxs: [], score: 0, how: 'text' };
            var parts = this.splitAnswers(ansText);
            if (!parts.length) parts = [String(ansText)];
            var isMulti = (typeName === '多选题');
            var picked = [], bestScore = 0, bestIdx = -1;
            for (var p = 0; p < parts.length; p++) {
                var part = String(parts[p]).trim();
                if (!part) continue;
                //整段只有字母（题库只给了选项字母）时走字母兜底
                if (/^[A-Ha-h]$/.test(part) || (isMulti && /^[A-Ha-h\s,、.．;；]+$/.test(part))) {
                    var letters = part.replace(/[^A-Ha-h]/g, '').toUpperCase();
                    for (var q = 0; q < letters.length; q++) {
                        var li = -1;
                        for (var k = 0; k < options.length; k++) {
                            if (String((options[k] || {}).letter || '').toUpperCase() === letters.charAt(q)) { li = k; break; }
                        }
                        if (li >= 0) {
                            picked.push(li);
                            if (0.60 > bestScore) { bestScore = 0.60; bestIdx = li; }
                        }
                    }
                    continue;
                }
                //逐选项打分
                var scored = [];
                for (var i = 0; i < options.length; i++) {
                    var sc = this.scoreOption((options[i] || {}).text || '', part);
                    if (sc >= this.MATCH_MIN) scored.push({ i: i, s: sc });
                }
                if (!scored.length) continue;
                scored.sort(function (a, b) { return b.s - a.s; });
                if (isMulti) {
                    //多选：一段答案里可能同时提到多个正确选项，全部收下
                    for (var m = 0; m < scored.length; m++) {
                        picked.push(scored[m].i);
                        if (scored[m].s > bestScore) { bestScore = scored[m].s; bestIdx = scored[m].i; }
                    }
                } else {
                    //单选/判断：只取最高分那一个（修掉「一句话勾多个」）
                    picked.push(scored[0].i);
                    if (scored[0].s > bestScore) { bestScore = scored[0].s; bestIdx = scored[0].i; }
                }
            }
            if (!picked.length) return res;
            var uniq = [];
            for (var u = 0; u < picked.length; u++) if (uniq.indexOf(picked[u]) < 0) uniq.push(picked[u]);
            res.score = bestScore;
            res.how = 'text';
            //单选/判断题永远只出一个选项（最高分那个）
            res.idxs = isMulti ? uniq : (bestIdx >= 0 ? [bestIdx] : [uniq[0]]);
            return res;
        },
        //==================== 缓存 =====
        cacheLoad: function () {
            if (this._cache) return this._cache;
            this._cache = {};
            try {
                var raw = GM_getValue(this.CACHE_KEY, '');
                if (raw) {
                    var o = JSON.parse(raw);
                    if (o && typeof o === 'object') this._cache = o;
                }
            } catch (e) { this._cache = {}; }
            return this._cache;
        },
        cacheKey: function (question, typeName) {
            return (typeName || '') + '|' + this.norm(question);
        },
        cacheGet: function (question, typeName) {
            var c = this.cacheLoad();
            var hit = c[this.cacheKey(question, typeName)];
            if (hit && hit.data) { this.stats.cacheHit++; return hit; }
            return null;
        },
        cacheSet: function (question, typeName, data, src) {
            try {
                var c = this.cacheLoad();
                c[this.cacheKey(question, typeName)] = { data: String(data), src: String(src || ''), t: Date.now() };
                var keys = Object.keys(c);
                if (keys.length > this.CACHE_MAX) {
                    //按时间丢掉最旧的
                    keys.sort(function (a, b) { return (c[a].t || 0) - (c[b].t || 0); });
                    for (var i = 0; i < keys.length - this.CACHE_MAX; i++) { delete c[keys[i]]; }
                }
                GM_setValue(this.CACHE_KEY, JSON.stringify(c));
            } catch (e) { }
        },
        cacheClear: function () {
            try { GM_setValue(this.CACHE_KEY, ''); } catch (e) { }
            this._cache = {};
        },
        //==================== 熔断（只有网络错误/超时才触发）====================
        off: function () {
            return Date.now() < this._offUntil;
        },
        _noteError: function () {
            this._failStreak++;
            try { GM_setValue(this.FAIL_KEY, String(this._failStreak)); } catch (e) { }
            if (this._failStreak >= this.BRK_LIMIT) {
                this._offUntil = Date.now() + this.BRK_COOLDOWN;
                try { GM_setValue(this.OFF_KEY, String(this._offUntil)); } catch (e) { }
                this._failStreak = 0;
                this.stats.off++;
            }
        },
        _noteOk: function () {
            if (this._failStreak) {
                this._failStreak = 0;
                try { GM_setValue(this.FAIL_KEY, '0'); } catch (e) { }
            }
        },
        //==================== 请求（多源）====================
        //cb({ok:true, data:答案文本, src:源名} | {ok:false, reason:'miss'|'throttle'|'error'|'timeout'|'off'})
        ask: function (question, typeName, cb, opt) {
            var self = this;
            opt = opt || {};
            if (this.off()) {
                this.stats.miss++;
                cb({ ok: false, reason: 'off' });
                return;
            }
            var cached = this.cacheGet(question, typeName);
            if (cached) {
                this.lastSource = cached.src || '缓存';
                cb({ ok: true, data: cached.data, src: this.lastSource, cached: true });
                return;
            }
            var done = false;
            var finish = function (r) {
                if (done) return;
                done = true;
                if (r && r.ok) {
                    self.stats.hit++;
                    self.lastSource = r.src || '';
                    self._noteOk();
                    self.cacheSet(question, typeName, r.data, r.src);
                } else {
                    self.stats.miss++;
                    //熔断按「题」计：一道题整体失败才算一次失败
                    if (r && r.reason === 'error') self._noteError();
                }
                cb(r);
            };
            var primary = [], backup = [];
            for (var i = 0; i < this.SOURCES.length; i++) {
                (this.SOURCES[i].primary ? primary : backup).push(this.SOURCES[i]);
            }
            this._askSources(primary, question, typeName, opt, function (r) {
                if (r && r.ok) { finish(r); return; }
                if (!backup.length) { finish(r); return; }
                //主源全败 → 才去试备用源（实测备用源与主源共享额度，不能并行查）
                self._askSources(backup, question, typeName, opt, function (r2) {
                    if (r2 && r2.ok) { finish(r2); return; }
                    var err = (r && (r.reason === 'error' || r.reason === 'timeout')) ||
                        (r2 && (r2.reason === 'error' || r2.reason === 'timeout'));
                    finish({ ok: false, reason: err ? 'error' : 'miss' });
                });
            });
        },
        //一组源并行查：谁先命中用谁；全败时按「有没有真错误」给结论
        _askSources: function (list, question, typeName, opt, cb) {
            var self = this;
            if (!list || !list.length) { cb({ ok: false, reason: 'miss' }); return; }
            var pending = list.length, finished = false, hadError = false;
            for (var i = 0; i < list.length; i++) {
                (function (src) {
                    var attempt = 0;
                    var tryOnce = function () {
                        self._throttle(src, question, typeName, opt, function (r) {
                            if (finished) return;
                            if (r && r.ok) { finished = true; cb(r); return; }
                            if (r && r.reason === 'throttle') {
                                //流控：退避重试，不算失败、不熔断
                                self.stats.throttle++;
                                attempt++;
                                if (attempt <= self.THROTTLE_RETRY) {
                                    var wait = self.BACKOFF[Math.min(attempt - 1, self.BACKOFF.length - 1)];
                                    setTimeout(tryOnce, wait);
                                    return;
                                }
                            }
                            if (r && (r.reason === 'error' || r.reason === 'timeout')) { hadError = true; self.stats.error++; }
                            pending--;
                            if (pending <= 0 && !finished) {
                                finished = true;
                                cb({ ok: false, reason: hadError ? 'error' : 'miss' });
                            }
                        });
                    };
                    tryOnce();
                })(list[i]);
            }
        },
        //每个源的最小间隔（实测 icodef 限流窗口 ~1.5s，这里留 2s 余量）
        _throttle: function (src, question, typeName, opt, cb) {
            var self = this;
            var last = this._lastAt[src.id] || 0;
            var wait = this.MIN_INTERVAL - (Date.now() - last);
            if (wait > 0) {
                setTimeout(function () { self._fire(src, question, typeName, opt, cb); }, wait);
            } else {
                this._fire(src, question, typeName, opt, cb);
            }
        },
        _fire: function (src, question, typeName, opt, cb) {
            this._lastAt[src.id] = Date.now();
            if (src.kind === 'icodef') this._askIcodef(src, question, typeName, opt, cb);
            else if (src.kind === 'baidu') this._askBaidu(src, question, cb);
            else cb({ ok: false, reason: 'error', src: src.name });
        },
        //---- icodef：POST 表单，Authorization 头带用户自己的 token（选填）----
        _askIcodef: function (src, question, typeName, opt, cb) {
            var typeCode = { '单选题': '0', '多选题': '1', '判断题': '3' };
            var param = 'question=' + encodeURIComponent(String(question || ''));
            if (typeCode[typeName]) param += '&type=' + typeCode[typeName] + '&id=' + (opt && opt.id ? opt.id : 1);
            var hdr = { 'Content-Type': 'application/x-www-form-urlencoded' };
            try { hdr['Authorization'] = (typeof token != 'undefined' && token) ? token : ''; } catch (e) { }
            try {
                GM_xmlhttpRequest({
                    method: 'POST',
                    url: src.url,
                    headers: hdr,
                    data: param,
                    timeout: this.TIMEOUT,
                    onload: function (res) {
                        var obj = null;
                        try { obj = JSON.parse(res.responseText); } catch (e) { }
                        var code = obj ? parseInt(obj.code, 10) : NaN;
                        if (code === 1 && obj.data) { cb({ ok: true, data: String(obj.data), src: src.name }); return; }
                        if (code === -2) { cb({ ok: false, reason: 'throttle', src: src.name }); return; }
                        if (code === -1) { cb({ ok: false, reason: 'miss', src: src.name }); return; }
                        cb({ ok: false, reason: 'error', src: src.name });
                    },
                    onerror: function () { cb({ ok: false, reason: 'error', src: src.name }); },
                    ontimeout: function () { cb({ ok: false, reason: 'timeout', src: src.name }); }
                });
            } catch (e) {
                cb({ ok: false, reason: 'error', src: src.name });
            }
        },
        //---- 百度不挂科：GET + XOR 解密（算法见 tikuAdapter 的 buguake.go，MIT）----
        _askBaidu: function (src, question, cb) {
            var self = this;
            var url = src.url + '?query=' + encodeURIComponent(String(question || '')) + '&rn=10&pn=0';
            try {
                GM_xmlhttpRequest({
                    method: 'GET',
                    url: url,
                    timeout: this.TIMEOUT,
                    onload: function (res) {
                        var out = self._parseBaidu(res.responseText, question || '');
                        if (out) { cb({ ok: true, data: out, src: src.name }); return; }
                        cb({ ok: false, reason: 'miss', src: src.name });
                    },
                    onerror: function () { cb({ ok: false, reason: 'error', src: src.name }); },
                    ontimeout: function () { cb({ ok: false, reason: 'timeout', src: src.name }); }
                });
            } catch (e) {
                cb({ ok: false, reason: 'error', src: src.name });
            }
        },
        //百度返回体解密：base64 → 与 key 循环 XOR → 相邻字节成对 XOR → URI 反转义
        _decryptBaidu: function (b64, actk) {
            try {
                var key = '34cab29ef956d78afd' + (actk || '');
                var bin = atob(String(b64 || ''));
                var i, o = 0, buf = [];
                for (i = 0; i < bin.length; i++) {
                    o = o % key.length;
                    buf[i] = bin.charCodeAt(i) ^ key.charCodeAt(o);
                    o++;
                }
                var out = '';
                for (i = 0; i < buf.length - 1; i++) {
                    out += String.fromCharCode(buf[i] ^ buf[i + 1]);
                    i++;
                }
                try { out = decodeURIComponent(out.replace(/\+/g, ' ')); } catch (e) { out = out.replace(/\+/g, ' '); }
                return out;
            } catch (e) { return ''; }
        },
        //取富文本节点数组里的文字
        _richText: function (nodes) {
            var out = '';
            if (!nodes || !nodes.length) return out;
            for (var i = 0; i < nodes.length; i++) {
                var n = nodes[i];
                if (typeof n === 'string') { out += n; continue; }
                if (!n || typeof n !== 'object') continue;
                if (typeof n.c === 'string') out += n.c;
                else if (Array.isArray(n.c)) out += this._richText(n.c);
            }
            return out;
        },
        //取百度的选项数组（que_options 是二维数组：que_options[0] 才是选项）
        _baiduOptions: function (dec) {
            var out = [];
            var qo = dec.que_options || [];
            var arr = null;
            if (Array.isArray(qo) && qo.length) {
                if (Array.isArray(qo[0])) arr = qo[0];
                else if (qo[0] && typeof qo[0] === 'object') arr = qo;
            }
            if (!arr) return out;
            for (var i = 0; i < arr.length; i++) {
                var o = arr[i] || {};
                var ret = Array.isArray(o.ret) ? o.ret : [];
                var text = this._richText((ret[0] || {}).c || []);
                out.push({ text: String(text || '').trim(), yes: !!o.yes });
            }
            return out;
        },
        //取百度的答案文本（que_answer 可能是 [[...]] 或 [{...}] 两种形态）
        _baiduAnswerText: function (dec) {
            var qa = dec.que_answer || [];
            if (!qa.length) return '';
            var node = qa[0];
            if (Array.isArray(node)) node = node[0];
            if (!node) return '';
            return String(this._richText(node.c || []) || '').trim();
        },
        //百度的答案：优先用「正确选项的文字」（yes=true），这样与超星选项按文字对齐，
        //不受两边选项顺序不同的影响（超星会打乱选项顺序，返回字母会答错）
        _baiduAnswer: function (dec, opts) {
            var yesList = [];
            for (var i = 0; i < opts.length; i++) if (opts[i].yes && opts[i].text) yesList.push(opts[i].text);
            if (yesList.length) return yesList.join('#');
            var at = this._baiduAnswerText(dec);
            if (!at) return '';
            //答案只有字母时，按百度的选项顺序还原成选项文字
            var m = at.match(/^([A-Ha-h])\s*[.、．)）:：]?\s*(.*)$/);
            if (m && opts.length) {
                var idx = m[1].toUpperCase().charCodeAt(0) - 65;
                if (idx >= 0 && idx < opts.length && opts[idx].text) return opts[idx].text;
            }
            return at;
        },
        //解析百度的返回，挑出最像的一道题并取出答案文本
        _parseBaidu: function (text, question) {
            var obj = null;
            try { obj = JSON.parse(text); } catch (e) { return ''; }
            var list = (obj && obj.data && obj.data.list) || [];
            var bestScore = 0, bestAns = '';
            for (var i = 0; i < list.length; i++) {
                var it = list[i] || {};
                var dec = null;
                try { dec = JSON.parse(this._decryptBaidu(it.bdjson || '', it.actk || '')); } catch (e) { continue; }
                if (!dec || typeof dec !== 'object') continue;
                var stem = this._richText(((dec.que_stem || [])[0] || {}).c || []);
                if (!stem) continue;
                var sc = this.sim(question, stem);
                if (sc < this.STEM_MIN) continue;
                var opts = this._baiduOptions(dec);
                var ans = this._baiduAnswer(dec, opts);
                if (!ans) continue;
                //带正确选项标记（选择题）的候选比「问答型」更可靠，同分时优先
                var hasYes = false;
                for (var k = 0; k < opts.length; k++) if (opts[k].yes) { hasYes = true; break; }
                if (hasYes) sc = Math.min(1, sc + 0.05);
                if (sc <= bestScore) continue;
                bestScore = sc;
                bestAns = ans;
            }
            return bestAns || '';
        },
        //==================== 学习端（章节测验）点选项 =====
        //判断题：选项从 DOM 里取（靠 val-param 的 true/false）
        //单选/多选：选项文字取自 quu['options']（已去掉字母前缀），再按字母回 DOM 找
        _sameQ: function (idParam, qid) {
            if (idParam == null || idParam === '') return false;
            if (idParam === qid) return true;
            return String(idParam).replace('answer', '') === qid;
        },
        applyLearning: function (quu, result, env) {
            var d = (env && env.d) ? env.d : null;
            if (!d || !quu) return { ok: false, idxs: [], score: 0, how: '' };
            var type = String(quu['type'] || '');
            var qid = String(quu['questionid'] || '').replace('answer', '');
            var isJudge = (type === '判断题');
            var opts = [];
            var lis = [];
            try { lis = d.getElementsByTagName('li'); } catch (e) { lis = []; }
            if (isJudge) {
                for (var i = 0; i < lis.length; i++) {
                    var ip = lis[i].getAttribute('id-param');
                    if (!this._sameQ(ip, qid)) continue;
                    opts.push({
                        li: lis[i],
                        letter: '',
                        val: String(lis[i].getAttribute('val-param') || ''),
                        text: String(lis[i].innerText || lis[i].textContent || '').replace(/\s+/g, ' ').trim()
                    });
                }
            } else {
                var om = quu['options'] || {};
                for (var k in om) {
                    if (k === 'length' || !Object.prototype.hasOwnProperty.call(om, k)) continue;
                    var v = om[k] || {};
                    opts.push({ li: null, letter: String(v['value'] || ''), val: '', text: String(k), id: String(v['id'] || '') });
                }
            }
            if (!opts.length) return { ok: false, idxs: [], score: 0, how: '' };
            var m = this.matchText(result, opts, type);
            if (!m.idxs.length) return { ok: false, idxs: [], score: m.score, how: m.how };
            var clicked = 0;
            for (var c = 0; c < m.idxs.length; c++) {
                var o = opts[m.idxs[c]];
                var target = o.li;
                if (!target) {
                    for (var t = 0; t < lis.length; t++) {
                        if (!this._sameQ(lis[t].getAttribute('id-param'), qid)) continue;
                        var em = lis[t].getElementsByTagName('em');
                        if (em.length > 0 && em[0].getAttribute('id-param') === o.letter) { target = lis[t]; break; }
                    }
                }
                if (!target) continue;
                try {
                    if (String(target.getAttribute('class') || '').indexOf('cur') < 0) target.click();
                    clicked++;
                } catch (e) { }
            }
            return { ok: clicked > 0, idxs: m.idxs, score: m.score, how: m.how, clicked: clicked };
        }
    };
    //启动时读回熔断状态（跨翻章/刷新保持，与主脚本的题库熔断同一思路）
    try { ctBank.init(); } catch (e) { }
    //==================== v1.11.3 多源免费题库结束 ====================
//==================== v1.12.3 直播任务点助手开始 ====================
// 【v1.12.3 改了什么 —— 全部来自 2026-12-04 两场直播的对照实测】
//
//   同一台机器、同一套代码，只因为**脚本版本不同**，两场直播的结果天差地别：
//     · 第一场（跑的是 v1.12.1，**没有**「接管优先」的互斥）：
//         13:51:54 日志出现「[视频] 已开始上报直播观看时长（每 30 秒一次）」，
//         账本随后按 +300 秒/5 分钟增长，44 分钟墙钟 = 44 分钟计分（1× 真实时间）。
//     · 第二场（跑的是 v1.12.2，**有**那条互斥）：
//         接管在 16:48:49 成功，但 72 分钟里上面那条成功日志**一次都没有**，
//         失败日志「心跳上报未成功」也**一次都没有** ——
//         因为 v1.12.2 的互斥是**静默 return、不打任何日志**，从日志上看就是「心跳凭空消失」；
//         同期账本只从 0 涨到 60998 ms（61 秒）。
//
//   ⇒ 根因：**v1.12.2 的「接管优先」把计分源换掉了**。
//      被换掉的那条（脚本自己的 GM_xmlhttpRequest 心跳）是**唯一被实测验证会计分**的路径；
//      被换上来的那条（接管驱动的官方 setFunction → /saveTimePc）**从未被单独验证过计分**。
//
//   ⇒ v1.12.3：计分源**回到脚本心跳**（不再被任何键压制）；
//      「不能两条心跳流同时发」改由播放页侧**结构性抑制官方计分请求**来保证
//      （见 liveplayer.v1.12.3.js）。另加全套心跳诊断（发送结果 / 计数 / 探针字段）。
//
//   ⚠️ 措辞纪律：「官方心跳根本不计分」目前**只是推断**（第二场那轮变量没分开：
//      脚本心跳被压住了，官方心跳也没单独跑过）。要坐实需要一场对照实验。
//      两边从 v1.12.3 起都有诊断日志，下一场直播就能把变量分开 —— **别写成定论**。
//
// =============================================================================
//
// 【v1.12.0 解决什么】
//   课程里的「直播」任务点之前一律判为「未支持的任务」，脚本停下等人工。
//   这一版把它接进来：后台打开官方回放页，由脚本按官方节奏上报观看时长，
//   直到服务端记账达到门槛（默认 90%）再标记完成。
//
// 【两种模式（A+B 混合，默认 A）】
//   A「真实播放」：打开官方回放页，页面自己播；脚本只**监控**进度。
//       · 合规风险最低：等于真人看，画面真的在放。
//       · 软肋：Chrome 对**后台标签页**的定时器有节流（隐藏后钳制、
//         隐藏超过 5 分钟进入强化节流，每分钟才跑一次），
//         官方播放器自己的心跳会因此停摆 → 最小化窗口后时长不涨。
//       · 本模块会检测到这种情况并给出提示（见 _visibilityHint）。
//   B「无人值守」：不依赖播放器画面，脚本按固定节奏直接上报心跳。
//       · 最小化、切走窗口都能继续计时，可与其它任务并行。
//       · 合规上比 A 风险高（不看视频却计时长）→ **必须手动开启**，默认关闭。
//       · 只用固定节奏、不伪造时间戳、不加密度 → 计到的时长不超过真实流逝时间。
//
// 【已实测的机制事实（本版全部结论都基于这些实测，不是推测）】
//   ① 服务端只在**收到心跳**时计分：零干扰基线 120 秒不发任何心跳 → 账本 0 增长。
//   ② 官方播放器在 zhibo.chaoxing.com 页内用 setInterval 每 30 秒发一次
//      saveTimePc（isStart=1）。**窗口可见时实测：30 秒正好 +30000 ms**
//      （02:01:47 → 02:02:18，账本 590789 → 620789 ms）。
//      ⇒ 官方 30 秒节奏**是记分的**，不要改成更密的节奏。
//   ③ ⚠️ 更正（早先的错误结论，勿再沿用）：
//      曾据「PowerShell 无 Cookie 探测 → 30 秒节奏 0 增长」推断「官方节奏不记分、
//      必须加密心跳」。**该推断是错的**：差别在**登录态/Cookie**，不在节奏 ——
//      官方播放器带登录会话，无 Cookie 的裸请求不被计分。
//      同理，「120 秒墙钟记了约 162 秒」也已被零干扰基线推翻（真实增量始终低于墙钟）。
//   ④ 心跳被接受（accepted=true）**不等于**计分成功 —— 判据只有一个：
//      liveinfo 的 playbackTimelong 有没有涨。
//   ⑤ ⚠️ 【未验证】「时长不涨」的成因尚未查清，**不能**归因为 Chrome 节流：
//      实测出现过「窗口可见、播放器画面在动，账本却 0 增长」的情况
//      （02:07:48–02:08:49，学生账本 650794 ms 连续三次读数不动），
//      说明停摆可能来自别处（播放器自身没在真正推进 / 心跳没发出去 / 会话失效）。
//      「最小化后还能不能继续计时」需要用 liveprobe 读最小化前后的
//      video.paused / currentTime / _w.watchTime 才能定论，
//      在那之前不下「节流」结论，也不给基于该假设的解法。
//
// 【重要边界 —— 写清楚，别让人误以为能秒过】
//   ① **不加速**：服务端按真实流逝时间记账，脚本不跳跃时间。
//   ② **不改时间戳**：上报用的 t 一律取本机 Date.now()，不伪造。
//   ③ **不加密度**：节奏固定，不靠加密心跳刷快。
//   ④ 直播回放是否计入成绩、是否允许快进，由超星服务端裁决，脚本不干预。
//   ⑤ 模式 B 的合规边界：**它让「不看」也能计时长**，与「真人观看」不同。
//      本模块把 B 单独做成默认关闭的选项，并在面板上写明这一点。
//
// 【默认关闭】
//   开关 unrivalLiveAssist（面板「附加功能」里），默认 '0'。
//   模式选择 unrivalLiveMode：'play' = A（默认）| 'auto' = B。
//   关掉开关会立刻停止心跳上报与进度轮询。
//
// 【日志标签】
//   沿用既有的 12 个标签集，不新增标签（见 logging.v1.11.2.js 的 logSpec.TAGS）：
//   · 「视频」→ 播放/进度类消息
//   · 「运行」→ 生命周期类消息（开始、结束、判定完成）
//   · 「系统」→ 错误与提示
var liveAssist = {
    //===== 开关与参数 =====
    KEY: 'unrivalLiveAssist',          // 总开关（默认关）
    MODE_KEY: 'unrivalLiveMode',        // 'play' = A 真实播放（默认）| 'auto' = B 无人值守
    RATIO_KEY: 'unrivalLiveRatio',      // 达标比例（默认 0.9 = 90%）
    RT_KEY: 'unrivalLiveRt',            // 超星给的门限 rt（默认 0.9）
    DEFAULT_RATIO: 0.9,
    DEFAULT_RT: 0.9,
    //【心跳间隔】
    //  官方播放器就是 30 秒一次，且实测 30 秒正好记 30 秒（见头部实测事实②）。
    //  ⇒ 节奏**照抄官方的 30 秒**，不加密 —— 加密只会踩「超真实时间」的线。
    //  ⚠️ 本项目自己的请求不带登录 Cookie，服务端是否同样认可 30 秒节奏
    //     **尚未验证**；在验证前不开放「无人值守」模式（见 start()）。
    HEARTBEAT_MS: 30000,               // 心跳间隔：与官方播放器一致（30 秒）
    PROGRESS_POLL_MS: 60000,            // 查账本（liveinfo）的间隔
    VIS_HINT_MS: 5000,                  // 页面可见性提示的间隔
    PLAYER_HOST: 'zhibo.chaoxing.com',
    LIVEINFO_PATH: '/ananas/live/liveinfo',
    HEARTBEAT_PATH: '/saveTimePc',
    MODE_PLAY: 'play',
    MODE_AUTO: 'auto',
    //===== 运行时状态 =====
    _state: null,       // 当前处理的直播任务参数
    _worker: null,      // 心跳 Worker（模式 B 用）
    _pollTimer: null,
    _lastLedger: -1,    // 上次读到的服务端账本（ms）
    _firstBeatDone: false,
    //v1.12.3：心跳诊断计数（取证用）
    _beatTried: 0,      // 调度器触发心跳的次数
    _beatSent: 0,       // 真正发出请求的次数
    _beatOk: 0,         // 服务端回 result=1 的次数
    _beatFail: 0,       // 失败（网络错误 / 超时 / 非 result=1）的次数
    _lastBeat: null,    // 最后一次心跳的结果
    _startedAt: 0,      // 本地计时起点（ms）
    _localElapsed: 0,   // 本地已计时长（ms）—— 只作为参考报出，不用于判定完成
    _warnedHidden: false,

    //===== 工具 =====
    log: function (msg, color) {
        try {
            if (typeof logs != 'undefined' && logs && logs.addLog) logs.addLog(msg, color || 'black');
        } catch (e) { }
        try {
            if (typeof dbg != 'undefined' && dbg && dbg.log) dbg.log('info', msg);
        } catch (e1) { }
        try { console.log('[直播助手] ' + msg); } catch (e2) { }
    },
    enabled: function () {
        try { return GM_getValue(this.KEY, '0') == '1'; } catch (e) { return false; }
    },
    mode: function () {
        try {
            var m = String(GM_getValue(this.MODE_KEY, this.MODE_PLAY));
            return (m === this.MODE_AUTO) ? this.MODE_AUTO : this.MODE_PLAY;
        } catch (e) { return this.MODE_PLAY; }
    },
    ratio: function () {
        try {
            var v = parseFloat(GM_getValue(this.RATIO_KEY, String(this.DEFAULT_RATIO)));
            if (isNaN(v) || v <= 0) v = this.DEFAULT_RATIO;
            if (v > 1) v = 1;
            return v;
        } catch (e) { return this.DEFAULT_RATIO; }
    },
    rt: function () {
        try {
            var v = parseFloat(GM_getValue(this.RT_KEY, String(this.DEFAULT_RT)));
            if (isNaN(v) || v <= 0) v = this.DEFAULT_RT;
            if (v > 1) v = 1;
            return v;
        } catch (e) { return this.DEFAULT_RT; }
    },
    //===== 从页面数据里提取直播任务的必要参数（纯函数，可单测）=====
    //  【两个必须避开的坑（实测踩过）】
    //   ① property.userId 是**主播**的 uid，不是学生 —— 学生 uid 要从 defaults.userid 取；
    //   ② property.courseid 与 defaults.courseid **不是同一个值** —— 一律用 defaults 的。
    //  liveId / streamName / vdoid 在 property 里；enc 系列在 attachment 顶层。
    parseTask: function (pageData, item) {
        try {
            var d = pageData['defaults'] || {};
            var p = (item && item['property']) || {};
            var liveId = String(p['liveId'] || '');
            var streamName = String(p['streamName'] || '');
            var vdoid = String(p['vdoid'] || '');
            if (!liveId || !streamName || !vdoid) return null;
            return {
                liveId: liveId,
                streamName: streamName,
                vdoid: vdoid,
                userId: String(d['userid'] || ''),           // 学生 uid（不是主播）
                courseId: String(d['courseid'] || ''),
                clazzId: String(d['clazzId'] || ''),
                knowledgeId: String(d['knowledgeid'] || ''),
                jobid: String((item && item['jobid']) || ''),
                name: String(p['name'] || p['title'] || '直播'),
                rt: String(p['rt'] || this.rt()),
                // 回放页 URL 需要的加密参数
                enc: String((item && item['enc']) || ''),
                liveSetEnc: String((item && item['liveSetEnc']) || ''),
                authEnc: String((item && item['authEnc']) || ''),
                liveDragEnc: String((item && item['liveDragEnc']) || ''),
                liveSwDsEnc: String((item && item['liveSwDsEnc']) || ''),
                aid: String((item && item['aid']) || '')
            };
        } catch (e) {
            return null;
        }
    },
    //===== 拼回放页 URL（与超星卡片里拼的地址一致）=====
    buildPlayerUrl: function (st) {
        try {
            var q = [];
            q.push('courseId=' + encodeURIComponent(st.courseId));
            q.push('classId=' + encodeURIComponent(st.clazzId));
            q.push('knowledgeId=' + encodeURIComponent(st.knowledgeId));
            q.push('jobId=' + encodeURIComponent(st.jobid));
            q.push('userId=' + encodeURIComponent(st.userId));
            q.push('rt=' + encodeURIComponent(st.rt));
            if (st.liveSetEnc) q.push('livesetenc=' + encodeURIComponent(st.liveSetEnc));
            q.push('isjob=true');
            q.push('watchingInCourse=1');
            q.push('customPara1=' + encodeURIComponent(st.clazzId + '_' + st.courseId));
            if (st.authEnc) q.push('customPara2=' + encodeURIComponent(st.authEnc));
            q.push('jobfs=0');
            q.push('isNotDrag=0');
            if (st.liveDragEnc) q.push('livedragenc=' + encodeURIComponent(st.liveDragEnc));
            q.push('sw=0');
            q.push('ds=1');
            if (st.liveSwDsEnc) q.push('liveswdsenc=' + encodeURIComponent(st.liveSwDsEnc));
            return 'https://' + this.PLAYER_HOST + '/' + st.liveId + '?' + q.join('&');
        } catch (e) {
            return '';
        }
    },
    //===== 查服务端账本（liveinfo）=====
    //  返回 playbackTimelong（已计毫秒）、percentValue、duration（总时长秒）。
    queryLedger: function (st, cb) {
        try {
            var url = 'https://mooc1.chaoxing.com' + this.LIVEINFO_PATH +
                '?liveid=' + encodeURIComponent(st.liveId) +
                '&userid=' + encodeURIComponent(st.userId) +
                '&clazzid=' + encodeURIComponent(st.clazzId) +
                '&knowledgeid=' + encodeURIComponent(st.knowledgeId) +
                '&courseid=' + encodeURIComponent(st.courseId) +
                '&jobid=' + encodeURIComponent(st.jobid) +
                '&ut=s';
            GM_xmlhttpRequest({
                method: 'GET',
                url: url,
                timeout: 20000,
                onload: function (res) {
                    try {
                        var j = JSON.parse(res.responseText || '{}');
                        var d = (j['temp'] && j['temp']['data']) || {};
                        cb({
                            ok: true,
                            ledgerMs: Number(d['playbackTimelong'] || 0),
                            percent: Number(d['percentValue'] || 0),
                            durationSec: Number(d['duration'] || 0),
                            livestatus: d['livestatus'],
                            ifreview: d['ifreview'],
                            playback: d['playback']
                        });
                    } catch (e) {
                        cb({ ok: false, error: String(e && e.message || e) });
                    }
                },
                onerror: function (err) { cb({ ok: false, error: String(err && err.error || '网络错误') }); },
                ontimeout: function () { cb({ ok: false, error: '请求超时' }); }
            });
        } catch (e) {
            cb({ ok: false, error: String(e && e.message || e) });
        }
    },
    //===== 心跳（saveTimePc）=====
    //  与官方播放器同一套参数：streamName / vdoid / userId / isStart / t / courseId。
    //  t 用本机真实时间，不伪造；isStart 首次用 0（开始），之后一直 1（进行中）。
    sendHeartbeat: function (st, isStart, cb) {
        var self = this;
        try {
            var t = Date.now();
            var url = 'https://' + this.PLAYER_HOST + this.HEARTBEAT_PATH +
                '?streamName=' + encodeURIComponent(st.streamName) +
                '&vdoid=' + encodeURIComponent(st.vdoid) +
                '&userId=' + encodeURIComponent(st.userId) +
                '&isStart=' + (isStart ? 1 : 0) +
                '&t=' + t +
                '&courseId=' + encodeURIComponent(st.courseId);
            this._beatSent++;
            GM_xmlhttpRequest({
                method: 'GET',
                url: url,
                timeout: 20000,
                headers: { 'Referer': 'https://mooc1.chaoxing.com/ananas/modules/live/index.html' },
                onload: function (res) {
                    var status = 0, body = '', j = null;
                    try { status = Number(res && res.status || 0); } catch (e0) { }
                    try { body = String(res && res.responseText || ''); } catch (e1) { }
                    try { j = JSON.parse(body || '{}'); } catch (e2) { }
                    //v1.12.3：每次心跳的结果都留一份（探针 + 调试通道可见）——
                    //   「心跳到底发出去没有、服务端怎么回的」必须能查，这是第二场那个坑的直接教训。
                    if (!j) {
                        self._beatFail++;
                        self._lastBeat = { at: t, status: status, ok: false, accepted: false, msg: '返回解析失败', isStart: isStart ? 1 : 0, body: body.slice(0, 200) };
                        self._beatDbg(status, '返回解析失败', body, isStart);
                        cb({ ok: false, accepted: false, msg: '返回解析失败' });
                        return;
                    }
                    var ok = (j['result'] == 1);
                    var accepted = !!(j['data'] && j['data']['accepted']);
                    var msg = String(j['msg'] || '');
                    if (ok) { self._beatOk++; } else { self._beatFail++; }
                    self._lastBeat = { at: t, status: status, ok: ok, accepted: accepted, msg: msg, isStart: isStart ? 1 : 0, body: body.slice(0, 200) };
                    self._beatDbg(status, (ok ? '成功' : '未成功') + ' result=' + j['result'] +
                        ' accepted=' + accepted + ' msg=' + msg, body, isStart);
                    cb({ ok: ok, accepted: accepted, msg: msg });
                },
                onerror: function (err) {
                    var m = String(err && err.error || '网络错误');
                    self._beatFail++;
                    self._lastBeat = { at: t, status: 0, ok: false, accepted: false, msg: m, isStart: isStart ? 1 : 0, body: '' };
                    self._beatDbg(0, '请求失败 ' + m, '', isStart);
                    cb({ ok: false, accepted: false, msg: m });
                },
                ontimeout: function () {
                    self._beatFail++;
                    self._lastBeat = { at: t, status: 0, ok: false, accepted: false, msg: '请求超时', isStart: isStart ? 1 : 0, body: '' };
                    self._beatDbg(0, '请求超时', '', isStart);
                    cb({ ok: false, accepted: false, msg: '请求超时' });
                }
            });
        } catch (e) {
            this._beatFail++;
            cb({ ok: false, accepted: false, msg: String(e && e.message || e) });
        }
    },
    //===== v1.12.3：把每次心跳的结果写进调试通道（取证用，**不进用户日志**）=====
    //  为什么只进调试通道：心跳每 30 秒一条，全进用户日志会把日志刷爆；
    //  而日志规范要求用户日志只放有意义的句子、同一句话只留一份。
    _beatDbg: function (status, note, body, isStart) {
        try {
            if (typeof dbg !== 'undefined' && dbg && dbg.log) {
                dbg.log('info', '[直播心跳] http=' + status + ' isStart=' + (isStart ? 1 : 0) + ' ' +
                    note + ' body=' + String(body || '').slice(0, 120));
            }
        } catch (e) { }
    },
    //===== 通用 Worker 调度器 =====
    //  【为什么所有定时任务都要挂在 Worker 上】
    //  后台标签页里**主线程**的定时器会被 Chrome 节流
    //  （隐藏后钳制、隐藏超过 5 分钟进入强化节流，每分钟才跑一次）；
    //  Worker 里的定时器不受这个限制。
    //  这不只是心跳的事 —— **进度轮询与可见性检测同样要挂 Worker**，
    //  否则最小化之后会出现「心跳在发、但脚本自己不判定达标、日志也不更新」，
    //  而那正是用户要的「最小化不影响」场景。
    //
    //  【已知限制（必须写清楚）】
    //  「Worker 定时器在隐藏标签页里不被节流」这条依据是 Chrome 的机制说明与
    //  第三方实测，**尚未在本机 Chrome 158 上直接验证** → 标为待验证，
    //  代码里保留主线程兜底（Worker 建不起来时退回 setInterval）。
    //
    //  用法：_startScheduler(st) 起一个 Worker，按 _SCHED 表分三路调度。
    _SCHED: null,   // 见 _buildSched()：从上面的常量派生，避免两处定义打架
    _buildSched: function () {
        return { beat: this.HEARTBEAT_MS, poll: this.PROGRESS_POLL_MS, vis: this.VIS_HINT_MS };
    },    _startScheduler: function (st) {
        try {
            this._stopScheduler();
            var self = this;
            var sched = this._buildSched();
            var src = [
                'var timers = {};',
                'onmessage = function (e) {',
                '  var d = e.data || {};',
                '  if (d.cmd === "start") {',
                '    for (var k in timers) { clearInterval(timers[k]); }',
                '    timers = {};',
                '    var plan = d.plan || {};',
                '    for (var name in plan) {',
                '      (function (nm, ms) {',
                '        timers[nm] = setInterval(function () { postMessage(nm); }, ms);',
                '      })(name, plan[name]);',
                '    }',
                '    for (var n2 in plan) { postMessage(n2); }',
                '  } else if (d.cmd === "stop") {',
                '    for (var k2 in timers) { clearInterval(timers[k2]); }',
                '    timers = {};',
                '  }',
                '};'
            ].join('\n');
            var blob = new Blob([src], { type: 'application/javascript' });
            var w = new Worker(URL.createObjectURL(blob));
            w.onmessage = function (e) {
                if (!self.enabled() || !self._state) { self.stop(); return; }
                if (e.data === 'beat') self._beat(st);
                else if (e.data === 'poll') self._pollOnce(st);
                else if (e.data === 'vis') self._visibilityHint();
            };
            w.postMessage({ cmd: 'start', plan: sched });
            this._worker = w;
            this._workerOk = true;
            return true;
        } catch (e) {
            this._workerOk = false;
            this.log('[视频] Worker 创建失败（可能受页面 CSP 限制），退回主线程定时器（后台可能被 Chrome 限速）：' + String(e && e.message || e), 'orange');
            return false;
        }
    },
    _stopScheduler: function () {
        try { if (this._worker) { this._worker.postMessage({ cmd: 'stop' }); this._worker.terminate(); this._worker = null; } } catch (e) { }
    },
    //===== 主线程兜底（Worker 不可用时）=====
    _startFallbackTimers: function (st) {
        var self = this;
        var sched = this._buildSched();
        try { if (this._hbTimer) { clearInterval(this._hbTimer); this._hbTimer = null; } } catch (e) { }
        try { if (this._pollTimer) { clearInterval(this._pollTimer); this._pollTimer = null; } } catch (e1) { }
        try { if (this._visTimer) { clearInterval(this._visTimer); this._visTimer = null; } } catch (e2) { }
        this._hbTimer = setInterval(function () {
            if (!self.enabled()) { self.stop(); return; }
            self._beat(st);
        }, sched.beat);
        this._pollTimer = setInterval(function () {
            if (!self.enabled()) { self.stop(); return; }
            self._pollOnce(st);
        }, sched.poll);
        this._visTimer = setInterval(function () { self._visibilityHint(); }, sched.vis);
    },
    _stopFallbackTimers: function () {
        try { if (this._hbTimer) { clearInterval(this._hbTimer); this._hbTimer = null; } } catch (e) { }
        try { if (this._pollTimer) { clearInterval(this._pollTimer); this._pollTimer = null; } } catch (e) { }
        try { if (this._visTimer) { clearInterval(this._visTimer); this._visTimer = null; } } catch (e1) { }
    },
    _beat: function (st) {
        var self = this;
        try {
            if (!this.enabled()) { this.stop(); return; }
            //v1.12.3（⚠️ 更正 v1.12.2 的做法 —— 这是第二场直播「72 分钟只记 61 秒」的根因）：
            //   v1.12.2 在这里加了一条「互斥」：播放页接管成功时写 GM 键 unrivalLiveBeatAt，
            //   学习页看到键是新的（90 秒内）就**静默 return**，不再发自己的心跳。
            //   【实测依据 —— 2026-12-04 两场直播对照，同一台机器、同一套代码】
            //     · 第一场（跑的是 v1.12.1，**没有**这条互斥）：
            //       13:51:54 日志出现「[视频] 已开始上报直播观看时长（每 30 秒一次）」，
            //       账本随之按 +300 秒/5 分钟增长，44 分钟墙钟 = 44 分钟计分（1× 真实时间）。
            //     · 第二场（跑的是 v1.12.2，**有**这条互斥）：
            //       72 分钟里上面那条成功日志**一次都没有**，「心跳上报未成功」也**一次都没有**
            //       —— 因为这条互斥是**静默 return、不打任何日志**，从日志上看就是「心跳凭空消失」；
            //       同期账本只从 0 涨到 60998 ms（61 秒）。
            //   ⇒ 被换掉的那条（脚本自己的 GM_xmlhttpRequest 心跳）是**唯一被实测验证会计分**的路径；
            //     被换上来的那条（接管驱动的官方 setFunction 心跳）**从未被单独验证过计分**。
            //   ⇒ v1.12.3 把计分源**换回脚本心跳**；「不能两条流同时发」这个约束改由播放页侧
            //     **结构性抑制官方计分请求**来保证（见 liveplayer.v1.12.3.js）。
            //   【机制上的推断，尚未单独验证】脚本心跳之所以被计分，
            //     最可能的原因是 GM_xmlhttpRequest 带上了目标站点的 Cookie
            //     （对照实测：PowerShell 裸请求 30 秒节奏 → 账本 0 增长）。
            //     Cookie 是否为唯一原因没有单独验证过 —— 按「推断」写，别当已证事实。
            //   ⚠️ 「官方心跳根本不计分」目前**只是推断**，两边从 v1.12.3 起都有诊断日志，
            //      要坐实还需要一场对照实验 —— 别把它当定论。
            this._beatTried++;
            // isStart 的「首次」必须用**独立标志**判定：
            // 早先用 _lastLedger < 0 判，但 _lastLedger 只有查账本成功时才更新，
            // 一旦查账本失败它会一直停在 -1 → 之后每次心跳都发 isStart=0（官方语义是「开始」），
            // 会反复重置会话。改成专用的一次性标志。
            var first = !this._firstBeatDone;
            this.sendHeartbeat(st, first ? 0 : 1, function (r) {
                if (!r.ok) {
                    self.log('[视频] 心跳上报未成功：' + (r.msg || '未知错误'), 'orange');
                    return;
                }
                if (first) {
                    self._firstBeatDone = true;
                    self.log('[视频] 已开始上报直播观看时长（每 ' + Math.round(self.HEARTBEAT_MS / 1000) + ' 秒一次）', 'green');
                }
            });
        } catch (e) { }
    },
    //===== 查账本 + 本地计时 → 判定是否达标 =====
    //  【判据】以**服务端账本**为准（超星自己的账，最可靠）；
    //          本地计时同时报出来供参考，但**不用它判定完成**。
    _checkProgress: function (st, cb) {
        var self = this;
        this.queryLedger(st, function (r) {
            if (!r.ok) { self.log('[视频] 查询直播进度失败：' + r.error, 'orange'); if (cb) cb(null); return; }
            var durMs = (r.durationSec || 0) * 1000;
            var need = Math.floor(durMs * self.ratio());
            var pct = durMs > 0 ? Math.round((r.ledgerMs / durMs) * 1000) / 10 : 0;
            var done = durMs > 0 && r.ledgerMs >= need;
            self._localElapsed = Date.now() - self._startedAt;
            if (r.ledgerMs !== self._lastLedger) {
                self._lastLedger = r.ledgerMs;
                var line = '直播进度：服务端已计 ' + self._fmt(r.ledgerMs) +
                    ' / 总时长 ' + self._fmt(durMs) +
                    '（' + pct + '%，达标线 ' + Math.round(self.ratio() * 100) + '%）' +
                    '；本地计时 ' + self._fmt(self._localElapsed) + '（仅参考）';
                self.log(line, 'green');
            }
            if (cb) cb({ ledgerMs: r.ledgerMs, needMs: need, percent: pct, done: done, raw: r });
        });
    },
    //===== 毫秒 → 「X 分 Y 秒」=====
    _fmt: function (ms) {
        try {
            var s = Math.floor((Number(ms) || 0) / 1000);
            return Math.floor(s / 60) + ' 分 ' + (s % 60) + ' 秒';
        } catch (e) { return String(ms); }
    },
    //===== 后台可见性提示 =====
    //  【这条提示为什么写得这么克制】
    //  「Chrome 会在后台节流标签页的定时器」是 Chrome 的**已知机制**，
    //  但「它到底有没有掐死超星播放器的心跳」**在本机尚未实测确认**：
    //  实测里出现过「窗口可见、播放器画面在动，账本却 0 增长」的情况，
    //  说明「时长不涨」的成因不止一个，不能直接归因为节流。
    //  所以这里只陈述**页面状态**（已隐藏）与**待观察的现象**，
    //  不给「照这样做就能修好」的解法 —— 那是基于假设的承诺。
    _visibilityHint: function () {
        try {
            var hidden = false;
            try { hidden = (document.visibilityState === 'hidden' || document.hidden === true); } catch (e) { }
            if (!hidden) { this._warnedHidden = false; return; }
            if (this._warnedHidden) return;
            this._warnedHidden = true;
            this.log('[视频] 页面已切到后台：浏览器会限制后台页面的定时器，官方播放器的心跳是否还发得出去尚未在本机确认', 'orange');
            this.log('[视频] 若发现时长不再增长，可用调试通道的 liveprobe 命令读一下播放器的真实状态（画面在动不等于心跳在发）', 'blue');
        } catch (e) { }
    },
    //===== 启动 =====
    start: function (pageData, item) {
        var self = this;
        try {
            if (!this.enabled()) return false;
            //v1.12.2（⚠️ 更正 v1.12.0 拒绝模式 B 的理由）：
            //   v1.12.0 写的是「本项目自己的请求不带登录 Cookie，服务端是否认可尚未实测确认」
            //   —— **这条已被实测推翻**：2026-12-04 实测脚本自己发的心跳**被计分，且是 1× 真实时间**
            //   （44 分钟账本涨 44 分钟，同期官方播放器 watchTime 一直是 0、一条心跳都没发）。
            //   最可能的机制（推断，未单独验证）是 GM_xmlhttpRequest 带上了目标站点的 Cookie。
            //   ⇒ 模式 B 在技术上可行：不打开回放页，只按官方节奏（每 30 秒）发心跳计分。
            //   **但它默认仍然关闭**：模式 B 完全不播放视频也能把时长记满，
            //   这是「挂机」灰区里最明显的一档 —— 属于用户自己的取舍，不是技术障碍。
            //   ⚠️ 这个判断必须放在设置 _state 之前，否则会留下半初始化状态。
            if (this.mode() === this.MODE_AUTO) {
                //注意：模式 B 的分支在 parseTask 之前（st 还没解析出来），这里自己解析一次
                var _stAuto = this.parseTask(pageData, item);
                if (!_stAuto) {
                    this.log('[视频] 这个直播任务缺少必要参数（liveId/streamName/vdoid），无法自动处理', 'orange');
                    return false;
                }
                if (!String(_stAuto['userId'] || '')) {
                    this.log('[视频] 拿不到学生 uid，无法上报时长', 'red');
                    return false;
                }
                if (this._state) { this.stop(); }
                this._state = _stAuto;
                this._lastLedger = -1;
                this._firstBeatDone = false;
                //v1.12.3：心跳诊断计数归零
                this._beatTried = 0;
                this._beatSent = 0;
                this._beatOk = 0;
                this._beatFail = 0;
                this._lastBeat = null;
                this._startedAt = Date.now();
                this._localElapsed = 0;
                this._warnedHidden = false;
                this.log('[运行] 无人值守模式：不打开回放页、不播放视频，只按官方节奏（每 30 秒）发心跳计分 —— 服务端只认心跳，不校验视频是否真在播', 'orange');
                if (!this._startScheduler(st)) { this._startFallbackTimers(st); }
                setTimeout(function () { self._pollOnce(st); }, 5000);
                return true;
            }
            var st = this.parseTask(pageData, item);
            if (!st) {
                this.log('[视频] 这个直播任务缺少必要参数（liveId/streamName/vdoid），无法自动处理', 'orange');
                return false;
            }
            if (!st.userId) {
                this.log('[视频] 拿不到学生 uid，无法上报时长', 'red');
                return false;
            }
            if (this._state) { this.stop(); }
            this._state = st;
            this._lastLedger = -1;
            this._firstBeatDone = false;
            //v1.12.3：心跳诊断计数归零（换一场直播就从零开始数）
            this._beatTried = 0;
            this._beatSent = 0;
            this._beatOk = 0;
            this._beatFail = 0;
            this._lastBeat = null;
            this._startedAt = Date.now();
            this._localElapsed = 0;
            this._warnedHidden = false;

            var mode = this.mode();
            var url = this.buildPlayerUrl(st);
            {
                this.log('[运行] 开始处理直播任务（真实播放模式）：' + st.name + ' —— 回放页在后台打开，脚本只监控进度', 'blue');
                try {
                    //v1.12.2：记住标签页句柄 —— retry() 会被「保存附加功能」「开始/继续」反复触发，
                    //   不看句柄的话每次都新开一个回放页，在用户浏览器里堆标签，
                    //   而且两个回放页会各发各的心跳。
                    //   · 有句柄：还活着就复用；关掉了才重新开。
                    //   · 管理器不返回句柄（_tab 为空）：用 GM 存储里的「最近开页时间」兜底，
                    //     10 分钟内不再重复开（GM 存储跨标签页共享，所以跨页面也管得住）。
                    var _nowTab = Date.now();
                    var _tabAlive = false;
                    try { if (this._tab && !this._tab.closed) { _tabAlive = true; } } catch (e1) { }
                    if (!_tabAlive) {
                        var _lastOpen = 0;
                        try { _lastOpen = parseInt(GM_getValue('unrivalLiveTabAt', '0'), 10) || 0; } catch (e2) { }
                        if (this._tab || !_lastOpen || (_nowTab - _lastOpen) > 600000) {
                            try { GM_setValue('unrivalLiveTabAt', String(_nowTab)); } catch (e3) { }
                            this._tab = GM_openInTab(url, { active: false, insert: true, setParent: true });
                        }
                    }
                } catch (e) {
                    this.log('[视频] 打开回放页失败：' + String(e && e.message || e), 'orange');
                }
                // 模式 A：脚本**不自己发心跳**，时长由官方播放器的真实播放产生；
                // 脚本这边只做「查账本 + 达标判定 + 可见性提示」，
                // 且这三件事都交给 Worker 驱动 —— 否则最小化之后
                // 脚本自己的定时器被 Chrome 压速，就成了「时长在涨但脚本不知道」。
                if (!this._startScheduler(st)) {
                    this._startFallbackTimers(st);
                }
            }

            // 先查一次账本（不等第一个周期）
            setTimeout(function () { self._pollOnce(st); }, 5000);
            return true;
        } catch (e) {
            this.log('[运行] 直播任务启动异常：' + String(e && e.message || e), 'red');
            return false;
        }
    },
    //===== 查一次账本并判定 =====
    _pollOnce: function (st) {
        var self = this;
        try {
            if (!this.enabled() || !this._state) { this.stop(); return; }
            this._checkProgress(st, function (res) {
                if (!res) return;
                if (res.done) {
                    self.log('[运行] 直播观看时长已达 ' + Math.round(self.ratio() * 100) + '% 门槛，任务点完成', 'green');
                    self.stop();
                    try { if (typeof pauseCtl != 'undefined') pauseCtl.set(false); } catch (e1) { }
                    try {
                        if (typeof _w.top != 'undefined' && _w.top.unrivalLiveDone) _w.top.unrivalLiveDone = 1;
                    } catch (e2) { }
                }
            });
        } catch (e) { }
    },
    //===== 停止 =====
    stop: function () {
        try { this._stopScheduler(); } catch (e) { }
        try { this._stopFallbackTimers(); } catch (e1) { }
        try { this._state = null; } catch (e2) { }
        return true;
    },
    //===== 探针：给调试通道用（读当前页面里的播放器状态）=====
    //  【为什么写得这么啰嗦 —— 都是踩过的坑】
    //   ① 页面全局（watchTime / setT）**必须用 _w 读**（= unsafeWindow）：
    //      脚本跑在沙箱里，直接 `typeof watchTime` 永远得到「未定义」。
    //   ② <video> 可能在**子帧**里（该页有 /iframeLoginSSO 子帧），
    //      只扫顶层 _d.getElementsByTagName('video') 会得到 video数=0，
    //      于是误判成「播放器没在播」。所以要一起扫同源 frames。
    //   ③ 画面在动 ≠ 心跳在发：必须同时看 video.currentTime 是否在涨
    //      与 watchTime 是否在涨，两者是不同的信号。
    _probeVideos: function (out, tag) {
        try {
            var vids = _d.getElementsByTagName('video');
            out.push(tag + ' video数=' + vids.length);
            for (var i = 0; i < vids.length; i++) {
                var v = vids[i];
                out.push(tag + ' #video' + i + ' paused=' + v.paused + ' muted=' + v.muted +
                    ' volume=' + v.volume + ' currentTime=' + Math.floor(v.currentTime || 0) +
                    ' duration=' + Math.floor(v.duration || 0) + ' readyState=' + v.readyState +
                    ' networkState=' + v.networkState);
            }
        } catch (e) { out.push(tag + ' video 读取失败：' + String(e && e.message || e)); }
    },
    probe: function () {
        var out = [];
        var self = this;
        //—— 顶层 ——
        this._probeVideos(out, '顶层');
        //—— 同源子帧 ——
        try {
            var frames = _w.frames || [];
            for (var f = 0; f < frames.length; f++) {
                try {
                    var fr = frames[f];
                    var href = '';
                    try { href = String(fr.location.href || ''); } catch (e0) { href = '(跨域)'; }
                    var n = 0;
                    try { n = fr.document.getElementsByTagName('video').length; } catch (e1) { n = -1; }
                    out.push('子帧[' + f + '] ' + href.slice(0, 90) + ' video数=' + n);
                    if (n > 0) {
                        var vids = fr.document.getElementsByTagName('video');
                        for (var i = 0; i < vids.length; i++) {
                            var v = vids[i];
                            out.push('  子帧[' + f + ']#video' + i + ' paused=' + v.paused +
                                ' muted=' + v.muted + ' volume=' + v.volume +
                                ' currentTime=' + Math.floor(v.currentTime || 0) +
                                ' duration=' + Math.floor(v.duration || 0) +
                                ' readyState=' + v.readyState + ' networkState=' + v.networkState);
                        }
                    }
                } catch (e2) { out.push('子帧[' + f + '] 读取失败：' + String(e2 && e2.message || e2)); }
            }
        } catch (e3) { out.push('frames 读取失败：' + String(e3 && e3.message || e3)); }
        //—— 页面可见性 ——
        try { out.push('顶层 visibilityState=' + document.visibilityState + ' hidden=' + document.hidden); } catch (e4) { }
        //—— 页面全局（要用 _w，沙箱里读不到）——
        try {
            var wt = (typeof _w !== 'undefined' && _w) ? _w.watchTime : undefined;
            out.push('页面 watchTime=' + (wt === undefined ? '（未定义）' : String(wt)));
        } catch (e5) { out.push('watchTime 读取失败：' + String(e5 && e5.message || e5)); }
        try {
            var st = (typeof _w !== 'undefined' && _w) ? _w.setT : undefined;
            out.push('页面 setT=' + (st === undefined ? '（未定义）' : String(st)));
        } catch (e6) { out.push('setT 读取失败：' + String(e6 && e6.message || e6)); }
        //—— 直播助手自身状态 ——
        try {
            out.push('liveAssist=' + (this._state ? '运行中' : '未运行') +
                ' 模式=' + this.mode() +
                ' worker=' + (this._worker ? '有' : '无') +
                ' 兜底定时器=' + (this._hbTimer ? '有' : '无') +
                ' 本地计时=' + this._fmt(this._localElapsed) +
                ' 服务端账本=' + this._fmt(this._lastLedger < 0 ? 0 : this._lastLedger));
        } catch (e7) { }
        //—— v1.12.3：心跳诊断 ——
        //   「心跳到底发出去没有、服务端怎么回的」必须一眼可见。
        //   第二场那个坑的教训：心跳被静默压掉时，日志里**一条记录都没有**，
        //   只能靠「计数全是 0」反推 —— 所以这里把计数和最后一次结果都报出来。
        try {
            var lb = this._lastBeat;
            out.push('心跳 触发=' + (this._beatTried || 0) +
                ' 已发=' + (this._beatSent || 0) +
                ' 成功=' + (this._beatOk || 0) +
                ' 失败=' + (this._beatFail || 0) +
                ' 最后=' + (lb ? (new Date(lb.at).toLocaleTimeString() + ' http=' + lb.status +
                    ' ok=' + lb.ok + ' accepted=' + lb.accepted +
                    ' isStart=' + lb.isStart + ' msg=' + (lb.msg || '无')) : '无'));
        } catch (e8) { }
        //—— v1.12.3：接管在位标记（只作诊断，**不再用来压制心跳**）——
        try {
            var _ob = 0;
            try { _ob = parseInt(GM_getValue('unrivalLiveBeatAt', '0'), 10) || 0; } catch (e9) { }
            out.push('接管在位标记=' + (_ob ? new Date(_ob).toLocaleTimeString() : '无'));
        } catch (e10) { }
        return out.join('\n');
    }
};
//==================== v1.12.3 直播任务点助手结束 ====================
//==================== v1.12.3 直播播放页接管开始 ====================
// 【v1.12.3 改了什么 —— 全部来自 2026-12-04 两场直播的对照实测】
//
//   实测现场：
//     · 第一场（跑 v1.12.1）：脚本心跳 13:51:54 起持续发（日志「[视频] 已开始上报直播观看时长」），
//       账本 44 分钟墙钟 = 44 分钟计分（1× 真实时间），同期官方播放器 watchTime 一直是 0。
//     · 第二场（跑 v1.12.2）：接管在 16:48:49 **成功**（本模块头「已接管官方心跳计时」那条日志），
//       但 72 分钟里脚本心跳**一条都没发出去**（成功日志没有、失败日志也没有 —— v1.12.2 的互斥是
//       **静默 return、不打日志**），账本只从 0 涨到 60998 ms（61 秒）。
//
//   ⇒ 根因：**v1.12.2 的「接管优先」把计分源换掉了**。
//      被换掉的那条（脚本自己的 GM_xmlhttpRequest 心跳）是**唯一被实测验证会计分**的路径；
//      被换上来的那条（接管驱动的官方 setFunction → /saveTimePc）**从未被单独验证过计分**。
//
//   ⇒ v1.12.3 的做法：**计分源回到脚本心跳；本模块不再发官方计分请求。**
//      「不能两条心跳流同时发」（否则服务端可能按两倍计分）这个约束，改由本模块
//      **结构性抑制**来保证：接管时把官方那个 setFunction 换成「只加计数、不发请求」的替身。
//
//   ⚠️ 措辞纪律：
//      「官方心跳根本不计分」目前**只是推断**（第二场 72 分钟只换来 61 秒，但那一轮脚本心跳
//      被压住了，变量没分开）。要坐实，需要一场「官方心跳单独跑」的对照实验。
//      v1.12.3 起两边都有诊断日志（接管侧「官方计分请求已抑制」、学习侧「心跳已发/成功/失败」），
//      下一场直播就能把变量分开。**在坐实之前，别把任何一边写成定论。**
//
// =============================================================================
//
// 【v1.12.2 改了什么 —— 全部来自真实页面实测（v1.12.1 装上后的第一次真实运行）】
//
//   实测现场：v1.12.1 装上 → 直播任务**确实被分派了**（后台打开了官方回放页），
//   但探针（liveprobe）显示：
//       直播接管=未接管  驱动次数=0
//       接管页 video=paused=true muted=false currentTime=0 readyState=0 networkState=2
//       接管页 watchTime=0   页面 setT=null
//   ⇒ 三个问题：
//     ① **接管一次都没成功**。v1.12.1 在 init() 里先判「现在是不是播放器页」，
//        不是就直接 return，等于**一次机会都没有**；而且它拿「页面里有没有 setFunction」
//        当判定条件，一判定扑空就再也不试。
//        ⚠️ 扑空的**原因还没定**：现有证据只能说明页面的 `var watchTime` / `var setT`
//        读得到（说明那个内联 script 块**已经跑过**），所以更可能是
//        **`setFunction` 并不是可达的全局**（它和 watchTime 在同一个 script 块里，
//        但也可能被别的结构包住）—— 要靠 v1.12.2 新加的探针字段
//        「页面函数 setFunction=有/无」来分辨，本版**不下结论**。
//        v1.12.2：判定条件改成「域名 + 播放器特征」，setFunction 是否就绪交给重试循环，
//        并且**接管不上时把原因写进日志**（不再静默）。
//     ② **视频压根没起播**：paused=true 且 muted=false → 浏览器按「有声自动播放」策略拦下，
//        官方页面自己的 playHandler 因此从不触发 → watchTime 停在 0 → 官方心跳一条都没发。
//        v1.12.2：接管时主动**静音 + play()**，并把起播失败的原因（readyState/networkState）报出来。
//     ③ 官方页面里那些函数/变量到底在不在，之前**没法确认**（只能看到 watchTime/setT 读得到）。
//        v1.12.2：探针里直接报 setFunction / playHandler / handleWatchMomentJob /
//        myVid / streamName 在不在 —— 下次不用再猜。
//
//   ⚠️ 仍需实测确认：接管成功之后，**最小化时账本到底涨不涨**。
//      这一条必须等真实跑一轮（可见 / 最小化各一次 liveprobe + 账本增量）才算数。
//
//   ⚠️ 更正（2026-12-04 同一轮的实测结论，对 v1.12.0/v1.12.1 的说法很重要）：
//      v1.12.0/v1.12.1 都写着「本项目自己的请求不带登录 Cookie，服务端是否认可尚未实测确认」，
//      并据此认为「时长只能由官方播放器产生」。**实测推翻了这条**：
//      脚本自己发的心跳**被计分，且是 1× 真实时间** —— 13:53→14:37 账本涨了 44 分钟
//      （14 个 +300 秒的台阶），同期官方播放器 watchTime 一直是 0、一条心跳都没发。
//      【机制上的推断，尚未单独验证】最可能的原因是 GM_xmlhttpRequest 带上了目标站点的 Cookie
//      （对照：PowerShell 裸请求 30 秒节奏 → 0 增长）。
//      ⇒ 「后台/最小化也能计分」靠的是**脚本自己那条心跳**，不是官方播放器；
//        官方播放器在后台标签页里连视频都起不来
//        （浏览器拦下有声自动播放 → paused=true → watchTime 永远是 0）。
//      ⇒ 所以这个「接管」模块的价值是：**让回放页真的播起来**（真实观看的合规面），
//        计时则由脚本心跳兜底；两边靠 GM 键 unrivalLiveBeatAt 协调，避免重复计分。
//      ⚠️ 更正（v1.12.3）：**「靠 GM 键协调」这条路已经被实测推翻** ——
//        那个键是**静默**判据：键一新，学习页就悄悄不发心跳了（不成功也不失败、不打任何日志）。
//        2026-12-04 第二场直播 72 分钟只记 61 秒，根因就在这里（详见本模块头）。
//        v1.12.3 改成由本模块**结构性抑制官方计分请求**，不再用键去压制学习页的心跳。
//
// =============================================================================
//
// 【v1.12.1 解决什么】
//   v1.12.0 的模式 A 是「后台打开官方回放页，时长由官方播放器产生」。
//   实测下来这条路**最小化就不计时**；卡点在官方播放器自己的心跳定时器 / 播放状态上，
//   具体是哪一条（见下面的实测数据）**尚未定论**。
//
// 【官方播放器的心跳是怎么发的 —— 读源码读出来的，不是猜的】
//   官方回放页（https://zhibo.chaoxing.com/<liveId>）的内联脚本里有：
//       function playHandler() {
//           window.clearInterval(setT);
//           setT = window.setInterval(setFunction, 1000);   // ← 1 秒一拍
//           window.setInterval(handleWatchMomentJob, 1000); // ← 断点续看打点
//       }
//       function setFunction() {
//           watchTime += 1;                                  // ← 计时就靠这个变量
//           if (watchTime == 1)      → GET /saveTimePc?…&isStart=0
//           if (watchTime % 30 == 0) → GET /saveTimePc?…&isStart=1
//       }
//   也就是说：**心跳节奏 = watchTime 每涨 1 走一拍**，而 watchTime 由页面定时器推进。
//   Chrome 对隐藏标签页的定时器有节流（隐藏后钳到 1 秒；隐藏超过 5 分钟进入强化节流，
//   每分钟才跑一次）—— 但**本机到底是不是被它掐的，尚未实测确认**（见下）。
//
// 【本机实测数据（tmp/ 里的取证脚本，见 tmp/player-observation.out.txt）】
//   · 窗口可见、播放器在播 → 账本 +30000 ms（官方 30 秒节奏确实记分）
//   · 窗口最小化           → 账本 +0
//   ⚠️ **「最小化不计时」的成因目前未定**，不要写成已证结论：
//     · 那次最小化观测窗只有约 91 秒，而 Chrome 对隐藏标签页**前 5 分钟**仍按约 1 秒/次
//       触发定时器 —— 单靠「被节流」解释不了「完全 +0」；
//     · 另一次窗口**可见**、但播放器显示 Pause 时，账本同样 +0 —— 还有「后台自动暂停」
//       这条可能路径。
//     ⇒ 本模块的接管**同时覆盖两种可能**（定时器被掐 / 后台被自动暂停）：
//       既换掉时钟，也负责在页面隐藏时把暂停的播放器静音续播。
//       到底哪一条是主因，装上后用「可见 / 最小化各跑一次 liveprobe，
//       对比 watchTime 与接管驱动次数」再定论（⚠️ 待实测，尚未验证）。
//
// 【v1.12.1 的做法：只换时钟，不自己造请求】
//   · 本模块**不新增任何 GM_xmlhttpRequest**：真正发请求的仍然是官方自己的
//     setFunction()，请求参数、Cookie、节奏全部沿用官方逻辑 ——
//     服务端看到的就是「官方播放器在播」。
//   · 只做两件事：
//     ① 把官方那个 1 秒定时器接管掉（clearInterval(setT)）——
//        无论它掐不掐表，之后都由我们自己按 1 秒一拍驱动；
//        时钟改用**媒体时钟**（video 的 timeupdate 事件，由媒体管线驱动，
//        不受后台定时器节流影响）+ **Worker 时钟**（兜底）
//        按 1 秒一次的节奏去调用 setFunction()；
//     ② 页面被切到后台时，若播放器自己暂停了，就**静音续播**
//        （visibilitychange → play()）—— 真的在解码播放，不是伪造。
//   · **只在视频真的在播时驱动**（!paused && !ended && readyState >= 2）：
//     没在播就不发心跳 —— 绝不给「没看」的时间发上报。
//
// 【与「无人值守模式 B」的区别（别混为一谈）】
//   · B：脚本自己发心跳，**不打开回放页、不播放视频** —— 「不看也能计时」。
//     v1.12.2 起技术上已可行（脚本心跳实测会被计分），但**默认仍然关闭**：
//     这是「挂机」灰区里最明显的一档，属于用户自己的取舍。
//   · 本模块：回放页**真的在播**（静音续播），脚本心跳只是兜底 —— 计时口径与官方一致。
//
// 【边界（必须写清楚）】
//   · 接管只解决「后台时官方心跳停摆」，不加速：驱动节奏固定 1 秒/拍，
//     服务端记的仍是真实流逝时间；不伪造时间戳、不加密节奏、不加密度。
//   · 若官方改版换掉函数名（setFunction / handleWatchMomentJob），
//     接管会自动失效并退回「不驱动」，此时日志会说明原因。
// =============================================================================

var livePlayer = {
    HOST_RE: /(^|\.)zhibo\.chaoxing\.com$/i,
    _armed: false,
    _worker: null,
    _timer: null,
    _vid: null,
    _lastDrive: 0,
    _driven: 0,
    _armedAt: 0,
    _tries: 0,
    _logArmed: false,
    _logIdle: false,
    _logResume: false,
    _logFail: false,
    //v1.12.3：官方计分请求是否已被抑制 + 官方 watchTime 推进次数 + 相关日志标志
    _beatSuppressed: false,
    _origSetFunction: null,
    _wtPushed: 0,
    _logNoSuppress: false,

    log: function (msg, color) {
        try { if (typeof liveAssist !== 'undefined' && liveAssist && liveAssist.log) liveAssist.log(msg, color); } catch (e) { }
    },
    //===== 是不是官方直播回放页 =====
    //  【v1.12.2 改这里的原因 —— 真实页面实测出来的】
    //    v1.12.1 把「页面里有 setFunction」当成接管的前提，结果实测**一次都没接管上**：
    //    探针显示 直播接管=未接管 驱动次数=0，而 watchTime=0（页面的全局变量能读到，
    //    说明页面脚本已经跑过、变量是全局的）。
    //    ⇒ 页面脚本就绪的**时机**不可靠：脚本注入的那一刻，官方页面里的
    //      setFunction / myVid 可能还没出现（官方页面的内联脚本 + video.js 初始化较晚）。
    //    所以现在：**不拿 setFunction 当判定条件**，只拿「域名 + 播放器特征」判定，
    //    setFunction 是否就绪交给 arm() 每 500ms 重试判断。
    isPlayerPage: function () {
        try {
            if (!this.HOST_RE.test(String(location.host))) return false;
            if (typeof _w === 'undefined' || !_w) return false;
            if (_w.myVid || _w.streamName || _w.vdoid) return true;
            if (typeof _d !== 'undefined' && _d && _d.getElementById && _d.getElementById('video')) return true;
            return false;
        } catch (e) { return false; }
    },
    //===== 官方心跳函数就绪了没有 =====
    hasOfficialBeat: function () {
        try {
            return !!(typeof _w !== 'undefined' && _w && typeof _w.setFunction === 'function');
        } catch (e) { return false; }
    },
    //===== v1.12.3：抑制官方那条计分请求（结构性保证「全局只有一条心跳流」）=====
    //  官方 setFunction 的内容（从官方回放页的内联脚本里读出来的）：
    //      function setFunction() {
    //          watchTime += 1;
    //          if (watchTime == 1)      → GET /saveTimePc?…&isStart=0
    //          if (watchTime % 30 == 0) → GET /saveTimePc?…&isStart=1
    //      }
    //  ⇒ 那两条 GET 就是**第二条心跳流**。v1.12.3 把它换成「只加计数、不发请求」的替身：
    //     · 官方那条 watchTime 计数照旧推进（断点续看打点要用这个值）；
    //     · /saveTimePc 一条都不再发 —— 计分只由学习页那条脚本心跳产生。
    //  这样「两条流不能同时发」就由**结构**保证，而不是靠一个会静默失效的键。
    //  ⚠️ 「官方心跳根本不计分」目前**只是推断**（见本模块头）—— 别把它写成定论。
    _suppressOfficialBeat: function () {
        try {
            if (this._beatSuppressed) return true;
            if (typeof _w === 'undefined' || !_w) return false;
            var orig = _w.setFunction;
            if (typeof orig !== 'function') return false;
            this._origSetFunction = orig;
            _w.setFunction = function () {
                //只保留官方那条 watchTime 计数，不再发 saveTimePc
                try { _w.watchTime = (Number(_w.watchTime) || 0) + 1; } catch (e) { }
            };
            this._beatSuppressed = true;
            return true;
        } catch (e) { return false; }
    },
    //===== 取播放器的 <video> =====
    video: function () {
        try {
            if (this._vid) return this._vid;
            var v = null;
            try { if (_w && _w.myVid) v = _w.myVid; } catch (e0) { }
            if (!v && typeof _d !== 'undefined' && _d) { try { v = _d.getElementById('video'); } catch (e1) { } }
            if (v) this._vid = v;
            return v;
        } catch (e) { return null; }
    },
    //===== 视频是不是真的在播 =====
    playing: function () {
        try {
            var v = this.video();
            if (!v) return false;
            if (v.paused) return false;
            if (v.ended) return false;
            if (typeof v.readyState === 'number' && v.readyState < 2) return false;
            return true;
        } catch (e) { return false; }
    },
    //===== 让播放器真的播起来 =====
    //  【v1.12.2 实测补充】真实页面上看到的是：
    //    顶层 <video> 存在，但 paused=true muted=false volume=1 currentTime=0 readyState=0
    //    → 浏览器按「有声自动播放」策略拦下了起播，官方页面自己的 playHandler 因此从不触发，
    //      watchTime 停在 0，官方心跳一条都没发出去。
    //    所以这里要做的是：**静音 + 主动 play()**，然后再谈接管时钟。
    ensurePlaying: function () {
        var v = this.video();
        if (!v) return false;
        if (this.playing()) { this._playTries = 0; return true; }
        try {
            if (v.paused && !v.ended) {
                try { v.muted = true; } catch (e0) { }
                try {
                    var p = v.play();
                    if (p && typeof p.catch === 'function') p.catch(function () { });
                } catch (e1) { }
                this._playTries++;
                if (this._playTries === 1) {
                    this.log('[视频] 播放器没有在播（浏览器默认拦下有声自动播放），已静音并请求播放', 'blue');
                } else if (this._playTries === 10) {
                    this.log('[视频] 播放器仍未起播（已尝试 10 次）：readyState=' + v.readyState +
                        ' networkState=' + v.networkState + ' —— 可能是视频源还没加载出来，先不心跳', 'orange');
                }
            }
        } catch (e) { }
        return false;
    },
    //===== 驱动一拍（1 秒一次，与官方节奏一致）=====
    drive: function () {
        try {
            if (!this._armed) return false;
            if (typeof liveAssist !== 'undefined' && liveAssist.enabled && !liveAssist.enabled()) {
                this.disarm();
                return false;
            }
            var now = Date.now();
            if (now - this._lastDrive < 900) return false;   // 1 秒一拍
            if (!this.playing()) {
                this.ensurePlaying();
                if (!this._logIdle) {
                    this._logIdle = true;
                    this.log('[视频] 播放器当前没有在播（暂停/未出帧），心跳不驱动 —— 不给「没看」的时间发上报', 'orange');
                }
                return false;
            }
            this._logIdle = false;
            this._lastDrive = now;
            this._driven++;
            //v1.12.3：接管在位标记 —— **只作诊断**（探针能看到「接管在不在位」），
            //   不再用来压制学习页的心跳。原因见本模块头：v1.12.2 用它压制，
            //   结果把唯一被验证会计分的脚本心跳换掉了（第二场 72 分钟只记 61 秒）。
            try { GM_setValue('unrivalLiveBeatAt', String(Date.now())); } catch (e3) { }
            //① 接管官方那个 1 秒定时器，避免两边重复计数
            try { if (_w.setT) { clearInterval(_w.setT); _w.setT = null; } } catch (e0) { }
            //② v1.12.3：**不再让官方那个 setFunction 发计分请求**。
            //   官方 setFunction 内部会 GET /saveTimePc（isStart=0/1）—— 那就是第二条心跳流，
            //   两条流同时发可能被服务端按两倍计分。
            //   arm() 里已经把官方 setFunction 换成「只加计数、不发请求」的替身，
            //   这里调用它只是**推进官方那条 watchTime 计数**（断点续看打点要用）。
            try {
                if (this._beatSuppressed) {
                    _w.setFunction();
                    this._wtPushed++;
                } else if (!this._logNoSuppress) {
                    this._logNoSuppress = true;
                    this.log('[视频] 没能抑制官方计分请求，本页不再推进官方心跳时钟 —— 避免两条心跳流同时发', 'orange');
                }
            } catch (e1) {
                if (!this._logFail) {
                    this._logFail = true;
                    this.log('[视频] 推进官方 watchTime 计数失败，本页不再驱动心跳：' + String(e1 && e1.message || e1), 'orange');
                }
                this.disarm();
                return false;
            }
            //③ 断点续看打点（官方 playHandler 里另一个 1 秒定时器；
            //   它的句柄官方没存下来 → 清不掉，只能由我们按同样的节奏补一次）
            try { if (typeof _w.handleWatchMomentJob === 'function') _w.handleWatchMomentJob(); } catch (e2) { }
            return true;
        } catch (e) { return false; }
    },
    //===== Worker 时钟（兜底；Worker 里的定时器一般不受后台节流）=====
    _startWorker: function () {
        var self = this;
        try {
            var src = 'setInterval(function(){ postMessage(1); }, 1000);';
            var blob = new Blob([src], { type: 'application/javascript' });
            var w = new Worker(URL.createObjectURL(blob));
            w.onmessage = function () { self.drive(); };
            this._worker = w;
            return true;
        } catch (e) {
            this._worker = null;
            return false;
        }
    },
    //===== 接管 =====
    //  【v1.12.2】失败时要**说清原因**，不能又一次静默不接管（v1.12.1 就是栽在这）。
    arm: function () {
        var self = this;
        try {
            if (this._armed) return true;
            if (!this.isPlayerPage()) return false;
            if (typeof liveAssist === 'undefined' || !liveAssist.enabled()) return false;
            var v = this.video();
            if (!v) { this._sayWait('接管等待中：页面里还没有 <video> 元素'); return false; }
            if (!this.hasOfficialBeat()) {
                this._sayWait('接管等待中：页面里还没找到官方心跳函数 setFunction');
                return false;
            }
            //v1.12.3：先把官方那条计分请求抑制掉，再接管时钟 ——
            //   顺序不能反：抑制不成功就不能推进官方心跳时钟，否则会多出一条心跳流。
            if (!this._suppressOfficialBeat()) {
                this._sayWait('接管等待中：没能抑制官方心跳函数 setFunction 的计分请求');
                return false;
            }
            this._armed = true;
            this._armedAt = Date.now();
            //⓪ 一接管就把官方那个 1 秒定时器停掉 —— 从此刻起由我们按同样节奏驱动
            //   （否则官方那个和我们的会各走各的，watchTime 会被数两次）
            try { if (_w.setT) { clearInterval(_w.setT); _w.setT = null; } } catch (e9) { }
            //① 媒体时钟：timeupdate 由媒体管线触发，不受后台定时器节流影响
            try {
                v.addEventListener('timeupdate', function () { self.drive(); }, false);
            } catch (e0) { }
            //② 可见性变化：切后台时若被暂停就静音续播
            try {
                document.addEventListener('visibilitychange', function () {
                    if (document.visibilityState === 'hidden') {
                        self.ensurePlaying();
                        self.drive();
                    }
                }, false);
            } catch (e1) { }
            //③ Worker 时钟 + ④ 主线程兜底
            if (!this._startWorker()) {
                try { this._timer = setInterval(function () { self.drive(); }, 1000); } catch (e2) { }
            }
            //⑤ 接管上就把播放器叫醒（否则官方 playHandler 不会触发，watchTime 永远是 0）
            this.ensurePlaying();
            if (!this._logArmed) {
                this._logArmed = true;
                this.log('[视频] 直播回放页已接管官方心跳计时（媒体时钟驱动，1 秒一拍，与官方节奏一致）', 'green');
            }
            return true;
        } catch (e) {
            this._sayWait('接管异常：' + String(e && e.message || e));
            return false;
        }
    },
    //===== 接管不上时把原因说出来（每种原因只说一次）=====
    _sayWait: function (why) {
        try {
            if (this._lastWhy === why) return;
            this._lastWhy = why;
            this._waitTries = (this._waitTries || 0) + 1;
            if (this._waitTries === 1 || this._waitTries % 20 === 0) {
                this.log('[视频] ' + why + '（第 ' + this._waitTries + ' 次尝试接管）', 'orange');
            }
        } catch (e) { }
    },
    //===== 解除接管 =====
    disarm: function () {
        try { if (this._worker) { this._worker.terminate(); this._worker = null; } } catch (e) { }
        try { if (this._timer) { clearInterval(this._timer); this._timer = null; } } catch (e1) { }
        //v1.12.3：解除接管时把官方 setFunction **还原**回去 ——
        //   否则用户自己手动看回放时官方页面也不再上报，等于把页面改坏了。
        try {
            if (this._beatSuppressed && this._origSetFunction && typeof _w !== 'undefined' && _w) {
                _w.setFunction = this._origSetFunction;
            }
        } catch (e2) { }
        this._beatSuppressed = false;
        this._armed = false;
        return true;
    },
    //===== 状态（给探针看）=====
    //  【v1.12.2】把「页面里到底有什么」一次性报出来，
    //    下次不用再靠猜：setFunction / myVid / streamName 在不在，一眼可见。
    state: function () {
        var out = [];
        try {
            out.push('直播接管=' + (this._armed ? '已接管' : '未接管') +
                ' 驱动次数=' + this._driven +
                ' 上次驱动=' + (this._lastDrive ? new Date(this._lastDrive).toLocaleTimeString() : '无') +
                ' 尝试接管=' + (this._tries || 0) + ' 次');
        } catch (e) { }
        //v1.12.3：官方计分请求是否已被抑制 + 官方 watchTime 推进次数（取证用）
        try {
            out.push('官方计分请求已抑制=' + (this._beatSuppressed ? '是' : '否') +
                ' 官方watchTime推进=' + (this._wtPushed || 0) + ' 次');
        } catch (e6) { }
        try {
            var v = this.video();
            out.push('接管页 video=' + (v ? ('paused=' + v.paused + ' muted=' + v.muted +
                ' currentTime=' + Math.floor(v.currentTime || 0) +
                ' readyState=' + v.readyState + ' networkState=' + v.networkState) : '未找到'));
        } catch (e1) { }
        try {
            out.push('接管页 watchTime=' + (typeof _w !== 'undefined' && _w ? String(_w.watchTime) : '（读不到）'));
        } catch (e2) { }
        try {
            out.push('页面函数 setFunction=' + (this.hasOfficialBeat() ? '有' : '无') +
                ' playHandler=' + (typeof _w !== 'undefined' && _w && typeof _w.playHandler === 'function' ? '有' : '无') +
                ' handleWatchMomentJob=' + (typeof _w !== 'undefined' && _w && typeof _w.handleWatchMomentJob === 'function' ? '有' : '无'));
        } catch (e3) { }
        try {
            out.push('页面参数 myVid=' + (typeof _w !== 'undefined' && _w && _w.myVid ? '有' : '无') +
                ' streamName=' + (typeof _w !== 'undefined' && _w && _w.streamName ? String(_w.streamName) : '无') +
                ' vdoid=' + (typeof _w !== 'undefined' && _w && _w.vdoid ? String(_w.vdoid) : '无'));
        } catch (e4) { }
        try {
            if (this._lastWhy) out.push('未接管原因=' + this._lastWhy);
        } catch (e5) { }
        return out.join('\n');
    },
    //===== 入口：不管当前是不是播放器页，都挂上重试 =====
    //  【v1.12.2 改这里的原因】v1.12.1 在 init() 里先问「现在是不是播放器页」，
    //    不是就直接 return —— 于是**一次机会都没有**（实测就是没接管上）。
    //    现在改成：无论何时都挂一个 500ms 的重试循环（最多约 60 秒），
    //    官方页面的脚本 / video.js 初始化得晚也没关系。
    init: function () {
        var self = this;
        try {
            var tryArm = function () {
                self._tries++;
                if (self.arm()) return true;
                if (self._tries > 120) return false;   // 约 60 秒
                setTimeout(tryArm, 500);
                return false;
            };
            setTimeout(tryArm, 300);
            //② 开关是后来才打开的 → 监听存储变化，立刻接管
            try {
                if (typeof GM_addValueChangeListener === 'function') {
                    GM_addValueChangeListener('unrivalLiveAssist', function (name, oldV, newV, remote) {
                        if (newV === '1') { self.arm(); } else { self.disarm(); }
                    });
                }
            } catch (e) { }
            return true;
        } catch (e) { return false; }
    }
};
try { livePlayer.init(); } catch (e) { console.log(e); }

// =============================================================================
// 【扩展 liveAssist：记住直播任务 + 开关一打开就能接管】
//
// 【为什么需要这段】
//   v1.12.0 的流程是「页面枚举任务点 → 发现 live → 调用 liveAssist.start()」。
//   问题有两个：
//     ① 开关没开时 start() 直接 return false 且**一声不吭** →
//        用户在面板里根本看不到「为什么没反应」，只看到任务列表写着「未支持的任务（live）」。
//     ② 枚举只在页面加载时做一次。用户是在**枚举之后**才打开的开关，
//        于是这一章永远不会被重新分派 —— 除非重载整页。
//   这里补上：start() 失败时把任务记下来并说明原因；retry() 可以随时重新接管，
//   面板保存开关后与点「开始/继续」时都会调一次 retry()。
// =============================================================================
(function () {
    var _origStart = null;
    var _origProbe = null;
    try {
        _origStart = liveAssist.start;
        _origProbe = liveAssist.probe;
    } catch (e) { return; }

    //—— 记住本页的直播任务（供 retry 使用）——
    try {
        liveAssist.remember = function (pageData, item) {
            try { this._pending = { pageData: pageData, item: item }; } catch (e) { }
            return true;
        };
    } catch (e0) { }

    //—— 包一层 start：开关没开时给出明确说法，并记住任务 ——
    try {
        liveAssist.start = function (pageData, item) {
            try {
                if (!liveAssist.enabled()) {
                    liveAssist.remember(pageData, item);
                    liveAssist.log('[运行] 直播任务点助手开关未打开：这一章的直播任务点暂不自动处理（在面板「附加功能」勾选「直播任务点助手」并保存后即可接管）', 'orange');
                    return false;
                }
            } catch (e) { }
            return _origStart.apply(this, arguments);
        };
    } catch (e1) { }

    //—— 重新接管：开关打开后 / 点「开始/继续」时调用 ——
    try {
        liveAssist.retry = function () {
            var self = this;
            try {
                if (!this.enabled()) return false;
                if (this._state) return true;          // 已经在跑
                if (!this._pending) return false;
                var pd = this._pending['pageData'];
                var it = this._pending['item'];
                if (!pd || !it) return false;
                var ok = _origStart.call(this, pd, it);
                if (!ok) return false;
                var name = '直播';
                try { name = (it['property'] && (it['property']['name'] || it['property']['title'])) || '直播'; } catch (e1) { }
                var jid = '';
                try { jid = String(it['jobid'] || ''); } catch (e2) { }
                try {
                    if (jid && typeof missionList !== 'undefined' && !missionList['m' + jid]) {
                        missionList['m' + jid] = {
                            'type': 'live', 'jobid': jid, 'name': name, 'done': false, 'running': true
                        };
                    }
                    var jl = _d.getElementById('joblist');
                    if (jl && String(jl.innerHTML).indexOf('[直播]') < 0) {
                        jl.innerHTML += `
                            <div class="panel panel-default">
                                <div class="panel-body">
                                    ` + '[直播]' + name + `
                                </div>
                            </div>`
                    }
                } catch (e3) { }
                //之前因为「未支持的任务」被暂停的，这里恢复运行
                try { if (typeof pauseCtl !== 'undefined' && pauseCtl) pauseCtl.set(false); } catch (e4) { }
                this.log('[运行] 已接管直播任务点：' + name + '（后台标签页播放，进度以服务端账本为准）', 'green');
                return true;
            } catch (e) { return false; }
        };
    } catch (e3) { }

    //—— 探针里补上接管状态 ——
    try {
        liveAssist.probe = function () {
            var base = '';
            try { base = _origProbe.apply(this, arguments); } catch (e) { base = ''; }
            var extra = '';
            try { extra = (typeof livePlayer !== 'undefined') ? livePlayer.state() : ''; } catch (e1) { }
            return base + (extra ? ('\n' + extra) : '');
        };
    } catch (e4) { }
})();
//==================== v1.12.3 直播播放页接管结束 ====================
    //==================== v1.8 翻章模式存储隔离开始 ====================
    // 【解决什么 —— 脚本「卡住不动」的根因】
    //   v1.5 的「暂停」功能是借上游的 jumpType=2（不跳转）实现的：
    //   暂停时把**运行时变量** jumpType 压成 2，恢复时再读回存储。
    //   问题出在面板「保存AI设置」那一步 —— 它把**运行时变量** jumpType
    //   直接写回了存储。于是：
    //     暂停中点一次「保存AI设置」 → 存储被写成 2
    //     → 之后点「继续」读回的也是 2 → 脚本永远停在当前章节
    //     → 日志一直打「所有任务处理完毕，用户设置为不跳转，脚本已结束运行」
    //   现场日志已坐实这条链：21:33:48 已处于暂停状态 → 21:33:55 已继续
    //   → 21:34:05 / 21:34:29 仍在打「用户设置为不跳转」。
    //
    // 【怎么改】
    //   把「用户真实设置」和「运行时状态」彻底分开：
    //     · 用户真实设置 → 独立存储键 unrivalJumpTypeReal
    //     · 运行时 jumpType → 只存在于内存，暂停时才被压成 2，永远不写回存储
    //   面板回填 / 保存设置 / 远程命令三处，一律读写 unrivalJumpTypeReal。
    //   老键 unrivaljumpType 保留为「镜像」：写入真实设置时同步一份，
    //   这样 v1.5 暂停模块里「读回 unrivaljumpType 恢复翻章模式」那条路径
    //   不用改也能拿到正确值（暂停模块是 v1.5 时期落的代码，不动它更安全）。
    //
    // 【一次性迁移】
    //   老键为 '2' 时无法区分「用户主动选的不跳转」与「被暂停功能污染」。
    //   按「遍历」恢复并打一条日志说明原因；用户若确实想要不跳转，
    //   在「AI答题设置」里改回即可 —— v1.8 之后改了就一定存得住。
    var jumpMode = {
        REAL_KEY: 'unrivalJumpTypeReal',
        LEGACY_KEY: 'unrivaljumpType',
        _note: '',
        //读用户真实设置（首次调用时做一次性迁移并修复被污染的旧值）
        get: function () {
            try {
                var v = String(GM_getValue(this.REAL_KEY, ''));
                if (v === '1' || v === '2') return v;
                // 迁移：老键只读一次
                var legacy = String(GM_getValue(this.LEGACY_KEY, '1'));
                var real = '1';
                if (legacy === '2') {
                    this._note = '[设置] 翻章模式存储已修复：旧版本的暂停功能把模式误写成「不跳转」，已恢复为「遍历」。若确实需要不跳转，在「答题设置」里改回即可（现在改了就存得住）。';
                }
                GM_setValue(this.REAL_KEY, real);
                try { GM_setValue(this.LEGACY_KEY, real); } catch (e2) { }
                return real;
            } catch (e) {
                return '1';
            }
        },
        //写用户真实设置：只碰存储，不动运行时变量（由调用方决定要不要同步运行时）
        set: function (v) {
            var real = (String(v) === '2') ? '2' : '1';
            try {
                GM_setValue(this.REAL_KEY, real);
                GM_setValue(this.LEGACY_KEY, real);
            } catch (e) { }
            return real;
        },
        //迁移提示延后到 logs 可用时再打（脚本刚启动那会儿 logs 还没建好）
        flushNote: function () {
            try {
                if (!this._note) return false;
                if (typeof logs == 'undefined' || !logs || !logs.addLog) return false;
                logs.addLog(this._note, 'orange');
                this._note = '';
                return true;
            } catch (e) {
                return false;
            }
        },
        start: function () {
            var self = this;
            var tries = 0;
            var wait = function () {
                tries++;
                if (self.flushNote()) return;
                if (tries < 30) setTimeout(wait, 500);
            };
            setTimeout(wait, 500);
        }
    };
    try {
        jumpMode.start();
    } catch (e) {
        console.log(e);
    }
    //==================== v1.8 翻章模式存储隔离结束 ====================
    var token = GM_getValue('tikutoken', ''), //v1.2：题库token改为在「AI答题设置」面板填写并存入ScriptCat存储（沿用上游5.0做法），只影响题库并发，不填也能答题
        jumpType = (jumpMode.get() === '2' ? 2 : 1), //v1.8：翻章模式改读独立键 unrivalJumpTypeReal（与运行时变量分离，暂停不再污染用户设置）；默认遍历模式(1)，并归一化掉旧版"智能模式(0)"——上游最新版已废弃智能模式（存在无限跳转/不跳转问题）
        disableMonitor = 0, // 0:无操作，1:解除多端学习监控，开启此功能后可以多端学习，不会被强制下线。
        accuracy = parseInt(GM_getValue('unrivalaccuracy', 80), 10), //v1.2：章节测试正确率百分比，可在面板配置（默认80；100意味着必须全对才提交，与自动答题的目标自相矛盾）
        randomDo = 1, //将0改为1，找不到答案的单选、多选、判断就会自动选【B、ABCD、错】，只在规定正确率不为100%时才生效
        backGround = 0, //是否对接超星挂机小助手，需要先安装对应脚本
        //-----------------------------------------------------------------------------------------------------
        autoLogin = 0, //掉线是否自动登录，1为自动登录，需要配置登录信息（仅支持手机号+密码登陆）
        phoneNumber = '', //自动登录的手机号，填写在单引号之间。
        password = '', //自动登录的密码，填写在单引号之间。
        //===== v1.1 AI 答题配置 =====
        aiEnable = 1, //0=只用题库，1=题库失败时降级到AI
        aiBaseUrl = '', //OpenAI兼容接口根地址，例如 https://api.deepseek.com/v1 （不要带 /chat/completions）
        aiModel = '', //模型名，例如 deepseek-chat
        aiKey = '', //API Key（也可在页面「AI答题设置」面板填写，面板保存的值优先）
        aiTimeout = 60000, //单次AI请求超时(毫秒)
        ctFailLimit = 3, //题库连续失败多少次后，本轮不再请求题库
        ctFailCooldown = 10 * 60 * 1000; //题库熔断时长(毫秒)，默认10分钟
    //-----------------------------------------------------------------------------------------------------
    var rate = (typeof window !== 'undefined' && window.unrivalGuardHooks) ? window.unrivalGuardHooks.forceRealTime(GM_getValue('unrivalrate', '1')) : GM_getValue('unrivalrate', '1'),
        ctUrl = 'https://cx.icodef.com/wyn-nb?v=4',
        getQueryVariable = (variable) => {
            let q = _l.search.substring(1),
                v = q.split("&"),
                r = false;
            for (let i = 0, l = v.length; i < l; i++) {
                let p = v[i].split("=");
                p[0] == variable && (r = p[1]);
            }
            return r;
        },
        getCookie = name => `; ${document.cookie}`.split(`; ${name}=`).pop().split(';').shift(),
        isCat = GM_info.scriptHandler == 'ScriptCat',
        _w = unsafeWindow,
        _d = _w.document,
        _l = _w.location,
        _p = _l.protocol,
        _h = _l.host,
        //isEdge = _w.navigator.userAgent.includes("Edg/"),
        isFf = _w.navigator.userAgent.includes("Firefox"),
        isMobile = _w.navigator.userAgent.includes("Android"),
        stop = false,
        handleImgs = (s) => {
            imgEs = s.match(/(<img([^>]*)>)/);
            if (imgEs) {
                for (let j = 0, k = imgEs.length; j < k; j++) {
                    let urls = imgEs[j].match(
                        /http[s]?:\/\/(?:[a-zA-Z]|[0-9]|[$-_@.&+]|[!*\(\),]|(?:%[0-9a-fA-F][0-9a-fA-F]))+/),
                        url;
                    if (urls) {
                        url = urls[0].replace(/http[s]?:\/\//, '');
                        s = s.replaceAll(imgEs[j], url);
                    }
                }
            }
            return s;
        },
        trim = (s) => {
            return handleImgs(s).replaceAll('javascript:void(0);', '').replaceAll("&nbsp;", '').replaceAll("，", ',').replaceAll(
                "。", '.').replaceAll("：", ':').replaceAll("；",
                    ';').replaceAll("？", '?').replaceAll("（", '(').replaceAll("）", ')').replaceAll("“", '"')
                .replaceAll("”", '"').replaceAll("！", '!').replaceAll("-", ' ').replace(/(<([^>]+)>)/ig, '')
                .replace(/^\s+/ig, '').replace(/\s+$/ig, '');
        },
        cVersion = 999,
        classId = getQueryVariable('clazzid') || getQueryVariable('clazzId') || getQueryVariable('classid') ||
            getQueryVariable('classId'),
        courseId = getQueryVariable('courseid') || getQueryVariable('courseId'),
        UID = getCookie('_uid') || getCookie('UID'),
        FID = getCookie('fid'),
        jq = _w.top.$ || _w.top.jQuery;
    //==================== v1.1 AI 答题模块 ====================
    //==================== v1.12.9 多 AI 供应商 ====================
    //  【为什么做】用户手里可能有多套 Key / 多家服务（MiniMax、DeepSeek、本机 CLIProxyAPI…），
    //  旧面板只有一套「Base URL / 模型 / Key」，换一套就得全改一遍，改错了旧的也找不回来。
    //  ⇒ 面板可保存多套供应商，下拉切换当前生效的那一套。
    //  【兼容】老的三个 GM 键（unrivalAiBaseUrl / unrivalAiModel / unrivalAiKey）继续写、继续读：
    //  保存时同步写入当前供应商的值 ⇒ 旧版本脚本、别的工具读到的仍是同一套。
    //  【密钥纪律】Key 只存在本机 ScriptCat 存储里，**不进源码、不进文档**。
    var aiProv = {
        KEY: 'unrivalAiProviders',        // JSON: [{id, name, baseUrl, model, key}]
        ACTIVE: 'unrivalAiProviderActive', // 当前生效的供应商 id
        list: function () {
            try {
                var raw = GM_getValue(this.KEY, '');
                var arr = raw ? JSON.parse(raw) : [];
                if (arr && arr.length) return arr;
            } catch (e) { }
            return [];
        },
        save: function (arr) {
            try { GM_setValue(this.KEY, JSON.stringify(arr || [])); } catch (e) { }
        },
        activeId: function () {
            try { return String(GM_getValue(this.ACTIVE, '') || ''); } catch (e) { return ''; }
        },
        setActive: function (id) {
            try { GM_setValue(this.ACTIVE, String(id || '')); } catch (e) { }
        },
        //当前生效的那一套（列表为空 ⇒ null ⇒ 退回老键）
        current: function () {
            var arr = this.list();
            if (!arr.length) return null;
            var id = this.activeId();
            for (var i = 0; i < arr.length; i++) {
                if (String(arr[i].id) === id) return arr[i];
            }
            return arr[0];
        },
        byId: function (id) {
            var arr = this.list();
            for (var i = 0; i < arr.length; i++) {
                if (String(arr[i].id) === String(id)) return arr[i];
            }
            return null;
        },
        newId: function () {
            return 'p' + (new Date()).getTime().toString(36);
        },
        //把老键里那套配置收编成第一个供应商（只在列表为空时做一次）
        adoptLegacy: function () {
            var arr = this.list();
            if (arr.length) return arr;
            var b = '', m = '', k = '';
            try {
                b = String(GM_getValue('unrivalAiBaseUrl', '') || '').trim();
                m = String(GM_getValue('unrivalAiModel', '') || '').trim();
                k = String(GM_getValue('unrivalAiKey', '') || '').trim();
            } catch (e) { }
            if (!b && !m && !k) return arr;
            arr = [{ id: 'p1', name: '默认', baseUrl: b, model: m, key: k }];
            this.save(arr);
            this.setActive('p1');
            return arr;
        }
    };
    //v1.12.9：AI 配置**优先取当前生效的供应商**（没有供应商时才退回老键）
    var _aiProvNow = aiProv.current();
    var aiState = {
        enable: (aiEnable == 1) && (GM_getValue('unrivalAiEnable', '1') == '1'),
        baseUrl: ((_aiProvNow && _aiProvNow.baseUrl) || (GM_getValue('unrivalAiBaseUrl', '') || aiBaseUrl || '')).toString().trim(),
        model: ((_aiProvNow && _aiProvNow.model) || (GM_getValue('unrivalAiModel', '') || aiModel || '')).toString().trim(),
        key: ((_aiProvNow && _aiProvNow.key) || (GM_getValue('unrivalAiKey', '') || aiKey || '')).toString().trim(),
        providerId: _aiProvNow ? String(_aiProvNow.id) : '',
        providerName: _aiProvNow ? String(_aiProvNow.name || '') : '',
        timeout: aiTimeout,
        ctFail: 0, //题库连续失败次数
        ctOffUntil: 0, //题库熔断截止时间戳
        ctOk: 0, //题库成功次数
        aiOk: 0, //AI成功次数
        aiFail: 0 //AI失败次数
    };
    var aiReload = function () {
        //v1.12.9：优先用当前生效的供应商；没有供应商才退回老键
        var _p = aiProv.current();
        aiState.enable = (aiEnable == 1) && (GM_getValue('unrivalAiEnable', '1') == '1');
        aiState.baseUrl = ((_p && _p.baseUrl) || (GM_getValue('unrivalAiBaseUrl', '') || aiBaseUrl || '')).toString().trim();
        aiState.model = ((_p && _p.model) || (GM_getValue('unrivalAiModel', '') || aiModel || '')).toString().trim();
        aiState.key = ((_p && _p.key) || (GM_getValue('unrivalAiKey', '') || aiKey || '')).toString().trim();
        aiState.providerId = _p ? String(_p.id) : '';
        aiState.providerName = _p ? String(_p.name || '') : '';
        try {
            var st = _d.getElementById('aiStatusText');
            if (st) {
                var _pfx = aiState.providerName ? ('当前供应商「' + aiState.providerName + '」：') : '';
                st.innerHTML = (aiState.baseUrl && aiState.model && aiState.key) ? (_pfx + '已配置：' + aiState.model + ' @ ' + aiState.baseUrl) : (_pfx + '未配置（退回纯题库模式）');
            }
        } catch (e) { }
    }
    //日志：章节页有logs；答题页运行在iframe里没有logs，改用 top.unrivalWorkInfo 传给章节页面板
    var aiLog = function (msg, color) {
        var hasLog = false;
        try {
            if (typeof logs != 'undefined' && logs && logs.addLog) {
                logs.addLog(msg, color || 'black');
                hasLog = true;
            }
        } catch (e) { }
        if (!hasLog) {
            try {
                _w.top.unrivalWorkInfo = msg;
            } catch (e) { }
        }
    }
    //===== 题库熔断（v1.6：状态持久化，跨翻章/刷新保持）=====
    //  以前 aiState.ctFail / aiState.ctOffUntil 只在内存里，脚本每翻一章就 reload 一次，
    //  状态清零 ⇒ 明明已经熔断，下一章又去请求题库、白跑三次。
    var ctLoadState = function () {
        try {
            aiState.ctFail = parseInt(GM_getValue('unrivalCtFail', '0'), 10) || 0;
            aiState.ctOffUntil = parseInt(GM_getValue('unrivalCtOffUntil', '0'), 10) || 0;
        } catch (e) { }
    }
    var ctSaveState = function () {
        try {
            GM_setValue('unrivalCtFail', String(aiState.ctFail));
            GM_setValue('unrivalCtOffUntil', String(aiState.ctOffUntil));
        } catch (e) { }
    }
    var ctDisabled = function () {
        return Date.now() < aiState.ctOffUntil;
    }
    var ctFail = function (reason) {
        aiState.ctFail++;
        ctSaveState();
        aiLog('[题库] 查题失败：' + reason + '，已连续失败 ' + aiState.ctFail + '/' + ctFailLimit + ' 次', 'orange');
        if (aiState.ctFail >= ctFailLimit && !ctDisabled()) {
            aiState.ctOffUntil = Date.now() + ctFailCooldown;
            ctSaveState();
            aiLog('[题库] 连续失败 ' + aiState.ctFail + ' 次，已熔断：接下来 ' + Math.round(ctFailCooldown / 60000) + ' 分钟内不再请求题库，直接改用 AI（熔断状态跨翻章保持）', 'red');
        }
    }
    var ctSuccess = function () {
        aiState.ctFail = 0;
        ctSaveState();
        aiState.ctOk++;
    }
    ctLoadState();
    //===== 按 DOM 顺序收集本题可点击选项（不依赖选项字母，也不依赖选项文字）=====
    var collectOptions = function (qu) {
        var out = [];
        try {
            var qid = (qu['questionid'] || '').replace('answer', '');
            var lis = _d.getElementsByTagName('li');
            for (var i = 0; i < lis.length; i++) {
                var ip = lis[i].getAttribute('id-param');
                if (ip == null || ip == '') continue;
                if (String(ip).replace('answer', '') != qid) continue;
                var em = lis[i].getElementsByTagName('em');
                var letter = '';
                if (em.length > 0 && em[0].getAttribute('id-param')) {
                    letter = em[0].getAttribute('id-param');
                }
                var val = lis[i].getAttribute('val-param') || '';
                var txt = (lis[i].innerText || lis[i].textContent || '').replace(/\s+/g, ' ').trim();
                out.push({ 'li': lis[i], 'letter': letter, 'val': val, 'text': txt });
            }
            //v1.4：旧结构没命中时，按新版超星作业页结构收集（.TiMu > ul.Zy_ulTop > li）
            if (out.length == 0 && qid) {
                var roots = _d.querySelectorAll('.TiMu');
                for (var r = 0; r < roots.length; r++) {
                    var rinputs = roots[r].querySelectorAll('input[name^=answer]');
                    var rhit = false;
                    for (var a = 0; a < rinputs.length; a++) {
                        var rnm = String(rinputs[a].getAttribute('name') || '');
                        if (rnm.replace(/^answer(check)?/, '') == qid) { rhit = true; break; }
                    }
                    if (!rhit) continue;
                    var nlis = roots[r].querySelectorAll('ul.Zy_ulTop li');
                    for (var n = 0; n < nlis.length; n++) {
                        var ninput = nlis[n].querySelector('input[type=radio],input[type=checkbox]');
                        var ntxtEl = nlis[n].querySelector('a.after');
                        var nraw = ntxtEl ? (ntxtEl.textContent || '') : (nlis[n].textContent || '');
                        var ntext = cxDecrypt.decryptText(nraw).replace(/\s+/g, ' ').trim();
                        out.push({ 'li': nlis[n], 'input': ninput, 'letter': ninput ? String(ninput.value || '') : '', 'val': '', 'text': ntext });
                    }
                    break;
                }
            }
        } catch (e) {
            console.log(e);
        }
        return out;
    }
    //===== 解析AI返回的选项序号 =====
    var parseAnswerIndex = function (text, max) {
        var out = [];
        if (!text) return out;
        var seg = text;
        var obj = null;
        try {
            var m = text.match(/\{[\s\S]*\}/);
            if (m) seg = m[0];
            obj = JSON.parse(seg);
        } catch (e) { obj = null; }
        var arr = null;
        if (obj) {
            arr = obj['answers'] != null ? obj['answers'] : (obj['answer'] != null ? obj['answer'] : (obj['options'] != null ? obj['options'] : null));
        }
        if (arr == null) {
            var m2 = text.match(/"(?:answers|answer)"\s*:\s*(\[[^\]]*\]|[0-9]+)/);
            if (m2) arr = m2[1];
        }
        if (arr == null) {
            var m3 = text.match(/\[([0-9\s,，]+)\]/);
            if (m3) arr = '[' + m3[1] + ']';
        }
        var nums = [];
        if (arr != null) {
            var raw = (typeof arr === 'string') ? arr : JSON.stringify(arr);
            raw = raw.replace(/^\s*\[/, '').replace(/\]\s*$/, '');
            var parts = raw.split(/[,，]/);
            for (var p = 0; p < parts.length; p++) {
                var one = parts[p].replace(/[^0-9\-]/g, '');
                if (one === '' || one === '-') continue;
                var v = parseInt(one, 10);
                if (!isNaN(v)) nums.push(v);
            }
        } else {
            //兜底：模型只回了一个裸序号（如 "2" 或 "答案是2"）
            var solo = text.trim().match(/^[^0-9]{0,6}([0-9]{1,2})[^0-9]{0,6}$/);
            if (solo) {
                var sv = parseInt(solo[1], 10);
                if (!isNaN(sv)) nums.push(sv);
            }
        }
        for (var i = 0; i < nums.length; i++) {
            if (nums[i] >= 1 && nums[i] <= max && out.indexOf(nums[i]) < 0) {
                out.push(nums[i]);
            }
        }
        return out;
    }
    //===== 调用AI（OpenAI兼容接口）=====
    var aiAsk = function (qu, cb) {
        if (!aiState.enable) {
            cb(null, 'AI未启用');
            return;
        }
        if (!aiState.baseUrl || !aiState.model || !aiState.key) {
            cb(null, 'AI接口未配置');
            return;
        }
        var opts = collectOptions(qu);
        if (opts.length == 0) {
            cb(null, '未能获取到本题选项');
            return;
        }
        var lines = [];
        for (var i = 0; i < opts.length; i++) {
            var t = (opts[i].text || '').replace(/^\s*[A-Ha-h]\s*[.、．)）:：]?\s*/, '');
            if (opts[i].val == 'true') t = '正确';
            else if (opts[i].val == 'false') t = '错误';
            lines.push((i + 1) + '. ' + t);
        }
        var payload = {
            'model': aiState.model,
            'temperature': 0,
            //v1.4.1：max_tokens 是"输出上限"而不是"预留额度"。
            //推理型模型（MiniMax-M3 / M3.1-Flash 的思考强制开启）会把思考token计入max_tokens，
            //300 会被思考吃光、content 返回空字符串（2026-11-24 实测 5 题里偶发 1 题失败）。
            //上限放大不增加开销（模型答完即停），只是不再被思考挤掉。
            'max_tokens': 8000,
            'messages': [{
                'role': 'system',
                'content': '你是一个严谨的考试答题助手。只输出一个JSON对象，不要解释，不要markdown代码块。格式：{"answers":[序号],"confidence":0.9}。answers是正确选项的序号数组（从1开始，按题目给出的选项顺序编号）；单选题和判断题只给一个序号，多选题可给多个；必须且只能使用给出的选项序号。'
            }, {
                'role': 'user',
                'content': '题型：' + qu['type'] + '\n题目：' + qu['question'] + '\n选项：\n' + lines.join('\n')
            }]
        };
        //v1.4.2：MiniMax M3 系列的思考无法关闭，且思考token计入max_tokens；
        //省略 reasoning_effort 时官方默认 max，思考可能直接吃满输出上限（finish_reason=length → content 为空）。
        //官方给的办法是"降低思考深度"而不是关闭思考，其 OpenAI 兼容协议用 reasoning_effort(low/medium/high/xhigh/max)控制。
        //其他厂商的 OpenAI 兼容层不认这个字段，所以只在 baseUrl 命中 minimax 时才带上。
        if (/minimax/i.test(aiState.baseUrl)) payload['reasoning_effort'] = 'low';
        GM_xmlhttpRequest({
            'method': 'POST',
            'headers': { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + aiState.key },
            'url': aiState.baseUrl.replace(/\/+$/, '') + '/chat/completions',
            'timeout': aiState.timeout,
            'data': JSON.stringify(payload),
            'onload': function (res) {
                var body = (res && res.responseText) ? res.responseText : '';
                var text = '';
                var fin = '';
                try {
                    var data = JSON.parse(body);
                    text = data.choices[0].message.content || '';
                    fin = data.choices[0].finish_reason || '';
                } catch (e) { }
                if (!text) {
                    try {
                        var cm = body.match(/"content"\s*:\s*"((?:[^"\\]|\\.)*)"/);
                        if (cm) text = JSON.parse('"' + cm[1] + '"');
                    } catch (e) { }
                }
                if (!text) {
                    cb(null, 'AI返回内容为空' + (fin ? '（finish_reason=' + fin + '：推理型模型的思考token可能占满了输出上限）' : ''));
                    return;
                }
                var idx = parseAnswerIndex(text, opts.length);
                if (idx.length == 0) {
                    cb(null, 'AI返回无法解析出选项序号');
                    return;
                }
                cb(idx, 'AI');
            },
            'onerror': function () {
                cb(null, 'AI请求失败');
            },
            'ontimeout': function () {
                cb(null, 'AI请求超时');
            }
        });
    }
    //===== 按序号点击选项 =====
    var applyByIndex = function (qu, idxs) {
        var opts = collectOptions(qu);
        if (opts.length == 0) return false;
        //v1.13.4：可选的「故意答错」（仅单选题；默认关 → 原样返回，行为不变）
        if (typeof window !== 'undefined' && window.unrivalGuardHooks) {
            idxs = window.unrivalGuardHooks.maybeWrong(qu, idxs, opts);
        }
        var clicked = 0;
        for (var i = 0; i < idxs.length; i++) {
            var k = idxs[i] - 1;
            if (k < 0 || k >= opts.length) continue;
            try {
                var el = opts[k].li;
                if (((el.getAttribute('class') || '').indexOf('cur')) < 0) {
                    el.click();
                }
                clicked++;
            } catch (e) { }
        }
        if (clicked > 0) {
            questionNum -= 1;
        }
        return clicked > 0;
    }
    //===== 随机兜底（沿用原脚本 randomDo 规则：randomDo==1 且 accuracy<100 时生效；不计入已作答题数）=====
    var randomFallback = function (qu) {
        if (randomDo != 1 || accuracy >= 100) return false;
        var opts = collectOptions(qu);
        if (opts.length == 0) return false;
        var pick = [];
        if (qu['type'] == '单选题') {
            pick = [Math.min(2, opts.length)];
        } else if (qu['type'] == '多选题') {
            for (var i = 0; i < opts.length; i++) pick.push(i + 1);
        } else {
            pick = [opts.length];
        }
        for (var j = 0; j < pick.length; j++) {
            try {
                var el = opts[pick[j] - 1].li;
                if (((el.getAttribute('class') || '').indexOf('cur')) < 0) el.click();
            } catch (e) { }
        }
        return true;
    }
    //===== AI 作答入口（alreadyCounted=true 表示 busyThread 已由调用方扣减）=====
    var aiDoWork = function (qu, alreadyCounted) {
        aiAsk(qu, function (idxs, err) {
            if (!idxs || idxs.length == 0) {
                aiState.aiFail++;
                aiLog('[AI] 答题失败：' + (err || '未知原因') + ' ｜题目：' + qu['question'], 'red');
                randomFallback(qu);
                if (!alreadyCounted) busyThread -= 1;
                return;
            }
            aiState.aiOk++;
            var ok = applyByIndex(qu, idxs);
            aiLog('[AI] 作答完成：' + qu['question'] + ' → 选 [' + idxs.join(',') + ']' + (ok ? '' : '（选项点击失败）'), 'green');
            if (!alreadyCounted) busyThread -= 1;
        });
    }
    //===== AI 连通性测试 =====
    var aiTest = function (cb) {
        if (!aiState.baseUrl || !aiState.model || !aiState.key) {
            cb(false, '配置不完整');
            return;
        }
        GM_xmlhttpRequest({
            'method': 'POST',
            'headers': { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + aiState.key },
            'url': aiState.baseUrl.replace(/\/+$/, '') + '/chat/completions',
            'timeout': aiState.timeout,
            'data': JSON.stringify({ 'model': aiState.model, 'temperature': 0, 'max_tokens': 512, 'messages': [{ 'role': 'user', 'content': '只回复两个字：正常' }] }),
            'onload': function (res) {
                //v1.12.9：失败时把**服务端给的文案**也带出来（状态码 + 错误码/文案）
                var _ok = (res.status >= 200 && res.status < 300);
                var _msg = _ok ? ('HTTP ' + res.status)
                    : ((typeof aiErrorText === 'function') ? aiErrorText(res.status, res.responseText) : ('HTTP ' + res.status));
                cb(_ok, _msg);
            },
            'onerror': function () {
                cb(false, '网络错误（检查Base URL与Key）');
            },
            'ontimeout': function () {
                cb(false, '请求超时');
            }
        });
    }
    //==================== v1.4 超星加密字体解密（自包含实现）====================
    // 【为什么必须解密】
    //   超星把题干/选项用自定义字体（@font-face font-cxsecret）加密显示：
    //   DOM 里的文字是乱码，例如 "蒝栗腐败问题慁慃挑战" 实际是 "面对腐败问题严峻挑战"。
    //   不还原就既查不到题库、也让 AI 读不懂题目 —— 这是"题库命中率低"的隐藏主因。
    // 【v1.2 的问题】
    //   v1.2 只移植了"调用逻辑"，却没带上 Typr(字体解析)/md5/字形映射表这三样依赖，
    //   于是 decrypt() 永远在 "TyprRef 或 md5Ref 不存在" 处返回 false —— 字体解密是死代码。
    // 【v1.4 的做法】
    //   全部依赖内联进脚本：
    //     · Typr + md5（上游 @require 的同款库，见 src/assets/typr-md5.min.js）
    //     · 字形映射表（上游 @resource 的 table 2.0，打包成 base64，见 src/assets/font-table-2.0.json）
    //   算法与上游一致：md5(JSON.stringify(glyphPath)).slice(24) → 查表 → 标准 Unicode 码点。
    //   2026-11-24 在真实超星作业页（/mooc-ans/work/doHomeWorkNew）实测：
    //   本页 40 个加密字符全部命中，题干与选项还原正确。
    //
    // 注意：解密只在"读取文本"时按需进行，**不改写页面 DOM** ——
    //   选项 <li> 里含有 input，改 innerHTML 会把选项控件一起删掉。
        //---- 内联 Typr(字体解析) + md5（上游 @require 同款库，MIT）----
    var Typr={parse:function(r){var e=function(r,e,a,t){Typr.B;var n=Typr.T,o={cmap:n.cmap,head:n.head,hhea:n.hhea,maxp:n.maxp,hmtx:n.hmtx,name:n.name,"OS/2":n.OS2,post:n.post,loca:n.loca,kern:n.kern,glyf:n.glyf,"CFF ":n.CFF,"SVG ":n.SVG},i={_data:r,_index:e,_offset:a};for(var s in o){var d=Typr.findTable(r,s,a);if(d){var u=d[0],h=t[u];null==h&&(h=o[s].parseTab(r,u,d[1],i)),i[s]=t[u]=h}}return i},a=Typr.B,t=new Uint8Array(r),n={};if("ttcf"==a.readASCII(t,0,4)){var o=4;a.readUshort(t,o);o+=2;a.readUshort(t,o);o+=2;var i=a.readUint(t,o);o+=4;for(var s=[],d=0;d<i;d++){var u=a.readUint(t,o);o+=4,s.push(e(t,d,u,n))}return s}return[e(t,0,0,n)]},findTable:function(r,e,a){for(var t=Typr.B,n=t.readUshort(r,a+4),o=a+12,i=0;i<n;i++){var s=t.readASCII(r,o,4),d=(t.readUint(r,o+4),t.readUint(r,o+8)),u=t.readUint(r,o+12);if(s==e)return[d,u];o+=16}return null},T:{}};Typr.B={readFixed:function(r,e){return(r[e]<<8|r[e+1])+(r[e+2]<<8|r[e+3])/65540},readF2dot14:function(r,e){return Typr.B.readShort(r,e)/16384},readInt:function(r,e){var a=Typr.B.t.uint8;return a[0]=r[e+3],a[1]=r[e+2],a[2]=r[e+1],a[3]=r[e],Typr.B.t.int32[0]},readInt8:function(r,e){return Typr.B.t.uint8[0]=r[e],Typr.B.t.int8[0]},readShort:function(r,e){var a=Typr.B.t.uint8;return a[1]=r[e],a[0]=r[e+1],Typr.B.t.int16[0]},readUshort:function(r,e){return r[e]<<8|r[e+1]},writeUshort:function(r,e,a){r[e]=a>>8&255,r[e+1]=255&a},readUshorts:function(r,e,a){for(var t=[],n=0;n<a;n++){var o=Typr.B.readUshort(r,e+2*n);t.push(o)}return t},readUint:function(r,e){var a=Typr.B.t.uint8;return a[3]=r[e],a[2]=r[e+1],a[1]=r[e+2],a[0]=r[e+3],Typr.B.t.uint32[0]},writeUint:function(r,e,a){r[e]=a>>24&255,r[e+1]=a>>16&255,r[e+2]=a>>8&255,r[e+3]=a>>0&255},readUint64:function(r,e){return 4294967296*Typr.B.readUint(r,e)+Typr.B.readUint(r,e+4)},readASCII:function(r,e,a){for(var t="",n=0;n<a;n++)t+=String.fromCharCode(r[e+n]);return t},writeASCII:function(r,e,a){for(var t=0;t<a.length;t++)r[e+t]=a.charCodeAt(t)},readUnicode:function(r,e,a){for(var t="",n=0;n<a;n++){var o=r[e++]<<8|r[e++];t+=String.fromCharCode(o)}return t},_tdec:(typeof window!=="undefined"&&window.TextDecoder?new window.TextDecoder:(typeof TextDecoder!=="undefined"?new TextDecoder:null)),readUTF8:function(r,e,a){var t=Typr.B._tdec;return t&&0==e&&a==r.length?t.decode(r):Typr.B.readASCII(r,e,a)},readBytes:function(r,e,a){for(var t=[],n=0;n<a;n++)t.push(r[e+n]);return t},readASCIIArray:function(r,e,a){for(var t=[],n=0;n<a;n++)t.push(String.fromCharCode(r[e+n]));return t},t:function(){var r=new ArrayBuffer(8);return{buff:r,int8:new Int8Array(r),uint8:new Uint8Array(r),int16:new Int16Array(r),uint16:new Uint16Array(r),int32:new Int32Array(r),uint32:new Uint32Array(r)}}()},Typr.T.CFF={parseTab:function(r,e,a){var t=Typr.B,n=Typr.T.CFF;(r=new Uint8Array(r.buffer,e,a))[e=0],r[++e],r[++e],r[++e];e++;var o=[];e=n.readIndex(r,e,o);for(var i=[],s=0;s<o.length-1;s++)i.push(t.readASCII(r,e+o[s],o[s+1]-o[s]));e+=o[o.length-1];var d=[];e=n.readIndex(r,e,d);var u=[];for(s=0;s<d.length-1;s++)u.push(n.readDict(r,e+d[s],e+d[s+1]));e+=d[d.length-1];var h=u[0],p=[];e=n.readIndex(r,e,p);var f=[];for(s=0;s<p.length-1;s++)f.push(t.readASCII(r,e+p[s],p[s+1]-p[s]));if(e+=p[p.length-1],n.readSubrs(r,e,h),h.CharStrings&&(h.CharStrings=n.readBytes(r,h.CharStrings)),h.ROS){e=h.FDArray;var l=[];e=n.readIndex(r,e,l),h.FDArray=[];for(s=0;s<l.length-1;s++){var v=n.readDict(r,e+l[s],e+l[s+1]);n._readFDict(r,v,f),h.FDArray.push(v)}e+=l[l.length-1],e=h.FDSelect,h.FDSelect=[];var y=r[e];if(e++,3!=y)throw y;var c=t.readUshort(r,e);e+=2;for(s=0;s<c+1;s++)h.FDSelect.push(t.readUshort(r,e),r[e+2]),e+=3}return h.charset&&(h.charset=n.readCharset(r,h.charset,h.CharStrings.length)),n._readFDict(r,h,f),h},_readFDict:function(r,e,a){var t,n=Typr.T.CFF;for(var o in e.Private&&(t=e.Private[1],e.Private=n.readDict(r,t,t+e.Private[0]),e.Private.Subrs&&n.readSubrs(r,t+e.Private.Subrs,e.Private)),e)-1!=["FamilyName","FontName","FullName","Notice","version","Copyright"].indexOf(o)&&(e[o]=a[e[o]-426+35])},readSubrs:function(r,e,a){a.Subrs=Typr.T.CFF.readBytes(r,e);var t,n=a.Subrs.length+1;t=n<1240?107:n<33900?1131:32768,a.Bias=t},readBytes:function(r,e){Typr.B;var a=[];e=Typr.T.CFF.readIndex(r,e,a);for(var t=[],n=a.length-1,o=r.byteOffset+e,i=0;i<n;i++){var s=a[i];t.push(new Uint8Array(r.buffer,o+s,a[i+1]-s))}return t},tableSE:[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,52,53,54,55,56,57,58,59,60,61,62,63,64,65,66,67,68,69,70,71,72,73,74,75,76,77,78,79,80,81,82,83,84,85,86,87,88,89,90,91,92,93,94,95,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,96,97,98,99,100,101,102,103,104,105,106,107,108,109,110,0,111,112,113,114,0,115,116,117,118,119,120,121,122,0,123,0,124,125,126,127,128,129,130,131,0,132,133,0,134,135,136,137,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,138,0,139,0,0,0,0,140,141,142,143,0,0,0,0,0,144,0,0,0,145,0,0,146,147,148,149,0,0,0,0],glyphByUnicode:function(r,e){for(var a=0;a<r.charset.length;a++)if(r.charset[a]==e)return a;return-1},glyphBySE:function(r,e){return e<0||e>255?-1:Typr.T.CFF.glyphByUnicode(r,Typr.T.CFF.tableSE[e])},readCharset:function(r,e,a){var t=Typr.B,n=[".notdef"],o=r[e];if(e++,0==o)for(var i=0;i<a;i++){var s=t.readUshort(r,e);e+=2,n.push(s)}else{if(1!=o&&2!=o)throw"error: format: "+o;for(;n.length<a;){s=t.readUshort(r,e);e+=2;var d=0;1==o?(d=r[e],e++):(d=t.readUshort(r,e),e+=2);for(i=0;i<=d;i++)n.push(s),s++}}return n},readIndex:function(r,e,a){var t=Typr.B,n=t.readUshort(r,e)+1,o=r[e+=2];if(e++,1==o)for(var i=0;i<n;i++)a.push(r[e+i]);else if(2==o)for(i=0;i<n;i++)a.push(t.readUshort(r,e+2*i));else if(3==o)for(i=0;i<n;i++)a.push(16777215&t.readUint(r,e+3*i-1));else if(4==o)for(i=0;i<n;i++)a.push(t.readUint(r,e+4*i));else if(1!=n)throw"unsupported offset size: "+o+", count: "+n;return(e+=n*o)-1},getCharString:function(r,e,a){var t=Typr.B,n=r[e],o=r[e+1],i=(r[e+2],r[e+3],r[e+4],1),s=null,d=null;n<=20&&(s=n,i=1),12==n&&(s=100*n+o,i=2),21<=n&&n<=27&&(s=n,i=1),28==n&&(d=t.readShort(r,e+1),i=3),29<=n&&n<=31&&(s=n,i=1),32<=n&&n<=246&&(d=n-139,i=1),247<=n&&n<=250&&(d=256*(n-247)+o+108,i=2),251<=n&&n<=254&&(d=256*-(n-251)-o-108,i=2),255==n&&(d=t.readInt(r,e+1)/65535,i=5),a.val=null!=d?d:"o"+s,a.size=i},readCharString:function(r,e,a){for(var t=e+a,n=Typr.B,o=[];e<t;){var i=r[e],s=r[e+1],d=(r[e+2],r[e+3],r[e+4],1),u=null,h=null;i<=20&&(u=i,d=1),12==i&&(u=100*i+s,d=2),19!=i&&20!=i||(u=i,d=2),21<=i&&i<=27&&(u=i,d=1),28==i&&(h=n.readShort(r,e+1),d=3),29<=i&&i<=31&&(u=i,d=1),32<=i&&i<=246&&(h=i-139,d=1),247<=i&&i<=250&&(h=256*(i-247)+s+108,d=2),251<=i&&i<=254&&(h=256*-(i-251)-s-108,d=2),255==i&&(h=n.readInt(r,e+1)/65535,d=5),o.push(null!=h?h:"o"+u),e+=d}return o},readDict:function(r,e,a){for(var t=Typr.B,n={},o=[];e<a;){var i=r[e],s=r[e+1],d=(r[e+2],r[e+3],r[e+4],1),u=null,h=null;if(28==i&&(h=t.readShort(r,e+1),d=3),29==i&&(h=t.readInt(r,e+1),d=5),32<=i&&i<=246&&(h=i-139,d=1),247<=i&&i<=250&&(h=256*(i-247)+s+108,d=2),251<=i&&i<=254&&(h=256*-(i-251)-s-108,d=2),255==i)throw h=t.readInt(r,e+1)/65535,d=5,"unknown number";if(30==i){var p=[];for(d=1;;){var f=r[e+d];d++;var l=f>>4,v=15&f;if(15!=l&&p.push(l),15!=v&&p.push(v),15==v)break}for(var y="",c=[0,1,2,3,4,5,6,7,8,9,".","e","e-","reserved","-","endOfNumber"],S=0;S<p.length;S++)y+=c[p[S]];h=parseFloat(y)}if(i<=21)if(u=["version","Notice","FullName","FamilyName","Weight","FontBBox","BlueValues","OtherBlues","FamilyBlues","FamilyOtherBlues","StdHW","StdVW","escape","UniqueID","XUID","charset","Encoding","CharStrings","Private","Subrs","defaultWidthX","nominalWidthX"][i],d=1,12==i)u=["Copyright","isFixedPitch","ItalicAngle","UnderlinePosition","UnderlineThickness","PaintType","CharstringType","FontMatrix","StrokeWidth","BlueScale","BlueShift","BlueFuzz","StemSnapH","StemSnapV","ForceBold","","","LanguageGroup","ExpansionFactor","initialRandomSeed","SyntheticBase","PostScript","BaseFontName","BaseFontBlend","","","","","","","ROS","CIDFontVersion","CIDFontRevision","CIDFontType","CIDCount","UIDBase","FDArray","FDSelect","FontName"][s],d=2;null!=u?(n[u]=1==o.length?o[0]:o,o=[]):o.push(h),e+=d}return n}},Typr.T.cmap={parseTab:function(r,e,a){var t={tables:[],ids:{},off:e};r=new Uint8Array(r.buffer,e,a);e=0;var n=Typr.B,o=n.readUshort,i=Typr.T.cmap,s=(o(r,e),o(r,e+=2));e+=2;for(var d=[],u=0;u<s;u++){var h=o(r,e),p=o(r,e+=2);e+=2;var f=n.readUint(r,e);e+=4;var l="p"+h+"e"+p,v=d.indexOf(f);if(-1==v){v=t.tables.length;var y={};d.push(f);var c=y.format=o(r,f);0==c?y=i.parse0(r,f,y):4==c?y=i.parse4(r,f,y):6==c?y=i.parse6(r,f,y):12==c&&(y=i.parse12(r,f,y)),t.tables.push(y)}if(null!=t.ids[l])throw"multiple tables for one platform+encoding";t.ids[l]=v}return t},parse0:function(r,e,a){var t=Typr.B;e+=2;var n=t.readUshort(r,e);e+=2;t.readUshort(r,e);e+=2,a.map=[];for(var o=0;o<n-6;o++)a.map.push(r[e+o]);return a},parse4:function(r,e,a){var t=Typr.B,n=t.readUshort,o=t.readUshorts,i=e,s=n(r,e+=2),d=(n(r,e+=2),n(r,e+=2));e+=2;var u=d>>>1;a.searchRange=n(r,e),e+=2,a.entrySelector=n(r,e),e+=2,a.rangeShift=n(r,e),e+=2,a.endCount=o(r,e,u),e+=2*u,e+=2,a.startCount=o(r,e,u),e+=2*u,a.idDelta=[];for(var h=0;h<u;h++)a.idDelta.push(t.readShort(r,e)),e+=2;return a.idRangeOffset=o(r,e,u),e+=2*u,a.glyphIdArray=o(r,e,i+s-e>>>1),a},parse6:function(r,e,a){var t=Typr.B;e+=2;t.readUshort(r,e);e+=2;t.readUshort(r,e);e+=2,a.firstCode=t.readUshort(r,e),e+=2;var n=t.readUshort(r,e);e+=2,a.glyphIdArray=[];for(var o=0;o<n;o++)a.glyphIdArray.push(t.readUshort(r,e)),e+=2;return a},parse12:function(r,e,a){var t=Typr.B.readUint,n=(t(r,e+=4),t(r,e+=4),3*t(r,e+=4));e+=4;for(var o=a.groups=new Uint32Array(n),i=0;i<n;i+=3)o[i]=t(r,e+(i<<2)),o[i+1]=t(r,e+(i<<2)+4),o[i+2]=t(r,e+(i<<2)+8);return a}},Typr.T.glyf={parseTab:function(r,e,a,t){for(var n=[],o=t.maxp.numGlyphs,i=0;i<o;i++)n.push(null);return n},_parseGlyf:function(r,e){var a=Typr.B,t=r._data,n=r.loca;if(n[e]==n[e+1])return null;var o=Typr.findTable(t,"glyf",r._offset)[0]+n[e],i={};if(i.noc=a.readShort(t,o),o+=2,i.xMin=a.readShort(t,o),o+=2,i.yMin=a.readShort(t,o),o+=2,i.xMax=a.readShort(t,o),o+=2,i.yMax=a.readShort(t,o),o+=2,i.xMin>=i.xMax||i.yMin>=i.yMax)return null;if(i.noc>0){i.endPts=[];for(var s=0;s<i.noc;s++)i.endPts.push(a.readUshort(t,o)),o+=2;var d=a.readUshort(t,o);if(o+=2,t.length-o<d)return null;i.instructions=a.readBytes(t,o,d),o+=d;var u=i.endPts[i.noc-1]+1;i.flags=[];for(s=0;s<u;s++){var h=t[o];if(o++,i.flags.push(h),0!=(8&h)){var p=t[o];o++;for(var f=0;f<p;f++)i.flags.push(h),s++}}i.xs=[];for(s=0;s<u;s++){var l=0!=(2&i.flags[s]),v=0!=(16&i.flags[s]);l?(i.xs.push(v?t[o]:-t[o]),o++):v?i.xs.push(0):(i.xs.push(a.readShort(t,o)),o+=2)}i.ys=[];for(s=0;s<u;s++){l=0!=(4&i.flags[s]),v=0!=(32&i.flags[s]);l?(i.ys.push(v?t[o]:-t[o]),o++):v?i.ys.push(0):(i.ys.push(a.readShort(t,o)),o+=2)}var y=0,c=0;for(s=0;s<u;s++)y+=i.xs[s],c+=i.ys[s],i.xs[s]=y,i.ys[s]=c}else{var S;i.parts=[];do{S=a.readUshort(t,o),o+=2;var T={m:{a:1,b:0,c:0,d:1,tx:0,ty:0},p1:-1,p2:-1};if(i.parts.push(T),T.glyphIndex=a.readUshort(t,o),o+=2,1&S){var U=a.readShort(t,o);o+=2;var g=a.readShort(t,o);o+=2}else{U=a.readInt8(t,o);o++;g=a.readInt8(t,o);o++}2&S?(T.m.tx=U,T.m.ty=g):(T.p1=U,T.p2=g),8&S?(T.m.a=T.m.d=a.readF2dot14(t,o),o+=2):64&S?(T.m.a=a.readF2dot14(t,o),o+=2,T.m.d=a.readF2dot14(t,o),o+=2):128&S&&(T.m.a=a.readF2dot14(t,o),o+=2,T.m.b=a.readF2dot14(t,o),o+=2,T.m.c=a.readF2dot14(t,o),o+=2,T.m.d=a.readF2dot14(t,o),o+=2)}while(32&S);if(256&S){var m=a.readUshort(t,o);o+=2,i.instr=[];for(s=0;s<m;s++)i.instr.push(t[o]),o++}}return i}},Typr.T.head={parseTab:function(r,e,a){var t=Typr.B,n={};t.readFixed(r,e);e+=4,n.fontRevision=t.readFixed(r,e),e+=4;t.readUint(r,e);e+=4;t.readUint(r,e);return e+=4,n.flags=t.readUshort(r,e),e+=2,n.unitsPerEm=t.readUshort(r,e),e+=2,n.created=t.readUint64(r,e),e+=8,n.modified=t.readUint64(r,e),e+=8,n.xMin=t.readShort(r,e),e+=2,n.yMin=t.readShort(r,e),e+=2,n.xMax=t.readShort(r,e),e+=2,n.yMax=t.readShort(r,e),e+=2,n.macStyle=t.readUshort(r,e),e+=2,n.lowestRecPPEM=t.readUshort(r,e),e+=2,n.fontDirectionHint=t.readShort(r,e),e+=2,n.indexToLocFormat=t.readShort(r,e),e+=2,n.glyphDataFormat=t.readShort(r,e),e+=2,n}},Typr.T.hhea={parseTab:function(r,e,a){var t=Typr.B,n={};t.readFixed(r,e);e+=4;for(var o=["ascender","descender","lineGap","advanceWidthMax","minLeftSideBearing","minRightSideBearing","xMaxExtent","caretSlopeRise","caretSlopeRun","caretOffset","res0","res1","res2","res3","metricDataFormat","numberOfHMetrics"],i=0;i<o.length;i++){var s=o[i],d="advanceWidthMax"==s||"numberOfHMetrics"==s?t.readUshort:t.readShort;n[s]=d(r,e+2*i)}return n}},Typr.T.hmtx={parseTab:function(r,e,a,t){for(var n=Typr.B,o=[],i=[],s=t.maxp.numGlyphs,d=t.hhea.numberOfHMetrics,u=0,h=0,p=0;p<d;)u=n.readUshort(r,e+(p<<2)),h=n.readShort(r,e+(p<<2)+2),o.push(u),i.push(h),p++;for(;p<s;)o.push(u),i.push(h),p++;return{aWidth:o,lsBearing:i}}},Typr.T.kern={parseTab:function(r,e,a,t){var n=Typr.B,o=Typr.T.kern;if(1==n.readUshort(r,e))return o.parseV1(r,e,a,t);var i=n.readUshort(r,e+2);e+=4;for(var s={glyph1:[],rval:[]},d=0;d<i;d++){e+=2;a=n.readUshort(r,e);e+=2;var u=n.readUshort(r,e);e+=2;var h=u>>>8;0==(h&=15)&&(e=o.readFormat0(r,e,s))}return s},parseV1:function(r,e,a,t){var n=Typr.B,o=Typr.T.kern,i=(n.readFixed(r,e),n.readUint(r,e+4));e+=8;for(var s={glyph1:[],rval:[]},d=0;d<i;d++){n.readUint(r,e);e+=4;var u=n.readUshort(r,e);e+=2;n.readUshort(r,e);e+=2,0==(255&u)&&(e=o.readFormat0(r,e,s))}return s},readFormat0:function(r,e,a){var t=Typr.B,n=t.readUshort,o=-1,i=n(r,e);n(r,e+2),n(r,e+4),n(r,e+6);e+=8;for(var s=0;s<i;s++){var d=n(r,e),u=n(r,e+=2);e+=2;var h=t.readShort(r,e);e+=2,d!=o&&(a.glyph1.push(d),a.rval.push({glyph2:[],vals:[]}));var p=a.rval[a.rval.length-1];p.glyph2.push(u),p.vals.push(h),o=d}return e}},Typr.T.loca={parseTab:function(r,e,a,t){var n=Typr.B,o=[],i=t.head.indexToLocFormat,s=t.maxp.numGlyphs+1;if(0==i)for(var d=0;d<s;d++)o.push(n.readUshort(r,e+(d<<1))<<1);if(1==i)for(d=0;d<s;d++)o.push(n.readUint(r,e+(d<<2)));return o}},Typr.T.maxp={parseTab:function(r,e,a){var t=Typr.B,n=t.readUshort,o={};t.readUint(r,e);return e+=4,o.numGlyphs=n(r,e),e+=2,o}},Typr.T.name={parseTab:function(r,e,a){var t=Typr.B,n={};t.readUshort(r,e);e+=2;var o=t.readUshort(r,e);e+=2;t.readUshort(r,e);for(var i=["copyright","fontFamily","fontSubfamily","ID","fullName","version","postScriptName","trademark","manufacturer","designer","description","urlVendor","urlDesigner","licence","licenceURL","---","typoFamilyName","typoSubfamilyName","compatibleFull","sampleText","postScriptCID","wwsFamilyName","wwsSubfamilyName","lightPalette","darkPalette"],s=e+=2,d=t.readUshort,u=0;u<o;u++){var h=d(r,e),p=d(r,e+=2),f=d(r,e+=2),l=d(r,e+=2),v=d(r,e+=2),y=d(r,e+=2);e+=2;var c,S=s+12*o+y;0==h||3==h&&0==p?c=t.readUnicode(r,S,v/2):0==p?c=t.readASCII(r,S,v):1==p||3==p||4==p||10==p?c=t.readUnicode(r,S,v/2):1==h?(c=t.readASCII(r,S,v),console.log("reading unknown MAC encoding "+p+" as ASCII")):(console.log("unknown encoding "+p+", platformID: "+h),c=t.readASCII(r,S,v));var T="p"+h+","+f.toString(16);null==n[T]&&(n[T]={}),n[T][i[l]]=c,n[T]._lang=f}var U,g="postScriptName";for(var m in n)if(null!=n[m][g]&&1033==n[m]._lang)return n[m];for(var m in n)if(null!=n[m][g]&&0==n[m]._lang)return n[m];for(var m in n)if(null!=n[m][g]&&3084==n[m]._lang)return n[m];for(var m in n)if(null!=n[m][g])return n[m];for(var m in n){U=n[m];break}return console.log("returning name table with languageID "+U._lang),null==U[g]&&null!=U.ID&&(U[g]=U.ID),U}},Typr.T.OS2={parseTab:function(r,e,a){var t=Typr.B.readUshort(r,e);e+=2;var n=Typr.T.OS2,o={};if(0==t)n.version0(r,e,o);else if(1==t)n.version1(r,e,o);else if(2==t||3==t||4==t)n.version2(r,e,o);else{if(5!=t)throw"unknown OS/2 table version: "+t;n.version5(r,e,o)}return o},version0:function(r,e,a){var t=Typr.B;return a.xAvgCharWidth=t.readShort(r,e),e+=2,a.usWeightClass=t.readUshort(r,e),e+=2,a.usWidthClass=t.readUshort(r,e),e+=2,a.fsType=t.readUshort(r,e),e+=2,a.ySubscriptXSize=t.readShort(r,e),e+=2,a.ySubscriptYSize=t.readShort(r,e),e+=2,a.ySubscriptXOffset=t.readShort(r,e),e+=2,a.ySubscriptYOffset=t.readShort(r,e),e+=2,a.ySuperscriptXSize=t.readShort(r,e),e+=2,a.ySuperscriptYSize=t.readShort(r,e),e+=2,a.ySuperscriptXOffset=t.readShort(r,e),e+=2,a.ySuperscriptYOffset=t.readShort(r,e),e+=2,a.yStrikeoutSize=t.readShort(r,e),e+=2,a.yStrikeoutPosition=t.readShort(r,e),e+=2,a.sFamilyClass=t.readShort(r,e),e+=2,a.panose=t.readBytes(r,e,10),e+=10,a.ulUnicodeRange1=t.readUint(r,e),e+=4,a.ulUnicodeRange2=t.readUint(r,e),e+=4,a.ulUnicodeRange3=t.readUint(r,e),e+=4,a.ulUnicodeRange4=t.readUint(r,e),e+=4,a.achVendID=t.readASCII(r,e,4),e+=4,a.fsSelection=t.readUshort(r,e),e+=2,a.usFirstCharIndex=t.readUshort(r,e),e+=2,a.usLastCharIndex=t.readUshort(r,e),e+=2,a.sTypoAscender=t.readShort(r,e),e+=2,a.sTypoDescender=t.readShort(r,e),e+=2,a.sTypoLineGap=t.readShort(r,e),e+=2,a.usWinAscent=t.readUshort(r,e),e+=2,a.usWinDescent=t.readUshort(r,e),e+=2},version1:function(r,e,a){var t=Typr.B;return e=Typr.T.OS2.version0(r,e,a),a.ulCodePageRange1=t.readUint(r,e),e+=4,a.ulCodePageRange2=t.readUint(r,e),e+=4},version2:function(r,e,a){var t=Typr.B,n=t.readUshort;return e=Typr.T.OS2.version1(r,e,a),a.sxHeight=t.readShort(r,e),e+=2,a.sCapHeight=t.readShort(r,e),e+=2,a.usDefault=n(r,e),e+=2,a.usBreak=n(r,e),e+=2,a.usMaxContext=n(r,e),e+=2},version5:function(r,e,a){var t=Typr.B.readUshort;return e=Typr.T.OS2.version2(r,e,a),a.usLowerOpticalPointSize=t(r,e),e+=2,a.usUpperOpticalPointSize=t(r,e),e+=2}},Typr.T.post={parseTab:function(r,e,a){var t=Typr.B,n={};return n.version=t.readFixed(r,e),e+=4,n.italicAngle=t.readFixed(r,e),e+=4,n.underlinePosition=t.readShort(r,e),e+=2,n.underlineThickness=t.readShort(r,e),e+=2,n}},Typr.T.SVG={parseTab:function(r,e,a){var t=Typr.B,n={entries:[]},o=e;t.readUshort(r,e);e+=2;var i=t.readUint(r,e);e+=4;t.readUint(r,e);e+=4,e=i+o;var s=t.readUshort(r,e);e+=2;for(var d=0;d<s;d++){var u=t.readUshort(r,e);e+=2;var h=t.readUshort(r,e);e+=2;var p=t.readUint(r,e);e+=4;var f=t.readUint(r,e);e+=4;for(var l=new Uint8Array(r.buffer,o+p+i,f),v=t.readUTF8(l,0,l.length),y=u;y<=h;y++)n.entries[y]=v}return n}};
;

/**
 * Minified by jsDelivr using Terser v5.10.0.
 * Original file: /gh/photopea/Typr.js@f4fcdeb8014edc75ab7296bd85ac9cde8cb30489/src/Typr.U.js
 *
 * Do NOT use SRI with dynamically generated files! More information: https://www.jsdelivr.com/using-sri-with-dynamic-files
 */
Typr.U={shape:function(t,e,r){for(var s=function(t,e,r,s){var n=e[r],a=e[r+1],h=t.kern;if(h){var o=h.glyph1.indexOf(n);if(-1!=o){var f=h.rval[o].glyph2.indexOf(a);if(-1!=f)return[0,0,h.rval[o].vals[f],0]}}return[0,0,0,0]},n=[],a=0;a<e.length;a++){var h=e.codePointAt(a);h>65535&&a++,n.push(Typr.U.codeToGlyph(t,h))}var o=[];for(a=0;a<n.length;a++){var f=s(t,n,a),i=n[a],l=t.hmtx.aWidth[i]+f[2];o.push({g:i,cl:a,dx:0,dy:0,ax:l,ay:0}),l}return o},shapeToPath:function(t,e,r){for(var s={cmds:[],crds:[]},n=0,a=0,h=0;h<e.length;h++){for(var o=e[h],f=Typr.U.glyphToPath(t,o.g),i=f.crds,l=0;l<i.length;l+=2)s.crds.push(i[l]+n+o.dx),s.crds.push(i[l+1]+a+o.dy);r&&s.cmds.push(r);for(l=0;l<f.cmds.length;l++)s.cmds.push(f.cmds[l]);var c=s.cmds.length;r&&0!=c&&"X"!=s.cmds[c-1]&&s.cmds.push("X"),n+=o.ax,a+=o.ay}return{cmds:s.cmds,crds:s.crds}},codeToGlyph:function(t,e){for(var r=t.cmap,s=-1,n=["p3e10","p0e4","p3e1","p1e0","p0e3","p0e1"],a=0;a<n.length;a++)if(null!=r.ids[n[a]]){s=r.ids[n[a]];break}if(-1==s)throw"no familiar platform and encoding!";var h=function(t,e,r){for(var s=0,n=Math.floor(t.length/e);s+1!=n;){var a=s+(n-s>>>1);t[a*e]<=r?s=a:n=a}return s*e},o=r.tables[s],f=o.format,i=-1;if(0==f)i=e>=o.map.length?0:o.map[e];else if(4==f){var l=-1,c=o.endCount;if(e>c[c.length-1]?l=-1:c[l=h(c,1,e)]<e&&l++,-1==l)i=0;else if(e<o.startCount[l])i=0;else{i=65535&(0!=o.idRangeOffset[l]?o.glyphIdArray[e-o.startCount[l]+(o.idRangeOffset[l]>>1)-(o.idRangeOffset.length-l)]:e+o.idDelta[l])}}else if(6==f){var u=e-o.firstCode,d=o.glyphIdArray;i=u<0||u>=d.length?0:d[u]}else{if(12!=f)throw"unknown cmap table format "+o.format;var v=o.groups;e>v[v.length-2]?i=0:(v[a=h(v,3,e)]<=e&&e<=v[a+1]&&(i=v[a+2]+(e-v[a])),-1==i&&(i=0))}var p=t["SVG "],g=t.loca;return 0==i||null!=t["CFF "]||null!=p&&null!=p.entries[i]||g[i]!=g[i+1]||-1!=[9,10,11,12,13,32,133,160,5760,8232,8233,8239,12288,6158,8203,8204,8205,8288,65279].indexOf(e)||8192<=e&&e<=8202||(i=0),i},glyphToPath:function(t,e){var r={cmds:[],crds:[]},s=t["SVG "],n=t["CFF "],a=Typr.U;if(s&&s.entries[e]){var h=s.entries[e];null!=h&&("string"==typeof h&&(h=a.SVG.toPath(h),s.entries[e]=h),r=h)}else if(n){var o=n.Private,f={x:0,y:0,stack:[],nStems:0,haveWidth:!1,width:o?o.defaultWidthX:0,open:!1};if(n.ROS){for(var i=0;n.FDSelect[i+2]<=e;)i+=2;o=n.FDArray[n.FDSelect[i+1]].Private}a._drawCFF(n.CharStrings[e],f,n,o,r)}else t.glyf&&a._drawGlyf(e,t,r);return{cmds:r.cmds,crds:r.crds}},_drawGlyf:function(t,e,r){var s=e.glyf[t];null==s&&(s=e.glyf[t]=Typr.T.glyf._parseGlyf(e,t)),null!=s&&(s.noc>-1?Typr.U._simpleGlyph(s,r):Typr.U._compoGlyph(s,e,r))},_simpleGlyph:function(t,e){for(var r=Typr.U.P,s=0;s<t.noc;s++){for(var n=0==s?0:t.endPts[s-1]+1,a=t.endPts[s],h=n;h<=a;h++){var o=h==n?a:h-1,f=h==a?n:h+1,i=1&t.flags[h],l=1&t.flags[o],c=1&t.flags[f],u=t.xs[h],d=t.ys[h];if(h==n)if(i){if(!l){r.MoveTo(e,u,d);continue}r.MoveTo(e,t.xs[o],t.ys[o])}else l?r.MoveTo(e,t.xs[o],t.ys[o]):r.MoveTo(e,Math.floor(.5*(t.xs[o]+u)),Math.floor(.5*(t.ys[o]+d)));i?l&&r.LineTo(e,u,d):c?r.qCurveTo(e,u,d,t.xs[f],t.ys[f]):r.qCurveTo(e,u,d,Math.floor(.5*(u+t.xs[f])),Math.floor(.5*(d+t.ys[f])))}r.ClosePath(e)}},_compoGlyph:function(t,e,r){for(var s=0;s<t.parts.length;s++){var n={cmds:[],crds:[]},a=t.parts[s];Typr.U._drawGlyf(a.glyphIndex,e,n);for(var h=a.m,o=0;o<n.crds.length;o+=2){var f=n.crds[o],i=n.crds[o+1];r.crds.push(f*h.a+i*h.b+h.tx),r.crds.push(f*h.c+i*h.d+h.ty)}for(o=0;o<n.cmds.length;o++)r.cmds.push(n.cmds[o])}},pathToSVG:function(t,e){var r=t.cmds,s=t.crds;null==e&&(e=5);for(var n=[],a=0,h={M:2,L:2,Q:4,C:6},o=0;o<r.length;o++){var f=r[o],i=a+(h[f]?h[f]:0);for(n.push(f);a<i;){var l=s[a++];n.push(parseFloat(l.toFixed(e))+(a==i?"":" "))}}return n.join("")},SVGToPath:function(t){var e={cmds:[],crds:[]};return Typr.U.SVG.svgToPath(t,e),{cmds:e.cmds,crds:e.crds}},pathToContext:function(t,e){for(var r=0,s=t.cmds,n=t.crds,a=0;a<s.length;a++){var h=s[a];"M"==h?(e.moveTo(n[r],n[r+1]),r+=2):"L"==h?(e.lineTo(n[r],n[r+1]),r+=2):"C"==h?(e.bezierCurveTo(n[r],n[r+1],n[r+2],n[r+3],n[r+4],n[r+5]),r+=6):"Q"==h?(e.quadraticCurveTo(n[r],n[r+1],n[r+2],n[r+3]),r+=4):"#"==h.charAt(0)?(e.beginPath(),e.fillStyle=h):"Z"==h?e.closePath():"X"==h&&e.fill()}},P:{MoveTo:function(t,e,r){t.cmds.push("M"),t.crds.push(e,r)},LineTo:function(t,e,r){t.cmds.push("L"),t.crds.push(e,r)},CurveTo:function(t,e,r,s,n,a,h){t.cmds.push("C"),t.crds.push(e,r,s,n,a,h)},qCurveTo:function(t,e,r,s,n){t.cmds.push("Q"),t.crds.push(e,r,s,n)},ClosePath:function(t){t.cmds.push("Z")}},_drawCFF:function(t,e,r,s,n){for(var a=e.stack,h=e.nStems,o=e.haveWidth,f=e.width,i=e.open,l=0,c=e.x,u=e.y,d=0,v=0,p=0,g=0,m=0,y=0,T=0,C=0,b=0,_=0,M=Typr.T.CFF,x=Typr.U.P,P=s.nominalWidthX,w={val:0,size:0};l<t.length;){M.getCharString(t,l,w);var S=w.val;if(l+=w.size,"o1"==S||"o18"==S)a.length%2!=0&&!o&&(f=a.shift()+P),h+=a.length>>1,a.length=0,o=!0;else if("o3"==S||"o23"==S){a.length%2!=0&&!o&&(f=a.shift()+P),h+=a.length>>1,a.length=0,o=!0}else if("o4"==S)a.length>1&&!o&&(f=a.shift()+P,o=!0),i&&x.ClosePath(n),u+=a.pop(),x.MoveTo(n,c,u),i=!0;else if("o5"==S)for(;a.length>0;)c+=a.shift(),u+=a.shift(),x.LineTo(n,c,u);else if("o6"==S||"o7"==S)for(var F=a.length,A="o6"==S,U=0;U<F;U++){var G=a.shift();A?c+=G:u+=G,A=!A,x.LineTo(n,c,u)}else if("o8"==S||"o24"==S){F=a.length;for(var L=0;L+6<=F;)d=c+a.shift(),v=u+a.shift(),p=d+a.shift(),g=v+a.shift(),c=p+a.shift(),u=g+a.shift(),x.CurveTo(n,d,v,p,g,c,u),L+=6;"o24"==S&&(c+=a.shift(),u+=a.shift(),x.LineTo(n,c,u))}else{if("o11"==S)break;if("o1234"==S||"o1235"==S||"o1236"==S||"o1237"==S)"o1234"==S&&(v=u,p=(d=c+a.shift())+a.shift(),_=g=v+a.shift(),y=g,C=u,c=(T=(m=(b=p+a.shift())+a.shift())+a.shift())+a.shift(),x.CurveTo(n,d,v,p,g,b,_),x.CurveTo(n,m,y,T,C,c,u)),"o1235"==S&&(d=c+a.shift(),v=u+a.shift(),p=d+a.shift(),g=v+a.shift(),b=p+a.shift(),_=g+a.shift(),m=b+a.shift(),y=_+a.shift(),T=m+a.shift(),C=y+a.shift(),c=T+a.shift(),u=C+a.shift(),a.shift(),x.CurveTo(n,d,v,p,g,b,_),x.CurveTo(n,m,y,T,C,c,u)),"o1236"==S&&(d=c+a.shift(),v=u+a.shift(),p=d+a.shift(),_=g=v+a.shift(),y=g,T=(m=(b=p+a.shift())+a.shift())+a.shift(),C=y+a.shift(),c=T+a.shift(),x.CurveTo(n,d,v,p,g,b,_),x.CurveTo(n,m,y,T,C,c,u)),"o1237"==S&&(d=c+a.shift(),v=u+a.shift(),p=d+a.shift(),g=v+a.shift(),b=p+a.shift(),_=g+a.shift(),m=b+a.shift(),y=_+a.shift(),T=m+a.shift(),C=y+a.shift(),Math.abs(T-c)>Math.abs(C-u)?c=T+a.shift():u=C+a.shift(),x.CurveTo(n,d,v,p,g,b,_),x.CurveTo(n,m,y,T,C,c,u));else if("o14"==S){if(a.length>0&&!o&&(f=a.shift()+r.nominalWidthX,o=!0),4==a.length){var k=a.shift(),O=a.shift(),V=a.shift(),W=a.shift(),B=M.glyphBySE(r,V),I=M.glyphBySE(r,W);Typr.U._drawCFF(r.CharStrings[B],e,r,s,n),e.x=k,e.y=O,Typr.U._drawCFF(r.CharStrings[I],e,r,s,n)}i&&(x.ClosePath(n),i=!1)}else if("o19"==S||"o20"==S){a.length%2!=0&&!o&&(f=a.shift()+P),h+=a.length>>1,a.length=0,o=!0,l+=h+7>>3}else if("o21"==S)a.length>2&&!o&&(f=a.shift()+P,o=!0),u+=a.pop(),c+=a.pop(),i&&x.ClosePath(n),x.MoveTo(n,c,u),i=!0;else if("o22"==S)a.length>1&&!o&&(f=a.shift()+P,o=!0),c+=a.pop(),i&&x.ClosePath(n),x.MoveTo(n,c,u),i=!0;else if("o25"==S){for(;a.length>6;)c+=a.shift(),u+=a.shift(),x.LineTo(n,c,u);d=c+a.shift(),v=u+a.shift(),p=d+a.shift(),g=v+a.shift(),c=p+a.shift(),u=g+a.shift(),x.CurveTo(n,d,v,p,g,c,u)}else if("o26"==S)for(a.length%2&&(c+=a.shift());a.length>0;)d=c,v=u+a.shift(),c=p=d+a.shift(),u=(g=v+a.shift())+a.shift(),x.CurveTo(n,d,v,p,g,c,u);else if("o27"==S)for(a.length%2&&(u+=a.shift());a.length>0;)v=u,p=(d=c+a.shift())+a.shift(),g=v+a.shift(),c=p+a.shift(),u=g,x.CurveTo(n,d,v,p,g,c,u);else if("o10"==S||"o29"==S){var q="o10"==S?s:r;if(0==a.length)console.log("error: empty stack");else{var Q=a.pop(),X=q.Subrs[Q+q.Bias];e.x=c,e.y=u,e.nStems=h,e.haveWidth=o,e.width=f,e.open=i,Typr.U._drawCFF(X,e,r,s,n),c=e.x,u=e.y,h=e.nStems,o=e.haveWidth,f=e.width,i=e.open}}else if("o30"==S||"o31"==S){var D=a.length,E=(L=0,"o31"==S);for(L+=D-(F=-3&D);L<F;)E?(v=u,p=(d=c+a.shift())+a.shift(),u=(g=v+a.shift())+a.shift(),F-L==5?(c=p+a.shift(),L++):c=p,E=!1):(d=c,v=u+a.shift(),p=d+a.shift(),g=v+a.shift(),c=p+a.shift(),F-L==5?(u=g+a.shift(),L++):u=g,E=!0),x.CurveTo(n,d,v,p,g,c,u),L+=4}else{if("o"==(S+"").charAt(0))throw console.log("Unknown operation: "+S,t),S;a.push(S)}}}e.x=c,e.y=u,e.nStems=h,e.haveWidth=o,e.width=f,e.open=i},SVG:function(){var t={getScale:function(t){return Math.sqrt(Math.abs(t[0]*t[3]-t[1]*t[2]))},translate:function(e,r,s){t.concat(e,[1,0,0,1,r,s])},rotate:function(e,r){t.concat(e,[Math.cos(r),-Math.sin(r),Math.sin(r),Math.cos(r),0,0])},scale:function(e,r,s){t.concat(e,[r,0,0,s,0,0])},concat:function(t,e){var r=t[0],s=t[1],n=t[2],a=t[3],h=t[4],o=t[5];t[0]=r*e[0]+s*e[2],t[1]=r*e[1]+s*e[3],t[2]=n*e[0]+a*e[2],t[3]=n*e[1]+a*e[3],t[4]=h*e[0]+o*e[2]+e[4],t[5]=h*e[1]+o*e[3]+e[5]},invert:function(t){var e=t[0],r=t[1],s=t[2],n=t[3],a=t[4],h=t[5],o=e*n-r*s;t[0]=n/o,t[1]=-r/o,t[2]=-s/o,t[3]=e/o,t[4]=(s*h-n*a)/o,t[5]=(r*a-e*h)/o},multPoint:function(t,e){var r=e[0],s=e[1];return[r*t[0]+s*t[2]+t[4],r*t[1]+s*t[3]+t[5]]},multArray:function(t,e){for(var r=0;r<e.length;r+=2){var s=e[r],n=e[r+1];e[r]=s*t[0]+n*t[2]+t[4],e[r+1]=s*t[1]+n*t[3]+t[5]}}};function e(t,e,r){for(var s=[],n=0,a=0,h=0;;){var o=t.indexOf(e,a),f=t.indexOf(r,a);if(-1==o&&-1==f)break;-1==f||-1!=o&&o<f?(0==h&&(s.push(t.slice(n,o).trim()),n=o+1),h++,a=o+1):(-1==o||-1!=f&&f<o)&&(0==--h&&(s.push(t.slice(n,f).trim()),n=f+1),a=f+1)}return s}function r(r){for(var n=e(r,"(",")"),a=[1,0,0,1,0,0],h=0;h<n.length;h+=2){var o=a;a=s(n[h],n[h+1]),t.concat(a,o)}return a}function s(e,r){for(var s=[1,0,0,1,0,0],n=!0,a=0;a<r.length;a++){var h=r.charAt(a);","==h||" "==h?n=!0:"."==h?(n||(r=r.slice(0,a)+","+r.slice(a),a++),n=!1):"-"==h&&a>0&&"e"!=r[a-1]&&(r=r.slice(0,a)+" "+r.slice(a),a++,n=!0)}if(r=r.split(/\s*[\s,]\s*/).map(parseFloat),"translate"==e)1==r.length?t.translate(s,r[0],0):t.translate(s,r[0],r[1]);else if("scale"==e)1==r.length?t.scale(s,r[0],r[0]):t.scale(s,r[0],r[1]);else if("rotate"==e){var o=0,f=0;1!=r.length&&(o=r[1],f=r[2]),t.translate(s,-o,-f),t.rotate(s,-Math.PI*r[0]/180),t.translate(s,o,f)}else"matrix"==e?s=r:console.log("unknown transform: ",e);return s}function n(e,s,a){for(var o=0;o<e.length;o++){var f=e[o],i=f.tagName,l=f.getAttribute("fill");if(null==l&&(l=a),"g"==i){var c={crds:[],cmds:[]};n(f.children,c,l);var u=f.getAttribute("transform");if(u){var d=r(u);t.multArray(d,c.crds)}s.crds=s.crds.concat(c.crds),s.cmds=s.cmds.concat(c.cmds)}else if("path"==i||"circle"==i||"ellipse"==i){var v;if(s.cmds.push(l||"#000000"),"path"==i&&(v=f.getAttribute("d")),"circle"==i||"ellipse"==i){for(var p=[0,0,0,0],g=["cx","cy","rx","ry","r"],m=0;m<5;m++){var y=f.getAttribute(g[m]);y&&(y=parseFloat(y),m<4?p[m]=y:p[2]=p[3]=y)}var T=p[0],C=p[1],b=p[2],_=p[3];v=["M",T-b,C,"a",b,_,0,1,0,2*b,0,"a",b,_,0,1,0,2*-b,0].join(" ")}h(v,s),s.cmds.push("X")}else"defs"==i||console.log(i,f)}}function a(t,e,r){for(var s=e;s<t.length&&"string"!=typeof t[s];)s+=r;return(s-e)/r}function h(t,e){for(var r=function(t){for(var e=[],r=0,s=!1,n="",a="";r<t.length;){var h=t.charCodeAt(r),o=t.charAt(r);r++;var f=48<=h&&h<=57||"."==o||"-"==o||"e"==o||"E"==o;s?"-"==o&&"e"!=a||"."==o&&-1!=n.indexOf(".")?(e.push(parseFloat(n)),n=o):f?n+=o:(e.push(parseFloat(n)),","!=o&&" "!=o&&e.push(o),s=!1):f?(n=o,s=!0):","!=o&&" "!=o&&e.push(o),a=o}return s&&e.push(parseFloat(n)),e}(t),s=0,n=0,h=0,o=0,f=0,i=e.crds.length,l={M:2,L:2,H:1,V:1,T:2,S:4,A:7,Q:4,C:6},c=e.cmds,u=e.crds;s<r.length;){var d=r[s];s++;var v=d.toUpperCase();if("Z"==v)c.push("Z"),n=o,h=f;else for(var p=a(r,s,l[v]),g=0;g<p;g++){1==g&&"M"==v&&(d=d==v?"L":"l",v="L");var m=0,y=0;if(d!=v&&(m=n,y=h),"M"==v)n=m+r[s++],h=y+r[s++],c.push("M"),u.push(n,h),o=n,f=h;else if("L"==v)n=m+r[s++],h=y+r[s++],c.push("L"),u.push(n,h);else if("H"==v)n=m+r[s++],c.push("L"),u.push(n,h);else if("V"==v)h=y+r[s++],c.push("L"),u.push(n,h);else if("Q"==v){var T=m+r[s++],C=y+r[s++],b=m+r[s++],_=y+r[s++];c.push("Q"),u.push(T,C,b,_),n=b,h=_}else if("T"==v){T=n+n-u[P=Math.max(u.length-2,i)],C=h+h-u[P+1],b=m+r[s++],_=y+r[s++];c.push("Q"),u.push(T,C,b,_),n=b,h=_}else if("C"==v){T=m+r[s++],C=y+r[s++],b=m+r[s++],_=y+r[s++];var M=m+r[s++],x=y+r[s++];c.push("C"),u.push(T,C,b,_,M,x),n=M,h=x}else if("S"==v){var P;T=n+n-u[P=Math.max(u.length-("C"==c[c.length-1]?4:2),i)],C=h+h-u[P+1],b=m+r[s++],_=y+r[s++],M=m+r[s++],x=y+r[s++];c.push("C"),u.push(T,C,b,_,M,x),n=M,h=x}else if("A"==v){T=n,C=h;var w=r[s++],S=r[s++],F=r[s++]*(Math.PI/180),A=r[s++],U=r[s++];b=m+r[s++],_=y+r[s++];if(b==n&&_==h&&0==w&&0==S)continue;var G=(T-b)/2,L=(C-_)/2,k=Math.cos(F),O=Math.sin(F),V=k*G+O*L,W=-O*G+k*L,B=w*w,I=S*S,q=V*V,Q=W*W,X=(B*I-B*Q-I*q)/(B*Q+I*q),D=(A!=U?1:-1)*Math.sqrt(Math.max(X,0)),E=D*(w*W)/S,H=S*V*-D/w,R=k*E-O*H+(T+b)/2,Z=O*E+k*H+(C+_)/2,z=function(t,e,r,s){var n=(t*r+e*s)/(Math.sqrt(t*t+e*e)*Math.sqrt(r*r+s*s));return(t*s-e*r>=0?1:-1)*Math.acos(Math.max(-1,Math.min(1,n)))},N=(V-E)/w,j=(W-H)/S,J=z(1,0,N,j),K=z(N,j,(-V-E)/w,(-W-H)/S);!function(t,e,r,s,n,a,h){var o=function(t,e){var r=Math.sin(e),s=Math.cos(e),n=(e=t[0],t[1]),a=t[2],h=t[3];t[0]=e*s+n*r,t[1]=-e*r+n*s,t[2]=a*s+h*r,t[3]=-a*r+h*s},f=function(t,e){for(var r=0;r<e.length;r+=2){var s=e[r],n=e[r+1];e[r]=t[0]*s+t[2]*n+t[4],e[r+1]=t[1]*s+t[3]*n+t[5]}},i=function(t,e){for(var r=0;r<e.length;r++)t.push(e[r])};if(h)for(;a>n;)a-=2*Math.PI;else for(;a<n;)a+=2*Math.PI;var l=(a-n)/4,c=Math.cos(l/2),u=-Math.sin(l/2),d=(4-c)/3,v=0==u?u:(1-c)*(3-c)/(3*u),p=[d,v,d,-v,c,-u],g={cmds:["C","C","C","C"],crds:p.slice(0)},m=[1,0,0,1,0,0];o(m,-l);for(var y=0;y<3;y++)f(m,p),i(g.crds,p);o(m,l/2-n),m[0]*=s,m[1]*=s,m[2]*=s,m[3]*=s,m[4]=e,m[5]=r,f(m,g.crds),f(t.ctm,g.crds),function(t,e){i(t.cmds,e.cmds),i(t.crds,e.crds)}(t.pth,g)}({pth:e,ctm:[w*k,w*O,-S*O,S*k,R,Z]},0,0,1,J,J+(K%=2*Math.PI),0==U),n=b,h=_}else console.log("Unknown SVG command "+d)}}}return{cssMap:function(t){for(var r=e(t,"{","}"),s={},n=0;n<r.length;n+=2)for(var a=r[n].split(","),h=0;h<a.length;h++){var o=a[h].trim();null==s[o]&&(s[o]=""),s[o]+=r[n+1]}return s},readTrnf:r,svgToPath:h,toPath:function(t){var e={cmds:[],crds:[]};if(null==t)return e;var r=(new DOMParser).parseFromString(t,"image/svg+xml").getElementsByTagName("svg")[0],s=r.getAttribute("viewBox");s=s?s.trim().split(" ").map(parseFloat):[0,0,1e3,1e3],n(r.children,e);for(var a=0;a<e.crds.length;a+=2){var h=e.crds[a],o=e.crds[a+1];h-=s[0],o=-(o-=s[1]),e.crds[a]=h,e.crds[a+1]=o}return e}}}(),initHB:function(t,e){var r=function(t){var e=0;return 0==(4294967168&t)?e=1:0==(4294965248&t)?e=2:0==(4294901760&t)?e=3:0==(4292870144&t)&&(e=4),e},s=new window.TextEncoder("utf8");fetch(t).then((function(t){return t.arrayBuffer()})).then((function(t){return WebAssembly.instantiate(t)})).then((function(t){console.log("HB ready");var n=t.instance.exports,a=n.memory;a.grow(700);var h,o,f,i,l,c=new Uint8Array(a.buffer),u=new Uint32Array(a.buffer),d=new Int32Array(a.buffer);Typr.U.shapeHB=function(t,e,a){var v=t._data,p=t.name.postScriptName;h!=p&&(null!=o&&(n.hb_blob_destroy(o),n.free(f),n.hb_face_destroy(i),n.hb_font_destroy(l)),f=n.malloc(v.byteLength),c.set(v,f),o=n.hb_blob_create(f,v.byteLength,2,0,0),i=n.hb_face_create(o,0),l=n.hb_font_create(i),h=p);var g=n.hb_buffer_create(),m=s.encode(e),y=m.length,T=n.malloc(y);c.set(m,T),n.hb_buffer_add_utf8(g,T,y,0,y),n.free(T),n.hb_buffer_set_direction(g,a?4:5),n.hb_buffer_guess_segment_properties(g),n.hb_shape(l,g,0,0);var C=function(t){for(var e=n.hb_buffer_get_length(t),r=[],s=n.hb_buffer_get_glyph_infos(t,0)>>>2,a=n.hb_buffer_get_glyph_positions(t,0)>>>2,h=0;h<e;++h){var o=s+5*h,f=a+5*h;r.push({g:u[o+0],cl:u[o+2],ax:d[f+0],ay:d[f+1],dx:d[f+2],dy:d[f+3]})}return r}(g);n.hb_buffer_destroy(g);var b=C.slice(0);a||b.reverse();for(var _=0,M=0,x=1;x<b.length;x++){for(var P=b[x],w=P.cl;;){var S=e.codePointAt(_),F=r(S);if(!(M+F<=w))break;M+=F,_+=S<=65535?1:2}P.cl=_}return C},e()}))}};
;

!function(n){"use strict";function d(n,t){var r=(65535&n)+(65535&t);return(n>>16)+(t>>16)+(r>>16)<<16|65535&r}function f(n,t,r,e,o,u){return d((u=d(d(t,n),d(e,u)))<<o|u>>>32-o,r)}function l(n,t,r,e,o,u,c){return f(t&r|~t&e,n,t,o,u,c)}function g(n,t,r,e,o,u,c){return f(t&e|r&~e,n,t,o,u,c)}function v(n,t,r,e,o,u,c){return f(t^r^e,n,t,o,u,c)}function m(n,t,r,e,o,u,c){return f(r^(t|~e),n,t,o,u,c)}function c(n,t){var r,e,o,u;n[t>>5]|=128<<t%32,n[14+(t+64>>>9<<4)]=t;for(var c=1732584193,f=-271733879,i=-1732584194,a=271733878,h=0;h<n.length;h+=16)c=l(r=c,e=f,o=i,u=a,n[h],7,-680876936),a=l(a,c,f,i,n[h+1],12,-389564586),i=l(i,a,c,f,n[h+2],17,606105819),f=l(f,i,a,c,n[h+3],22,-1044525330),c=l(c,f,i,a,n[h+4],7,-176418897),a=l(a,c,f,i,n[h+5],12,1200080426),i=l(i,a,c,f,n[h+6],17,-1473231341),f=l(f,i,a,c,n[h+7],22,-45705983),c=l(c,f,i,a,n[h+8],7,1770035416),a=l(a,c,f,i,n[h+9],12,-1958414417),i=l(i,a,c,f,n[h+10],17,-42063),f=l(f,i,a,c,n[h+11],22,-1990404162),c=l(c,f,i,a,n[h+12],7,1804603682),a=l(a,c,f,i,n[h+13],12,-40341101),i=l(i,a,c,f,n[h+14],17,-1502002290),c=g(c,f=l(f,i,a,c,n[h+15],22,1236535329),i,a,n[h+1],5,-165796510),a=g(a,c,f,i,n[h+6],9,-1069501632),i=g(i,a,c,f,n[h+11],14,643717713),f=g(f,i,a,c,n[h],20,-373897302),c=g(c,f,i,a,n[h+5],5,-701558691),a=g(a,c,f,i,n[h+10],9,38016083),i=g(i,a,c,f,n[h+15],14,-660478335),f=g(f,i,a,c,n[h+4],20,-405537848),c=g(c,f,i,a,n[h+9],5,568446438),a=g(a,c,f,i,n[h+14],9,-1019803690),i=g(i,a,c,f,n[h+3],14,-187363961),f=g(f,i,a,c,n[h+8],20,1163531501),c=g(c,f,i,a,n[h+13],5,-1444681467),a=g(a,c,f,i,n[h+2],9,-51403784),i=g(i,a,c,f,n[h+7],14,1735328473),c=v(c,f=g(f,i,a,c,n[h+12],20,-1926607734),i,a,n[h+5],4,-378558),a=v(a,c,f,i,n[h+8],11,-2022574463),i=v(i,a,c,f,n[h+11],16,1839030562),f=v(f,i,a,c,n[h+14],23,-35309556),c=v(c,f,i,a,n[h+1],4,-1530992060),a=v(a,c,f,i,n[h+4],11,1272893353),i=v(i,a,c,f,n[h+7],16,-155497632),f=v(f,i,a,c,n[h+10],23,-1094730640),c=v(c,f,i,a,n[h+13],4,681279174),a=v(a,c,f,i,n[h],11,-358537222),i=v(i,a,c,f,n[h+3],16,-722521979),f=v(f,i,a,c,n[h+6],23,76029189),c=v(c,f,i,a,n[h+9],4,-640364487),a=v(a,c,f,i,n[h+12],11,-421815835),i=v(i,a,c,f,n[h+15],16,530742520),c=m(c,f=v(f,i,a,c,n[h+2],23,-995338651),i,a,n[h],6,-198630844),a=m(a,c,f,i,n[h+7],10,1126891415),i=m(i,a,c,f,n[h+14],15,-1416354905),f=m(f,i,a,c,n[h+5],21,-57434055),c=m(c,f,i,a,n[h+12],6,1700485571),a=m(a,c,f,i,n[h+3],10,-1894986606),i=m(i,a,c,f,n[h+10],15,-1051523),f=m(f,i,a,c,n[h+1],21,-2054922799),c=m(c,f,i,a,n[h+8],6,1873313359),a=m(a,c,f,i,n[h+15],10,-30611744),i=m(i,a,c,f,n[h+6],15,-1560198380),f=m(f,i,a,c,n[h+13],21,1309151649),c=m(c,f,i,a,n[h+4],6,-145523070),a=m(a,c,f,i,n[h+11],10,-1120210379),i=m(i,a,c,f,n[h+2],15,718787259),f=m(f,i,a,c,n[h+9],21,-343485551),c=d(c,r),f=d(f,e),i=d(i,o),a=d(a,u);return[c,f,i,a]}function i(n){for(var t="",r=32*n.length,e=0;e<r;e+=8)t+=String.fromCharCode(n[e>>5]>>>e%32&255);return t}function a(n){var t=[];for(t[(n.length>>2)-1]=void 0,e=0;e<t.length;e+=1)t[e]=0;for(var r=8*n.length,e=0;e<r;e+=8)t[e>>5]|=(255&n.charCodeAt(e/8))<<e%32;return t}function e(n){for(var t,r="0123456789abcdef",e="",o=0;o<n.length;o+=1)t=n.charCodeAt(o),e+=r.charAt(t>>>4&15)+r.charAt(15&t);return e}function r(n){return unescape(encodeURIComponent(n))}function o(n){return i(c(a(n=r(n)),8*n.length))}function u(n,t){return function(n,t){var r,e=a(n),o=[],u=[];for(o[15]=u[15]=void 0,16<e.length&&(e=c(e,8*n.length)),r=0;r<16;r+=1)o[r]=909522486^e[r],u[r]=1549556828^e[r];return t=c(o.concat(a(t)),512+8*t.length),i(c(u.concat(t),640))}(r(n),r(t))}function t(n,t,r){return t?r?u(t,n):e(u(t,n)):r?o(n):e(o(n))}"function"==typeof define&&define.amd?define(function(){return t}):"object"==typeof module&&module.exports?module.exports=t:n.md5=t}(typeof globalThis!=="undefined"?globalThis:(typeof window!=="undefined"?window:this));
//# sourceMappingURL=/sm/80046a4ce1003ba43879a6794e58ce353468dc09ccff36d7890160a28c47efa8.map


        //---- 内联字形映射表（上游 @resource table 2.0，6字节/条压成 base64）----
    var CX_FONT_TABLE_B64 = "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8Xid84lPAfbhqYlQZex/OolRpDMlRolSGLtNvIlTKNtU74lUp4a/IolVAAJSNYlWaBTMlIlXoXMT44lYB7CET4lZIbG73Ila+Zsri4lbfk+PEYlcX+Idbold2tvL3IleuO/qH4lfJLWyYIlgHYvojYlhqcAYxIliTAadQYljV+B0h4lki9/h3oll2BG6DolmJl6b3Ilncqw+kYloZnelsYlpG3+HhIlqmQzx/4lryoW+eolsg9CL9Yltetn7VYluQ/QWf4lvwHKZRIlw/P1WEIlxWArK+4lyx1F+fYlz+FXKQol0wHntS4l1jGDIQYl2eMnCa4l3p6TiHIl4r556kYl5sVE44Yl6aMiQzYl7PZYAbol8x3Fc74l9qwKbZol+/JSGxYl/bT7NdImAGyPbjomB+PF3NImC2o91aYmD2/7Wg4mE/9KOhImFfJT8FImGZ+C8pImHnNMs+4mICbSBL4mJYzWjfYmK6p8rs4mLanjKZYmMRMG4/YmNiuPWbomO8hgAoImPndORs4mQaZ/KKImRqHOiRomTBBUMEImU6voQrImVgYRjXYmWGELnhomXH5NF74mYnuN1zImZrGYU4omapbhoZombTVHbYomcbc3uSomdfH9IfYme45OCcYmfS2L1mImgU6VgMomh3ZT5Vomi02uT3omjxavs/Imk0xSTcYml8TYLcYmmGwaN7Ymnayly+4moPJZxKompvv+8WYmqd6y744mrFCl8UImsewu8AYmtMwBdaomu/bTBXImv658Z5ImwVFmtH4mxtHKt/ImyRKlwKImzduX4xIm0sf14d4m1dkjSfom2sSszxom3OLpWTYm4QIcmGom5u1y+34m6drkx+4m7y6B/jom8FypOK4m9dzoxvYm+4F5W94m/MFt/8InACWZnrYnBvEZvG4nC2ELtTYnDzqPogInEzRzTgYnF4M3cGonGUir0Q4nHwrgLp4nIpbqM1InJoUOTP4nKKfJmuYnL9lLk5YnMKfT0e4nNrXdC2YnOCUigiInPSYpN4onQ8ozcXInRzs0v34nSRl1GlInTpS+94onUkdfLSonViWPMH4nWUx/ZyYnXcngHbonYO7hqU4nZU4DfQInaQZ1Td4nbLcwVq4nc2+X1kYndnXR/74neXMwRI4nf7KxHOYngtVbDrInhXt7aVIni+8rdionjFgycU4nkozSKqYnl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";
    var cxDecrypt = {
        charMap: null, // {加密字: 真实字} 缓存
        font: null, // 解析后的字体对象
        table: null, // {字形哈希后8位: 标准码点}
        busy: false,
        done: false,
        //===== 解包映射表（6字节/条：4字节key + 2字节码点，大端）=====
        loadTable: function () {
            if (this.table) return this.table;
            var map = {};
            try {
                var raw = atob(CX_FONT_TABLE_B64);
                var len = raw.length;
                var bytes = new Uint8Array(len);
                for (var i = 0; i < len; i++) {
                    bytes[i] = raw.charCodeAt(i);
                }
                for (var o = 0; o + 5 < bytes.length; o += 6) {
                    var key = (bytes[o] * 16777216 + (bytes[o + 1] << 16) + (bytes[o + 2] << 8) + bytes[o + 3]) >>> 0;
                    var hex = ('00000000' + key.toString(16)).slice(-8);
                    map[hex] = (bytes[o + 4] << 8) + bytes[o + 5];
                }
            } catch (e) {
                console.log(e);
            }
            this.table = map;
            return map;
        },
        //===== 解析页面里的加密字体 =====
        parseFont: function () {
            if (this.font) return this.font;
            try {
                var styles = _d.getElementsByTagName('style');
                for (var i = 0; i < styles.length; i++) {
                    var t = styles[i].textContent || '';
                    if (t.indexOf('font-cxsecret') < 0) continue;
                    var m = t.match(/base64,([\w\W]+?)["']/);
                    if (!m) continue;
                    var raw = atob(m[1]);
                    var bytes = new Uint8Array(raw.length);
                    for (var k = 0; k < raw.length; k++) {
                        bytes[k] = raw.charCodeAt(k);
                    }
                    this.font = Typr.parse(bytes)[0];
                    return this.font;
                }
            } catch (e) {
                console.log(e);
            }
            return null;
        },
        //===== 单字解密（带缓存）=====
        decodeChar: function (ch) {
            if (!this.charMap) this.charMap = {};
            if (this.charMap[ch] != null) return this.charMap[ch];
            var code = ch.charCodeAt(0);
            if (code < 19968 || code > 40869) { // 非 CJK 区，原样返回
                this.charMap[ch] = ch;
                return ch;
            }
            var out = ch;
            try {
                var font = this.parseFont();
                if (font) {
                    var g = Typr.U.codeToGlyph(font, code);
                    if (g) {
                        var path = Typr.U.glyphToPath(font, g);
                        var h = md5(JSON.stringify(path)).slice(24);
                        var real = this.loadTable()[h];
                        if (real != null) out = String.fromCharCode(real);
                    }
                }
            } catch (e) {
                console.log(e);
            }
            this.charMap[ch] = out;
            return out;
        },
        //===== 文本解密 =====
        decryptText: function (text) {
            if (!text) return text || '';
            var out = '';
            for (var i = 0; i < text.length; i++) {
                out += this.decodeChar(text.charAt(i));
            }
            return out;
        },
        //===== 预热：把页面上出现过的加密字先解出来（不改动 DOM）=====
        warmup: function () {
            try {
                if (!this.parseFont()) return false;
                this.loadTable();
                var chars = {};
                var els = _d.getElementsByClassName('font-cxsecret');
                for (var i = 0; i < els.length; i++) {
                    var t = els[i].textContent || '';
                    for (var k = 0; k < t.length; k++) {
                        var c = t.charAt(k);
                        var code = c.charCodeAt(0);
                        if (code >= 19968 && code <= 40869) chars[c] = 1;
                    }
                }
                for (var c2 in chars) {
                    this.decodeChar(c2);
                }
                this.done = true;
                return true;
            } catch (e) {
                console.log(e);
                return false;
            }
        },
        //===== 兼容 v1.2 的调用方式（上游在答题分支里调 decrypt(0)）=====
        decrypt: function (retry) {
            if (this.done) return true;
            if (this.busy) return false;
            retry = retry || 0;
            if (!this.warmup()) {
                if (retry < 5) {
                    var self0 = this;
                    setTimeout(function () {
                        self0.decrypt(retry + 1);
                    }, 500);
                }
                return false;
            }
            aiLog('[系统] 字体解密完成，已还原 ' + Object.keys(this.charMap).length + ' 个字符', 'green');
            return true;
        },
        getCharMap: function () {
            return this.charMap;
        },
        applyMapToText: function (text, map) {
            if (!text || !map) return text;
            var out = '';
            for (var i = 0; i < text.length; i++) {
                var ch = text.charAt(i);
                out += (map[ch] != null) ? map[ch] : ch;
            }
            return out;
        }
    };

    //==================== 字体解密模块结束 ====================    //==================== 字体解密模块结束 ====================
    //==================== v1.4 章节测验 / 作业自动作答（新版超星作业页）====================
    // 【为什么单独写一个模块】
    //   上游（2024 版）的答题分支只认 work/phone/doHomeWork 这类旧地址，
    //   题目结构也写死在 .Py-mian1 / .answerList / li[id-param] 上。
    //   2026-11-24 实测当前超星（西安航空学院 形势与政策 2026秋）章节测验页真实结构是：
    //     地址：/mooc-ans/work/doHomeWorkNew?courseId=...&workId=...
    //     题目：div.TiMu > div.Zy_TItle > div.clearfix.font-cxsecret.fontLabel  ← 题干（加密字体）
    //     选项：ul.Zy_ulTop > li > input[name=answerXXXXX][type=radio|checkbox][value=字母]
    //                            + a.after                                            ← 选项文字（加密字体）
    //     题型：input[name^=answertype][value=0单选/1多选/3判断]
    //     提交：a.Btn_blue_1.workBtnIndex
    //   上游的分支与选择器在这套结构上**一个都不匹配**，等于章节测验自动答题完全失效。
    //
    // 【关键坑：选项乱序】
    //   页面 hidden input randomOptions=true —— 超星会把选项顺序随机打乱，
    //   于是「显示的字母」与「input[value]（原始字母）」不是一回事：
    //     显示：A=猎狐  B=打虎  C=拍蝇  D=天网行动
    //     真实：input.value 分别是 C / B / D / A
    //   而题库(icodef)返回的是**选项文字**（多选用 # 分隔），不是字母，
    //   所以本模块一律「按文字匹配选项」，天然不受乱序影响；
    //   万一题库只返回字母，则按 input.value（原始字母）匹配，与题库存储口径一致。
    //
    // 【答题链路】题库(icodef) → AI(OpenAI兼容) → 随机兜底；与学习端一致。
    // 【提交策略】只有「每道题都拿到题库或 AI 的答案」时才点提交，
    //              有兜底随机题就不提交，避免把错误答案交上去。
    var workAuto = {
        cfg: {
            enable: GM_getValue('unrivalWorkAuto', '1') == '1', //章节测验/作业自动作答（默认开）
            submit: GM_getValue('unrivalWorkSubmit', '1') == '1' //全部题目有依据时自动提交（默认开）
        },
        //===== 页面识别（纯函数，可单测）=====
        matchPage: function (pathname) {
            pathname = String(pathname || '').replace(/\/+$/, '');
            if (/\/work\/doHomeWork(New)?$/.test(pathname)) return 'work';
            if (/\/mooc2\/work\/dowork$/.test(pathname)) return 'work';
            return '';
        },
        //===== 文本归一化（去空白/字母前缀/标点，可单测）=====
        norm: function (s) {
            if (!s) return '';
            return String(s)
                .replace(/\s+/g, '')
                .replace(/^[A-Ha-h][.、．)）:：]?/, '')
                .replace(/[“”‘’"'「」『』《》〈〉【】（）()\[\]{}，。！？；：、,.!?;:\-—_·…]/g, '')
                .toLowerCase();
        },
        //===== 单个答案文字 → 选项下标（v1.11.3：打分制，纯函数，可单测）=====
        //  不再「首个包含即命中」：每个选项按「完全相等 / 包含长度占比 / 字符相似度」打分，
        //  低于置信度阈值不算命中；单选题只取最高分那一个（修掉「一句话勾多个」）。
        matchOne: function (answerText, options) {
            var m = ctBank.matchText(answerText, options, '');
            return (m && m.idxs && m.idxs.length) ? m.idxs[0] : -1;
        },
        //===== 题库答案 → 选项下标数组（v1.11.3：打分制 + 题型感知，纯函数，可单测）=====
        //  typeName 决定单选/多选：
        //  · 单选题只返回一个下标（最高分那个）；
        //  · 多选题把 '#' 分隔的**多条答案陈述**分别映射后取并集
        //    （'#' 是「多条答案」，不是「全部正确选项」）。
        matchAnswer: function (answerText, options, typeName) {
            var m = ctBank.matchText(answerText, options, typeName || '');
            return (m && m.idxs) ? m.idxs : [];
        },        //===== 收集题目 =====
        collect: function () {
            var out = [];
            var roots;
            try {
                roots = _d.querySelectorAll('.TiMu');
            } catch (e) {
                return out;
            }
            for (var i = 0; i < roots.length; i++) {
                var root = roots[i];
                var titleEl = null;
                try {
                    titleEl = root.querySelector('.Zy_TItle .clearfix') || root.querySelector('.Zy_TItle');
                } catch (e) { }
                if (!titleEl) continue;
                var raw = (titleEl.textContent || '').replace(/\s+/g, ' ').trim();
                var question = cxDecrypt.decryptText(raw).replace(/^【[^】]*】\s*/, '').trim();
                if (!question) continue;
                var options = [];
                var lis = [];
                try {
                    lis = root.querySelectorAll('ul.Zy_ulTop li');
                } catch (e) { }
                var qid = '';
                for (var k = 0; k < lis.length; k++) {
                    var li = lis[k];
                    var input = null;
                    try {
                        input = li.querySelector('input[type=radio],input[type=checkbox]');
                    } catch (e) { }
                    if (!input) continue;
                    var txtEl = null;
                    try {
                        txtEl = li.querySelector('a.after');
                    } catch (e) { }
                    var rawOpt = txtEl ? (txtEl.textContent || '') : (li.textContent || '');
                    var text = cxDecrypt.decryptText(rawOpt).replace(/\s+/g, ' ').trim();
                    //原始字母：input[value]（超星 randomOptions 会打乱显示顺序，value 才是原始字母）
                    var letter = String(input.value || (input.getAttribute ? (input.getAttribute('value') || '') : '') || '').trim();
                    if (!qid) {
                        var nm = String(input.getAttribute('name') || '');
                        var idm = nm.match(/\d+/);
                        if (idm) qid = idm[0];
                    }
                    options.push({ 'input': input, 'li': li, 'letter': letter, 'text': text });
                }
                if (!options.length) continue;
                //题型：正常在 .TiMu 内部（input[name=answertype<题号>][value=0单选/1多选/3判断]），
                //      兜底再按完整 name 到整篇文档里找一次
                var typeEl = null;
                try {
                    typeEl = root.querySelector('input[name^=answertype]');
                } catch (e) { }
                if (!typeEl && qid) {
                    try {
                        typeEl = _d.querySelector('input[name="answertype' + qid + '"]');
                    } catch (e) { }
                }
                var typeVal = typeEl ? String(typeEl.value || '').trim() : '';
                var type = { '0': '单选题', '1': '多选题', '3': '判断题' }[typeVal] || '';
                if (!type) continue; //填空/简答暂不支持
                out.push({ 'qid': qid, 'question': question, 'type': type, 'options': options });
            }
            return out;
        },
        //===== 勾选选项 =====
        //  radio（单选/判断）：浏览器本身互斥，但只有"点击另一个 radio"才会取消上一个；
        //          为了保证结果确定（且与超星可能存在的自定义脚本无关），
        //          这里显式把同题其它 radio 置为未选中，再点当前项。
        //  checkbox（多选）：用 click() 勾选/取消，会正常触发 change 事件。
        clickOptions: function (q, idxs) {
            var done = 0;
            if (!q || !q.options) return 0;
            var isRadio = (q.type === '单选题' || q.type === '判断题');
            for (var i = 0; i < q.options.length; i++) {
                var opt = q.options[i];
                var want = idxs.indexOf(i) >= 0;
                try {
                    if (want) {
                        if (isRadio) {
                            for (var j = 0; j < q.options.length; j++) {
                                if (j !== i && q.options[j].input.checked) {
                                    q.options[j].input.checked = false; //radio:点击不会取消自己，只能直接置 false
                                }
                            }
                        }
                        if (!opt.input.checked) opt.input.click();
                        done++;
                    } else if (opt.input.checked) {
                        if (isRadio) opt.input.checked = false;
                        else opt.input.click(); //多选：点击取消，会触发 change
                    }
                } catch (e) { }
            }
            return done;
        },
        //===== 题库查询（v1.11.3：多源免费题库，与学习端共用同一个客户端）=====
        //  · 主源并行：icodef（cx.icodef.com）+ 百度不挂科（easylearn.baidu.com）；
        //  · 备用源兜底：icodef（q.icodef.com，与主源共享额度，只在全败后才试）；
        //  · 客户端内部已处理：每源节流（≥2 秒）、流控退避重试、命中缓存、失败分类；
        //  · 题库 Token 选填（实测匿名可用），token 只影响并发额度。
        ctAsk: function (question, typeName, cb) {
            try {
                ctBank.ask(question, typeName, function (r) {
                    if (r && r.ok) { cb(String(r.data)); return; }
                    cb(null);
                });
            } catch (e) {
                cb(null);
            }
        },        //===== AI 作答（复用 v1.1 的 aiAsk，返回的序号与选项顺序一致）=====
        aiAnswer: function (q, cb) {
            var self = this;
            var qu = { 'question': q.question, 'type': q.type, 'questionid': 'answer' + q.qid };
            try {
                aiAsk(qu, function (idxs, err) {
                    if (!idxs || !idxs.length) {
                        cb(false, err || 'AI未给出答案');
                        return;
                    }
                    var zero = [];
                    for (var i = 0; i < idxs.length; i++) zero.push(idxs[i] - 1);
                    var done = self.clickOptions(q, zero);
                    cb(done > 0, 'AI');
                });
            } catch (e) {
                cb(false, 'AI调用异常');
            }
        },
        //===== 单题作答：题库 → AI → 随机兜底 =====
        answerOne: function (q, cb) {
            var self = this;
            var ct = function () {
                self.ctAsk(q.question, q.type, function (ans) {
                    if (ans) {
                        var idxs = self.matchAnswer(ans, q.options, q.type);
                        if (idxs.length) {
                            self.clickOptions(q, idxs);
                            aiLog('[题库] 命中：' + q.question.slice(0, 24) + ' → ' + idxs.map(function (i) {
                                return (i + 1) + '.' + q.options[i].text;
                            }).join(' / '), 'green');
                            cb(true, 'ct');
                            return;
                        }
                        aiLog('[题库] 答案无法匹配选项：' + ans.slice(0, 30), 'orange');
                    }
                    self.aiAnswer(q, function (ok, src) {
                        if (ok) {
                            aiLog('[AI] 作答：' + q.question.slice(0, 24) + ' → ' + src, 'green');
                            cb(true, 'ai');
                            return;
                        }
                        //随机兜底：单选选第一个，多选全选
                        var all = [];
                        for (var i = 0; i < q.options.length; i++) all.push(i);
                        var pick = (q.type === '多选题') ? all : [0];
                        self.clickOptions(q, pick);
                        aiLog('[答题] 题库与 AI 都没结果，随机兜底：' + q.question.slice(0, 24), 'orange');
                        cb(true, 'random');
                    });
                });
            };
            ct();
        },
        //===== 全部答完后处理提交 =====
        finish: function (list, realCount) {
            //v1.5：暂停时不自动提交
            if (typeof pauseCtl != 'undefined' && pauseCtl.isPaused()) {
                aiLog('[运行] 已暂停：本次不自动提交', 'orange');
                return;
            }
            if (!this.cfg.submit) {
                aiLog('[答题] 已作答 ' + realCount + '/' + list.length + ' 题（未开启自动提交）', 'orange');
                return;
            }
            if (realCount < list.length) {
                aiLog('[答题] 有 ' + (list.length - realCount) + ' 题只做了随机兜底，为避免交错答案，本次不自动提交', 'orange');
                return;
            }
            var btn = null;
            try {
                btn = _d.querySelector('a.Btn_blue_1.workBtnIndex') || _d.querySelector('.Btn_blue_1');
            } catch (e) { }
            if (!btn) {
                aiLog('[测验] 未找到提交按钮，请手动提交', 'orange');
                return;
            }
            aiLog('[测验] 全部题目已作答，正在提交…', 'green');
            var self = this;
            setTimeout(function () {
                try {
                    btn.click();
                    aiLog('[测验] 已点击提交', 'green');
                } catch (e) {
                    aiLog('[测验] 提交失败：' + e.message, 'red');
                }
            }, 600);
        },
        //===== 主流程 =====
        start: function () {
            var self = this;
            cxDecrypt.decrypt(0);
            var list = this.collect();
            if (!list.length) {
                aiLog('[答题] 当前页面没有识别到可自动作答的题目', 'orange');
                return;
            }
            aiLog('[答题] 识别到 ' + list.length + ' 道题，开始自动作答', 'green');
            var i = 0;
            var realCount = 0;
            var step = function () {
                //v1.5：暂停时停下，不再往下作答（已作答的题目保留）
                if (typeof pauseCtl != 'undefined' && pauseCtl.isPaused()) {
                    aiLog('[运行] 已暂停：已停止自动作答（已作答的题目保留）', 'orange');
                    return;
                }
                if (i >= list.length) {
                    self.finish(list, realCount);
                    return;
                }
                var q = list[i++];
                self.answerOne(q, function (ok, src) {
                    if (ok && src !== 'random') realCount++;
                    setTimeout(step, 1200);
                });
            };
            step();
        },
        //===== 入口 =====
        init: function () {
            try {
                if (!this.cfg.enable) return;
                //v1.5：暂停时连开都不开
                if (typeof pauseCtl != 'undefined' && pauseCtl.isPaused()) {
                    aiLog('[运行] 已暂停：本次不自动作答', 'orange');
                    return;
                }
                if (!this.matchPage(_l.pathname)) return;
                var self = this;
                var tries = 0;
                var wait = function () {
                    tries++;
                    var n = 0;
                    try {
                        n = _d.querySelectorAll('.TiMu').length;
                    } catch (e) { }
                    if (n > 0) {
                        self.start();
                        return;
                    }
                    if (tries < 10) {
                        setTimeout(wait, 1000);
                    } else {
                        aiLog('[答题] 等待超时：页面里始终没有找到题目', 'orange');
                    }
                };
                setTimeout(wait, 1000);
            } catch (e) {
                console.log(e);
            }
        }
    };

    //==================== v1.3 附加模块开始 ====================
    // 【重要】以下三个功能来自上游整理，**尚未在真实超星页面上验证过**，默认全部关闭，
    //   需要在「附加功能（实验性）」面板里手动勾选开启。
    //   ① 强制复制粘贴：解除 paste/contextmenu/selectstart/copy/cut 限制 + user-select:text。
    //   ② 考试/作业端自动作答：题库 → AI → 随机兜底；只作答+翻页，不自动交卷。
    //   ③ 阅读/图书任务保活 + 自定义任务页（直播等）保活。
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

//==================== v1.15.0 考场临时设置（schema 驱动）开始 ====================
/* 【这个文件是什么】
 *   考场上那个「设置」抽屉里的**全部内容**，也是它的**唯一定义处**。
 *   面板按 SCHEMA 自动渲染（不再在 HTML 字符串里手写 checkbox），
 *   于是「界面上有什么」「逻辑里认什么」永远是同一份，不会对不上。
 *
 * 【v1.15.0 改了什么（都是用户实测反馈）】
 *   ① **临时设置必须落盘**（sessionStorage，按考试身份存）。
 *      起因：考试答题页**每翻一题就整页刷新** ⇒ 内存里的临时设置每次刷新就没了
 *      ⇒ 「考场上改了设置，改完没效果、还跳回原来的」。
 *   ② **「连着失败几次就跳过」改成「单个 AI」**（默认 2 次）。
 *      v1.14.0 的语义是「AI 这个来源整体跳过」，用户要的是
 *      「**这家** AI 连着失败几次就跳过**这一家**，换下一家」——
 *      这正是 v1.15.0 新增的「AI 链」（见 aichain 模块）。
 *   ③ **默认值改好了**：失败次数默认 2（v1.14.0 是 0 = 永不跳过，等于没做）。
 *
 * 【设计原则：一套开关，两个入口】（v1.14.0 定型，v1.15.0 保留）
 *   · **设置中心** = 全局默认（刷课、章节测验/作业、考试都吃这一份）；
 *   · **考场面板** = 本次考试的**临时覆盖**（只对这一场生效，不写回全局）。
 *   ⇒ 不是「两边各有一份独立开关」（那样必然对不上、也容易互相打架），
 *     而是**同一个键的两个视图**：上面定默认，考场上临时改。
 *
 * 【为什么要有这些 —— 逐个查过代码里真实生效的调用点】
 *   ✅ 自动作答（unrivalExExam）
 *        → examEnabled()：决定脚本动不动题目。
 *   ✅ 强制重答（unrivalExExamForce）
 *        → forceReAnswerEnabled()：决定这场已经答过的题要不要覆盖重答。
 *   ✅ AI 答不上时怎么办（unrivalAiFallback）
 *        → fallbackMode()：题库与 AI 都没结果时，**最后写进答题框的是什么**，
 *          直接决定这一题的分。
 *   ✅ **先查什么（unrivalExExamSource）**
 *        → 决定这一题**先问题库还是先问 AI**（用户可切换）。
 *   ✅ **单个 AI 连着失败几次就跳过它（unrivalExExamSourceFail）**
 *        → 这一家 AI 连着失败 N 次 ⇒ 本次考试（或指定时间内）不再用它，换下一家。
 *   ✅ **跳过多长时间（unrivalExExamSourceBreak）**
 *        → 0 = 本次考试内一直跳过；>0 = N 分钟内跳过（到点自动恢复）。
 *   ✅ **随机抖动（unrivalGuardRandomDelay）**
 *        → 每题之前随机等一会儿，让节奏不那么规律（考试里也生效）。
 *   ✅ **每题间隔（unrivalGuardPerQDelay）**
 *        → 每答一题之间至少等这么久（考试里也生效）。
 *   ❌ DOM 探针（unrivalExExamProbe）
 *        → 只读探测，不碰任何答案，对结果零影响；
 *          改由网址后面加 &unrivalprobe=1 触发（开发期摸页面结构用）。
 *   ❌ 复制粘贴（unrivalExPaste）
 *        → 脚本是**直接写答案域 / 点选项**，不走粘贴通道；
 *          这个开关只影响「你自己手动复制题干去搜题」，不影响自动作答
 *          ⇒ 留在设置中心（那里才是它该在的地方），不占考场面板。
 *   ❌ 防检测里的「故意答错 / 每日上限 / 1:1」
 *        → 「故意答错」会**真实拉低考试的分数**，考试场景不该开；
 *          「每日上限 / 1:1」是刷课场景的设定，与考试无关。
 *
 * 【生效规则】
 *   临时设置（override）**优先于**全局设置；而且只对本次考试页面生效，
 *   **不写回全局**（用户 profile 的硬要求：别乱改用户的全局配置）。
 */
(function () {
    'use strict';

    /* ---------- 设置项定义（界面与逻辑的唯一事实来源） ---------- */
    var SCHEMA = [
        {
            key: 'exam',
            gm: 'unrivalExExam',
            type: 'bool',
            label: '自动作答',
            desc: '开着才能作答；关着面板只看不答'
        },
        {
            key: 'examForce',
            gm: 'unrivalExExamForce',
            type: 'bool',
            label: '强制重答',
            desc: '这场已经答过的题也重答一遍（重考时用）'
        },
        {
            key: 'aiFallback',
            gm: 'unrivalAiFallback',
            type: 'enum',
            label: 'AI 答不上时',
            desc: '题库和 AI 都没结果时，这里决定写什么进答题框',
            options: [
                { v: 'keep', t: '保留原来的答案（默认）' },
                { v: 'first', t: '随便选第一个' }
            ]
        },
        /* ===== v1.14.0 新增：来源顺序 + 失败熔断 + 节奏（都真接在考试链路上） ===== */
        {
            key: 'examSource',
            gm: 'unrivalExExamSource',
            type: 'enum',
            label: '先查什么',
            desc: '这一题先问谁；题库查不到就按供应商顺序一个一个问 AI',
            options: [
                { v: 'bank', t: '先题库，查不到再问 AI（默认）' },
                { v: 'ai', t: '先问 AI，答不上再查题库' }
            ]
        },
        {
            key: 'examSourceFail',
            gm: 'unrivalExExamSourceFail',
            type: 'number',
            def: 2, min: 1, max: 20,
            label: '单个 AI 连着失败几次就跳过它',
            desc: '这一家 AI 连着失败这么多次（本场考试内），就先用下一家，不再问它',
            unit: ' 次'
        },
        {
            key: 'examSourceBreak',
            gm: 'unrivalExExamSourceBreak',
            type: 'number',
            def: 0, min: 0, max: 1440,
            label: '跳过多长时间',
            desc: '0 = 本次考试内一直跳过这一家；填分钟数就是只跳过这么久（到点自动恢复）',
            unit: ' 分钟'
        },
        {
            key: 'guardRandomDelay',
            gm: 'unrivalGuardRandomDelay',
            type: 'enum',
            label: '随机抖动',
            desc: '每题之前随机等一会儿，让节奏不那么规律（考试里也生效）',
            options: [
                { v: 'off', t: '关（不额外等待）' },
                { v: 'low', t: '低（每次操作前等 1~3 秒）' },
                { v: 'mid', t: '中（3~8 秒）' },
                { v: 'high', t: '高（8~20 秒）' }
            ]
        },
        {
            key: 'guardPerQDelay',
            gm: 'unrivalGuardPerQDelay',
            type: 'number',
            def: 0, min: 0, max: 120,
            label: '每题间隔',
            desc: '每答一题之间至少等这么久（考试里也生效）',
            unit: ' 秒'
        }
    ];

    /* ---------- 临时设置（override） ----------
     *   v1.15.0：**必须落盘**（sessionStorage），不能再只放内存。
     *   起因（用户实测）：考试答题页**每翻一题就整页刷新**，脚本被重新注入
     *   ⇒ 放在内存里的 overrides 每次刷新就没了 ⇒ 现象是
     *   「考场上改了设置，改完没效果、面板上的值还跳回原来的」。
     *   现在按**考试身份**存：
     *     · 同一场考试里刷新页面 ⇒ 临时设置还在；
     *     · 换一场考试 ⇒ 自动回到全局默认值（不把上一场的临时设置带去下一场）。
     */
    var SESSION_KEY = 'unrivalExamOverrides';
    var overrides = {};
    var scope = '';

    function readStore() {
        try {
            if (typeof sessionStorage === 'undefined') return null;
            var raw = sessionStorage.getItem(SESSION_KEY);
            return raw ? JSON.parse(String(raw)) : null;
        } catch (e) { return null; }
    }

    function writeStore() {
        try {
            if (typeof sessionStorage === 'undefined') return;
            sessionStorage.setItem(SESSION_KEY, JSON.stringify({ ident: scope, ov: overrides }));
        } catch (e) { }
    }

    /* 声明「现在是哪一场考试」—— 换场 ⇒ 临时设置重置 */
    function setScope(ident) {
        var id = String(ident || '');
        if (id === scope) return scope;
        scope = id;
        overrides = {};
        var o = readStore();
        if (o && o.ov && (!o.ident || o.ident === id)) overrides = o.ov;
        writeStore();
        return scope;
    }

    function has(key) {
        return Object.prototype.hasOwnProperty.call(overrides, key);
    }

    /* 读全局设置（拿不到 GM 时按 schema 的默认值走） */
    function globalValue(item) {
        try {
            if (typeof GM_getValue === 'function') {
                var v = GM_getValue(item.gm, null);
                if (v !== null && v !== undefined) return String(v);
            }
        } catch (e) { }
        return '';
    }

    /* 全局开关的布尔值（默认关） */
    function globalBool(item) {
        return globalValue(item) === '1';
    }

    /* 全局枚举的合法值（不合法就回落到第一个选项） */
    function globalEnum(item) {
        var v = globalValue(item);
        var ok = false;
        for (var i = 0; i < item.options.length; i++) {
            if (item.options[i].v === v) { ok = true; break; }
        }
        if (!ok) v = item.options.length ? item.options[0].v : '';
        return v;
    }

    /* v1.14.0：全局数值项（读 GM、夹在 min/max、缺省用 def） */
    function globalNumber(item) {
        var def = (item.def === undefined || item.def === null) ? 0 : Number(item.def);
        if (isNaN(def)) def = 0;
        var v = globalValue(item);
        if (v === '') return def;
        var n = Number(v);
        if (isNaN(n)) return def;
        if (typeof item.min === 'number' && n < item.min) n = item.min;
        if (typeof item.max === 'number' && n > item.max) n = item.max;
        return n;
    }

    var api = {
        SCHEMA: SCHEMA,

        /* 按 key 找定义项 */
        item: function (key) {
            for (var i = 0; i < SCHEMA.length; i++) {
                if (SCHEMA[i].key === key) return SCHEMA[i];
            }
            return null;
        },

        /* 临时设置：读 / 写 / 清 */
        getOverride: function (key) {
            return has(key) ? overrides[key] : null;
        },
        setOverride: function (key, value) {
            overrides[key] = value;
            writeStore();
        },
        resetOverrides: function () {
            overrides = {};
            writeStore();
        },
        isOverridden: function (key) {
            return has(key);
        },
        /* v1.15.0：考试身份（换场 ⇒ 临时设置重置） */
        setScope: setScope,
        scope: function () { return scope; },
        /* v1.15.0：面板要用「当前生效值」回填控件（原来控件永远是默认值，
           用户改完看到「跳回原来的」，以为没生效）。 */
        effectiveOf: function (key) {
            return this.effective(key);
        },

        /* 生效值：临时设置优先，其次全局 */
        effective: function (key) {
            var item = this.item(key);
            if (!item) return null;
            if (has(key)) {
                if (item.type === 'bool') return !!overrides[key];
                if (item.type === 'number') {
                    var n = Number(overrides[key]);
                    if (isNaN(n)) n = globalNumber(item);
                    if (typeof item.min === 'number' && n < item.min) n = item.min;
                    if (typeof item.max === 'number' && n > item.max) n = item.max;
                    return n;
                }
                return String(overrides[key]);
            }
            if (item.type === 'bool') return globalBool(item);
            if (item.type === 'number') return globalNumber(item);
            return globalEnum(item);
        },

        /* 界面上显示的文案（人话） */
        labelOf: function (key) {
            var item = this.item(key);
            return item ? item.label : key;
        },
        descOf: function (key) {
            var item = this.item(key);
            return item ? item.desc : '';
        },
        /* 布尔项显示 开/关，枚举项显示选项文案，数值项显示数字+单位 */
        displayValue: function (key) {
            var item = this.item(key);
            if (!item) return '';
            if (item.type === 'bool') return this.effective(key) ? '开' : '关';
            if (item.type === 'number') return String(this.effective(key)) + (item.unit ? item.unit : '');
            var v = String(this.effective(key));
            for (var i = 0; i < item.options.length; i++) {
                if (item.options[i].v === v) return item.options[i].t;
            }
            return v;
        }
    };

    if (typeof window !== 'undefined') {
        window.unrivalExamSettings = api;
    } else if (typeof globalThis !== 'undefined') {
        globalThis.unrivalExamSettings = api;
    }
})();
//==================== v1.15.0 考场临时设置（schema 驱动）结束 ====================

//==================== v1.14.0 考试速览（纯逻辑）开始 ====================
/* 【这个文件是什么】
 *   把**页面上看不见、但 DOM 里藏着**的「本场考试的规矩」读出来，
 *   翻译成**几句人话**，让用户在**进考试之前**就知道这场是怎么考的。
 *
 * 【为什么需要它】
 *   用户原话：「页面上有的就不重复了，页面上没有的比如说本场考试没有那个
 *   摄像头、没有人脸；比如说考试要十分钟提前交卷，好像是可以提前探出来的；
 *   如果能探出来那就要提示出来，简短信息、简洁提示出来。」
 *   ⇒ 之前只有「DOM 探针」，它吐的是一堆 class 名和 outerHTML ——
 *     开发有用，**用户看不到有用信息**。这一层负责把同样的数据**翻译成人话**。
 *
 * 【数据来源（全部有实测依据，见 exam-research/）】
 *   工作区 exam-research/README.md §1 与 answer-page-run-2026-12-20-round5-course-exam.md §1.2：
 *   考试说明页 / 入口页有 **42 个 input[type=hidden]**，记录了本场考试的全部规则：
 *     needFaceRecognition / webNeedFaceRecognition / faceRecognitionCompare / facekey / faceimgs
 *       → 人脸识别（实测那一场全是 0/空 ⇒ 不用人脸）
 *     snapshotMonitor / webSnapshotMonitor / electronSnapshotMonitor
 *       → 抓屏（实测那一场全是 0 ⇒ 不抓屏）
 *     submitLimitTime（答题页）/ groupMinLimitTime
 *       → 开考后多少分钟内**服务端拒绝交卷**（实测：10 分钟；另一场老师改成 1 分钟）
 *     captchaCheck → 进入要不要过超星验证码
 *     forbidMultiterminal / checkSecondDeviceLive → 多终端限制
 *     needCode → 要不要考试口令
 *     expiredAutoSubmit → 到点是不是自动交卷
 *     examPreparationTime(MillSeconds) → 进考场前有没有准备倒计时
 *     reset → 是不是重考（重考会带出上一次的答案）
 *
 * 【两条铁律】
 *   ① **没有依据就不下结论**：字段根本不在页面上 ⇒ 这一条**不出现**，
 *      绝不猜「应该是…」（比如说明页上没有 submitLimitTime，就不说交卷限制）。
 *   ② **页面上已经看得见的不重复**：考试名称、时长、考试时间窗口、考试说明
 *      都在说明页上明明白白写着 ⇒ 这一层**不输出**它们。
 *
 * 【分层约定】
 *   这一层是**纯逻辑**：只吃「字段字典」，吐出「短句列表」，不认识 DOM、也不认识界面。
 *   → 可以直接单测（tests/v140-module.test.js 里就是拿假字段喂它）。
 */
(function () {
    'use strict';

    /* ---------- 字段取值小工具 ---------- */
    function g(f, k) {
        var v = f ? f[k] : null;
        if (v === undefined || v === null) return '';
        return String(v).trim();
    }
    /* 字段在不在（区分「没有这个字段」与「这个字段是空」） */
    function has(f, k) {
        return !!(f && Object.prototype.hasOwnProperty.call(f, k));
    }
    /* 数值字段：拿不到就返回 null（别当成 0） */
    function num(f, k) {
        if (!has(f, k)) return null;
        var s = g(f, k);
        if (s === '') return null;
        var n = Number(s);
        return isNaN(n) ? null : n;
    }
    /* 开关字段：1/true 算开，0/false/空 算关 */
    function isOn(f, k) {
        var s = g(f, k).toLowerCase();
        return s === '1' || s === 'true' || s === 'yes';
    }

    /* ---------- 读页面上的隐藏字段 ---------- */
    /*   id 或 name 都认；同名取第一个非空值 */
    function readFields(doc) {
        var out = {};
        try {
            if (!doc) return out;
            var list = doc.querySelectorAll('input[type=hidden]');
            for (var i = 0; i < list.length; i++) {
                var el = list[i];
                var k = el.id || el.getAttribute('name') || '';
                if (!k) continue;
                var v = el.value == null ? '' : String(el.value);
                if (out[k] === undefined || out[k] === '') out[k] = v;
            }
        } catch (e) { }
        return out;
    }

    /* ---------- 翻译成人话 ---------- */
    function brief(f) {
        var out = [];
        if (!f) return out;

        /* ① 人脸识别 */
        var faceKeys = ['needFaceRecognition', 'webNeedFaceRecognition', 'faceRecognitionCompare', 'facekey', 'faceimgs'];
        var faceSeen = false, faceOn = false;
        for (var i = 0; i < faceKeys.length; i++) {
            var k = faceKeys[i];
            if (!has(f, k)) continue;
            var v = g(f, k);
            if (v === '') continue;            /* 空 = 这个功能没开 */
            faceSeen = true;
            if (k === 'needFaceRecognition' || k === 'webNeedFaceRecognition') {
                if (isOn(f, k)) faceOn = true;
            } else {
                faceOn = true;                  /* 有 facekey / faceimgs / 比对串 ⇒ 用了人脸 */
            }
        }
        if (faceSeen) {
            out.push({ k: 'face', tone: faceOn ? 'warn' : 'ok', text: faceOn ? '要人脸识别' : '不用人脸识别' });
        }

        /* ② 抓屏 */
        var shotKeys = ['snapshotMonitor', 'webSnapshotMonitor', 'electronSnapshotMonitor'];
        var shotSeen = false, shotOn = false;
        for (var s = 0; s < shotKeys.length; s++) {
            if (!has(f, shotKeys[s])) continue;
            var sv = g(f, shotKeys[s]);
            if (sv === '') continue;
            shotSeen = true;
            if (sv !== '0' && sv.toLowerCase() !== 'false') shotOn = true;
        }
        if (shotSeen) {
            out.push({ k: 'shot', tone: shotOn ? 'warn' : 'ok', text: shotOn ? '会抓屏' : '不抓屏' });
        }

        /* ③ 交卷时间限制（开考后多少分钟内服务端拒绝交卷） */
        var lim = num(f, 'submitLimitTime');
        var limKey = 'submitLimitTime';
        if (lim === null) { lim = num(f, 'groupMinLimitTime'); limKey = 'groupMinLimitTime'; }
        if (lim !== null) {
            out.push(lim > 0
                ? { k: 'submit', tone: 'info', text: '开考 ' + lim + ' 分钟内不能交卷' }
                : { k: 'submit', tone: 'ok', text: '没有交卷时间限制' });
        }

        /* ④ 进入要不要过验证码 */
        if (has(f, 'captchaCheck') && isOn(f, 'captchaCheck')) {
            out.push({ k: 'captcha', tone: 'info', text: '进入要过超星验证码' });
        }

        /* ⑤ 多终端限制 */
        if (has(f, 'forbidMultiterminal') && isOn(f, 'forbidMultiterminal')) {
            var strong = g(f, 'checkSecondDeviceLive') !== '';
            out.push({
                k: 'multi', tone: 'info',
                text: strong ? '会查多终端（别在别的设备同时开）' : '限多终端（别在别的设备同时开）'
            });
        }

        /* ⑥ 考试口令 */
        if (has(f, 'needCode') && isOn(f, 'needCode')) {
            out.push({ k: 'code', tone: 'info', text: '要考试口令' });
        }

        /* ⑦ 到点自动交卷 */
        if (has(f, 'expiredAutoSubmit') && isOn(f, 'expiredAutoSubmit')) {
            out.push({ k: 'auto', tone: 'info', text: '到时间会自动交卷' });
        }

        /* ⑧ 进考场前的准备倒计时 */
        var prep = num(f, 'examPreparationTime');
        if (prep === null) prep = num(f, 'examPreparationTimeMillSeconds');
        if (prep !== null && prep > 0) {
            out.push({ k: 'prep', tone: 'info', text: '进考场前有 ' + Math.round(prep / 1000) + ' 秒准备时间' });
        }

        /* ⑨ 是不是重考 */
        if (has(f, 'reset') && g(f, 'reset').toLowerCase() === 'true') {
            out.push({ k: 'reset', tone: 'warn', text: '这是重考（会带出上次的答案）' });
        }

        return out;
    }

    var api = {
        readFields: readFields,
        brief: brief
    };

    if (typeof window !== 'undefined') {
        window.unrivalExamInfo = api;
    } else if (typeof globalThis !== 'undefined') {
        globalThis.unrivalExamInfo = api;
    }

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    }
})();
//==================== v1.14.0 考试速览（纯逻辑）结束 ====================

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

//==================== v1.15.0 考场面板（UI 层）开始 ====================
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
 * 【界面为什么长这样（v1.15.0 再改一轮）】
 *   · v1.13.9 起：**一个主按钮**（开始 / 暂停 / 继续，同一时刻只显示一个）；
 *   · v1.14.0：**本场考试速览**（几行短句，来自 examinfo 层）——
 *     用户要的是「进考试之前就知道这场有没有人脸、能不能提前交卷」，
 *     不是一大坨 class 名；**v1.15.0 起只在进考试之前显示，进到答题页自动收起**；
 *   · v1.14.0：日志默认只留最近 **3 条**、日志区更矮
 *     （用户原话：「日志显示依旧非常非常大，完全看不到有用的信息」）；
 *   · v1.14.0：**原始探针结果不再直接铺在面板里** ——
 *     挪到一个默认收起的「原始探针结果」块里，要看再点开、复制走。
 *   · v1.15.0：**新增「当前状态」一行**（第几题 / 正在问哪一家）——
 *     用户原话：「你要显示给用户看明确当前状态的东西」。
 *   · v1.15.0：**设置控件的初值 = 当前生效值**
 *     （原来渲染完一个值都不填 ⇒ 用户看到的是默认值，
 *       改完又变回默认值 ⇒ 「改了没效果、立马跳回原来」）。
 *   · 设置区按 schema 自动渲染（来自 examsettings 模块）：
 *     界面里出现的每一项，都是**真的会影响答题结果**的那一项。
 */
(function () {
    'use strict';

    var BOX_ID = 'unrivalExamLog';
    var HD_ID = 'unrivalExamLogHd';
    var BODY_ID = 'unrivalExamLogBody';
    var CFG_ID = 'unrivalExamCfgBox';
    var BRIEF_ID = 'unrivalExamBrief';
    var PROBE_ID = 'unrivalExamProbeBox';
    var POS_KEY = 'unrivalExamPanelPos';
    var LOG_KEEP = 3;              // 默认显示最近几条日志（v1.14.0：5 → 3，面板要小）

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
        _probeOpen: false,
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

                /* 状态区：状态一句话 + 当前状态一行 + 提示 + 进度
                   v1.15.0：加「当前状态」一行（用户原话：「你要显示给用户看明确当前状态的东西」）——
                   状态行回答「现在到哪了」，日志行回答「刚刚发生了什么」，两者分工。 */
                var st = doc.createElement('div');
                st.id = 'unrivalExamStateBox';
                st.style.cssText = 'padding:8px 2px 2px';
                st.innerHTML = '<div id="unrivalExamState" style="font-size:15px;font-weight:700;color:#33475c">就绪 · 未开始</div>' +
                    '<div id="unrivalExamDetail" style="color:#2f9e63;font-size:12px;margin-top:2px"></div>' +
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

                /* v1.14.0：**本场考试速览**（几行短句，默认隐藏；没有内容就不占地方） */
                var brief = doc.createElement('div');
                brief.id = BRIEF_ID;
                brief.style.cssText = 'display:none;margin:4px 2px 0;padding:6px 8px;border:1px solid #e3eef9;' +
                    'border-radius:6px;background:#f7fbff;font-size:12px;line-height:1.7';

                /* 日志正文 */
                var body = doc.createElement('div');
                body.id = BODY_ID;
                body.style.cssText = 'flex:1 1 auto;min-height:36px;max-height:110px;overflow:auto;' +
                    'padding:2px;font-size:12px;line-height:1.7';

                /* v1.14.0：**原始探针结果**独立成块、默认收起 ——
                   以前是一大坨 class 名 + outerHTML 直接铺在日志里，把面板撑得巨大。 */
                var probeBox = doc.createElement('div');
                probeBox.id = PROBE_ID;
                probeBox.style.cssText = 'display:none;border-top:1px solid #e3eef9;margin-top:6px;padding-top:6px;' +
                    'flex:0 0 auto;max-height:240px;overflow:auto';

                /* 设置区（默认收起，内容由 schema 渲染） */
                var cfg = doc.createElement('div');
                cfg.id = CFG_ID;
                cfg.style.cssText = 'display:none;border-top:1px solid #e3eef9;margin-top:6px;padding-top:6px;' +
                    'flex:0 0 auto;max-height:260px;overflow:auto';

                box.appendChild(hd);
                box.appendChild(st);
                box.appendChild(brief);
                box.appendChild(bar);
                box.appendChild(body);
                box.appendChild(probeBox);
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
                    } else if (it.type === 'number') {
                        /* v1.14.0：数值项（如「连着失败几次」「每题间隔」） */
                        var mn = (typeof it.min === 'number') ? it.min : 0;
                        var mx = (typeof it.max === 'number') ? it.max : 999;
                        html += '<label style="display:block;margin:4px 0">' + esc(it.label) +
                            '<input type="number" id="' + id + '" min="' + mn + '" max="' + mx + '" step="1" ' +
                            'style="width:74px;font:12px/1.4 sans-serif;margin-left:4px">' +
                            (it.unit ? '<span style="color:#8a97a5;font-size:11px;margin-left:3px">' + esc(it.unit) + '</span>' : '') +
                            '</label>' + desc;
                    }
                }
                box.innerHTML = html;

                for (var k = 0; k < schema.length; k++) {
                    (function (item) {
                        var node = el(ctrlId(item.key));
                        if (!node) return;
                        /* v1.15.0：控件初值 = **当前生效值**。
                         *   v1.14.0 渲染完控件**一个值都不填** ⇒ 复选框永远是未勾、
                         *   下拉永远是第一项、数字框永远是空的 ⇒
                         *   用户看到的是「默认值」，改完又变回「默认值」，
                         *   于是得出「改了没效果、立马跳回原来」的结论。
                         *   现在从 hooks.getSettingValue（= 临时设置优先、否则全局）
                         *   取真实生效值回填。 */
                        var cur = null;
                        try {
                            if (self.hooks && self.hooks.getSettingValue) {
                                cur = self.hooks.getSettingValue(item.key);
                            }
                        } catch (e0) { }
                        if (cur !== null && cur !== undefined) {
                            try {
                                if (item.type === 'bool') node.checked = !!cur;
                                else node.value = String(cur);
                            } catch (e1) { }
                        }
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
        /* v1.15.0：**当前状态**（第几题 / 正在问哪一家） */
        setDetail: function (txt) {
            try {
                var node = el('unrivalExamDetail');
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
        /* v1.14.0：**原始探针结果**独立成块、默认收起。
           以前是把 class 清单 + outerHTML 直接塞进日志正文 ⇒ 面板被撑得巨大、
           用户根本看不到有用的东西。现在：日志区只留人话短句，
           原始数据在这个块里，要看再点开。 */
        addText: function (title, text) {
            try {
                if (!this._box) this.init();
                if (!this._box) return;
                this.texts.push(title + '\n' + text);
                if (this.texts.length > 3) this.texts.shift();
                this.renderProbe();
            } catch (e) { }
        },
        /* v1.14.0：**本场考试速览**（几行短句，来自 examinfo 层） */
        setBrief: function (list) {
            try {
                var node = el(BRIEF_ID);
                if (!node) return;
                var arr = (list && list.length) ? list : [];
                if (!arr.length) { node.style.display = 'none'; node.innerHTML = ''; return; }
                var html = '<div style="font-weight:600;color:#33475c;margin-bottom:2px">本场考试速览</div>';
                for (var i = 0; i < arr.length; i++) {
                    var it = arr[i] || {};
                    var color = (it.tone === 'warn') ? '#b26a00' : ((it.tone === 'ok') ? '#1a7f37' : '#41576b');
                    html += '<div style="color:' + color + '">· ' + esc(it.text || '') + '</div>';
                }
                node.innerHTML = html;
                node.style.display = 'block';
            } catch (e) { }
        },
        /* 原始探针结果块：默认收起，点标题才展开 */
        renderProbe: function () {
            try {
                var self = this;
                var box = el(PROBE_ID);
                if (!box) return;
                if (!this.texts.length) { box.style.display = 'none'; box.innerHTML = ''; return; }
                var open = !!this._probeOpen;
                var html = '<div style="display:flex;align-items:center;gap:6px">' +
                    '<button type="button" id="unrivalExamProbeToggle" style="font-size:12px;cursor:pointer;padding:2px 8px;' +
                    'border:1px solid #c9dcf0;border-radius:4px;background:#fff">' + (open ? '收起原始结果' : '原始探针结果') + '</button>' +
                    '<button type="button" id="unrivalExamProbeCopy" style="font-size:12px;cursor:pointer;padding:2px 8px;' +
                    'border:1px solid #c9dcf0;border-radius:4px;background:#fff">复制</button>' +
                    '<span style="font-size:11px;color:#9aa6b3">只在网址加 &amp;unrivalprobe=1 时才有</span></div>';
                if (open) {
                    html += this.texts.map(function (t) {
                        return '<pre style="white-space:pre-wrap;word-break:break-all;max-height:200px;overflow:auto;' +
                            'background:#f7fbff;border:1px solid #dceaf7;padding:6px;margin:6px 0 0">' +
                            esc(t) + '</pre>';
                    }).join('');
                }
                box.innerHTML = html;
                box.style.display = 'block';
                var tgl = el('unrivalExamProbeToggle');
                if (tgl) {
                    tgl.onclick = function () {
                        try { self._probeOpen = !self._probeOpen; self.renderProbe(); } catch (e) { }
                    };
                }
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
                target.innerHTML = html;
                target.scrollTop = target.scrollHeight;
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
//==================== v1.15.0 考场面板（UI 层）结束 ====================

//==================== v1.15.0 考试端（AI 链 + 当前状态 + 速览只进考前）开始 ====================
// 【v1.15.0 为什么做 —— 用户实测 v1.14.0 后提了五条】
//   ① 「我第一个 AI 失败之后，他不会用第二个 AI 直接就跳过了」
//      根因：v1.14.0 的来源只有「题库 / AI」两个，而 AI 内部**只有一套**
//      （aiState = 当前生效那家）⇒ 第一家超时 ⇒ 没有第二家可试 ⇒ 整题没答上。
//      修法：新增「AI 链」层（aichain 模块）—— 供应商列表的顺序就是链的顺序，
//      一家失败就换下一家；每家**独立**记失败次数、独立熔断（本场考试内跳过它）。
//   ② 「考试页面的日志还是不太好用…你要显示给用户看明确当前状态的东西」
//      修法：日志只留**发生了什么**（谁答的 / 谁挂了 / 换谁了），不再塞题干原文；
//      新增「当前状态」一行（第几题 / 正在问哪一家 / 已答几题）。
//   ③ 「进考试前抓那个五个考试速览，进考试里面就可以收起来了」
//      修法：速览**只在入口页/说明页**显示；进到答题页自动收起。
//   ④ 「进考试之后，这个设置改了之后好像没效果…改完没效果，后面立马就跳回原来」
//      根因：考场临时设置只存在**内存**里，而考试答题页**每翻一题就整页刷新**
//      ⇒ 脚本重新注入 ⇒ 临时设置没了 ⇒ 面板控件回到默认值（看着像「跳回原来」）。
//      修法：临时设置改存 sessionStorage（按考试身份分桶）。
//   ⑤ 「默认值设置好一点」
//      修法：单个 AI 连着失败几次就跳过它，默认 **2 次**（v1.14.0 是 0 = 永不跳过）。
//
// 【v1.13.9 为什么做 —— 用户实测 v1.13.8 后提了三条】
//   ① 「开始」之后每翻一题都要再点一次开始。
//      根因：考试页**一屏一题、翻页是整页刷新**，刷新后脚本被重新注入并再跑一次
//      start()；而 v1.13.8 的 start() 只看「有没有暂停」，**没有「这场考试是不是
//      已经点过开始」这个状态** ⇒ 每翻一页都回到「就绪 · 未开始」，什么也不做。
//      修法：新增 sessionStorage 标记 unrivalExamStarted（内容 = 考试身份 + 时间戳）：
//        · 身份 = 答题页 URL 的 tId(考试ID) / id(答卷号) / courseId / classId；
//          同一场考试翻页这几个值不变 ⇒ 认得出是同一场 ⇒ **自动接着跑**；
//        · 换一场考试（tId 或答卷号变了）⇒ 认不出 ⇒ 回到「就绪 · 未开始」，
//          不会自动开跑（守住「默认不自动开始」这条底线）；
//        · 另有 4 小时时间窗兜底，防止隔天开新考试时误续跑。
//   ② 日志是一坨，看不懂。全部改成人话：去掉「考试端：」「策略：xxx」「**」这类
//      内部信息，只留「现在在干嘛 / 这一题怎么样 / 要不要你管」。
//   ③ 面板逻辑乱。改成：状态一句话 + **一个主按钮**（开始 / 暂停 / 继续，同一时刻
//      只显示一个）+ 已答题数 + 日志默认只留最近 5 条 + 设置默认收起、
//      调试用的探针藏进「调试用」折叠里。
//
// 【这一版为什么做】
//   v1.12.5 之前，考试端的所有选择器都来自**试卷详情页**（.questionLi / span.qtContent /
//   ul.mark_letter>li），而 2026-12-20 终于在用户自建的测试卷里**进了一次真实答题页**，
//   实测证明：**详情页和答题页是两套题面 DOM**（根容器 class 相同，内部完全不同）。
//
//   【2026-12-20 实测（测试卷「新建试卷20261220130643」，10 题 / 50 分）】
//     · 题块容器仍是 `.questionLi`，但内部是：
//         h2.type_tit            题型分组标题（一、 单选题 （共 2 题，10.0 分））
//         h3.mark_name           题号 + span.colorShallow「(单选题, 5.0 分)」+ div>p 题干
//         .stem_answer > div.answerBg   选项**行**（onclick=addChoice/addMultipleChoice）
//           行内 span[data]  字母（A/B/C/D；判断题是 data="true"/"false"）
//           行内 div.answer_p 选项正文
//         input#typeName<qid>   题型中文名（单选题/多选题/填空题/判断题/简答题）
//         input[name=type<qid>] 题型代码（0单选 1多选 2填空 3判断 4简答）
//     · **没有任何 input[type=radio|checkbox]** —— 选项是 div + 内联 onclick。
//     · 选中态：字母 span 加 class `check_answer`（单选/判断）/`check_answer_dx`（多选）。
//     · 填空：每个空一个 UEditor（id = answerEditor<qid><空号>）；简答：UEditor（id = answer<qid>）。
//     · 翻页是**整页刷新**（先 POST 暂存 → location.href 换页），不是 SPA。
//     · 底部按钮文案：中间题「下一题」，**最后一题是「下一步」**（跳整卷预览，不是交卷）。
//     · 答题卡在 .Marking_right_280 → ul.topicNumber_list → li[data-asq]，当前题 li.current。
//     · 交卷限制 `submitLimitTime=10`：**开考 10 分钟内服务端拒绝交卷**（实测第 8~9 分钟被拒）。
//
//   ⇒ v1.12.5 的三套策略在真实答题页上**一道题都认不到**（题块命中但题内选择器全空）。
//
// 【这一版改了什么】
//   ① **新增 S0「答题页式」策略并排在最前**：按上面的真实 DOM 解析题块；
//      题型优先读 input#typeName<qid>（有中文名），代码表兜底。
//   ② **选项模型换成「行 + 字母 span + 正文」**：字母取 span[data]（保留 true/false 语义），
//      正文取 .answer_p，点击目标取**行**（内联 onclick 在行上）。
//   ③ **填空 / 简答从「直接跳过」变成「可作答」**：用页面自己的 UEditor 实例写入
//      （UE.getEditor(id).setContent(...)），提交前页面会 sync 回表单。
//   ④ **翻页改成认真实按钮**：.nextDiv 里的「下一题」才点；遇到「下一步」（最后一题）
//      **停手**（那是整卷预览，不是交卷）；答题卡改用 li[data-asq] + li.current。
//   ⑤ **重入保护**：整页刷新会重新注入脚本，所以每页都会再跑一次；用 sessionStorage
//      记下已处理的 qid，避免重复作答；**已作答的题直接跳过**（服务端会回渲染选中态）。
//   ⑥ 日志/面板补一条**交卷限制提示**（开考 10 分钟内不能交卷）。
//
//   【2026-12-20 真机复测（第 2 次进场，在真实答题页上跑本模块）发现并修掉的问题】
//     A. **aria-checked 是服务端旧值，页面从不更新** —— 选项行是
//        `<div class="clearfix answerBg singleoption" role="radio" aria-checked="true"
//         onclick="addChoice(this);">`，而超星的 addChoice 只做两件事：
//         ① 改字母 span 上的 check_answer class；② 写 #answer<qid>。
//        **aria-checked 一直是服务端渲染时的值。**
//        ⇒ 若拿它判「这题/这个选项是不是已选」，会两头判错：
//          本来没选 → 被当成已选 → 脚本不点（答案落不下去）；
//          本来选中 → 被当成没选 → 再点一次 → 页面把选择**取消**。
//        ⇒ 修法：答题页选项**只看字母 span 自己的 class**
//          （check_answer / check_answer_dx），不走祖先属性启发式。
//     B. **点已选项 = 取消**（addChoice 是 toggle），单选尤其致命；
//        所以「已选就不点」这条判断必须准，否则会把刚选上的答案点没了。
//     C. **真正提交的是答案域 #answer<qid>**（class 只是显示层），
//        所以点完必须**回读答案域**确认落上了，不能只看「有没有 click 过」。
//        v1.12.7 已在 applyExamAnswer 里加了这个回读校验（答不上会如实报「未落上」）。
//     D. **`opt._clicked` 锁存会把「被顶掉」的选项永久锁死** —— 单选里点别的选项会
//        把原来的选择顶掉（选择发生转移），可锁存还在，于是「再选回原来那个选项」
//        永远点不动（真机复现：选 C → 兜底改选 A → 想选回 C，点不动，答案域仍是 A）。
//        ⇒ 点击判据改成「**当前确实没选**才点」，锁存不再当点击条件；
//           多选取消分支同理，只取消**当前真的选中**的选项（否则会把没选的点成选中）。
//
// 【2026-12-20 真机复测（第 3 轮：用户实际装进 ScriptCat 的 v1.12.7）又发现三件事】
//     E. **重考会把上一次的作答带回来** —— 服务端按「学生 + 试卷」保留答案，新一轮进考场时
//        上一轮的选中态/答案域照样渲染出来。脚本「已作答就跳过」于是把整卷 10 题全跳了，
//        用户看着像脚本没干活（实测：第 2 轮、第 3 轮进场都是这个现象）。
//        ⇒ v1.12.8 加面板开关「考试端强制重答」（默认关）：开启后已作答的题也重新作答并覆盖。
//           **只覆盖答案，仍然不自动交卷。**
//     F. **交卷限制是「每场考试自己的设置」，不是固定 10 分钟** —— 页面里有
//        input#submitLimitTime（开考后多少分钟内服务端拒绝交卷，分钟），另有
//        groupLimitTimeType/groupMinLimitTime（分组限制）。实测同一门课不同卷子的值不一样
//        （2026-12-20 本卷读到 submitLimitTime=1，老师改过；另一场是 10）。
//        ⇒ v1.12.8 改成**读页面上的实际值**再提示；页面没设限制时不再说「10 分钟」。
//     G. **整卷预览页被当成了答题页** —— /mooc2/exam/preview 上有全部 10 道题，但它不是答题页；
//        脚本在上面等满 15 秒超时，还自动跑了一次只读探针，报「页面结构可能又变了」（误导）。
//        ⇒ v1.12.8 单独识别成 examPreview：**直接停手**（不识别题、不探针、不作答）。
//
// 【安全边界（有意保留，不动）】
//   · 仍然**只作答、不自动交卷**：交卷是弹窗确认（#submitConfirmPop）。
//   · 默认仍然关闭（unrivalExExam）；探针开关（unrivalExExamProbe）也默认关闭。
//   · 只读页（交卷页 / 试卷详情页 / 考试说明页）一律不识别、不动作。
//   · 探针模式**只读**：绝不 click、绝不请求。
//   · 「下一步」按钮**不点** —— 宁可停在最后一题让人手动交卷，也不越界。
//
// 【证据链】
//   · 2026-12-20 实测原始 DOM / 交互语义 / 交卷规则：工作区
//     exam-research/{README.md, answer-page-dom.md, golden-answer-paper.json}（仓库外，不入库）。
//   · 2026-12-06 静态取证（样式包）：src/tools/exam-probe/exam-css-evidence.md。
//==================== v1.14.0 考试端（速览 + 瘦身 + 续跑）开始 ====================
//===== v1.12.9：AI 失败原因文案（HTTP 状态码 + 服务端给的文案）=====
//  面板的「测试连通性」和考试端的 AI 作答**共用这一个函数** ——
//  二者在同一条构建链、同一个作用域里（面板那段代码写在考试端模块之前，
//  但它只在用户点按钮时才调用，那时这个函数已经定义好了）。
//  起因见文件头 H：第 4 轮真机实测那次是 HTTP 429 / 2056「Token Plan 用量上限」，
//  而日志只有「未能作答」四个字 ⇒ 状态码与服务端文案必须一路透传。
//  兼容各种 OpenAI 兼容服务的错误体：
//    MiniMax  {"error":{"type":"rate_limit_error","message":"… (2056)"}}
//    OpenAI   {"error":{"message":"…","code":"…"}}
//    其它     {"base_resp":{"status_code":2056,"status_msg":"…"}}
var aiErrorText = function (status, body) {
    var s = 'HTTP ' + (status || 0);
    var msg = '';
    try {
        var obj = JSON.parse(String(body || ''));
        if (obj) {
            if (obj.error) {
                msg = String(obj.error.message || obj.error.type || '');
                if (!msg && obj.error.code) msg = String(obj.error.code);
            }
            if (!msg && obj.base_resp) {
                msg = String(obj.base_resp.status_msg || '');
                if (!msg && obj.base_resp.status_code) msg = '错误码 ' + obj.base_resp.status_code;
            }
            if (!msg && obj.message) msg = String(obj.message);
        }
    } catch (e) { }
    if (!msg) {
        msg = String(body || '').replace(/\s+/g, ' ').trim();
    }
    if (msg.length > 80) msg = msg.slice(0, 80) + '…';
    return msg ? (s + '：' + msg) : s;
};

/* ── 分层访问器：业务层只认这三个入口，不直接摸 DOM / sessionStorage ── */
function ST() {
    try {
        if (typeof window !== 'undefined' && window.unrivalExamState) return window.unrivalExamState;
    } catch (e) { }
    return null;
}
function examSettings() {
    try {
        if (typeof window !== 'undefined' && window.unrivalExamSettings) return window.unrivalExamSettings;
    } catch (e) { }
    return null;
}
/* 面板回调：UI 层不认识考试，只把用户的动作转给业务层 */
var EXAM_PANEL_HOOKS = {
    schema: [],
    onStart: function () { try { examDom.begin(); } catch (e) { } },
    onPause: function () { try { examDom.pause(); } catch (e) { } },
    onSettingChange: function (key, value) {
        try { examDom.setOverride(key, value); } catch (e) { }
    },
    getSettingValue: function (key) {
        try {
            var s = examSettings();
            return s ? s.effective(key) : null;
        } catch (e) { return null; }
    }
};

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
        /* v1.13.9：考试说明页 = 「进考试**之前**」那一页。
           以前当成只读页直接跳过 ⇒ 用户在那个页面上什么都看不见（面板都不挂）。
           现在认出来、挂上面板，但**仍然不作答**（那儿没有题目）。 */
        if (/\/examcode\/examnotes\/?$/.test(pathname)) return 'examNotes';
        var newCp = /^\/(exam-ans|mooc-ans)\//.test(pathname);
        if (/\/exam\/test\/reVersionTestStartNew\/?$/.test(pathname)) {
            return newCp ? 'examNew' : 'examOld';
        }
        /* v1.13.9：考试入口页（/exam-ans/exam/test?courseId=…&classId=…）——
           同样是「进考试之前」那一页：没有题目可答，但面板要挂上，
           让用户看得见脚本、能提前点「开始作答」。 */
        if (/\/exam\/test\/?$/.test(pathname)) return 'examEntry';
        //v1.12.8：整卷预览页单独识别 —— 上面是全部题目，但不是答题页（拿不到答案域，
        //也不该在这里作答）。识别成 examPreview 后直接停手。
        if (/\/mooc2\/exam\/preview\/?$/.test(pathname)) return 'examPreview';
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
    //===== 答题页式策略描述（S0，2026-12-20 实测）=====
    //  真实答题页的题块内部（实测）：
    //    .questionLi[data=qid]
    //      h2.type_tit                      题型分组标题
    //      h3.mark_name > span.colorShallow 「(单选题, 5.0 分)」
    //      h3.mark_name > div > p           题干
    //      .stem_answer > div.answerBg      选项**行**（onclick=addChoice / addMultipleChoice）
    //        span[data]                     字母（A/B/C/D；判断题 data="true"/"false"）
    //        div.answer_p                   选项正文
    //      input#typeName<qid>              题型中文名
    //      input[name=type<qid>]            题型代码（0单选 1多选 2填空 3判断 4简答）
    //      textarea[name^=answerEditor<qid>] 填空用的 UEditor（id=answerEditor<qid><空号>）
    //      textarea#answer<qid>             简答用的 UEditor
    answerPageStrategy: {
        id: 'answerPage',
        root: '.questionLi',
        stem: 'h3.mark_name > div',
        typeName: 'input[id^=typeName]',
        typeCode: 'input[name^=type]',
        optRow: '.stem_answer .answerBg',
        optLetter: 'span[data]',
        optText: '.answer_p',
        checkedClass: 'check_answer',
        fillBox: '.stem_answer .Answer',
        fillEditor: 'textarea[name^=answerEditor]',
        essayEditor: 'textarea#answer'
    },
    //===== 答题页式收题（2026-12-20 实测的真实 DOM）=====
    collectFromAnswerPage: function () {
        var res = { list: [], skipped: 0, reasons: {}, hit: false };
        var roots = [];
        try { roots = _d.querySelectorAll('.questionLi'); } catch (e) { roots = []; }
        if (!roots.length) return res;
        for (var i = 0; i < roots.length; i++) {
            var q = this.parseAnswerPageQuestion(roots[i]);
            if (!q) { res.skipped++; continue; }
            res.list.push(q);
        }
        if (res.list.length) res.hit = true;
        return res;
    },
    //===== 解析一个答题页题块 =====
    parseAnswerPageQuestion: function (root) {
        if (!root) return null;
        var qid = '';
        try { qid = String(root.getAttribute('data') || ''); } catch (e0) { }
        var type = this.readAnswerPageType(root, qid);
        var stemEl = null;
        try { stemEl = root.querySelector('h3.mark_name > div'); } catch (e1) { }
        var stem = stemEl ? this.elText(stemEl) : '';
        if (!stem) {
            var h3 = null;
            try { h3 = root.querySelector('h3.mark_name'); } catch (e2) { }
            stem = h3 ? this.elText(h3) : '';
        }
        stem = this.stripExamTypeMark(stem).replace(/^\s*\d+\s*[.、．)）]\s*/, '').replace(/\s+/g, ' ').trim();
        if (!stem || stem.length < 4) return null;
        var q = {
            'question': stem,
            'type': type,
            'options': this.readAnswerPageOptions(root),
            'qid': qid,
            'strategy': 'answerPage',
            'root': root
        };
        //填空 / 简答：没有选项，改走 UEditor 文本作答
        if (type === '填空题' || type === '简答题') {
            q.textEditors = this.readTextEditors(root, qid, type);
            if (!q.textEditors.length) return null;   //读不到编辑器 → 不动这道题
            return q;
        }
        var v = this.validateExamQuestion(q);
        if (!v.ok) return null;
        return q;
    },
    //===== 题型：优先 input#typeName<qid>（中文名），再代码表，再题干标记 =====
    readAnswerPageType: function (root, qid) {
        var el = null;
        try { el = _d.getElementById('typeName' + qid); } catch (e) { }
        var name = el ? String(el.value || '').trim() : '';
        if (name) return name;
        var code = '';
        try {
            var c = root.querySelector('input[name="type' + qid + '"]');
            code = c ? String(c.value || '').trim() : '';
        } catch (e1) { }
        var map = { '0': '单选题', '1': '多选题', '2': '填空题', '3': '判断题', '4': '简答题' };
        if (map[code]) return map[code];
        var mk = null;
        try { mk = root.querySelector('span.colorShallow'); } catch (e2) { }
        if (mk) return this.parseExamType(this.elText(mk));
        return '';
    },
    //===== 选项：行 → 字母 span[data] → 正文 .answer_p =====
    readAnswerPageOptions: function (root) {
        var rows = [];
        try { rows = root.querySelectorAll('.stem_answer .answerBg'); } catch (e) { rows = []; }
        var out = [];
        for (var i = 0; i < rows.length; i++) {
            var row = rows[i];
            var letterEl = null;
            try { letterEl = row.querySelector('span[data]'); } catch (e1) { }
            if (!letterEl) continue;
            var data = String(letterEl.getAttribute('data') || '');        // A/B/C/D 或 true/false
            var shown = String(letterEl.innerText || letterEl.textContent || '').trim();
            var textEl = null;
            try { textEl = row.querySelector('.answer_p'); } catch (e2) { }
            var text = textEl ? this.elText(textEl).replace(/\s+/g, ' ').trim() : '';
            if (!text) {
                //兜底：整行文本去掉字母前缀
                text = this.elText(row).replace(/\s+/g, ' ').trim();
                text = text.replace(/^\s*[A-Ha-h]\s*[.、．)）:：]?\s*/, '').trim();
            }
            var letter = shown || (/^[A-Ha-h]$/.test(data) ? data : '');
            out.push({
                'el': letterEl, 'row': row, 'click': row, 'input': null,
                //domClass：这个选项的「是否已选」**只看字母 span 自己的 class**
                //（真实答题页的 aria-checked 是服务端旧值、页面从不更新，不能当依据）
                'domClass': true,
                'letter': letter, 'data': data, 'text': text, 'full': this.elText(row)
            });
        }
        return out;
    },
    //===== 填空 / 简答的编辑器（页面的 UEditor 实例）=====
    readTextEditors: function (root, qid, type) {
        var out = [];
        if (type === '填空题') {
            var tas = [];
            try { tas = root.querySelectorAll('textarea[name^="answerEditor' + qid + '"]'); } catch (e) { }
            for (var i = 0; i < tas.length; i++) {
                out.push({ 'id': tas[i].id, 'name': tas[i].name, 'kind': 'fill', 'el': tas[i] });
            }
            if (!out.length) {
                //兜底：按 .Answer 容器顺序取
                var boxes = [];
                try { boxes = root.querySelectorAll('.stem_answer .Answer'); } catch (e1) { }
                for (var b = 0; b < boxes.length; b++) {
                    var t2 = null;
                    try { t2 = boxes[b].querySelector('textarea'); } catch (e2) { }
                    if (t2) out.push({ 'id': t2.id, 'name': t2.name, 'kind': 'fill', 'el': t2 });
                }
            }
        } else if (type === '简答题') {
            var ta = null;
            try { ta = _d.getElementById('answer' + qid); } catch (e3) { }
            if (!ta) {
                try { ta = root.querySelector('.stem_answer .eidtDiv textarea'); } catch (e4) { }
            }
            if (!ta) {
                try { ta = root.querySelector('.stem_answer > textarea'); } catch (e5) { }
            }
            if (ta) out.push({ 'id': ta.id, 'name': ta.name, 'kind': 'essay', 'el': ta });
        }
        return out;
    },
    //===== 把文本写进页面的 UEditor（页面提交前会 sync 回表单）=====
    setEditorText: function (edId, text) {
        try {
            var UEref = (_w && _w.UE) ? _w.UE : (typeof UE !== 'undefined' ? UE : null);
            if (!UEref || !UEref.getEditor) return false;
            var ed = UEref.getEditor(edId);
            if (!ed) return false;
            ed.setContent(text);
            try { if (ed.sync) ed.sync(); } catch (e) { }
            return true;
        } catch (e2) { return false; }
    },
    //===== 读 UEditor 里的现有内容（判断这题是不是已经作答过）=====
    getEditorText: function (edId) {
        try {
            var UEref = (_w && _w.UE) ? _w.UE : (typeof UE !== 'undefined' ? UE : null);
            if (UEref && UEref.getEditor) {
                var ed = UEref.getEditor(edId);
                if (ed && ed.getContent) {
                    var c = String(ed.getContent() || '');
                    if (c) return c.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim();
                }
            }
        } catch (e) { }
        try {
            var ta = _d.getElementById(edId);
            if (ta) return String(ta.value || '').replace(/<[^>]*>/g, '').trim();
        } catch (e1) { }
        return '';
    },
    //===== 这道题是不是已经作答过（服务端会回渲染选中态）=====
    isQuestionAnswered: function (q) {
        try {
            if (q.qid) {
                var hid = _d.getElementById('answer' + q.qid);
                if (hid && String(hid.value || '').trim().length) return true;
            }
            if (q.options && q.options.length) {
                for (var i = 0; i < q.options.length; i++) {
                    if (this.isOptChecked(q.options[i])) return true;
                }
            }
            if (q.textEditors && q.textEditors.length) {
                for (var j = 0; j < q.textEditors.length; j++) {
                    if (this.getEditorText(q.textEditors[j].id)) return true;
                }
            }
        } catch (e) { }
        return false;
    },
    //===== 填空 / 简答作答（题库 → AI → 写进 UEditor）=====
    answerTextQuestion: function (q, cb) {
        var self = this;
        var editors = q.textEditors || [];
        var isFill = (q.type === '填空题');
        //v1.12.9：写不进去时**把失败原因带出去**（原来固定写「没有可用答案」，原因被丢掉）
        var write = function (texts, src, reason) {
            if (!texts || !texts.length) { cb(false, reason || src || '没有可用答案'); return; }
            var n = 0;
            for (var i = 0; i < editors.length && i < texts.length; i++) {
                var t = String(texts[i] || '').trim();
                if (!t) continue;
                if (self.setEditorText(editors[i].id, t)) n++;
            }
            cb(n > 0, src);
        };
        //填空题：单空时先查题库（答案短就直接用）
        if (isFill && editors.length === 1) {
            this.ctAsk(q.question, q.type, function (text) {
                var t = text ? String(text).trim() : '';
                if (t && t.length <= 30) { write([t], '题库'); return; }
                self.examAiTextAsk(q, editors.length, write);
            });
            return;
        }
        this.examAiTextAsk(q, editors.length, write);
    },
    //===== AI 作答（填空 / 简答：返回文本答案数组）=====
    //  v1.15.0：**按链试** —— 第一家失败就换下一家（用户实测的核心诉求）。
    examAiTextAsk: function (q, count, cb) {
        var self = this;
        this.examAiRunChain(function (p, done) {
            self.examAiTextAskOne(p, q, count, done);
        }, function (answers, p, err) {
            if (answers && answers.length && p) cb(answers, 'AI ' + p.name);
            else cb(null, err || 'AI 不可用');
        });
    },
    //===== 单家供应商的文本作答 =====
    examAiTextAskOne: function (p, q, count, done) {
        var self = this;
        var need = count || 1;
        var sys = '你是一个严谨的考试答题助手。只输出一个JSON对象，不要解释，不要markdown代码块。格式：{"answers":["答案1","答案2"]}。' +
            (q.type === '填空题'
                ? '这是填空题，每个空给一个尽量简短的答案（词或短语），不要写解释。'
                : '这是简答题，给出要点式作答（2~5 句），只写答案内容。');
        var payload = {
            'model': p.model,
            'temperature': 0,
            'max_tokens': 8000,
            'messages': [{
                'role': 'system',
                'content': sys
            }, {
                'role': 'user',
                'content': '题型：' + q.type + '\n题目：' + q.question
            }]
        };
        if (/minimax/i.test(p.baseUrl)) payload['reasoning_effort'] = 'low';
        try {
            GM_xmlhttpRequest({
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + p.key },
                url: p.baseUrl.replace(/\/+$/, '') + '/chat/completions',
                timeout: p.timeout,
                data: JSON.stringify(payload),
                onload: function (res) {
                    var body = (res && res.responseText) ? res.responseText : '';
                    var status = (res && res.status) ? res.status : 0;
                    //v1.12.9：非 2xx 一律**带出状态码与服务端文案**
                    if (status && (status < 200 || status >= 300)) {
                        done(false, null, 'AI请求失败（' + self.aiErrorText(status, body) + '）');
                        return;
                    }
                    var text = '';
                    try {
                        var data = JSON.parse(body);
                        text = data.choices[0].message.content || '';
                    } catch (e) { }
                    if (!text) { done(false, null, 'AI返回为空'); return; }
                    var answers = null;
                    try {
                        var m = text.match(/\{[\s\S]*\}/);
                        if (m) {
                            var obj = JSON.parse(m[0]);
                            if (obj && obj.answers && obj.answers.length) {
                                answers = [];
                                for (var i = 0; i < obj.answers.length; i++) answers.push(String(obj.answers[i]));
                            }
                        }
                    } catch (e1) { }
                    if (!answers) {
                        var plain = String(text).replace(/^```[a-z]*\s*/i, '').replace(/```$/, '').trim();
                        answers = plain ? [plain] : [];
                    }
                    if (!answers.length) { done(false, null, 'AI返回无法解析'); return; }
                    while (answers.length < need) answers.push(answers[answers.length - 1]);
                    done(true, answers.slice(0, need));
                },
                onerror: function () { done(false, null, 'AI请求失败'); },
                ontimeout: function () { done(false, null, 'AI请求超时'); }
            });
        } catch (e2) { done(false, null, 'AI请求异常'); }
    },
    //===== 收集考试/作业页的题目 =====
    //  返回 { list, skipped, strategies, reasons }
    //  skipped = 题型不支持 / 读不出题干 / 选项数异常 / 只读到字母的题数
    collectExamQuestions: function (kind) {
        var out = [], skipped = 0, reasons = {}, used = [];
        //v1.12.7：先试「答题页式」（2026-12-20 实测的真实 DOM）。
        //  真实答题页题块**内部**和试卷详情页完全不是一套结构（旧策略会命中题块但读不出题），
        //  所以单独解析；命中不了再退回旧的多策略。
        var ap = this.collectFromAnswerPage();
        if (ap.list.length) {
            return { list: ap.list, skipped: ap.skipped, strategies: ['answerPage'], reasons: ap.reasons || {} };
        }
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
        //===== 答题页选项：只看字母 span 自己的 class =====
        //  v1.12.7（2026-12-20 真机实测修正）：真实答题页的选项行带
        //  `role="radio" aria-checked="true"`，但超星页面**从不更新 aria-checked**
        //  （addChoice 只改字母 span 的 check_answer class + 写 #answer<qid>）。
        //  ⇒ 拿祖先的 aria-checked 判「已选」会**两头判错**：
        //      本来没选的被当成已选 → 脚本不点（答案落不下去）；
        //      本来选中的被当成没选 → 再点一次 → 页面把选择**取消**。
        //  ⇒ 答题页一律以「字母 span 上的 check_answer / check_answer_dx」为准。
        if (opt.domClass) {
            try {
                var own = String((opt.el && opt.el.className) || '');
                return /(^|\s)(check_answer|check_answer_dx|check_dx)(\s|$)/i.test(own);
            } catch (e0) { return false; }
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
                    //  页面语义是 toggle（点已选项 = 取消），所以**只在当前确实没选时才点**。
                    //  v1.12.7 真机修正：原先还要求「本脚本没点过」（opt._clicked），
                    //  但单选里点别的选项会把已选项顶掉 —— 此时旧锁存会让这里永远点不动。
                    var on = this.isOptChecked(opt);
                    if (!on) {
                        if (this.clickOpt(opt)) { opt._clicked = true; done++; }
                    }
                } else if (multi) {
                    //多选：把**当前选中**的（尤其是本脚本点上的）取消掉
                    if (this.isOptChecked(opt)) {
                        if (this.clickOpt(opt, true)) opt._clicked = false;
                    }
                }
            } catch (e) { }
        }
        //===== 答题页：点完**回读页面自己的答案域**（#answer<qid>）才算落上 =====
        //  实测：真正提交的是答案域，class 只是显示层；回读能发现「点了但没选上」。
        var verified = null;
        try {
            if (q.qid && q.options && q.options.length && q.options[0] && q.options[0].domClass) {
                var hid = _d.getElementById('answer' + q.qid);
                if (hid) {
                    var val = String(hid.value || '').trim();
                    var byData = '', byLetter = '';
                    for (var k = 0; k < q.options.length; k++) {
                        if (idxs.indexOf(k) < 0) continue;
                        var o2 = q.options[k];
                        byData += String((o2 && o2.data) || '');
                        byLetter += String((o2 && o2.letter) || '');
                    }
                    var norm = function (s) {
                        return String(s || '').split('').filter(function (ch) { return !/[\s,]/.test(ch); }).sort().join('');
                    };
                    verified = { 'value': val, 'expect': byData, 'ok': false, 'missing': [] };
                    for (var m = 0; m < idxs.length; m++) {
                        var o3 = q.options[idxs[m]];
                        var dl = String((o3 && (o3.data || o3.letter)) || '');
                        if (dl && val.indexOf(dl) < 0) verified.missing.push(dl);
                    }
                    //答案域要么等于「按 data 拼的」，要么等于「按字母拼的」（判断题写 true/false）
                    verified.ok = (norm(val) === norm(byData)) || (!!byLetter && norm(val) === norm(byLetter));
                }
            }
        } catch (e2) { }
        return { 'done': done, 'verified': verified };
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
    //===== v1.12.9：从响应体里抽出失败原因（HTTP 状态码 + 服务端给的文案）=====
    //  起因见文件头 H：那次失败是 HTTP 429 + 2056「Token Plan 用量上限」，
    //  但日志只有「未能作答」四个字 ⇒ 状态码与服务端文案必须一路透传。
    //  兼容各种 OpenAI 兼容服务的错误体：
    //    MiniMax  {"error":{"type":"rate_limit_error","message":"… (2056)"}}
    //    OpenAI   {"error":{"message":"…","code":"…"}}
    //    其它     {"base_resp":{"status_code":2056,"status_msg":"…"}}
    aiErrorText: aiErrorText,
    //===== v1.12.9：AI 不可用时的兜底策略（面板可配）=====
    //  'keep'（默认，GM 键 unrivalAiFallback）：**不写任何答案** —— 保留服务端已有的作答。
    //    理由见文件头 I：旧兜底「只选第一项」会覆盖已答对的题，多选还会多勾错项 ⇒ 0 分。
    //  'first'（v1.12.8 及以前的写法）：只选第一项。
    fallbackMode: function () {
        var m = 'keep';
        /* v1.13.8：考试页的临时设置优先于全局设置 */
        var ov = this._ov ? this._ov('aiFallback') : null;
        if (ov !== null && ov !== undefined && ov !== '') {
            m = String(ov);
        } else {
            try { m = String(GM_getValue('unrivalAiFallback', 'keep') || 'keep'); } catch (e) { }
        }
        return (m === 'first') ? 'first' : 'keep';
    },
    //===== v1.14.0：答题来源策略（顺序 + 熔断 + 节奏）=====
    //  用户原话：「这个先后顺序有影响吗？可以设置先后顺序吗？……如果它连着失败了两三次，
    //  连着失败三次吧，或者指定次数，那么本次这个考试就不用它了，或者半个小时内暂时不用它。」
    //  · **顺序**：先题库还是先 AI（考场临时设置里可切，全局也有默认）
    //  · **熔断**：某个来源连着失败 N 次 ⇒ 本次考试（或 N 分钟内）不再用它
    //  · **节奏**：随机抖动 + 每题间隔（之前只接在刷课/作业上，考试端现在也接）
    sourceApi: function () {
        try { return (typeof window !== 'undefined') ? window.unrivalSources : null; } catch (e) { return null; }
    },
    /* v1.14.0：把「现在是哪一场考试」告诉来源策略层 ——
       换一场考试 ⇒ 上一场的失败计数不带过来（连着失败 3 次是「这场」的事）。 */
    sourceScope: function () {
        try {
            var api = this.sourceApi();
            if (!api || !api.scope) return '';
            var id = '';
            try {
                var st = (typeof window !== 'undefined') ? window.unrivalExamState : null;
                if (st && st.currentIdentity) id = String(st.currentIdentity() || '');
            } catch (e0) { }
            return String(api.scope(id) || '');
        } catch (e) { return ''; }
    },
    sourceOrder: function () {
        var v = 'bank';
        try {
            var s = examSettings();
            if (s) v = String(s.effective('examSource') || 'bank');
        } catch (e) { }
        return (v === 'ai') ? 'ai' : 'bank';
    },
    sourcePlan: function () {
        var api = this.sourceApi();
        var order = this.sourceOrder();
        try {
            if (api && api.plan) return api.plan(order);
        } catch (e) { }
        return (order === 'ai')
            ? [{ src: 'ai', label: 'AI' }, { src: 'bank', label: '题库' }]
            : [{ src: 'bank', label: '题库' }, { src: 'ai', label: 'AI' }];
    },
    sourceLimit: function (key) {
        try {
            var s = examSettings();
            if (!s) return 0;
            var n = parseInt(s.effective(key), 10);
            return (isNaN(n) || n < 0) ? 0 : n;
        } catch (e) { return 0; }
    },
    //===== v1.15.0：AI 链的熔断也**按考试分桶** =====
    //  用户要的是「本场考试就都跳过这一家」⇒ 换一场考试重新计数。
    chainScope: function () {
        try {
            var api = this.aiChainApi();
            if (!api || !api.scope) return '';
            var id = this.examIdentity();
            if (!id) return '';
            return api.scope(id);
        } catch (e) { return ''; }
    },
    sourceTripped: function (src) {
        try {
            var api = this.sourceApi();
            return !!(api && api.isTripped && api.isTripped(src));
        } catch (e) { return false; }
    },
    sourceFail: function (src) {
        try {
            var api = this.sourceApi();
            if (!api || !api.recordFail) return null;
            return api.recordFail(src, this.sourceLimit('examSourceFail'), this.sourceLimit('examSourceBreak'));
        } catch (e) { return null; }
    },
    sourceOk: function (src) {
        try {
            var api = this.sourceApi();
            if (api && api.recordOk) api.recordOk(src);
        } catch (e) { }
    },
    //===== v1.14.0：考试端的节奏（随机抖动 + 每题间隔）=====
    //  这两个开关**本来就有一套全局设置**（刷课与章节测验/作业在用），
    //  v1.14.0 给**考试链路补上接线点** —— 考场上还能临时改档位/秒数（只对这一场生效）。
    examExtraDelay: function () {
        var d = 0;
        try {
            var s = examSettings();
            var lvl = s ? String(s.effective('guardRandomDelay') || 'off') : 'off';
            var g = (typeof window !== 'undefined') ? window.unrivalGuard : null;
            if (g && g.randomDelayRange && lvl && lvl !== 'off') {
                var r = g.randomDelayRange(lvl);
                var mn = r[0], mx = r[1];
                d += (mx <= mn) ? mn : (mn + Math.floor(Math.random() * (mx - mn + 1)));
            }
            var per = s ? parseInt(s.effective('guardPerQDelay'), 10) : 0;
            if (!isNaN(per) && per > 0) d += per * 1000;
        } catch (e) { }
        return d > 0 ? d : 0;
    },
    //===== v1.15.0：AI 链（多套供应商按顺序试，一家不行换下一家）=====
    //  用户实测原话：「我第一个 AI 失败之后，他不会用第二个 AI 直接就跳过了」
    //  ⇒ v1.14.0 的「来源」只有题库与 AI 两个，而 AI 内部**只有一套**
    //    （aiState = 当前生效那家）⇒ 第一家超时 ⇒ 没有第二家可试 ⇒ 整题没答上。
    //  现在 AI 这一路展开成**链**（设置中心里供应商列表的顺序），
    //  每一家**独立**记失败次数、独立熔断（见 aichain 模块）。
    aiChainApi: function () {
        try { return (typeof window !== 'undefined') ? window.unrivalAiChain : null; } catch (e) { return null; }
    },
    aiChain: function () {
        try {
            var api = this.aiChainApi();
            if (api && api.chain) {
                var c = api.chain();
                if (c && c.length) return c;
            }
        } catch (e) { }
        /* v1.15.0：**没有链层（或链上是空的）时退回当前那套**（aiState）——
           · 老的「只配了一套 AI」的用法照旧能作答；
           · 业务层不硬依赖链层（链层只是多套时的增强）。 */
        try {
            if (typeof aiState !== 'undefined' && aiState && aiState.enable &&
                aiState.baseUrl && aiState.model && aiState.key) {
                return [{
                    id: String(aiState.providerId || 'runtime'),
                    name: String(aiState.providerName || 'AI'),
                    baseUrl: String(aiState.baseUrl),
                    model: String(aiState.model),
                    key: String(aiState.key),
                    timeout: aiState.timeout
                }];
            }
        } catch (e2) { }
        return [];
    },
    /* 熔断阈值：失败几次就跳过这一家 / 跳过多长时间 */
    aiFailLimit: function () { return this.sourceLimit('examSourceFail'); },
    aiBreakMins: function () { return this.sourceLimit('examSourceBreak'); },
    aiTripped: function (id) {
        try {
            var api = this.aiChainApi();
            return !!(api && api.isTripped && api.isTripped(id));
        } catch (e) { return false; }
    },
    aiFail: function (id) {
        try {
            var api = this.aiChainApi();
            if (!api || !api.recordFail) return null;
            return api.recordFail(id, this.aiFailLimit(), this.aiBreakMins());
        } catch (e) { return null; }
    },
    aiOk: function (id) {
        try {
            var api = this.aiChainApi();
            if (api && api.recordOk) api.recordOk(id);
        } catch (e) { }
    },
    /* 按链试：runOne(provider, done) → done(ok, payload, err)
     *   · 这一家被熔断了 ⇒ 跳过它，换下一家；
     *   · 这一家失败 ⇒ **只记它自己的失败次数**，然后换下一家；
     *   · 链上每一家都试完还不行 ⇒ 才把失败交回上层（原来是「第一家失败就交回」）。 */
    examAiRunChain: function (runOne, cb) {
        var self = this;
        if (!aiState.enable) { cb(null, null, 'AI 未启用'); return; }
        var chain = this.aiChain();
        if (!chain.length) { cb(null, null, 'AI 未配置（设置中心里没有可用的供应商）'); return; }
        var i = 0;
        var lastErr = '';
        var skipped = [];
        var next = function () {
            if (i >= chain.length) {
                var tail = skipped.length ? ('（已跳过：' + skipped.join('、') + '）') : '';
                cb(null, null, (lastErr || '所有 AI 都没答上来') + tail);
                return;
            }
            var p = chain[i++];
            if (self.aiTripped(p.id)) {
                skipped.push(p.name);
                self.log('「' + p.name + '」本场已跳过（连着失败太多次），换下一家', 'orange');
                next();
                return;
            }
            self.setDetail('正在问 ' + p.name);
            runOne(p, function (ok, payload, err) {
                if (ok) { self.aiOk(p.id); cb(payload, p, null); return; }
                lastErr = (p.name + '：' + (err || '请求失败'));
                var st = self.aiFail(p.id);
                if (st && st.tripped) {
                    self.log('「' + p.name + '」连着失败 ' + st.n + ' 次，本场考试不再用它了', 'orange');
                } else {
                    self.log('「' + p.name + '」' + (err || '请求失败') + '，换下一家', 'orange');
                }
                next();
            });
        };
        next();
    },
    //===== AI 作答（选择题；v1.15.0 按链试）=====
    examAiAsk: function (q, cb) {
        var self = this;
        this.examAiRunChain(function (p, done) {
            self.examAiAskOne(p, q, done);
        }, function (idxs, p, err) {
            if (idxs && idxs.length && p) cb(idxs, 'AI ' + p.name);
            else cb(null, err || 'AI 不可用');
        });
    },
    //===== 单家供应商的选择题作答 =====
    examAiAskOne: function (p, q, done) {
        var self = this;
        var lines = [];
        for (var i = 0; i < q.options.length; i++) {
            var t = String(q.options[i].text || '').replace(/^\s*[A-Ha-h]\s*[.、．)）:：]?\s*/, '').trim();
            lines.push((i + 1) + '. ' + t);
        }
        var payload = {
            'model': p.model,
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
        if (/minimax/i.test(p.baseUrl)) payload['reasoning_effort'] = 'low';
        try {
            GM_xmlhttpRequest({
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + p.key },
                url: p.baseUrl.replace(/\/+$/, '') + '/chat/completions',
                timeout: p.timeout,
                data: JSON.stringify(payload),
                onload: function (res) {
                    var body = (res && res.responseText) ? res.responseText : '';
                    var status = (res && res.status) ? res.status : 0;
                    //v1.12.9：非 2xx 一律**带出状态码与服务端文案**
                    //（实测那次是 HTTP 429 + 2056「已达到 Token Plan 用量上限」）
                    if (status && (status < 200 || status >= 300)) {
                        done(false, null, '请求失败（' + self.aiErrorText(status, body) + '）');
                        return;
                    }
                    var text = '';
                    var fin = '';
                    try {
                        var data = JSON.parse(body);
                        text = data.choices[0].message.content || '';
                        fin = data.choices[0].finish_reason || '';
                    } catch (e) { }
                    if (!text) { done(false, null, '返回为空' + (fin ? '（finish_reason=' + fin + '）' : '')); return; }
                    var idx = parseAnswerIndex(text, q.options.length);
                    if (!idx.length) { done(false, null, '返回无法解析'); return; }
                    done(true, idx);
                },
                onerror: function () { done(false, null, '请求失败'); },
                ontimeout: function () { done(false, null, '请求超时'); }
            });
        } catch (e) { done(false, null, '请求异常'); }
    },
    //===== 单题作答：按「来源顺序」走（题库 ↔ AI 可切换）+ 失败熔断 + 兜底 =====
    //  v1.14.0：原来写死「题库 → AI」；现在顺序由考场设置决定（先题库 / 先 AI）。
    //  · **题库没查到不算失败**（只是这道题题库里没有）⇒ 不计入熔断计数；
    //  · **AI 请求失败 / 超时 / 返回没法解析才算失败** ⇒ 计入熔断计数。
    answerExamQuestion: function (q, cb) {
        var self = this;
        //点完要**回读答案域**确认真落上了（实测：点了但没选上的情况真实存在）
        var apply = function (idxs, src, good, reason) {
            var ar = self.applyExamAnswer(q, idxs);
            if (ar && ar.verified && !ar.verified.ok) {
                self.log('' + src + '没能写进答题框（缺 ' +
                    (ar.verified.missing || []).join(',') + '）', 'orange');
                cb(false, src + '(未落上)', reason);
                return;
            }
            cb(good, src, reason);
        };
        var plan = this.sourcePlan();
        var i = 0;
        var lastErr = '';
        var next = function () {
            if (i >= plan.length) {
                //两个来源都没结果 ⇒ 兜底策略由面板决定（默认：保留原答案、不作答）。
                //  旧行为（'first'）：只选第一项 —— 会**覆盖已答对的题**；
                //  超星多选**错选直接 0 分**，多勾一个错项就全错。
                if (self.fallbackMode() === 'first') {
                    apply([0], '兜底', false, lastErr || '没有可用答案');
                    return;
                }
                cb(false, '未作答', lastErr || '题库和 AI 都没结果');
                return;
            }
            var step = plan[i++];
            if (step.src === 'bank') {
                /* 题库这一路的熔断还留在 sources 层（题库自己有 ctFailLimit） */
                if (self.sourceTripped('bank')) {
                    self.log('题库暂时不用了（连着失败太多次）', 'orange');
                    next();
                    return;
                }
                self.ctAsk(q.question, q.type, function (text) {
                    if (text) {
                        var hit = self.matchAnswerText(text, q.options, q.type);
                        if (hit.length) {
                            self.sourceOk('bank');
                            apply(hit, '题库', true);
                            return;
                        }
                    }
                    //题库没查到 —— **不算失败**，只是换下一个来源
                    next();
                });
                return;
            }
            /* AI 这一路：**按链试** ——
               链内每一家各自记失败次数、各自熔断（见 examAiRunChain）；
               链整体不再在 sources 层熔断（否则「所有家都失败过 2 次」
               就会把整条 AI 链关掉，正是用户最不能接受的那种「直接跳过」）。 */
            self.examAiAsk(q, function (idxs, src) {
                if (idxs && idxs.length) {
                    var zero = [];
                    for (var k = 0; k < idxs.length; k++) zero.push(idxs[k] - 1);
                    apply(zero, src || 'AI', true);
                    return;
                }
                lastErr = src || 'AI 不可用';
                next();
            });
        };
        next();
    },
    //===== 本场考试的「最早可交卷时间」限制（**读页面实际设置**，不写死）=====
    //  实测（2026-12-20）：超星的交卷限制是**每场考试自己配的**，页面里有两个来源：
    //    input#submitLimitTime            开考后多少分钟内服务端拒绝交卷（分钟）
    //    input#groupLimitTimeType>0 时，input#groupMinLimitTime 是分组限制（分钟）
    //  同一门课不同卷子的值不一样（本卷读到 submitLimitTime=1，另一场是 10）⇒ 不能写死。
    //  返回：>0 = 限制分钟数；0 = 本场没有设这个限制。
    examSubmitLimitMinutes: function () {
        var n = 0;
        try {
            var el = _d.getElementById('submitLimitTime');
            if (el) n = parseInt(String(el.value || '').replace(/[^\d]/g, ''), 10) || 0;
        } catch (e) { }
        if (!n) {
            try {
                var t = parseInt(String((_d.getElementById('groupLimitTimeType') || {}).value || ''), 10) || 0;
                if (t > 0) {
                    var m = parseInt(String((_d.getElementById('groupMinLimitTime') || {}).value || '').replace(/[^\d]/g, ''), 10) || 0;
                    if (m > 0) n = m;
                }
            } catch (e1) { }
        }
        return n > 0 ? n : 0;
    },
    //===== 交卷限制提示文案（按本场考试的实际设置说话）=====
    examSubmitLimitText: function () {
        var m = this.examSubmitLimitMinutes();
        if (!m) return '本场考试没有设置「开考后不可交卷」的时限，交卷随时可交（脚本仍然不自动交卷）';
        return '本场考试设置了：开考 ' + m + ' 分钟内服务端拒绝交卷（按页面 submitLimitTime 读出来的，请确认已过这个时间再交卷）';
    },
    //===== 面板开关：强制重答（覆盖本场考试已有的答案）=====
    //  GM 键 unrivalExExamForce，**默认关**。
    //  为什么需要：重考时服务端会把上一次的作答带回来（见上面 E 条），
    //  「已作答就跳过」会把整卷跳掉，用户看着像脚本没干活。
    forceReAnswerEnabled: function () {
        /* v1.13.8：考试页的临时设置优先于全局设置 */
        var ov = this._ov ? this._ov('examForce') : null;
        if (ov !== null && ov !== undefined) return !!ov;
        try { return GM_getValue('unrivalExExamForce', '0') == '1'; } catch (e) { return false; }
    },
    //===== 整页作答 =====
    //  v1.12.7：真实答题页**一屏一题**（实测），翻页是**整页刷新**——
    //  刷新后脚本会被重新注入并再跑一次，所以这里只处理「当前这一题」，
    //  已作答的题直接跳过（服务端会回渲染选中态），避免重复作答/重复翻页。
    answerExamPage: function (kind) {
        var self = this;
        /* v1.13.8：暂停中 —— 这一页一个字都不动 */
        if (this.isPaused()) {
            this.log('已暂停，这一页不作答', 'orange');
            return;
        }
        //v1.12.8：强制重答开关（默认关）—— 开启后已作答的题也重新作答并覆盖
        this.forceReAnswer = this.forceReAnswerEnabled();
        if (this.forceReAnswer) {
            this.log('开了强制重答：这场答过的题也会重答一遍', 'orange');
        }
        this._examPages = (this._examPages || 0) + 1;
        if (this._examPages > 200) { this.log('翻页太多次了，先停一下', 'orange'); return; }
        var r = this.collectExamQuestions(kind);
        var qs = r.list;
        if (!qs.length) {
            this.log('这一页没找到能作答的题目', 'orange');
            return;
        }
        this.log('这一页有 ' + qs.length + ' 道题，开始作答', 'green');
        var i = 0, ok = 0, skip = 0;
        var step = function () {
            if (i >= qs.length) {
                var done = self._addDone(ok);
                self.log('这一页答完了（答了 ' + ok + ' 题' +
                    (skip ? '，' + skip + ' 题之前答过、跳过' : '') + '，一共 ' + done + ' 题）', 'green');
                try { self.panel.setHint('已答 ' + done + ' 题，正在翻到下一题…'); } catch (e2) { }
                try { self.panel.setProgress(done); } catch (e3) { }
                self.examNextPage(kind);
                return;
            }
            var q = qs[i++];
            /* v1.15.0：日志改成「**人话 + 明确的当前状态**」——
               用户原话：「日志还是不太好用…你要显示给用户看明确当前状态的东西」。
               · 每条只说**发生了什么**（谁答的 / 谁挂了 / 换成谁了）；
               · **不再把题干原文塞进日志**（题干又长又占地方，真正要的是状态）；
               · 题号写清楚（第几题 / 这一页第几题）。 */
            var qn = i;
            var qtag = '第 ' + qn + '/' + qs.length + ' 题';
            //已经作答过的题 → 默认不重复作答（整页刷新会重新进来，靠这个防重复）；
            //v1.12.8：面板开了「强制重答」就不跳过，直接覆盖重答（仍然不交卷）
            if (self.isQuestionAnswered(q) && !self.forceReAnswer) {
                skip++;
                self.log(qtag + '之前答过了，跳过', 'orange');
                setTimeout(step, 500);
                return;
            }
            try { self.setDetail(qtag + ' · 正在作答'); } catch (e9) { }
            //填空 / 简答：走 UEditor 文本作答
            if (q.type === '填空题' || q.type === '简答题') {
                self.answerTextQuestion(q, function (good, src, reason) {
                    if (good) ok++;
                    self.log(qtag + (good ? ('已答（' + src + '）') : ('没答上（' + (reason || src || '未知原因') + '）')),
                        good ? 'green' : 'orange');
                    /* v1.15.0：「当前状态」那一行跟着结果走（别停在「正在问 X 家」） */
                    try { self.setDetail(qtag + (good ? ('已答（' + src + '）') : '没答上')); } catch (e9b) { }
                    /* v1.14.0：考试端也吃「随机抖动 + 每题间隔」 */
                    setTimeout(step, 1200 + self.examExtraDelay());
                });
                return;
            }
            self.answerExamQuestion(q, function (good, src, reason) {
                if (good) ok++;
                //v1.12.9：未作答/兜底都**带上原因**（AI 未配置 / HTTP 429 / 超时 / 返回无法解析…）
                var head = good ? ('已答（' + src + '）') :
                    (src === '未作答' ? ('没答上（' + (reason || 'AI 用不了') + '），保留原来的答案') :
                        ('没查到答案，随便选了一个（' + (reason || 'AI 用不了') + '）'));
                self.log(qtag + head, good ? 'green' : 'orange');
                try { self.setDetail(qtag + (good ? ('已答（' + src + '）') : '没答上')); } catch (e9c) { }
                /* v1.14.0：考试端也吃「随机抖动 + 每题间隔」（之前只接在刷课/作业上） */
                setTimeout(step, 1200 + self.examExtraDelay());
            });
        };
        step();
    },
    //===== 翻到下一题（不自动交卷）=====
    //  v1.12.7（2026-12-20 实测）：底部 .nextDiv 里的按钮文案有两种 ——
    //    「下一题」= 进入下一题（onclick=getTheNextQuestion(1)）；
    //    「下一步」= **最后一题**，跳「整卷预览」（onclick=topreview()），不是交卷。
    //  ⇒ 只点「下一题」；遇到「下一步」**停手**（宁可停着，也让人手动交卷）。
    //  翻页是整页刷新，刷新后脚本会被重新注入并自动继续，所以这里不再自己递归。
    examNextPage: function (kind) {
        var self = this;
        var next = null, last = null;
        try {
            var els = _d.querySelectorAll('.nextDiv a, .nextDiv button, a.jb_btn, a.btnBlue');
            for (var i = 0; i < els.length; i++) {
                var t = String(els[i].innerText || els[i].textContent || '').replace(/\s+/g, '');
                if (!t) continue;
                if (t.indexOf('下一题') === 0) { if (!next) next = els[i]; }
                else if (t.indexOf('下一步') === 0) { if (!last) last = els[i]; }
            }
        } catch (e) { }
        if (next) {
            /* v1.14.0：翻页前也吃「随机抖动」（全局那项的说明就是「翻章、切页、点选项之前随机等一会儿」） */
            var wait = this.examExtraDelay();
            if (wait > 0) {
                var go = function () {
                    try {
                        next.click();
                        self.log('翻到下一题，接着做', 'green');
                        self.examNavFallback();
                    } catch (e1) { }
                };
                setTimeout(go, wait);
                return;
            }
            try {
                next.click();
                this.log('翻到下一题，接着做', 'green');
                this.examNavFallback();
                return;
            } catch (e1) { }
        }
        if (last) {
            this.log('最后一题做完了，请自己核对后交卷', 'green');
            this.log('' + this.examSubmitLimitText(), 'orange');
            return;
        }
        //答题卡：点当前题号的下一题
        if (this.examNextByCard()) {
            this.log('通过答题卡翻到下一题', 'green');
            this.examNavFallback();
            return;
        }
        this.log('找不到「下一题」，停在当前页了，剩下的题要你自己答', 'orange');
    },
    //===== 翻页兜底：点了没跳走（页面没刷新）时再试一次，最多 3 次 =====
    examNavFallback: function () {
        var self = this;
        this._navRetry = (this._navRetry || 0) + 1;
        if (this._navRetry > 3) return;
        var qid = '';
        try { var q = _d.querySelector('.questionLi'); qid = q ? (q.getAttribute('data') || '') : ''; } catch (e) { }
        setTimeout(function () {
            try {
                var cur = _d.querySelector('.questionLi');
                var curQid = cur ? (cur.getAttribute('data') || '') : '';
                if (curQid && curQid === qid) {
                    self.log('页面没翻过去，再试一次', 'orange');
                    self.examNextPage();
                }
            } catch (e1) { }
        }, 8000);
    },
    //===== 答题卡跳题（尽力而为：认不出当前题就不点）=====
    //  v1.12.7 实测结构：.Marking_right_280 → ul.topicNumber_list → li[data-asq]，
    //  当前题带 class="current"。
    examNextByCard: function () {
        try {
            var items = [];
            var sels = ['.Marking_right_280 ul.topicNumber_list li[data-asq]', 'ul.topicNumber_list li[data-asq]'];
            for (var s = 0; s < sels.length && !items.length; s++) {
                try { items = _d.querySelectorAll(sels[s]); } catch (e0) { items = []; }
            }
            if (!items.length) return false;
            var cur = -1;
            for (var i = 0; i < items.length; i++) {
                var cls = String(items[i].className || '');
                if (/(^|\s)current(\s|$)/i.test(cls) ||
                    (items[i].getAttribute && items[i].getAttribute('aria-current') === 'true')) { cur = i; break; }
            }
            if (cur < 0) return false;   //认不出当前题 → 不点（避免跳到任意题）
            for (var j = cur + 1; j < items.length; j++) {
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
        '[role=radio]', '[aria-checked]', '[data-question]', '[data-index]', 'input[name^=type]',
        //v1.12.7：实测答题页用得上的选择器（2026-12-20）
        '.stem_answer', '.answerBg', '.answer_p', 'span.colorShallow', 'input[id^=typeName]',
        'textarea[name^=answerEditor]', 'textarea[id^=answer]', '.Marking_right_280',
        'li[data-asq]', '.nextDiv', '.check_answer', '.check_answer_dx'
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
        try { this.panel.addText('调试探针结果', txt); } catch (e1) { }
        this.log('调试探针跑完了（只看页面，没作答）', 'green');
        return rep;
    },
    //===== v1.14.0：本场考试速览（把页面藏着的规矩翻成短句）=====
    //  用户原话：「页面上有的就不重复了……本场考试没有那个摄像头、没有人脸，
    //  考试要十分钟提前交卷好像是可以提前探寻出来的，如果能探出来那就要提示出来。」
    //  · 数据层 = examinfo 模块（纯逻辑）：吃隐藏字段，吐短句列表；
    //  · 这一层只负责：读字段 → 交给面板显示；
    //  · **页面上已经看得见的**（考试名称 / 时长 / 时间窗口 / 考试说明）不重复输出。
    showBrief: function () {
        try {
            var info = (typeof window !== 'undefined') ? window.unrivalExamInfo : null;
            if (!info || !info.readFields) return null;
            var fields = info.readFields(_d);
            var list = info.brief(fields);
            this._briefList = list;
            try { this.panel.setBrief(list); } catch (e1) { }
            return list;
        } catch (e2) { return null; }
    },
    //===== 探针**等页面渲染完再跑**（v1.14.0）=====
    //  以前是脚本注入那一刻立刻跑 —— 那时超星的题目 DOM 还没渲染出来，
    //  探针看到的往往是空页面（用户看到的现象是「探针没起作用」）。
    //  现在改成：等题目出现（最多 15 秒）再跑，跑完再提示。
    runProbeWhenReady: function (kind) {
        var self = this;
        var tries = 0;
        var wait = function () {
            tries++;
            var hasQ = false;
            try { hasQ = _d.querySelectorAll('.questionLi, .stem_answer, [id^=typeName]').length > 0; } catch (e) { }
            if (hasQ || tries >= 15) {
                try { self.runProbe(kind); } catch (e1) { }
                return;
            }
            setTimeout(wait, 1000);
        };
        setTimeout(wait, 800);
    },
    //===== 面板（UI 实现在 exampanel.v1.13.9.js；这里只做转发）=====
    //  分层约定：UI 层不认识考试，只把「点了开始 / 点了暂停 / 改了某个设置」
    //  通过 hooks 回调给业务层；业务层也不知道 DOM 长什么样。
    panel: {
        init: function () {
            try {
                var p = this._p();
                if (!p) return;
                var s = examSettings();
                EXAM_PANEL_HOOKS.schema = s ? s.SCHEMA : [];
                p.init(EXAM_PANEL_HOOKS);
            } catch (e) { }
        },
        add: function (h) { try { var p = this._p(); if (p) p.add(h); } catch (e) { } },
        addText: function (t, x) { try { var p = this._p(); if (p) p.addText(t, x); } catch (e) { } },
        setState: function (t, s) { try { var p = this._p(); if (p) p.setState(t, s); } catch (e) { } },
        setHint: function (t) { try { var p = this._p(); if (p) p.setHint(t); } catch (e) { } },
        setProgress: function (n) { try { var p = this._p(); if (p) p.setProgress(n); } catch (e) { } },
        /* v1.15.0：**当前状态**那一行（正在问哪一家 / 第几题） */
        setDetail: function (t) { try { var p = this._p(); if (p) p.setDetail(t); } catch (e) { } },
        /* v1.14.0：本场考试速览（几行短句） */
        setBrief: function (list) { try { var p = this._p(); if (p) p.setBrief(list); } catch (e) { } },
        _p: function () {
            try {
                if (typeof window !== 'undefined' && window.unrivalExamPanel) return window.unrivalExamPanel;
            } catch (e) { }
            return null;
        }
    },
    //===== 考试端日志：写面板 + 写顶层变量（学习页能收到）=====
    log: function (msg, color) {
        var c = (color === 'green') ? '#1a7f37' : ((color === 'orange') ? '#b26a00' : '#333');
        var t = String(msg == null ? '' : msg);
        /* v1.13.9：题干是从页面上抠下来的原文，可能带 < > & ⇒ 进面板前先转义 */
        var safe = t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        try { this.panel.add('<span style="color:' + c + '">' + safe + '</span>'); } catch (e) { }
        try { _w.top.unrivalWorkInfo = t; } catch (e1) { }
    },
    //===== 入口（v1.13.8）：**不自动开始**，等用户点「开始」=====
    //  用户原话：「增加开始暂停按钮，不自动开始」
    //  v1.12.5~v1.12.9 是「进页面就自动开始作答」⇒ 一进考场就自动动题目，
    //  万一还没准备好就被点了（考试页有时限，切屏还可能强制收卷）⇒ 风险太大。
    //  v1.13.8 起：进场只把面板挂上、状态标成「就绪 · 未开始」，
    //  **必须由用户点「开始」**才进入探针 / 作答流程；「暂停」随时能停住。
    start: function (kind, mode) {
        var self = this;
        mode = mode || 'answer';
        this._kind = kind;
        this._mode = mode;
        this.panel.init();
        /* v1.14.0：来源策略按「这场考试」分桶（换场 ⇒ 失败计数清零） */
        try { this.sourceScope(); } catch (e7b) { }
        /* v1.15.0：AI 链的熔断也按考试分桶（换场 ⇒ 重新计数） */
        try { this.chainScope(); } catch (e7d) { }
        /* v1.15.0：临时设置按**考试身份**落盘（考试答题页每翻一题就整页刷新，
           只放内存的话刷新一次就没了 ⇒ 用户改了设置却说「没效果、跳回原来的」）。 */
        try {
            var st2 = examSettings();
            if (st2 && st2.setScope) st2.setScope(this.examIdentity());
        } catch (e7c) { }
        /* v1.15.0：**本场考试速览只在「进考试之前」显示** ——
           用户原话：「进考试前抓那个五个考试速览，进考试里面就可以收起来了，不用一直显示」。
           进到答题页以后那几条规矩已经看过了，继续占着地方就是噪音。 */
        try {
            var briefKind = (kind === 'examEntry' || kind === 'examNotes');
            if (briefKind) {
                this.showBrief();
            } else {
                this.panel.setBrief([]);
            }
        } catch (e8) { }
        /* v1.13.9：调试用探针不再放在考场设置里 —— 改成 URL 带 ?unrivalprobe=1 才跑；
           v1.14.0：改成**等题目渲染完再跑**（以前跑太早，看到的是空页面）。 */
        try { if (this.probeRequested()) { this.runProbeWhenReady(kind); } } catch (e9) { }
        //v1.12.8：整卷预览页 —— 上面是全部题目，但不是答题页（拿不到答案域、也不该在这里作答）。
        if (kind === 'examPreview') {
            this.log('这里是整卷预览页，不作答（回到答题页继续）', 'orange');
            this.setState('整卷预览页 · 不作答', 'preview');
            return;
        }
        /* v1.13.9：进入考试**前**的两个页面（考试入口页 / 考试说明页）——
           这两个页面还没有题目可答，但**必须把面板挂上**：
           用户在「开始考试」那个页面上要能看见脚本在不在、能提前点「开始作答」，
           点完之后进到答题页会自动接着做（不用再点一次）。 */
        if (kind === 'examEntry' || kind === 'examNotes') {
            this._state = 'ready';
            this.setState('还没进答题页', 'ready');
            try { this.panel.setHint('点「开始作答」后，进到答题页就会自动接着做（不用再点一次）'); } catch (e0) { }
            this.log('这是进考试之前的页面，还没有题目可答；点「开始作答」后进到答题页会自动接着做', 'green');
            /* v1.14.0：把探明的结果说一句话（细节在面板的「本场考试速览」里） */
            try {
                var bl = this._briefList || null;
                if (!bl) {
                    var info = (typeof window !== 'undefined') ? window.unrivalExamInfo : null;
                    bl = (info && info.readFields) ? info.brief(info.readFields(_d)) : null;
                    this._briefList = bl;
                }
                if (bl && bl.length) {
                    this.log('已探明本场考试的 ' + bl.length + ' 条规矩（看面板上的「本场考试速览」）', 'green');
                }
            } catch (e7) { }
            return;
        }
        this._state = 'ready';
        if (this.isPaused()) {
            this.setState('已暂停', 'paused');
            try { this.panel.setHint('已暂停，不再动题目；点「继续作答」接着做'); } catch (e1) { }
            this.log('已暂停，点「继续作答」接着做', 'orange');
            return;
        }
        /* v1.13.9：同一场考试、用户已经点过「开始」⇒ 翻页后**自动接着跑**，
           不用每翻一题再点一次开始。 */
        if (this.isStarted()) {
            this.log('接着上次那场，继续作答', 'green');
            this.runAuto(kind, mode, true);
            return;
        }
        this.setState('就绪 · 未开始', 'ready');
        try { this.panel.setHint('点「开始作答」后，脚本会一路答到最后一题（不会自动交卷）'); } catch (e2) { }
        this.log('点「开始作答」后脚本才会动题目（默认不自动开始），会一路答到最后一题，不会自动交卷', 'green');
    },
    //===== 点「开始」=====
    begin: function () {
        var self = this;
        var kind = this._kind;
        if (!kind) return;
        if (kind === 'examPreview') {
            this.log('这里是整卷预览页，不作答', 'orange');
            return;
        }
        if (this._state === 'running') {
            this.log('已经在做了', 'gray');
            return;
        }
        var mode = this.effectiveMode();
        if (mode === 'answer' && !this.examEnabled()) {
            this.log('自动作答没开 —— 点「设置」可以临时打开', 'orange');
            this.setState('自动作答没开', 'ready');
            return;
        }
        /* v1.13.9：进考试之前的页面 —— 这儿没题可答，只把「已授权开始」记下来，
           等进到答题页自动接着做（用户不用再点一次开始）。 */
        if (kind === 'examEntry' || kind === 'examNotes') {
            this.setPaused(false);
            this.setStarted();
            this.setState('等你进答题页', 'ready');
            try { this.panel.setHint('进到答题页就会自动接着做（不用再点一次）'); } catch (e0) { }
            this.log('记住了 —— 进到答题页会自动开始作答', 'green');
            return;
        }
        this.setPaused(false);
        this.setStarted();
        this.log('开始作答（不会自动交卷）', 'green');
        /* v1.14.0：把「这次考试生效的口径」说清楚（来源顺序 / 熔断 / 节奏） */
        try {
            var ord = this.sourceOrder() === 'ai' ? '先问 AI，再查题库' : '先查题库，再问 AI';
            this.log('答题来源：' + ord, 'gray');
            /* v1.15.0：把 AI 链摊开给用户看（哪几家、按什么顺序） */
            var chain = this.aiChain();
            if (chain.length) {
                var names = [];
                for (var ci = 0; ci < chain.length; ci++) names.push(chain[ci].name);
                this.log('AI 共 ' + chain.length + ' 家，按顺序试：' + names.join(' → '), 'gray');
            }
            var fl = this.sourceLimit('examSourceFail');
            if (fl > 0) {
                this.log('某家 AI 连着失败 ' + fl + ' 次，本场就不再用它（换下一家）', 'gray');
            }
            var per = this.sourceLimit('guardPerQDelay');
            var lvl = '';
            try {
                var s2 = examSettings();
                lvl = s2 ? String(s2.effective('guardRandomDelay') || 'off') : 'off';
            } catch (e2) { }
            if (per > 0 || (lvl && lvl !== 'off')) {
                this.log('节奏：' + (lvl && lvl !== 'off' ? ('随机抖动 ' + lvl) : '不抖动') +
                    (per > 0 ? ('，每题之间至少等 ' + per + ' 秒') : ''), 'gray');
            }
        } catch (e1) { }
        this.runAuto(kind, mode, false);
    },
    //===== v1.13.9：真正的作答流程（点「开始」和翻页后自动续跑都走这里）=====
    //  resumed=true 表示这是**翻页后的自动续跑**（用户早就点过「开始作答」了）
    runAuto: function (kind, mode, resumed) {
        var self = this;
        this._state = 'running';
        /* 续跑时把状态文字写明「接着上次那场」——
           提示行会被后面的进度消息覆盖，状态文字才一直看得见。 */
        this.setState(resumed ? '正在作答（接着上次那场）' : '正在作答', 'running');
        try {
            this.panel.setHint(resumed
                ? '正在作答（接着上次那场继续）…别切窗口或标签页'
                : '正在作答（不会自动交卷）；别切窗口或标签页');
        } catch (e0) { }
        if (mode === 'probe' || mode === 'both') {
            //只读探针：等页面渲染一会儿再读，然后什么都不点
            this.log('调试模式：只看页面结构，不作答', 'green');
            var pt = 0;
            var pwait = function () {
                if (self.isPaused()) { setTimeout(pwait, 1000); return; }
                pt++;
                if (pt >= 6) {
                    try { self.runProbe(kind); } catch (e) { }
                    if (mode === 'probe') {
                        self._state = 'done';
                        self.setState('调试探针跑完了', 'done');
                        return;
                    }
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
    //===== 点「暂停」=====
    pause: function () {
        this.setPaused(true);
        this.setState('已暂停', 'paused');
        try { this.panel.setHint('已暂停，不再动题目；点「继续作答」接着做'); } catch (e0) { }
        this.log('已暂停，不再作答', 'orange');
    },
    //===== 暂停状态（真正的实现在 examstate.v1.13.9.js；这里只是转发）=====
    //  考试页每题整页刷新 ⇒ 状态必须落在 sessionStorage（那边已经封装好了）。
    setPaused: function (on) {
        this._paused = !!on;
        try { var s = ST(); if (s) s.setPaused(!!on); } catch (e) { }
    },
    isPaused: function () {
        try { var s = ST(); if (s) return s.isPaused(); } catch (e) { }
        return !!this._paused;
    },
    //===== v1.13.9：状态一句话 + 主按钮联动 =====
    setState: function (txt, state) {
        try {
            if (state) this._state = state;
            this.panel.setState(txt, this._state);
        } catch (e) { }
    },
    //===== v1.15.0：**当前状态**那一行 =====
    //  用户原话：「你要显示给用户看明确当前状态的东西」——
    //  状态行回答「现在到哪了」，日志行回答「刚刚发生了什么」，两者分工。
    setDetail: function (txt) {
        try { this.panel.setDetail(txt); } catch (e) { }
    },
    //===== 考试身份 / 「已授权开始」/ 已答题数（真正的实现在 examstate.v1.13.9.js）=====
    examIdentity: function () {
        try { var s = ST(); return s ? s.currentIdentity() : ''; } catch (e) { return ''; }
    },
    isSameExam: function (a, b) {
        try { var s = ST(); return s ? s.isSameExam(a, b) : false; } catch (e) { return false; }
    },
    setStarted: function () {
        try { var s = ST(); if (s) s.setStarted(); } catch (e) { }
    },
    isStarted: function () {
        try { var s = ST(); return s ? s.isStarted() : false; } catch (e) { return false; }
    },
    _addDone: function (n) {
        try { var s = ST(); return s ? s.addDone(n) : 0; } catch (e) { return 0; }
    },
    //===== v1.13.9：调试用探针的入口 —— URL 带 ?unrivalprobe=1 才跑 =====
    //  探针是**开发期**用来摸页面结构的工具，不该混在考场设置里给用户看；
    //  改成「进考试之前在网址后面加 &unrivalprobe=1」才生效（只读，不作答）。
    probeRequested: function () {
        try {
            var loc = (typeof window !== 'undefined' && window.location) ? window.location : null;
            var s = loc ? String(loc.search || '') : '';
            return /[?&]unrivalprobe=1/.test(s);
        } catch (e) { }
        return false;
    },
    //===== 临时设置（真正的实现在 examsettings.v1.13.9.js；这里只是转发）=====
    //  override 优先于全局设置，且**只对本次考试页面生效**，不写回全局。
    setOverride: function (k, v) {
        try {
            var s = examSettings();
            if (!s) return;
            s.setOverride(k, v);
            this.log('临时设置：' + s.labelOf(k) + ' = ' + s.displayValue(k) + '（只对这次考试有效）', 'black');
        } catch (e) { }
    },
    _ov: function (k) {
        try {
            var s = examSettings();
            if (!s) return null;
            return s.getOverride(k);
        } catch (e) { }
        return null;
    },
    examEnabled: function () {
        try {
            var s = examSettings();
            if (s) return !!s.effective('exam');
        } catch (e0) { }
        try { return GM_getValue('unrivalExExam', '0') == '1'; } catch (e) { return false; }
    },
    probeEnabled: function () {
        //v1.13.9：探针**不再**出现在考场设置里（只读探测，不影响答题）
        //  ⇒ 这里只认全局开关（设置中心·高级与调试）或网址 ?unrivalprobe=1
        try { return GM_getValue('unrivalExExamProbe', '0') == '1'; } catch (e) { return false; }
    },
    pasteEnabled: function () {
        //v1.13.9：复制粘贴只影响「你自己手动复制题干」，**不影响脚本自动作答**
        //  ⇒ 不再作为考场面板的临时设置（全局开关仍然有效）。
        try { return GM_getValue('unrivalExPaste', '0') == '1'; } catch (e) { return false; }
    },
    //===== 这次到底按什么模式跑（探针 / 作答 / 先探针再作答）=====
    effectiveMode: function () {
        var probe = this.probeEnabled();
        var ans = this.examEnabled();
        if (probe && ans) return 'both';
        if (probe) return 'probe';
        return 'answer';
    },
    //===== 作答流程（不自动交卷）=====
    startAnswer: function (kind) {
        var self = this;
        this.log('开始作答：先查题库，查不到再问 AI（不会自动交卷）', 'green');
        this.log('别切窗口或标签页，超星离开太多次会强制收卷', 'orange');
        this.log('交卷得你自己点 —— ' + this.examSubmitLimitText(), 'orange');
        var tries = 0;
        var wait = function () {
            /* v1.13.8：暂停中就什么也不做（继续等） */
            if (self.isPaused()) { setTimeout(wait, 1000); return; }
            tries++;
            var r = self.collectExamQuestions(kind);
            if (r.list.length > 0) { self.answerExamPage(kind); return; }
            if (tries < 15) { setTimeout(wait, 1000); return; }
            self.log('等了半天没找到题目，页面结构可能变了', 'orange');
            try { self.runProbe(kind); } catch (e1) { }
        };
        setTimeout(wait, 800);
    }
};
// 【2026-12-20 第 4 轮真机复测（v1.12.8 装在 ScriptCat 里跑）查出的三件事】
//     H. **「AI 答不上」的真实原因只在服务端，日志却什么都不说** ——
//        那次 MiniMax 返回的是 **HTTP 429 / 错误码 2056「已达到 Token Plan 用量上限」**
//        （账号额度用尽，不是网络断、不是脚本坏、不是模型名错）。
//        但考试端日志只写「未能作答」四个字 —— 失败原因在 `write()` 里被丢掉了，
//        排查只能靠面板的「测试AI连通性」。
//        ⇒ v1.12.9 把**状态码 + 服务端文案**一路透传到日志。
//     I. **AI 不可用时的兜底会覆盖已答对的题** ——
//        旧兜底是「只选第一项」：在「强制重答」开启时，它会把服务端已有的正确答案覆盖掉；
//        多选更糟 —— 多勾一个错项就是 0 分（超星多选错选直接 0 分）。
//        ⇒ v1.12.9 把兜底策略**做成面板可配**（GM 键 unrivalAiFallback）：
//          'keep'（默认）= **不作答、保留原答案**；'first' = 旧行为（只选第一项）。
//     J. **AI 接口只支持一套配置** —— 用户手里可能有多个 Key / 多家服务，
//        换一套就得把面板里的值全改一遍，改错了旧的也找不回来。
//        ⇒ v1.12.9 的面板支持**多供应商**：可保存多套（名称 + Base URL + 模型 + Key），
//          下拉切换当前生效的那一套（旧的三字段继续保留并同步，兼容老用户）。
//
// 【安全边界（不变）】
//   · 仍然**只作答、不自动交卷**；三个只读页仍然不识别；探针仍然只读；
//     「下一步」仍然不点；「强制重答」开关仍然默认关。
//
//==================== v1.15.0 考试端（AI 链 + 当前状态 + 速览只进考前）结束 ====================

    //==================== v1.13.1 统一配置存储（设置与取值的唯一真相源）====================
//==================== v1.15.0 统一配置存储开始 ====================
/* v1.15.0：把「答题来源顺序 + 失败熔断」补到设置中心（全局默认）。
 *   v1.14.0 只把它们做成了「考场临时设置」，设置中心里**一行都没有**
 *   ⇒ 承诺过的「一套开关，两个入口」其实只做了一半：
 *      考场上能临时改，但**上面没有默认值可改**。
 *   现在上面有了：这里改 = 以后每场考试的默认；考场里改 = 只对那一场。
 *   ⚠️ 三个 GM 键（unrivalExExamSource / …SourceFail / …SourceBreak）
 *      v1.14.0 就已经在用，这里只是**暴露到界面**，键本身没改没删。
 *   ⚠️ 新增一个键：unrivalAiTimeout（单次请求超时秒数，默认 30）
 *      —— 原来的 60 秒是写死在基线常量里的，考试里等一分钟太久。
 */
/* v1.13.9：= v1.13.4 的 schema **逐字不动**，只改了**说明文字**。
 *   改文案的原因是「说实话」：查过代码里真实生效的调用点之后发现，
 *   · 「防检测与稳健性」五项的接线点**全在刷课与章节测验/作业**那条链路上，
 *     网页考试作答这条链路一个接线点都没有 ⇒ 在考试里开它们不生效（得写清楚）；
 *   · 「DOM 探针」是开发期工具，对答题结果零影响（说清楚，免得当成功能）；
 *   · 「强制启用复制粘贴」只影响用户手动复制题干，脚本是直接写答案域（说清楚）。
 *   key / gm / id / def / group / saver 一个字都没动 ⇒ 老用户设置不搬家。
 */
/* v1.13.4：= v1.13.1 的 schema **原样不动** + 末尾追加 5 项「风控与节奏」可选开关。
 *   旧 27 项的 key / gm / id / def / group / saver **逐字未变**（加项不是改项），
 *   老用户升级后这 27 项设置原样还在。
 *   新增的 5 项**默认全是关 / 0** —— 默认关时对运行时行为的影响必须是零。
 */
/* v1.13.1：把「用户设置」从「散落在 30 多个 GM 键 + 7 个面板 + 5 个保存按钮里」
 * 收敛成「一份 schema + 一个门面 + 一个设置中心」。
 *
 * 【v1.13.1 相对 v1.13.0 改了什么】
 *   ① **「考试端」→「考试」**：学习通自己有考试客户端（App / 桌面端），
 *      本脚本只管**网页端**。所以分组名从「考试端」改成「考试」，
 *      说明文字里明确写清「只管网页端，App 客户端的考试不在范围内」，
 *      免得用户以为 App 里的考试也会自动作答。
 *      —— 只动**界面文案**，不动任何运行时逻辑、不动任何日志文案。
 *   ② **跨标签页同步**：设置页独立成一个浏览器页面之后，
 *      「在设置页改了 → 学习通页面上的运行面板也要跟着变」就得靠
 *      GM_addValueChangeListener 来做。这一版加了 watchRemoteChanges()：
 *      监听每一个 GM 键，**只处理 remote=true 的变更**（别的标签页写的），
 *      本页自己写的变更会被跳过 —— 否则会自己触发自己、越改越乱。
 *
 * 【为什么要做设置中心】
 *   改动之前，「哪个键管哪个功能」只能靠翻代码：倍速在 unrivalrate、门槛在
 *   unrivalaccuracy、托管在 unrivalAutoRun……而且面板上改一个数要记得点对的那一个
 *   「保存」，忘了点就等于没改。这一版把这件事变成：
 *     · SCHEMA —— 每个设置项写清：存哪个 GM 键、类型、默认值、归哪一组、
 *       界面上叫什么、开了会发生什么（**唯一真相源**，界面由它生成）；
 *     · cfgStore.get(key) —— 运行时取值门面，取不到回落到 schema 默认值；
 *     · cfgStore.set(key, v) —— 写盘入口（写完立刻落盘到本机浏览器）。
 *
 * 【兼容性铁律：一个 GM 键都不改】
 *   schema.gm 指的就是原来那批键，cfgStore.set() 写的还是那批键；
 *   运行时各处（直播助手 / 阅读助手 / 考试 / 题库 / 翻章…）照旧读那批键，
 *   所以**功能行为与改动前逐字等价** —— 这一版只动界面与组织方式。
 *   快照键 unrivalCfg.v2 只用于导出 / 导入 / 对照，不参与运行时取值。
 *
 * 【存储位置】
 *   全部走脚本管理器（ScriptCat）的本地存储：只在这台电脑的这个浏览器里，
 *   **不联网、不上传、不同步到别的设备**。
 */
var cfgStore = (function () {
    'use strict';

    /* 快照键：只用于导出 / 导入 / 对照，运行时不从这里取值 */
    var SNAPSHOT_KEY = 'unrivalCfg.v2';
    var SNAPSHOT_VERSION = 1;

    /* ---------- 分组：设置中心的导航，一组 = 一个使用场景 ---------- */
    var GROUPS = [
        { id: 'play', title: '播放与刷课', desc: '刷课这一段的三个开关：倍速、复习模式、全程托管。' },
        { id: 'bank', title: '题库', desc: '免费题库的并发与自动提交门槛。' },
        { id: 'ai', title: 'AI 接口', desc: '题库查不到时的兜底作答；可以存多套供应商，按顺序当「链」用，一家不行自动换下一家。' },
        { id: 'quiz', title: '章节测验与作业', desc: '「要不要自动做」与「做完提不提交」分开管。' },
        { id: 'live', title: '直播任务点', desc: '直播回放页的后台盯盘与达标判定。' },
        { id: 'read', title: '阅读助手', desc: '阅读正文页自动逐段滚读（只滚动，不发任何请求）。' },
        { id: 'exam', title: '考试', desc: '只管网页端的考试与作业；学习通 App 客户端的考试不在范围内。' },
        { id: 'dev', title: '高级与调试', desc: '调试通道与实验项，平时不用动。' }
    ];

    /* ---------- 设置项清单（唯一真相源） ----------
     * key     内部键（代码里用这个）
     * gm      存储键（**沿用改动前那批键，一个都没改**）
     * alt     兼容用的老键（与 gm 同步写）
     * id      界面控件 id（沿用改动前那批 id，运行时接线靠它定位）
     * type    bool / number / enum / text
     * def     默认值（与改动前的运行时默认值一致）
     * store   落盘形态：num = 写成数字（与旧保存逻辑一致），其余写成字符串
     * group   所属分组
     * saver   旧面板里负责落盘的那个按钮 id（'' = 控件自己的 onchange 负责写）
     * label   界面标题
     * desc    开了会发生什么（写在开关下面，不藏）
     * unit    数值单位
     */
    var ITEMS = [
        {
            key: 'rate', gm: 'unrivalrate', id: 'unrivalRate', type: 'number', def: 1, store: 'num',
            group: 'play', saver: 'updateRateButton', label: '视频倍速', unit: ' 倍',
            desc: '对允许倍速的视频生效。超星不允许倍速的视频会自动降回 1 倍；倍速过高可能导致进度被清空。'
        },
        {
            key: 'review', gm: 'unrivalreview', id: 'reviewModeButton', type: 'bool', def: false,
            group: 'play', saver: '', label: '复习模式',
            desc: '已完成的视频也重看一遍。关着的时候，已完成的视频直接跳过。'
        },
        {
            key: 'autoRun', gm: 'unrivalAutoRun', id: 'unrivalAutoRun', type: 'bool', def: false,
            group: 'play', saver: '', label: '全程托管',
            desc: '遇到直播、阅读这类脚本做不了的任务时跳过并记账，继续推进到最后一节。跳过 ≠ 完成，那一节不会打勾。'
        },

        {
            key: 'doWork', gm: 'unrivaldowork', id: 'autoDoWorkButton', type: 'bool', def: true,
            group: 'quiz', saver: '', label: '自动答题',
            desc: '遇到章节测验 / 作业任务时自动打开并进入。关了就只停在任务列表里。'
        },
        {
            key: 'autoSubmit', gm: 'unrivalautosubmit', id: 'autoSubmitButton', type: 'bool', def: true,
            group: 'quiz', saver: '', label: '自动提交',
            desc: '正确率达到门槛才提交；门槛在「题库」分组里设。'
        },
        {
            key: 'autoSave', gm: 'unrivalautosave', id: 'autoSaveButton', type: 'bool', def: false,
            group: 'quiz', saver: '', label: '自动保存',
            desc: '没达到门槛时只存答案不提交，由你手动交。'
        },
        {
            key: 'workAuto', gm: 'unrivalWorkAuto', id: 'unrivalWorkAuto', type: 'bool', def: true,
            group: 'quiz', saver: 'saveWorkAutoButton', label: '作业页自动作答',
            desc: '进到作业页之后由题库 → AI 作答。上面三个开关决定要不要进、进去之后谁来答。'
        },
        {
            key: 'workSubmit', gm: 'unrivalWorkSubmit', id: 'unrivalWorkSubmit', type: 'bool', def: true,
            group: 'quiz', saver: 'saveWorkAutoButton', label: '有依据才自动提交',
            desc: '只要有一道题没查到依据就不提交，留给你人工确认。'
        },

        {
            key: 'ctToken', gm: 'tikutoken', id: 'unrivalCtToken', type: 'text', def: '',
            group: 'bank', saver: 'saveCtButton', label: '题库 Token（选填）',
            desc: '选填，只影响题库并发；实测不填也能答题。'
        },
        {
            key: 'accuracy', gm: 'unrivalaccuracy', id: 'unrivalAccuracy', type: 'number', def: 80, store: 'num',
            min: 0, max: 100, group: 'bank', saver: 'saveCtButton', label: '自动提交门槛', unit: ' %',
            desc: '章节测验的正确率到这个百分比才自动提交（按答完题的比例算）。'
        },
        {
            key: 'jumpType', gm: 'unrivalJumpTypeReal', alt: 'unrivaljumpType', id: 'unrivalJumpType',
            type: 'enum', def: '1', group: 'bank', saver: 'saveCtButton', label: '翻章模式',
            options: [{ v: '1', t: '遍历（做完一节自动翻到下一节）' }, { v: '2', t: '不跳转（只做当前这一节）' }],
            desc: '「遍历」= 做完一节自动翻到下一节；「不跳转」= 只做当前这一节。'
        },

        {
            key: 'aiProviderName', gm: null, id: 'unrivalAiProviderName', type: 'text', def: '',
            group: 'ai', saver: 'saveAiButton', scope: 'provider', label: '供应商名称',
            desc: '给这一套接口起个名字，方便在上面的下拉里认出它。'
        },
        {
            key: 'aiBaseUrl', gm: 'unrivalAiBaseUrl', id: 'unrivalAiBaseUrl', type: 'text', def: '',
            group: 'ai', saver: 'saveAiButton', scope: 'provider', label: 'Base URL',
            desc: 'OpenAI 兼容接口的根地址，例如 https://api.deepseek.com/v1 —— 不要带 /chat/completions，脚本会自动拼上。'
        },
        {
            key: 'aiModel', gm: 'unrivalAiModel', id: 'unrivalAiModel', type: 'text', def: '',
            group: 'ai', saver: 'saveAiButton', scope: 'provider', label: '模型',
            desc: '例如 deepseek-chat。推理型模型（MiniMax 等）会把思考 token 计入 max_tokens，脚本已把上限放宽到 8000。'
        },
        {
            key: 'aiKey', gm: 'unrivalAiKey', id: 'unrivalAiKey', type: 'text', def: '',
            group: 'ai', saver: 'saveAiButton', scope: 'provider', label: 'API Key',
            desc: '只存在你浏览器的脚本管理器存储里，脚本文件本身不含任何密钥。'
        },
        {
            key: 'aiTimeout', gm: 'unrivalAiTimeout', id: 'unrivalAiTimeout',
            type: 'number', def: 30, store: 'num', min: 5, max: 300, step: 5,
            group: 'ai', saver: 'saveAiButton', label: '单次请求超时', unit: ' 秒',
            desc: '问一家 AI 等多久算超时（超时就换下一家）。**v1.15.0 起**：供应商可以配多套，按顺序当「链」用，一家不行自动换下一家；这一项是链上每一家的默认等待上限。'
        },
        {
            key: 'aiFallback', gm: 'unrivalAiFallback', id: 'unrivalAiFallback', type: 'enum', def: 'keep',
            group: 'ai', saver: 'saveExButton', label: 'AI 不可用时的兜底',
            options: [{ v: 'keep', t: '保留原答案，不作答' }, { v: 'first', t: '只选第一项' }],
            desc: '题库与 AI 都没给出依据时的退路。默认保留原答案 —— 错选多选会被直接判 0 分。'
        },

        {
            key: 'liveAssist', gm: 'unrivalLiveAssist', id: 'unrivalLiveAssist', type: 'bool', def: false,
            group: 'live', saver: 'saveExButton', label: '直播任务点助手',
            desc: '后台标签页打开官方回放页并盯服务端账本，到达标线判完成。实测服务端只认心跳、不校验视频是否真在播。'
        },
        {
            key: 'liveRatio', gm: 'unrivalLiveRatio', id: 'unrivalLiveRatio', type: 'number', def: 0.9,
            min: 0.1, max: 1, step: 0.05, group: 'live', saver: 'saveExButton', label: '达标线',
            desc: '服务端账本记到这个比例就算完成（0.9 = 90%）。'
        },
        {
            key: 'liveMode', gm: 'unrivalLiveMode', id: 'unrivalLiveMode', type: 'enum', def: 'play',
            group: 'live', saver: 'saveExButton', label: '直播模式',
            options: [{ v: 'play', t: '真实播放（后台回放页真播，脚本按官方节奏补发心跳兜底）' },
            { v: 'auto', t: '无人值守（不打开回放页、不播放视频，只发心跳计分）' }],
            desc: '两种模式服务端都只认心跳、不校验视频是否真在播，请自行取舍。'
        },

        {
            key: 'readAssist', gm: 'unrivalReadAssist', id: 'unrivalReadAssist', type: 'bool', def: false,
            group: 'read', saver: 'saveExButton', label: '阅读助手',
            desc: '打开阅读正文页后自动逐段滚着读完，<b>一直读到加载不出来为止</b>（往下滚才加载出来的后半篇也读）。全程只滚动，不发任何完成上报请求。'
        },
        {
            key: 'readSpeed', gm: 'unrivalReadSpeed', id: 'unrivalReadSpeed', type: 'number', def: 10,
            min: 0.3, max: 10, step: 0.1, group: 'read', saver: 'saveExButton', label: '每段停留', unit: ' 秒',
            desc: '超星按真实浏览时长判定阅读任务完成，所以读多久就是多久，不能秒过。'
        },

        {
            key: 'exExam', gm: 'unrivalExExam', id: 'unrivalExExam', type: 'bool', def: false,
            group: 'exam', saver: 'saveExButton', label: '网页考试/作业自动作答（只作答，不自动交卷）',
            desc: '只对**网页端**的考试/作业页生效；学习通 App 客户端的考试不在范围内。只作答、不自动交卷（考试页切屏或离开超阈值会强制收卷）。考场里也有「开始作答 / 暂停」按钮，可以临时开停。'
        },
        {
            key: 'exExamProbe', gm: 'unrivalExExamProbe', id: 'unrivalExExamProbe', type: 'bool', def: false,
            group: 'exam', saver: 'saveExButton', label: '考试页结构探针（开发用，只读）',
            desc: '只读取网页考试页结构并输出到页面面板，不点任何选项、不消耗考试机会。**这是开发期摸页面结构用的，对答题结果零影响**，平时不用开；也可以在考试页网址后面加 &unrivalprobe=1 临时跑一次。'
        },
        {
            key: 'exExamForce', gm: 'unrivalExExamForce', id: 'unrivalExExamForce', type: 'bool', def: false,
            group: 'exam', saver: 'saveExButton', label: '网页考试强制重答',
            desc: '覆盖本场考试已有的答案。重考时服务端会带回上次答案，默认整卷跳过。'
        },
        {
            key: 'exPaste', gm: 'unrivalExPaste', id: 'unrivalExPaste', type: 'bool', def: false,
            group: 'exam', saver: 'saveExButton', label: '网页考试页强制启用复制粘贴',
            desc: '解除网页考试页的复制/粘贴/右键限制，方便把题干复制出来搜题。**不影响脚本自动作答**（脚本是直接写答案域、点选项，不走粘贴通道）。'
        },
        /* ===== v1.15.0：答题来源顺序 + 失败熔断的**全局默认** =====
         * v1.14.0 只把它们做成了「考场临时设置」，设置中心里没有对应的行
         * ⇒ 「一套开关，两个入口」只做了一半（上面没有默认值可改）。
         * 现在补齐：这里改的是**以后每场考试**的默认值；
         * 考场面板里临时改的，仍然只对那一场生效。
         * ⚠️ 三个键（unrivalExExamSource / …SourceFail / …SourceBreak）
         *    v1.14.0 就已经在考场临时设置里用着了，这里只是**把它们暴露到设置中心**，
         *    GM 键本身一个都没改、没删。 */
        {
            key: 'examSource', gm: 'unrivalExExamSource', id: 'unrivalExExamSource',
            type: 'enum', def: 'bank', group: 'exam', saver: 'saveExButton',
            label: '答题先查什么',
            options: [{ v: 'bank', t: '先题库，查不到再问 AI（默认）' }, { v: 'ai', t: '先问 AI，答不上再查题库' }],
            desc: '这一题先问谁。题库查不到不算失败，会自动接着问 AI。'
        },
        {
            key: 'examSourceFail', gm: 'unrivalExExamSourceFail', id: 'unrivalExExamSourceFail',
            type: 'number', def: 2, store: 'num', min: 1, max: 20, step: 1,
            group: 'exam', saver: 'saveExButton', label: '单个 AI 连着失败几次就跳过它', unit: ' 次',
            desc: '**默认 2 次**。这一家 AI 连着失败这么多次（本场考试内），就先不用它了，换下一家；答题框里答不上题的题不会因此被放弃。'
        },
        {
            key: 'examSourceBreak', gm: 'unrivalExExamSourceBreak', id: 'unrivalExExamSourceBreak',
            type: 'number', def: 0, store: 'num', min: 0, max: 1440, step: 1,
            group: 'exam', saver: 'saveExButton', label: '跳过多长时间', unit: ' 分钟',
            desc: '0 = 本次考试内一直跳过这一家（换下一家继续用）；填分钟数就是只跳过这么久，到点自动恢复。'
        },

        {
            key: 'dbgEnabled', gm: 'unrivalDbgEnabled', id: 'unrivalDbgEnabled', type: 'bool', def: false,
            group: 'dev', saver: 'saveDbgButton', label: '调试模式',
            desc: '仅开发时使用：需先在本机运行 log-sink。开启后面板日志实时落盘，并可用 POST /__cmd 远程操控脚本。'
        },
        {
            key: 'dbgSink', gm: 'unrivalDbgSink', id: 'unrivalDbgSink', type: 'text',
            def: 'http://127.0.0.1:8124', group: 'dev', saver: 'saveDbgButton', label: '接收端地址',
            desc: 'log-sink 的监听地址（默认本机 8124 端口）。'
        },

        /* ---------- v1.13.4：风控与节奏（B 档，默认全关）----------
         * 这一组是**可选的拟人化/限速**开关，**默认全是关 / 0** ——
         * 默认关时对运行时行为的影响必须是零（硬验收标准，见
         * docs/防检测与稳健性设计.md §5）。
         * ⚠️ 「故意答错率」会真实拉低作业分数，但**不影响提交判定** ——
         *    提交看的是「答完了没有」（DOM 上有没有选中），不是答得对不对，
         *    所以故意答错的题**照样算已答**，提交不会被卡住（实测代码后更正，
         *    原设计以为要改分母，那是错的 —— 见 docs/防检测与稳健性设计.md §B4）。
         *    src/modules/guard.v1.13.4.js。
         * ⚠️ 落盘沿用既有处理器 saveAiButton（不新增保存按钮）。
         */
        {
            key: 'guardRandomDelay', gm: 'unrivalGuardRandomDelay', id: 'unrivalGuardRandomDelaySel',
            type: 'enum', def: 'off', group: 'dev', saver: 'saveAiButton', label: '随机延迟',
            options: [
                { v: 'off', t: '关（不额外等待）' },
                { v: 'low', t: '低（每次操作前等 1~3 秒）' },
                { v: 'mid', t: '中（3~8 秒）' },
                { v: 'high', t: '高（8~20 秒）' }
            ],
            desc: '翻章、切页、点选项之前随机等一会儿，让操作节奏不那么规律。会拖慢整体流程。**v1.14.0 起网页考试作答也接上了**（每题之前、翻页之前都等）；考试现场还能在考场面板里临时改档位（只对这一场生效）。'
        },
        {
            key: 'guardPerQDelay', gm: 'unrivalGuardPerQDelay', id: 'unrivalGuardPerQDelay',
            type: 'number', def: 0, store: 'num', min: 0, max: 120,
            group: 'dev', saver: 'saveAiButton', label: '每题间隔', unit: ' 秒',
            desc: '每答一题之间至少等这么久。0 = 不等待。一份几十道题的测验会明显变慢。**v1.14.0 起网页考试作答也接上了**；考试现场还能在考场面板里临时改秒数（只对这一场生效）。'
        },
        {
            key: 'guardDailyLimit', gm: 'unrivalGuardDailyLimit', id: 'unrivalGuardDailyLimit',
            type: 'number', def: 0, store: 'num', min: 0, max: 1440,
            group: 'dev', saver: 'saveAiButton', label: '每日时长上限', unit: ' 分钟',
            desc: '当天累计运行超过这个分钟数就自动暂停，次日恢复。0 = 不限。注意可能停在半路。**只作用于章节测验/作业**，网页考试作答这条链路目前没有接线，在考试里开不生效。'
        },
        {
            key: 'guardWrongRate', gm: 'unrivalGuardWrongRate', id: 'unrivalGuardWrongRate',
            type: 'number', def: 0, store: 'num', min: 0, max: 30,
            group: 'dev', saver: 'saveAiButton', label: '故意答错率', unit: ' %',
            desc: '脚本自己作答的题里，有多少比例故意选一个错项。会真实拉低作业分数；但不影响「答完了没有」的判定，提交不会被卡住。0 = 不故意答错。**只作用于章节测验/作业**，网页考试作答这条链路目前没有接线，在考试里开不生效。'
        },
        {
            key: 'guardRealTime', gm: 'unrivalGuardRealTime', id: 'unrivalGuardRealTime',
            type: 'bool', def: false, group: 'dev', saver: 'saveAiButton', label: '1:1 时长模拟',
            desc: '视频进度按真实时间推进（不加速），让观看时长与进度对齐。会很慢，且可能影响任务点判定。实验性。只作用于刷课视频，**与考试作答无关**。'
        }
    ];

    /* ---------- 索引 ---------- */
    var byKey = {}, byGroup = {}, byId = {};
    (function () {
        for (var i = 0; i < ITEMS.length; i++) {
            var it = ITEMS[i];
            byKey[it.key] = it;
            byId[it.id] = it;
            if (!byGroup[it.group]) byGroup[it.group] = [];
            byGroup[it.group].push(it);
        }
    })();

    /* ---------- 取值 ---------- */
    function rawValue(it) {
        var v;
        if (!it.gm) return undefined;
        try { v = GM_getValue(it.gm, undefined); } catch (e) { v = undefined; }
        if (v === undefined || v === null) {
            if (it.alt) {
                try { v = GM_getValue(it.alt, undefined); } catch (e2) { v = undefined; }
            }
        }
        return v;
    }

    /* 归一化：类型不符 / 越界 / 枚举不认识 → 回落默认值（跟旧逻辑的兜底一致） */
    function normalize(it, v) {
        if (v === undefined || v === null) v = it.def;
        if (it.type === 'text') return String(v);
        if (it.type === 'bool') return (v === true || v === 1 || v === '1' || v === 'true');
        if (it.type === 'number') {
            var n = parseFloat(v);
            if (isNaN(n)) n = parseFloat(it.def);
            if (isNaN(n)) n = 0;
            if (it.min !== undefined && n < it.min) n = it.min;
            if (it.max !== undefined && n > it.max) n = it.max;
            return n;
        }
        if (it.type === 'enum') {
            var s = String(v);
            for (var i = 0; i < it.options.length; i++) {
                if (it.options[i].v === s) return s;
            }
            return String(it.def);
        }
        return v;
    }

    function get(key) {
        var it = byKey[key];
        if (!it) return undefined;
        return normalize(it, rawValue(it));
    }

    /* ---------- 写值 ---------- */
    function storeValue(it, v) {
        var out;
        if (it.type === 'bool') out = v ? '1' : '0';
        else if (it.type === 'number' && it.store === 'num') out = (Math.floor(v) === v) ? parseInt(v, 10) : v;
        else out = String(v);
        if (it.gm) {
            try { GM_setValue(it.gm, out); } catch (e) { }
        }
        if (it.alt) {
            try { GM_setValue(it.alt, out); } catch (e2) { }
        }
        return out;
    }

    function set(key, value) {
        var it = byKey[key];
        if (!it) return undefined;
        var v = normalize(it, value);
        storeValue(it, v);
        writeSnapshot();
        return v;
    }

    /* ---------- 快照（导出 / 导入 / 对照用） ---------- */
    function all() {
        var out = {};
        for (var i = 0; i < ITEMS.length; i++) out[ITEMS[i].key] = get(ITEMS[i].key);
        return out;
    }

    function writeSnapshot() {
        try {
            GM_setValue(SNAPSHOT_KEY, JSON.stringify({
                v: SNAPSHOT_VERSION,
                at: Date.now(),
                values: all()
            }));
        } catch (e) { }
    }

    function exportText() {
        return JSON.stringify({ v: SNAPSHOT_VERSION, at: Date.now(), values: all() }, null, 2);
    }

    function importText(text) {
        var res = { ok: false, applied: [], skipped: [], error: '' };
        var data;
        try { data = JSON.parse(text); } catch (e) { res.error = '不是合法的 JSON'; return res; }
        var values = (data && data.values) ? data.values : data;
        if (!values || typeof values !== 'object') { res.error = '格式不对：应当是 {"values":{...}}'; return res; }
        for (var k in values) {
            if (!Object.prototype.hasOwnProperty.call(values, k)) continue;
            if (!byKey[k]) { res.skipped.push(k); continue; }
            set(k, values[k]);
            res.applied.push(k);
        }
        writeSnapshot();
        res.ok = true;
        return res;
    }

    function reset(groupId) {
        var list = groupId ? (byGroup[groupId] || []) : ITEMS;
        var touched = [];
        for (var i = 0; i < list.length; i++) {
            set(list[i].key, list[i].def);
            touched.push(list[i].key);
        }
        return touched;
    }

    /* ---------- 给界面用的读法 ---------- */
    function groups() { return GROUPS; }
    function itemsOf(groupId) { return byGroup[groupId] || []; }
    function itemOf(key) { return byKey[key] || null; }
    function itemById(id) { return byId[id] || null; }
    function count() { return ITEMS.length; }

    /* 某个设置项当前值的「人话」写法（运行面板的摘要条用） */
    function display(key) {
        var it = byKey[key];
        if (!it) return '';
        var v = get(key);
        if (it.type === 'bool') return v ? '开' : '关';
        if (it.type === 'number') {
            var n = (Math.floor(v) === v) ? parseInt(v, 10) : v;
            return String(n) + (it.unit || '');
        }
        if (it.type === 'enum') {
            for (var i = 0; i < it.options.length; i++) {
                if (it.options[i].v === String(v)) return it.options[i].t.split('（')[0];
            }
            return String(v);
        }
        return (v === '' ? '未填' : String(v));
    }

    /* 某个设置项的简短状态（摘要条上的小圆点用）：true = 开着 / false = 关着 / null = 中性 */
    function state(key) {
        var it = byKey[key];
        if (!it) return null;
        if (it.type === 'bool') return get(key);
        return null;
    }

    /* ---------- v1.13.1：跨标签页同步 ----------
     * 设置页独立成一个浏览器页面之后，「在设置页改了 → 学习通页面上也要跟着变」
     * 靠的就是 GM_addValueChangeListener。
     *   · 监听**每一个 GM 键**（alt 键不单独监听：主键变了就够了）；
     *   · **只处理 remote = true 的变更** —— 那是「别的标签页写的」；
     *     本页自己写的变更 remote = false，直接跳过，否则会自己触发自己、
     *     越改越乱（写盘 → 回调 → 再写盘 …）。
     *   · 没有 GM_addValueChangeListener 的环境（老脚本管理器）静默跳过，
     *     不影响其余功能。
     */
    var watching = false;
    function watchRemoteChanges(onChange) {
        if (watching) return false;
        if (typeof GM_addValueChangeListener !== 'function') return false;
        watching = true;
        for (var i = 0; i < ITEMS.length; i++) {
            (function (it) {
                if (!it.gm) return;
                try {
                    GM_addValueChangeListener(it.gm, function (name, oldValue, newValue, remote) {
                        if (!remote) return;
                        if (onChange) { try { onChange(it, newValue); } catch (e) { } }
                    });
                } catch (e) { }
            })(ITEMS[i]);
        }
        return true;
    }

    return {
        SNAPSHOT_KEY: SNAPSHOT_KEY,
        GROUPS: GROUPS,
        ITEMS: ITEMS,
        get: get,
        set: set,
        all: all,
        groups: groups,
        itemsOf: itemsOf,
        itemOf: itemOf,
        itemById: itemById,
        count: count,
        display: display,
        state: state,
        exportText: exportText,
        importText: importText,
        reset: reset,
        writeSnapshot: writeSnapshot,
        watchRemoteChanges: watchRemoteChanges
    };
})();
//==================== v1.15.0 统一配置存储结束 ====================

//==================== v1.13.1 设置中心（独立的设置页面）====================
//==================== v1.15.0 设置中心开始 ====================
/* v1.15.0：**真锁住宿主页的滚动**（用户反馈 v1.14.0 之后「还是会往上动」）。
 *
 * 【用户原话】
 *   「设置里面设置那个页面，我滑到靠下部分的地方，还是会往上动」
 *
 * 【v1.14.0 为什么没治好（代码事实 + 两种真实页面结构）】
 *   v1.14.0 只做了 「html/body { overflow:hidden }」。这挡不住两种情况：
 *   ① **超星课程页的内容常在 iframe 里** —— 我们脚本跑在 iframe 里，
 *      锁的是 iframe 的 body，**父页面照样能滚**
 *      ⇒ 整个 iframe（连同里面的设置浮层）跟着父页面往上跑；
 *   ② 宿主页给祖先加了 「transform」 ⇒ 里面的 「position:fixed」 变成「相对那个祖先」
 *      ⇒ 浮层不再钉在视口上，而是**跟着页面一起动**
 *      ⇒ 用户往下滑，浮层却「往上动」。
 *
 * 【v1.15.0 的做法】
 *   ① 锁**最上层文档**（window.top）的 html/body 滚动（同源才碰，跨域跳过）；
 *   ② body 上标准滚动锁（position:fixed + 负 top + width:100%）
 *      —— 连「transform 祖先导致 fixed 失效」这种情况也一并按住；
 *   ③ 关闭时**原样还原**样式与滚动位置；
 *   ④ 滚动守卫的手势窗口从 260ms 放宽到 700ms
 *      —— 惯性滚动 / 平滑滚动会让「最后一个 wheel」与「scroll」拉开几百毫秒，
 *        窗口太窄会把用户自己的滚动误判成「被抢」而弹回去。
 *
 * 【v1.14.0：修「在课程页点设置，往下滑会自动往上滑」。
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
            /* v1.15.0：列表顺序 = **链的顺序**（第一家先试）⇒ 把顺序写进选项里，
               用户一眼能看出「谁先谁后」，不用猜。 */
            var tag = (i + 1) + '. ' + String(arr[i].name || ('供应商 ' + (i + 1)));
            if (arr[i].enabled === false) tag += '（已停用）';
            op.textContent = tag;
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
        var arr = aiList();
        var on = 0;
        for (var i = 0; i < arr.length; i++) { if (arr[i].enabled !== false) on++; }
        var pfx = n ? ('当前供应商「' + n + '」：') : '';
        /* v1.15.0：把「链上有几家可用」直接写出来（用户最关心的是还有没有备用） */
        var chainTxt = (arr.length > 1) ? ('　链上共 ' + on + ' 家可用（按顺序试）') : '';
        st.innerHTML = (b && m && k)
            ? (pfx + '已配置：' + m + ' @ ' + b + chainTxt)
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
        /* v1.15.0：「这一套启用」复选框（停用的不参与链） */
        try {
            var en = D().getElementById('unrivalAiProviderEnabled');
            if (en) en.checked = hit ? (hit.enabled !== false) : true;
        } catch (e2) { }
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
        /* v1.15.0：停用的供应商不参与链（enabled:false ⇒ 链层直接跳过它） */
        try {
            var en = D().getElementById('unrivalAiProviderEnabled');
            hit.enabled = en ? !!en.checked : true;
        } catch (e3) { }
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

    /* ================= v1.15.0：AI 供应商链（预设 / 拉模型 / 上下移） ================= */
    /* 【为什么要做这些】
     *   用户原话：「你这个填模型的地方设置…认真研究一下一些模型网关，
     *     比如说 CC switch、CPA、magpie…接入模型的时候精简高效一点，
     *     用最精简的东西能够做出来，最大最高质的效果」。
     *   参考这类网关工具的共同做法，落到本脚本上就三件事：
     *     ① **预设**：选一个服务商就把 Base URL 填好，不用背地址；
     *     ② **拉取模型**：一键问接口要模型名，不用抄；
     *     ③ **顺序**：列表顺序 = 链的顺序（上移/下移就能换谁先试）。
     *   全部只做在「已有的四个字段 + 一个列表」上，不引入新的复杂概念。
     */

    /* 常见 OpenAI 兼容服务（只给地址与建议模型名，Key 永远由用户自己填） */
    var AI_PRESETS = [
        { t: '自定义（手填地址）', u: '', m: '' },
        { t: 'DeepSeek', u: 'https://api.deepseek.com/v1', m: 'deepseek-chat' },
        { t: '智谱 GLM', u: 'https://open.bigmodel.cn/api/paas/v4', m: 'glm-4-flash' },
        { t: 'Kimi（月之暗面）', u: 'https://api.moonshot.cn/v1', m: 'moonshot-v1-8k' },
        { t: '硅基流动', u: 'https://api.siliconflow.cn/v1', m: 'Qwen/Qwen2.5-7B-Instruct' },
        { t: 'OpenAI', u: 'https://api.openai.com/v1', m: 'gpt-4o-mini' },
        { t: '本机网关（CLIProxyAPI 等）', u: 'http://127.0.0.1:8317/v1', m: '' },
        { t: 'Ollama（本机）', u: 'http://127.0.0.1:11434/v1', m: '' }
    ];

    function aiFillPreset() {
        var sel = D().getElementById('unrivalAiPreset');
        if (!sel) return;
        var cur = String(sel.getAttribute('data-current') || '');
        sel.innerHTML = '';
        for (var i = 0; i < AI_PRESETS.length; i++) {
            var op = D().createElement('option');
            op.value = String(i);
            op.textContent = AI_PRESETS[i].t;
            sel.appendChild(op);
        }
        /* 按当前 Base URL 反查预设（认得出来就选中） */
        var b = String(elVal('unrivalAiBaseUrl') || '').replace(/\/+$/, '');
        var hit = -1;
        for (var j = 0; j < AI_PRESETS.length; j++) {
            var u = String(AI_PRESETS[j].u || '').replace(/\/+$/, '');
            if (u && u === b) { hit = j; break; }
        }
        sel.value = String(hit >= 0 ? hit : 0);
    }

    /* 上移 / 下移：调整链的顺序（第一家先试） */
    function aiMove(dir) {
        var arr = aiList();
        if (!arr.length) return;
        var sel = D().getElementById('unrivalAiProviderSel');
        var id = sel ? String(sel.value || '') : '';
        var idx = -1;
        for (var i = 0; i < arr.length; i++) {
            if (String(arr[i].id) === id) { idx = i; break; }
        }
        if (idx < 0) idx = 0;
        var to = idx + (dir < 0 ? -1 : 1);
        if (to < 0 || to >= arr.length) return;
        var tmp = arr[idx];
        arr[idx] = arr[to];
        arr[to] = tmp;
        aiSaveList(arr);
        aiFillProviderSel();
        var s2 = D().getElementById('unrivalAiProviderSel');
        if (s2) s2.value = String(arr[to].id);
        aiFillFields();
        markDirty({ key: 'aiProviderName', id: 'unrivalAiProviderName', type: 'text' });
    }

    /* 拉取模型列表：问接口要 model 列表，填进 datalist（不用手抄模型名） */
    function aiFetchModels() {
        var st = D().getElementById('aiStatusText');
        var base = String(elVal('unrivalAiBaseUrl') || '').replace(/\/+$/, '');
        var key = String(elVal('unrivalAiKey') || '');
        if (!base) { if (st) st.innerHTML = '先填 Base URL'; return; }
        if (st) st.innerHTML = '正在拉取模型列表…';
        try {
            GM_xmlhttpRequest({
                method: 'GET',
                headers: { 'Authorization': 'Bearer ' + key },
                url: base + '/models',
                timeout: 15000,
                onload: function (res) {
                    var body = (res && res.responseText) ? res.responseText : '';
                    var status = (res && res.status) ? res.status : 0;
                    if (status && (status < 200 || status >= 300)) {
                        if (st) st.innerHTML = '拉取失败（HTTP ' + status + '）';
                        return;
                    }
                    var ids = [];
                    try {
                        var obj = JSON.parse(body);
                        var arr = (obj && obj.data) ? obj.data : [];
                        for (var i = 0; i < arr.length; i++) {
                            if (arr[i] && arr[i].id) ids.push(String(arr[i].id));
                        }
                    } catch (e) { }
                    if (!ids.length) { if (st) st.innerHTML = '没读到模型列表'; return; }
                    var dl = D().getElementById('unrivalAiModelList');
                    if (dl) {
                        dl.innerHTML = '';
                        for (var j = 0; j < ids.length; j++) {
                            var op = D().createElement('option');
                            op.value = ids[j];
                            dl.appendChild(op);
                        }
                    }
                    var mi = D().getElementById('unrivalAiModel');
                    if (mi && !String(mi.value || '').trim()) mi.value = ids[0];
                    if (st) st.innerHTML = ('拉到 ' + ids.length + ' 个模型（在下拉里选，或直接手填）');
                },
                onerror: function () { if (st) st.innerHTML = '拉取失败（网络错误）'; },
                ontimeout: function () { if (st) st.innerHTML = '拉取失败（超时）'; }
            });
        } catch (e2) { if (st) st.innerHTML = '拉取失败（异常）'; }
    }

    function aiBindChain() {
        /* 预设下拉：选中就把地址填好（模型名只在空的时候填，不覆盖用户填的） */
        var preset = D().getElementById('unrivalAiPreset');
        if (preset) {
            preset.onchange = function () {
                var i = parseInt(this.value, 10);
                var p = AI_PRESETS[i];
                if (!p || !p.u) return;
                setVal('unrivalAiBaseUrl', p.u);
                if (p.m && !String(elVal('unrivalAiModel') || '').trim()) setVal('unrivalAiModel', p.m);
                /* ⚠️ 这里**不能**调 aiFillFields()：它是「按已保存的那套回填」，
                   会把刚填进去的地址又覆盖回旧值（实测踩过：选预设后地址没变）。 */
                try {
                    aiStatus(elVal('unrivalAiBaseUrl'), elVal('unrivalAiModel'),
                        elVal('unrivalAiKey'), elVal('unrivalAiProviderName'));
                } catch (e) { }
                markDirty({ key: 'aiBaseUrl', id: 'unrivalAiBaseUrl', type: 'text' });
            };
        }
        var up = D().getElementById('unrivalAiUpButton');
        if (up) up.onclick = function () { try { aiMove(-1); } catch (e) { } };
        var down = D().getElementById('unrivalAiDownButton');
        if (down) down.onclick = function () { try { aiMove(1); } catch (e) { } };
        var fetchBtn = D().getElementById('unrivalAiFetchModels');
        if (fetchBtn) fetchBtn.onclick = function () { try { aiFetchModels(); } catch (e) { } };
        var en = D().getElementById('unrivalAiProviderEnabled');
        if (en) {
            en.onchange = function () {
                try {
                    aiSaveCurrent();
                    aiFillProviderSel();
                    markDirty({ key: 'aiProviderName', id: 'unrivalAiProviderName', type: 'text' });
                } catch (e) { }
            };
        }
    }

    function aiBind() {
        aiFillProviderSel();
        aiFillFields();
        aiFillPreset();
        aiBindChain();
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

    /* v1.15.0：手势窗口从 260ms 放宽到 700ms。
     *   为什么：用户的滚动**不是瞬时的** —— 触控板惯性滚动、页面卡顿、
     *   平滑滚动动画，都会让「最后一个 wheel 事件」与「scroll 事件」拉开几百毫秒。
     *   窗口太窄 ⇒ 用户自己往上滚的时候，被守卫当成「宿主页抢滚动」而还原
     *   ⇒ 用户看到的就是「我明明在往下/往上滑，它自己弹回去了」。
     *   放宽到 700ms 后，只有**真的没人操作**时才会被判定为被抢。 */
    var GESTURE_MS = 700;

    function onViewScroll() {
        var top = viewScrollTop();
        var moved = top - guardTop;
        var noGesture = (nowMs() - lastGesture) > GESTURE_MS;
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
                    if (now < guardTop - 40 && (nowMs() - lastGesture) > GESTURE_MS) {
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
     *   ⇒ 打开时把 html/body 的滚动锁掉，关闭时原样还原。
     *
     *   ⚠️ v1.15.0：**光锁本页不够**（用户反馈「还是会往上动」，实测复现了）：
     *   · 超星课程页的内容常常在 **iframe** 里 ⇒ 锁住本页的 body，
     *     父页面照样能滚 ⇒ 整个 iframe（连同里面的浮层）跟着往上跑；
     *   · 宿主页若给祖先加了 「transform」，「position:fixed」 就不再相对视口
     *     ⇒ 浮层会**跟着页面一起动**（看着就是「往下滑它自己往上滑」）。
     *   ⇒ v1.15.0 改成**真锁**：
     *     ① 锁**最上层文档**（window.top）的 html/body 滚动（同源才碰，跨域就跳过）；
     *     ② 给 body 上 「position:fixed」 + 负 top（标准滚动锁写法），
     *        连「transform 祖先」这种 fixed 失效的情况也一并按住；
     *     ③ 关闭时**原样还原**滚动位置与样式。 */
    var lockSaved = null;

    function lockTargets() {
        var out = [];
        var addDoc = function (doc) {
            try {
                if (!doc) return;
                var de = doc.documentElement, bd = doc.body;
                if (de) out.push(de);
                if (bd) out.push(bd);
            } catch (e) { }
        };
        addDoc(D().documentElement ? D().documentElement.ownerDocument : null);
        /* 最上层文档（跨域时会被浏览器拒绝，try/catch 吃掉即可） */
        try {
            var w = (typeof window !== 'undefined') ? window : null;
            if (w && w.top && w.top !== w.self) {
                addDoc(w.top.document);
            }
        } catch (e2) { }
        return out;
    }

    function lockPageScroll(on) {
        try {
            if (on) {
                if (lockSaved) return;
                var els = lockTargets();
                var saved = [];
                var y = 0;
                try { y = (typeof window !== 'undefined' && window.scrollY) ? window.scrollY : 0; } catch (e0) { }
                for (var i = 0; i < els.length; i++) {
                    var el = els[i];
                    try {
                        saved.push({
                            el: el,
                            overflow: el.style.overflow,
                            position: el.style.position,
                            top: el.style.top,
                            width: el.style.width
                        });
                        el.style.overflow = 'hidden';
                        /* body 额外用标准滚动锁：position:fixed + 负 top */
                        if (el.tagName && String(el.tagName).toLowerCase() === 'body') {
                            el.style.position = 'fixed';
                            el.style.top = (y ? (-y) : 0) + 'px';
                            el.style.width = '100%';
                        }
                    } catch (e1) { }
                }
                lockSaved = { saved: saved, y: y };
            } else {
                if (!lockSaved) return;
                var arr = lockSaved.saved || [];
                for (var j = 0; j < arr.length; j++) {
                    var r = arr[j];
                    try {
                        r.el.style.overflow = r.overflow;
                        r.el.style.position = r.position;
                        r.el.style.top = r.top;
                        r.el.style.width = r.width;
                    } catch (e2) { }
                }
                try {
                    var w2 = (typeof window !== 'undefined') ? window : null;
                    if (w2 && w2.scrollTo) w2.scrollTo(0, lockSaved.y || 0);
                } catch (e3) { }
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
//==================== v1.15.0 设置中心结束 ====================




//==================== v1.13.1 面板模板（整页 HTML 只有这一份）====================
var UNRIVAL_PANEL_HTML = `
<!DOCTYPE html>
<html lang="en">
    <head>
        <meta charset="UTF-8">
        <title>超星学习通小助手（AI 版）</title>
        
        <meta content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=0" name="viewport">
        <link href="https://z.chaoxing.com/yanshi/css/bootstrap.min.css" rel="stylesheet">
    </head>
    <body>
        <div class="row" style="margin: 10px;">
    <div class="col-md-10 col-md-offset-1">
<style id="unrivalPanelStyle">
/* =============================================================================
   超星学习通小助手 · 面板样式 v1.13.2
   基调：浅色、克制、留白清楚、信息层级分明。
   作用域：外观规则一律挂在 .unrival-ui 之下（作用域化），不与宿主页 Bootstrap 抢优先级；
           全局只保留 .unrival-mainrow（桌面端不许换行）与折叠态隐藏规则。
   运行时写死的类名（.unrival-chip / .unrival-saved / .unrival-status /
   .unrival-switch-label / .unrival-switch-desc / .unrival-clickable /
   .unrival-arrow / .unrival-collapsed）在此一并定义。
   ========================================================================== */

.unrival-ui{
  font-family:"Microsoft YaHei","PingFang SC","Hiragino Sans GB","Segoe UI",Roboto,Helvetica,Arial,sans-serif;
  font-size:13.5px;line-height:1.6;color:#22313f;
  background:#f2f5f8;min-height:100vh;padding:14px;
  -webkit-font-smoothing:antialiased;
}
.unrival-ui *{box-sizing:border-box;}

/* ---------- 顶栏 ---------- */
.unrival-ui .unrival-topbar{
  display:flex;align-items:center;gap:12px;
  background:#fff;border:1px solid #e4e9ef;border-radius:6px;
  padding:9px 14px;margin-bottom:14px;
}
.unrival-ui .unrival-brand{display:flex;align-items:baseline;gap:8px;min-width:0;}
.unrival-ui .unrival-brand-name{font-size:15px;font-weight:600;color:#1b2b3a;letter-spacing:.2px;}
.unrival-ui .unrival-brand-ver{font-size:12px;color:#8b98a6;}
.unrival-ui .unrival-brand-author{font-size:12px;font-weight:400;color:#8b98a6;margin-left:6px;}
.unrival-ui .unrival-topbar-hint{font-size:12.5px;color:#6b7a8c;line-height:1.6;min-width:0;}
.unrival-ui .unrival-topbar-right{margin-left:auto;display:flex;align-items:center;gap:10px;flex:0 0 auto;}
/* 窄屏：提示语与作者名先让位，标题不折行，设置按钮不被挤走 */
@media (max-width:640px){
  .unrival-ui .unrival-topbar{flex-wrap:wrap;gap:6px 10px;padding:8px 10px;}
  .unrival-ui .unrival-topbar-hint{display:none;}
  .unrival-ui .unrival-brand-author{display:none;}
  .unrival-ui .unrival-brand-name{white-space:nowrap;font-size:14px;}
  .unrival-ui .unrival-brand{flex:1 1 auto;}
}

/* ---------- 两栏主区（桌面端永不换行） ---------- */
.unrival-mainrow{display:flex;flex-wrap:nowrap !important;gap:14px;align-items:flex-start;}
.unrival-ui .unrival-maincol{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:14px;}
.unrival-ui .unrival-sidecol{flex:0 0 286px;width:286px;display:flex;flex-direction:column;gap:14px;}
@media (max-width:991px){
  .unrival-ui .unrival-mainrow{flex-wrap:wrap !important;}
  .unrival-ui .unrival-sidecol{order:-1;flex:1 1 100%;width:auto;}
}

/* ---------- 卡片 ---------- */
.unrival-ui .unrival-card{background:#fff;border:1px solid #e4e9ef;border-radius:6px;}
.unrival-ui .unrival-card-hd{display:flex;align-items:center;gap:10px;padding:9px 14px;border-bottom:1px solid #eef2f6;}
.unrival-ui .unrival-card-hd h3{margin:0;font-size:13.5px;font-weight:600;color:#1b2b3a;}
.unrival-ui .unrival-card-hd .unrival-hd-right{margin-left:auto;display:flex;align-items:center;gap:8px;}
.unrival-ui .unrival-card-bd{padding:12px 14px;}

/* ---------- 运行日志 ---------- */
.unrival-ui .unrival-log{
  max-height:38vh;min-height:150px;overflow:auto;
  background:#fbfcfd;border:1px solid #eef2f6;border-radius:4px;padding:8px 10px;
}
.unrival-ui .unrival-log-body{font-size:12.5px;line-height:1.8;color:#41576b;word-break:break-word;}
.unrival-ui .unrival-log-body > div{padding:1px 0;border-bottom:1px dashed #eef2f6;}
.unrival-ui .unrival-log-body > div:last-child{border-bottom:0;}

/* ---------- 任务列表（条目由脚本渲染） ---------- */
.unrival-ui .unrival-joblist{max-height:36vh;overflow:auto;}
.unrival-ui .unrival-joblist .panel{margin:0 0 8px;border:1px solid #e4e9ef;border-radius:4px;box-shadow:none;background:#fff;}
.unrival-ui .unrival-joblist .panel:last-child{margin-bottom:0;}
.unrival-ui .unrival-joblist .panel-heading{
  padding:8px 11px;background:#f8fafc;border-bottom:1px solid #eef2f6;
  font-size:13px;font-weight:600;color:#33475c;border-radius:3px 3px 0 0;
}
.unrival-ui .unrival-joblist .panel-body{padding:10px 11px;font-size:12.5px;color:#5b6b7c;line-height:1.7;}
.unrival-ui .unrival-clickable{cursor:pointer;}
.unrival-ui .unrival-clickable:hover{background:#f4f8fc;}
.unrival-ui .unrival-arrow{
  display:inline-block;width:0;height:0;vertical-align:middle;margin-right:8px;
  border-left:5px solid #8b98a6;border-top:4px solid transparent;border-bottom:4px solid transparent;
  transition:transform .16s ease;transform:rotate(90deg);
  /* 运行时往这个箭头里写 '▾' / '▸' 两个字形（innerHTML）——
     三角是 CSS 画的，所以把字形缩到 0，否则会看到「三角 + 字形」两个箭头。 */
  font-size:0;line-height:0;
}
.unrival-ui .unrival-collapsed .unrival-arrow{transform:rotate(0deg);}
.unrival-collapsed .panel-body{display:none;}
/* 新面板的卡片内容区（折叠时收起它）—— v1.13.2 的运行时适配配套 */
.unrival-collapsed .unrival-card-bd{display:none;}

/* ---------- 运行控制 ---------- */
/* ⚠️ 「开始/继续」「暂停」这两个按钮的 class 被运行时的 _syncPauseUI()
   **整体改写**成 'btn btn-success btn-lg btn-block' 这类组合，
   所以样式必须按 **Bootstrap 的类名组合**来写 —— 写成自定义类名的话，
   状态一同步，样式就被冲回 Bootstrap 外观了。
   主按钮 = 绿色大号，次按钮 = 红色小号（v1.11.2 起的约定，别改）。 */
.unrival-ui .unrival-runbtns{display:flex;flex-direction:column;align-items:stretch;gap:8px;margin-bottom:10px;}
.unrival-ui .unrival-runbtns .btn.btn-success{background:#2f9e63;border-color:#2f9e63;color:#fff;}
.unrival-ui .unrival-runbtns .btn.btn-success:hover{background:#278554;border-color:#278554;color:#fff;}
.unrival-ui .unrival-runbtns .btn.btn-danger{background:#d0483c;border-color:#d0483c;color:#fff;}
.unrival-ui .unrival-runbtns .btn.btn-danger:hover{background:#b83c31;border-color:#b83c31;color:#fff;}
.unrival-ui .unrival-runbtns .btn.btn-lg{height:38px;font-size:15px;font-weight:600;border-radius:5px;}
.unrival-ui .unrival-runbtns .btn.btn-sm{height:28px;font-size:13px;border-radius:5px;}
.unrival-ui .unrival-runbtns .btn.disabled{opacity:.55;}
.unrival-ui .unrival-kv{display:flex;align-items:center;gap:8px;padding:5px 0;font-size:13px;}
.unrival-ui .unrival-kv .unrival-k{color:#8b98a6;flex:0 0 52px;font-size:12.5px;}
.unrival-ui .unrival-acts{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px;padding-top:10px;border-top:1px solid #f0f3f6;}

/* ---------- 配置摘要（JS 写入 .unrival-chip） ---------- */
.unrival-ui .unrival-summary{display:flex;flex-wrap:wrap;gap:6px;}
.unrival-ui .unrival-chip{
  display:inline-flex;align-items:center;gap:5px;
  padding:3px 9px;font-size:12px;border:1px solid #e4e9ef;border-radius:12px;
  background:#fbfcfd;color:#5b6b7c;cursor:pointer;
  transition:border-color .15s,background .15s;
}
.unrival-ui .unrival-chip:hover{border-color:#b9cbdd;background:#f2f7fc;}
.unrival-ui .unrival-chip b{font-weight:600;color:#22313f;}
.unrival-ui .unrival-chip.on{border-color:#bfe3cf;background:#f2faf5;color:#2f7d54;}
.unrival-ui .unrival-chip.on b{color:#2f7d54;}
.unrival-ui .unrival-chip.off{border-color:#e6eaef;background:#fbfcfd;color:#9aa6b3;}
.unrival-ui .unrival-chip.off b{color:#8b98a6;font-weight:500;}

/* ---------- 按钮 ---------- */
.unrival-ui .unrival-btn{
  display:inline-flex;align-items:center;justify-content:center;gap:6px;
  height:30px;padding:0 12px;font-size:13px;line-height:1;
  border:1px solid #d3dbe4;border-radius:4px;background:#fff;color:#3d4d5e;
  cursor:pointer;white-space:nowrap;text-decoration:none;
  transition:background .15s,border-color .15s,color .15s;
}
.unrival-ui .unrival-btn:hover{background:#f4f7fa;border-color:#c2ccd8;color:#2c3b4a;}
.unrival-ui .unrival-btn:active{background:#eef2f6;}
.unrival-ui .unrival-btn:focus{outline:0;border-color:#7aa7d0;box-shadow:0 0 0 2px rgba(31,78,121,.12);}
.unrival-ui .btn.unrival-primary{background:#1f4e79;border-color:#1f4e79;color:#fff;}
.unrival-ui .btn.unrival-primary:hover{background:#17405f;border-color:#17405f;color:#fff;}
.unrival-ui .unrival-btn-lg{height:38px;padding:0 20px;font-size:14.5px;font-weight:600;}
.unrival-ui .unrival-btn-sm{height:26px;padding:0 10px;font-size:12.5px;}
.unrival-ui .unrival-btn-xs{height:22px;padding:0 8px;font-size:12px;}
.unrival-ui .unrival-btn-go{background:#2f9e63;border-color:#2f9e63;color:#fff;}
.unrival-ui .unrival-btn-go:hover{background:#278554;border-color:#278554;color:#fff;}
.unrival-ui .unrival-btn-stop{background:#d0483c;border-color:#d0483c;color:#fff;}
.unrival-ui .unrival-btn-stop:hover{background:#b83c31;border-color:#b83c31;color:#fff;}
.unrival-ui .unrival-btn-danger{color:#c0392b;border-color:#e6c4bf;background:#fff;}
.unrival-ui .unrival-btn-danger:hover{background:#fdf4f3;border-color:#d99b94;color:#a83227;}

/* ---------- 开关 ---------- */
.unrival-ui .unrival-switch{position:relative;display:inline-flex;flex:0 0 auto;cursor:pointer;}
/* v1.13.8：开关点不动 —— input 是 absolute、track 是 relative，
   两者 z-index 都是 auto 时**后出现的 track 会画在 input 之上**（DOM 顺序决定），
   于是鼠标点在可见的滑块上时命中的是 track 而不是 checkbox ⇒ 开关永远点不动。
   修法：把透明的 input 抬到 track 之上（z-index），轨道压到下面。
   兄弟选择器 input:checked + .unrival-switch-track 仍然成立（DOM 结构没变）。 */
.unrival-ui .unrival-switch input{position:absolute;left:0;top:0;width:40px;height:22px;opacity:0;margin:0;cursor:pointer;z-index:3;}
.unrival-ui .unrival-switch-track{
  position:relative;z-index:1;display:block;width:40px;height:22px;border-radius:11px;
  background:#cfd8e1;transition:background .18s ease;
}
.unrival-ui .unrival-switch-knob{
  position:absolute;top:3px;left:3px;width:16px;height:16px;border-radius:50%;
  background:#fff;box-shadow:0 1px 2px rgba(16,32,48,.25);transition:transform .18s ease;
}
.unrival-ui .unrival-switch input:checked + .unrival-switch-track{background:#2f9e63;}
.unrival-ui .unrival-switch input:checked + .unrival-switch-track .unrival-switch-knob{transform:translateX(18px);}
.unrival-ui .unrival-switch input:focus + .unrival-switch-track{box-shadow:0 0 0 2px rgba(31,78,121,.22);}

/* ---------- 设置项行 ---------- */
.unrival-ui .unrival-row{display:flex;align-items:center;gap:16px;padding:11px 0;border-bottom:1px solid #f1f4f7;}
.unrival-ui .unrival-row:last-child{border-bottom:0;}
.unrival-ui .unrival-row-main{flex:1 1 auto;min-width:0;}
.unrival-ui .unrival-cfg-title,
.unrival-ui .unrival-switch-label{
  display:block;font-size:13.5px;font-weight:600;color:#22313f;line-height:1.5;
}
.unrival-ui .unrival-row-switch .unrival-cfg-title,
.unrival-ui .unrival-row-switch .unrival-switch-label{cursor:pointer;}
.unrival-ui .unrival-cfg-desc,
.unrival-ui .unrival-switch-desc{
  display:block;font-size:12.5px;color:#6b7a8c;margin-top:3px;line-height:1.65;
}
.unrival-ui .unrival-row-ctl{flex:0 0 auto;display:flex;align-items:center;gap:7px;}
.unrival-ui .unrival-cfg-unit{font-size:12.5px;color:#8b98a6;min-width:12px;}
.unrival-ui .unrival-cfg-unit:empty{display:none;}
.unrival-ui .unrival-row-stack{flex-direction:column;align-items:stretch;gap:8px;}
.unrival-ui .unrival-row-stack .unrival-row-ctl{width:100%;}
.unrival-ui .unrival-row-stack .unrival-input,
.unrival-ui .unrival-row-stack .unrival-select{width:100%;max-width:none;}

/* ---------- 输入控件 ---------- */
.unrival-ui .unrival-input,.unrival-ui .unrival-select{
  height:30px;padding:0 9px;font-size:13px;color:#22313f;background:#fff;
  border:1px solid #d3dbe4;border-radius:4px;
  transition:border-color .15s,box-shadow .15s;
}
.unrival-ui .unrival-input:focus,.unrival-ui .unrival-select:focus{
  outline:0;border-color:#7aa7d0;box-shadow:0 0 0 2px rgba(31,78,121,.12);
}
.unrival-ui .unrival-input-num{width:92px;text-align:right;}
.unrival-ui .unrival-input-text{min-width:200px;width:100%;max-width:360px;}
.unrival-ui .unrival-input-pass{min-width:200px;width:100%;max-width:360px;}
.unrival-ui .unrival-select{min-width:160px;}

/* ---------- 状态文本（JS 写 .unrival-status / .ok / .warn） ---------- */
.unrival-ui .unrival-status{font-size:12.5px;color:#6b7a8c;}
.unrival-ui .unrival-status.ok{color:#2f9e63;}
.unrival-ui .unrival-status.warn{color:#c98a1b;}
.unrival-ui .unrival-status.err,
.unrival-ui .unrival-status.bad,
.unrival-ui .unrival-status.fail{color:#c0392b;}

/* ---------- 保存回执（JS 写 .unrival-saved / .unrival-saved.ok / .unrival-saved.warn） ---------- */
/* v1.13.8：这两处的文案会随状态变（未保存 → 已保存 → 已同步），
   如果宽度跟着变，顶栏（sticky）的布局就会抖 ⇒ 下面那一屏的内容会跟着上下跳
   —— 这正是「往下滑会莫名其妙自动向上」的一类来源。
   ⇒ 给它们一个固定的最小宽度，文案变、宽度不变。 */
.unrival-ui .unrival-saved{display:inline-block;min-width:186px;font-size:12.5px;color:#8b98a6;}
.unrival-ui .unrival-saved.ok{color:#2f9e63;}
/* v1.13.8：有未保存的改动时顶栏提示走这个色 */
.unrival-ui .unrival-saved.warn{color:#c98a1b;font-weight:600;}
.unrival-ui #unrivalCfgSave{min-width:150px;}

/* =============================================================================
   设置中心浮层 #unrivalSettingsView
   运行时行为：view.className = view.className + ' open'  /  去掉 ' open'
   ⇒ 默认隐藏，带 open 时可见；整屏浮层，自身可滚动。
   ========================================================================== */
#unrivalSettingsView{
  display:none;position:fixed;left:0;top:0;right:0;bottom:0;z-index:2147483000;
  background:#f2f5f8;overflow:auto;-webkit-overflow-scrolling:touch;
  /* v1.13.8：滚到底不要再把滚动「接力」给后面的页面（那会让页面自己往上跑） */
  /* v1.14.0：contain → none（更严格：滚到头也不许传出去）
     + scroll-behavior:auto（宿主页的平滑滚动不许影响这个浮层） */
  overscroll-behavior:none;scroll-behavior:auto;
}
#unrivalSettingsView.open{display:block;}
.unrival-ui .unrival-settings-inner{max-width:1220px;margin:0 auto;padding:16px 18px 40px;}

.unrival-ui .unrival-settings-bar{
  position:sticky;top:0;z-index:6;
  display:flex;align-items:center;gap:12px;flex-wrap:wrap;
  background:#fff;border:1px solid #e4e9ef;border-radius:6px;
  padding:11px 16px;margin-bottom:14px;
}
.unrival-ui .unrival-settings-title{margin:0;font-size:15.5px;font-weight:600;color:#1b2b3a;}
.unrival-ui .unrival-bar-sep{width:1px;height:16px;background:#e4e9ef;}
.unrival-ui .unrival-settings-bar-right{margin-left:auto;display:flex;align-items:center;gap:10px;}

/* ---------- 分组导航（JS 往 #unrivalSettingsNav 里塞 <a>，当前项 class=active） ---------- */
#unrivalSettingsNav{
  display:flex;gap:6px;flex-wrap:wrap;align-items:center;
  padding:7px 11px;background:#fff;border:1px solid #e4e9ef;border-radius:6px;margin-bottom:14px;
}
#unrivalSettingsNav a{
  display:inline-flex;align-items:center;gap:5px;
  padding:3px 10px;font-size:12.5px;border:1px solid #e4e9ef;border-radius:13px;
  background:#fbfcfd;color:#4a5b6e;cursor:pointer;text-decoration:none;white-space:nowrap;
  transition:border-color .15s,background .15s,color .15s;
}
#unrivalSettingsNav a:hover{border-color:#b9cbdd;background:#f2f7fc;}
#unrivalSettingsNav a.active{border-color:#1f4e79;background:#1f4e79;color:#fff;}

.unrival-ui .unrival-settings-cols{display:flex;gap:16px;align-items:flex-start;}
.unrival-ui .unrival-settings-col{flex:1 1 0;min-width:0;display:flex;flex-direction:column;gap:12px;}
@media (max-width:960px){
  .unrival-ui .unrival-settings-cols{flex-direction:column;}
  .unrival-ui .unrival-settings-col{width:100%;}
}
.unrival-ui .unrival-col-head{display:flex;align-items:center;gap:9px;padding:0 2px;flex-wrap:wrap;}
.unrival-ui .unrival-col-bar{display:block;width:3px;height:13px;border-radius:2px;background:#1f4e79;}
.unrival-ui .unrival-col-bar-alt{background:#9aa6b3;}
.unrival-ui .unrival-col-title{font-size:13px;font-weight:600;color:#3d4d5e;letter-spacing:.04em;}
.unrival-ui .unrival-col-note{font-size:12px;color:#9aa6b3;}

/* ---------- 分组 ---------- */
.unrival-ui .unrival-group{background:#fff;border:1px solid #e4e9ef;border-radius:6px;overflow:hidden;scroll-margin-top:74px;}
.unrival-ui .unrival-group-hd{
  display:flex;align-items:center;gap:8px;flex-wrap:wrap;
  padding:10px 14px;border-bottom:1px solid #eef2f6;background:#fbfcfd;
}
.unrival-ui .unrival-group-dot{display:block;width:8px;height:8px;border-radius:50%;background:#9aa6b3;flex:0 0 auto;}
.unrival-ui .unrival-group-name{margin:0;font-size:13.5px;font-weight:600;color:#1b2b3a;}
.unrival-ui .unrival-group-note{font-size:12px;color:#9aa6b3;}
.unrival-ui .unrival-group-bd{padding:2px 14px 10px;}
.unrival-ui .unrival-group-ft{padding:8px 14px;border-top:1px solid #f1f4f7;background:#fbfcfd;font-size:12.5px;color:#6b7a8c;}
/* v1.13.8：分组可以收起（考试组默认收起，点标题右边的按钮展开） */
.unrival-ui .unrival-group-collapsed .unrival-group-bd,
.unrival-ui .unrival-group-collapsed .unrival-group-ft{display:none;}
.unrival-ui .unrival-group-toggle{margin-left:auto;}
.unrival-ui .unrival-group-hd .unrival-group-dot{flex:0 0 auto;}
.unrival-ui .unrival-group-play .unrival-group-dot{background:#3f7fbf;}
.unrival-ui .unrival-group-bank .unrival-group-dot{background:#2b8a8a;}
.unrival-ui .unrival-group-ai .unrival-group-dot{background:#6b5ca5;}
.unrival-ui .unrival-group-quiz .unrival-group-dot{background:#c98a1b;}
.unrival-ui .unrival-group-live .unrival-group-dot{background:#c2557a;}
.unrival-ui .unrival-group-read .unrival-group-dot{background:#4a8f5d;}
.unrival-ui .unrival-group-exam .unrival-group-dot{background:#c96a2b;}
.unrival-ui .unrival-group-dev .unrival-group-dot{background:#6b7785;}

/* ---------- 子区块（供应商管理 / 导入导出） ---------- */
.unrival-ui .unrival-subblock{margin:12px 0 2px;padding:10px 12px;border:1px solid #eef2f6;border-radius:5px;background:#fbfcfd;}
.unrival-ui .unrival-subblock-hd{font-size:12.5px;font-weight:600;color:#4a5b6e;margin-bottom:8px;}
.unrival-ui .unrival-provider-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap;}
.unrival-ui .unrival-provider-sel{min-width:190px;flex:0 1 auto;}
.unrival-ui .unrival-provider-status{margin-top:8px;font-size:12.5px;color:#6b7a8c;}
.unrival-ui .unrival-io-actions{display:flex;flex-wrap:wrap;gap:8px;}
#unrivalCfgIo{display:none;margin-top:10px;}
#unrivalCfgIo.open,#unrivalCfgIo.unrival-io-open{display:block;}
.unrival-ui .unrival-io-text{
  display:block;width:100%;min-height:150px;padding:9px 11px;
  font-family:Consolas,Menlo,Courier New,monospace;font-size:12px;line-height:1.6;
  color:#33475c;background:#fbfcfd;border:1px solid #e4e9ef;border-radius:4px;resize:vertical;
}
.unrival-ui .unrival-io-text:focus{outline:0;border-color:#7aa7d0;box-shadow:0 0 0 2px rgba(31,78,121,.12);}

/* =============================================================================
   浮层（学习进度 / 章节测试）
   ========================================================================== */
.unrival-modal{
  display:none;position:fixed;left:0;top:0;right:0;bottom:0;z-index:2147483100;
  background:rgba(20,32,45,.45);padding:36px 20px;overflow:auto;
}
.unrival-modal.open,.unrival-modal.is-open,.unrival-modal.active,.unrival-modal.show{display:block;}
.unrival-ui .unrival-modal-card{max-width:1000px;margin:0 auto;background:#fff;border-radius:6px;overflow:hidden;border:1px solid #dde3ea;}
.unrival-ui .unrival-modal-hd{padding:9px 14px;border-bottom:1px solid #eef2f6;font-size:13px;font-weight:600;color:#1b2b3a;background:#fbfcfd;}
.unrival-ui .unrival-modal-frame{display:block;width:100%;height:72vh;border:0;background:#fff;}

/* ---------- 兼容层（脚本点这些按钮完成落盘，界面不可见） ---------- */
.unrival-ui .unrival-compat{display:none;}
</style>
 <div class="unrival-ui">

  <!-- ===================== A · 运行视图 ===================== -->
  <div class="unrival-topbar">
   <div class="unrival-brand">
    <span id="unrivalTitle" class="unrival-brand-name">超星学习通小助手（AI 版）<span class="unrival-brand-author">qianbkk</span></span>
    <span id="unrivalVer" class="unrival-brand-ver">v?</span>
   </div>
   <span class="unrival-topbar-hint">改动后点「<b>保存设置</b>」才写入本机浏览器（不联网、不上传）</span>
   <span id="onlineNum" class="unrival-online"></span>
   <div class="unrival-topbar-right">
    <button type="button" id="unrivalOpenSettings" class="unrival-btn unrival-btn-sm btn unrival-primary">设置</button>
   </div>
  </div>

  <div class="unrival-mainrow">

   <!-- 左栏：运行日志 → 任务列表 -->
   <div class="unrival-maincol">

    <section class="unrival-card" id="logPanel">
     <div class="unrival-card-hd">
      <h3>运行日志</h3>
      <div class="unrival-hd-right">
       <button type="button" id="clearLogButton" class="unrival-btn unrival-btn-xs">清空运行日志</button>
      </div>
     </div>
     <div class="unrival-card-bd">
      <div id="log" class="unrival-log">
       <div id="result" class="unrival-log-body"></div>
      </div>
     </div>
    </section>

    <section class="unrival-card" id="jobPanel">
     <div class="unrival-card-hd">
      <h3>任务列表</h3>
     </div>
     <div class="unrival-card-bd">
      <div id="joblist" class="unrival-joblist"></div>
     </div>
    </section>

   </div>

   <!-- 右栏：运行控制 → 当前配置摘要 -->
   <aside class="unrival-sidecol">

    <section class="unrival-card" id="runCtlPanel">
     <div class="unrival-card-hd">
      <h3>运行控制</h3>
     </div>
     <div class="unrival-card-bd">
      <div class="unrival-runbtns">
       <!-- ⚠️ 这两个按钮的 class 由运行时的 _syncPauseUI() **整体改写**
            （setAttribute('class', 'btn btn-success btn-lg btn-block …')），
            所以这里必须用 Bootstrap 的类名 —— 写成自定义类名的话，
            状态一同步样式就被冲回 Bootstrap 外观了。
            主按钮 = 绿色大号，次按钮 = 红色小号（v1.11.2 起的约定）。 -->
       <button type="button" id="pauseStartButton" class="btn btn-success btn-lg btn-block">开始/继续</button>
       <button type="button" id="pauseToggleButton" class="btn btn-danger btn-sm btn-block">暂停</button>
      </div>
      <div class="unrival-kv">
       <span class="unrival-k">状态</span>
       <span id="pauseStatusText" class="unrival-status"></span>
      </div>
      <div class="unrival-acts">
       <button type="button" id="videoTimeButton" class="unrival-btn unrival-btn-sm">查看学习进度</button>
       <button type="button" id="backGround" class="unrival-btn unrival-btn-sm">激活挂机</button>
      </div>
     </div>
    </section>

    <section class="unrival-card" id="cfgSummaryPanel">
     <div class="unrival-card-hd">
      <h3>当前配置</h3>
     </div>
     <div class="unrival-card-bd">
      <div id="unrivalCfgSummary" class="unrival-summary"></div>
     </div>
    </section>

   </aside>
  </div>

  <!-- ===================== B · 设置中心（整屏浮层） ===================== -->
  <div id="unrivalSettingsView" class="unrival-settings">
   <div class="unrival-settings-inner">

    <div class="unrival-settings-bar">
     <h1 class="unrival-settings-title">设置中心</h1>
     <span class="unrival-bar-sep"></span>
     <span id="unrivalCfgSavedAt" class="unrival-saved"></span>
     <div class="unrival-settings-bar-right">
      <button type="button" id="unrivalCfgSave" class="unrival-btn unrival-btn-sm btn unrival-primary">保存设置</button>
      <button type="button" id="unrivalCloseSettings" class="unrival-btn unrival-btn-sm">返回运行面板</button>
     </div>
    </div>

    <nav id="unrivalSettingsNav"></nav>

    <div class="unrival-settings-cols">

     <!-- 常用 -->
     <div class="unrival-settings-col">
      <div class="unrival-col-head">
       <span class="unrival-col-bar"></span>
       <span class="unrival-col-title">常用</span>
       <span class="unrival-col-note">每天会动的开关</span>
      </div>

      <section class="unrival-group unrival-group-play" id="normalQuery" data-cfg-group="play">
       <div class="unrival-group-hd">
        <span class="unrival-group-dot"></span>
        <h3 class="unrival-group-name">播放与刷课</h3>
        <span class="unrival-group-note">倍速、复习模式、全程托管</span>
       </div>
       <div class="unrival-group-bd">

        <div class="unrival-row" data-cfg-key="rate">
         <div class="unrival-row-main">
          <span class="unrival-cfg-title"></span>
          <span class="unrival-cfg-desc"></span>
         </div>
         <div class="unrival-row-ctl">
          <input type="number" id="unrivalRate" class="unrival-input unrival-input-num">
          <span class="unrival-cfg-unit"></span>
         </div>
        </div>

        <div class="unrival-row unrival-row-switch" data-cfg-key="review">
         <div class="unrival-row-main">
          <label class="unrival-cfg-title" for="reviewModeButton"></label>
          <span class="unrival-cfg-desc"></span>
         </div>
         <div class="unrival-row-ctl">
          <span class="unrival-switch">
           <input type="checkbox" id="reviewModeButton">
           <span class="unrival-switch-track"><span class="unrival-switch-knob"></span></span>
          </span>
         </div>
        </div>

        <div class="unrival-row unrival-row-switch" data-cfg-key="autoRun">
         <div class="unrival-row-main">
          <label class="unrival-cfg-title" for="unrivalAutoRun"></label>
          <span class="unrival-cfg-desc"></span>
         </div>
         <div class="unrival-row-ctl">
          <span class="unrival-switch">
           <input type="checkbox" id="unrivalAutoRun">
           <span class="unrival-switch-track"><span class="unrival-switch-knob"></span></span>
          </span>
         </div>
        </div>

       </div>
      </section>

      <section class="unrival-group unrival-group-bank" id="ctPanel" data-cfg-group="bank">
       <div class="unrival-group-hd">
        <span class="unrival-group-dot"></span>
        <h3 class="unrival-group-name">题库</h3>
        <span class="unrival-group-note">三个免费源同时查，按选项文字相似度匹配；查不到才转 AI</span>
       </div>
       <div class="unrival-group-bd">

        <div class="unrival-row unrival-row-stack" data-cfg-key="ctToken">
         <div class="unrival-row-main">
          <span class="unrival-cfg-title"></span>
          <span class="unrival-cfg-desc"></span>
         </div>
         <div class="unrival-row-ctl">
          <input type="password" id="unrivalCtToken" class="unrival-input unrival-input-pass" autocomplete="off">
         </div>
        </div>

        <div class="unrival-row" data-cfg-key="accuracy">
         <div class="unrival-row-main">
          <span class="unrival-cfg-title"></span>
          <span class="unrival-cfg-desc"></span>
         </div>
         <div class="unrival-row-ctl">
          <input type="number" id="unrivalAccuracy" class="unrival-input unrival-input-num" min="0" max="100" step="1">
          <span class="unrival-cfg-unit"></span>
         </div>
        </div>

        <div class="unrival-row" data-cfg-key="jumpType">
         <div class="unrival-row-main">
          <span class="unrival-cfg-title"></span>
          <span class="unrival-cfg-desc"></span>
         </div>
         <div class="unrival-row-ctl">
          <select id="unrivalJumpType" class="unrival-select">
           <option value="1">遍历（做完自动翻下一节）</option>
           <option value="2">不跳转（只做当前这节）</option>
          </select>
         </div>
        </div>

       </div>
       <div class="unrival-group-ft"><span id="ctStatusText" class="unrival-status"></span></div>
      </section>

      <section class="unrival-group unrival-group-ai" id="aiPanel" data-cfg-group="ai">
       <div class="unrival-group-hd">
        <span class="unrival-group-dot"></span>
        <h3 class="unrival-group-name">AI 接口</h3>
        <span class="unrival-group-note">题库查不到时的兜底作答；可存多套供应商</span>
       </div>
       <div class="unrival-group-bd">

        <div class="unrival-subblock">
         <div class="unrival-subblock-hd">供应商链（按顺序试：一家不行就换下一家）</div>
         <div class="unrival-provider-row">
          <select id="unrivalAiProviderSel" class="unrival-select unrival-provider-sel"></select>
          <button type="button" id="unrivalAiUpButton" class="unrival-btn unrival-btn-sm">上移</button>
          <button type="button" id="unrivalAiDownButton" class="unrival-btn unrival-btn-sm">下移</button>
          <button type="button" id="addAiProviderButton" class="unrival-btn unrival-btn-sm">新增</button>
          <button type="button" id="delAiProviderButton" class="unrival-btn unrival-btn-sm unrival-btn-danger">删除</button>
          <button type="button" id="testAiButton" class="unrival-btn unrival-btn-sm">测试连通性</button>
         </div>
         <div class="unrival-provider-row">
          <select id="unrivalAiPreset" class="unrival-select unrival-provider-sel"></select>
          <button type="button" id="unrivalAiFetchModels" class="unrival-btn unrival-btn-sm">拉取模型</button>
          <label class="unrival-cfg-desc" style="margin:0">
            <input type="checkbox" id="unrivalAiProviderEnabled" style="vertical-align:-1px"> 这一套启用
          </label>
         </div>
         <div class="unrival-provider-status"><span id="aiStatusText" class="unrival-status"></span></div>
         <datalist id="unrivalAiModelList"></datalist>
        </div>

        <div class="unrival-row unrival-row-stack" data-cfg-key="aiProviderName">
         <div class="unrival-row-main">
          <span class="unrival-cfg-title"></span>
          <span class="unrival-cfg-desc"></span>
         </div>
         <div class="unrival-row-ctl">
          <input type="text" id="unrivalAiProviderName" class="unrival-input unrival-input-text" autocomplete="off">
         </div>
        </div>

        <div class="unrival-row unrival-row-stack" data-cfg-key="aiBaseUrl">
         <div class="unrival-row-main">
          <span class="unrival-cfg-title"></span>
          <span class="unrival-cfg-desc"></span>
         </div>
         <div class="unrival-row-ctl">
          <input type="text" id="unrivalAiBaseUrl" class="unrival-input unrival-input-text" autocomplete="off">
         </div>
        </div>

        <div class="unrival-row unrival-row-stack" data-cfg-key="aiModel">
         <div class="unrival-row-main">
          <span class="unrival-cfg-title"></span>
          <span class="unrival-cfg-desc"></span>
         </div>
         <div class="unrival-row-ctl">
          <input type="text" id="unrivalAiModel" class="unrival-input unrival-input-text" autocomplete="off" list="unrivalAiModelList">
         </div>
        </div>

        <div class="unrival-row unrival-row-stack" data-cfg-key="aiKey">
         <div class="unrival-row-main">
          <span class="unrival-cfg-title"></span>
          <span class="unrival-cfg-desc"></span>
         </div>
         <div class="unrival-row-ctl">
          <input type="password" id="unrivalAiKey" class="unrival-input unrival-input-pass" autocomplete="off">
         </div>
        </div>

        <div class="unrival-row" data-cfg-key="aiTimeout">
         <div class="unrival-row-main">
          <span class="unrival-cfg-title"></span>
          <span class="unrival-cfg-desc"></span>
         </div>
         <div class="unrival-row-ctl">
          <input type="number" id="unrivalAiTimeout" class="unrival-input" min="5" max="300" step="1">
          <span class="unrival-cfg-unit"> 秒</span>
         </div>
        </div>

        <div class="unrival-row" data-cfg-key="aiFallback">
         <div class="unrival-row-main">
          <span class="unrival-cfg-title"></span>
          <span class="unrival-cfg-desc"></span>
         </div>
         <div class="unrival-row-ctl">
          <select id="unrivalAiFallback" class="unrival-select">
           <option value="keep">保留原答案（默认）</option>
           <option value="first">只选第一项</option>
          </select>
         </div>
        </div>

       </div>
      </section>

      <section class="unrival-group unrival-group-quiz" id="workAutoPanel" data-cfg-group="quiz">
       <div class="unrival-group-hd">
        <span class="unrival-group-dot"></span>
        <h3 class="unrival-group-name">章节测验与作业</h3>
        <span class="unrival-group-note">「要不要自动做」与「做完提不提交」分开管</span>
       </div>
       <div class="unrival-group-bd">

        <div class="unrival-row unrival-row-switch" data-cfg-key="doWork">
         <div class="unrival-row-main">
          <label class="unrival-cfg-title" for="autoDoWorkButton"></label>
          <span class="unrival-cfg-desc"></span>
         </div>
         <div class="unrival-row-ctl">
          <span class="unrival-switch">
           <input type="checkbox" id="autoDoWorkButton">
           <span class="unrival-switch-track"><span class="unrival-switch-knob"></span></span>
          </span>
         </div>
        </div>

        <div class="unrival-row unrival-row-switch" data-cfg-key="autoSubmit">
         <div class="unrival-row-main">
          <label class="unrival-cfg-title" for="autoSubmitButton"></label>
          <span class="unrival-cfg-desc"></span>
         </div>
         <div class="unrival-row-ctl">
          <span class="unrival-switch">
           <input type="checkbox" id="autoSubmitButton">
           <span class="unrival-switch-track"><span class="unrival-switch-knob"></span></span>
          </span>
         </div>
        </div>

        <div class="unrival-row unrival-row-switch" data-cfg-key="autoSave">
         <div class="unrival-row-main">
          <label class="unrival-cfg-title" for="autoSaveButton"></label>
          <span class="unrival-cfg-desc"></span>
         </div>
         <div class="unrival-row-ctl">
          <span class="unrival-switch">
           <input type="checkbox" id="autoSaveButton">
           <span class="unrival-switch-track"><span class="unrival-switch-knob"></span></span>
          </span>
         </div>
        </div>

        <div class="unrival-row unrival-row-switch" data-cfg-key="workAuto">
         <div class="unrival-row-main">
          <label class="unrival-cfg-title" for="unrivalWorkAuto"></label>
          <span class="unrival-cfg-desc"></span>
         </div>
         <div class="unrival-row-ctl">
          <span class="unrival-switch">
           <input type="checkbox" id="unrivalWorkAuto">
           <span class="unrival-switch-track"><span class="unrival-switch-knob"></span></span>
          </span>
         </div>
        </div>

        <div class="unrival-row unrival-row-switch" data-cfg-key="workSubmit">
         <div class="unrival-row-main">
          <label class="unrival-cfg-title" for="unrivalWorkSubmit"></label>
          <span class="unrival-cfg-desc"></span>
         </div>
         <div class="unrival-row-ctl">
          <span class="unrival-switch">
           <input type="checkbox" id="unrivalWorkSubmit">
           <span class="unrival-switch-track"><span class="unrival-switch-knob"></span></span>
          </span>
         </div>
        </div>

       </div>
       <div class="unrival-group-ft"><span id="workAutoStatusText" class="unrival-status"></span></div>
      </section>

     </div>

     <!-- 实验与高级 -->
     <div class="unrival-settings-col">
      <div class="unrival-col-head">
       <span class="unrival-col-bar unrival-col-bar-alt"></span>
       <span class="unrival-col-title">实验与高级</span>
       <span class="unrival-col-note">默认关闭，按需开启</span>
       <span id="exStatusText" class="unrival-status"></span>
      </div>

      <section class="unrival-group unrival-group-live" id="livePanel" data-cfg-group="live">
       <div class="unrival-group-hd">
        <span class="unrival-group-dot"></span>
        <h3 class="unrival-group-name">直播任务点</h3>
        <span class="unrival-group-note">回放页后台盯盘与达标判定</span>
       </div>
       <div class="unrival-group-bd">

        <div class="unrival-row unrival-row-switch" data-cfg-key="liveAssist">
         <div class="unrival-row-main">
          <label class="unrival-cfg-title" for="unrivalLiveAssist"></label>
          <span class="unrival-cfg-desc"></span>
         </div>
         <div class="unrival-row-ctl">
          <span class="unrival-switch">
           <input type="checkbox" id="unrivalLiveAssist">
           <span class="unrival-switch-track"><span class="unrival-switch-knob"></span></span>
          </span>
         </div>
        </div>

        <div class="unrival-row" data-cfg-key="liveRatio">
         <div class="unrival-row-main">
          <span class="unrival-cfg-title"></span>
          <span class="unrival-cfg-desc"></span>
         </div>
         <div class="unrival-row-ctl">
          <input type="number" id="unrivalLiveRatio" class="unrival-input unrival-input-num" min="0.1" max="1" step="0.05">
          <span class="unrival-cfg-unit"></span>
         </div>
        </div>

        <div class="unrival-row" data-cfg-key="liveMode">
         <div class="unrival-row-main">
          <span class="unrival-cfg-title"></span>
          <span class="unrival-cfg-desc"></span>
         </div>
         <div class="unrival-row-ctl">
          <select id="unrivalLiveMode" class="unrival-select">
           <option value="play">真实播放（开回放页）</option>
           <option value="auto">无人值守（只发心跳）</option>
          </select>
         </div>
        </div>

       </div>
      </section>

      <section class="unrival-group unrival-group-read" id="readPanel" data-cfg-group="read">
       <div class="unrival-group-hd">
        <span class="unrival-group-dot"></span>
        <h3 class="unrival-group-name">阅读助手</h3>
        <span class="unrival-group-note">自动逐段滚读（只滚动，不发任何请求）</span>
       </div>
       <div class="unrival-group-bd">

        <div class="unrival-row unrival-row-switch" data-cfg-key="readAssist">
         <div class="unrival-row-main">
          <label class="unrival-cfg-title" for="unrivalReadAssist"></label>
          <span class="unrival-cfg-desc"></span>
         </div>
         <div class="unrival-row-ctl">
          <span class="unrival-switch">
           <input type="checkbox" id="unrivalReadAssist">
           <span class="unrival-switch-track"><span class="unrival-switch-knob"></span></span>
          </span>
         </div>
        </div>

        <div class="unrival-row" data-cfg-key="readSpeed">
         <div class="unrival-row-main">
          <span class="unrival-cfg-title"></span>
          <span class="unrival-cfg-desc"></span>
         </div>
         <div class="unrival-row-ctl">
          <input type="number" id="unrivalReadSpeed" class="unrival-input unrival-input-num" min="0.3" max="10" step="0.1">
          <span class="unrival-cfg-unit"></span>
         </div>
        </div>

       </div>
      </section>

      <!-- v1.13.8：考试组默认收起（挂在「实验与高级」这一列里），
           点右上角的「展开 / 收起」才显示具体项目 —— 考试相关设置平时用不着。 -->
      <section class="unrival-group unrival-group-exam unrival-group-collapsed" id="examPanel" data-cfg-group="exam">
       <div class="unrival-group-hd">
        <span class="unrival-group-dot"></span>
        <h3 class="unrival-group-name">考试</h3>
        <span class="unrival-group-note">只管网页端；学习通 App 客户端的考试不在范围内</span>
        <button type="button" id="unrivalExamGroupToggle" class="unrival-btn unrival-btn-xs unrival-group-toggle">展开 / 收起</button>
       </div>
       <div class="unrival-group-bd">

        <div class="unrival-row unrival-row-switch" data-cfg-key="exExam">
         <div class="unrival-row-main">
          <label class="unrival-cfg-title" for="unrivalExExam"></label>
          <span class="unrival-cfg-desc"></span>
         </div>
         <div class="unrival-row-ctl">
          <span class="unrival-switch">
           <input type="checkbox" id="unrivalExExam">
           <span class="unrival-switch-track"><span class="unrival-switch-knob"></span></span>
          </span>
         </div>
        </div>

        <div class="unrival-row unrival-row-switch" data-cfg-key="exExamProbe">
         <div class="unrival-row-main">
          <label class="unrival-cfg-title" for="unrivalExExamProbe"></label>
          <span class="unrival-cfg-desc"></span>
         </div>
         <div class="unrival-row-ctl">
          <span class="unrival-switch">
           <input type="checkbox" id="unrivalExExamProbe">
           <span class="unrival-switch-track"><span class="unrival-switch-knob"></span></span>
          </span>
         </div>
        </div>

        <div class="unrival-row unrival-row-switch" data-cfg-key="exExamForce">
         <div class="unrival-row-main">
          <label class="unrival-cfg-title" for="unrivalExExamForce"></label>
          <span class="unrival-cfg-desc"></span>
         </div>
         <div class="unrival-row-ctl">
          <span class="unrival-switch">
           <input type="checkbox" id="unrivalExExamForce">
           <span class="unrival-switch-track"><span class="unrival-switch-knob"></span></span>
          </span>
         </div>
        </div>

        <div class="unrival-row unrival-row-switch" data-cfg-key="exPaste">
         <div class="unrival-row-main">
          <label class="unrival-cfg-title" for="unrivalExPaste"></label>
          <span class="unrival-cfg-desc"></span>
         </div>
         <div class="unrival-row-ctl">
          <span class="unrival-switch">
           <input type="checkbox" id="unrivalExPaste">
           <span class="unrival-switch-track"><span class="unrival-switch-knob"></span></span>
          </span>
         </div>
        </div>

        <!-- v1.15.0：答题来源顺序与失败熔断的**全局默认** ——
             v1.14.0 只把它们做成了「考场临时设置」，设置中心里没有对应的行
             ⇒ 「一套开关，两个入口」只做了一半（上面没有默认值可改）。
             现在补齐：考场里临时改只对这一场生效，这里改的是**以后每场**的默认值。 -->
        <div class="unrival-row" data-cfg-key="examSource">
         <div class="unrival-row-main">
          <span class="unrival-cfg-title"></span>
          <span class="unrival-cfg-desc"></span>
         </div>
         <div class="unrival-row-ctl">
          <select id="unrivalExExamSource" class="unrival-select">
           <option value="bank">先题库，再问 AI</option>
           <option value="ai">先问 AI，再查题库</option>
          </select>
         </div>
        </div>

        <div class="unrival-row" data-cfg-key="examSourceFail">
         <div class="unrival-row-main">
          <span class="unrival-cfg-title"></span>
          <span class="unrival-cfg-desc"></span>
         </div>
         <div class="unrival-row-ctl">
          <input type="number" id="unrivalExExamSourceFail" class="unrival-input unrival-input-num" min="1" max="20" step="1">
          <span class="unrival-cfg-unit"></span>
         </div>
        </div>

        <div class="unrival-row" data-cfg-key="examSourceBreak">
         <div class="unrival-row-main">
          <span class="unrival-cfg-title"></span>
          <span class="unrival-cfg-desc"></span>
         </div>
         <div class="unrival-row-ctl">
          <input type="number" id="unrivalExExamSourceBreak" class="unrival-input unrival-input-num" min="0" max="1440" step="1">
          <span class="unrival-cfg-unit"></span>
         </div>
        </div>

       </div>
      </section>

      <section class="unrival-group unrival-group-dev" id="debugPanel" data-cfg-group="dev">
       <div class="unrival-group-hd">
        <span class="unrival-group-dot"></span>
        <h3 class="unrival-group-name">高级与调试</h3>
        <span class="unrival-group-note">仅开发时使用：需先在本机运行 log-sink（端口 8124）</span>
       </div>
       <div class="unrival-group-bd">

        <div class="unrival-row unrival-row-switch" data-cfg-key="dbgEnabled">
         <div class="unrival-row-main">
          <label class="unrival-cfg-title" for="unrivalDbgEnabled"></label>
          <span class="unrival-cfg-desc"></span>
         </div>
         <div class="unrival-row-ctl">
          <span class="unrival-switch">
           <input type="checkbox" id="unrivalDbgEnabled">
           <span class="unrival-switch-track"><span class="unrival-switch-knob"></span></span>
          </span>
         </div>
        </div>

        <div class="unrival-row unrival-row-stack" data-cfg-key="dbgSink">
         <div class="unrival-row-main">
          <span class="unrival-cfg-title"></span>
          <span class="unrival-cfg-desc"></span>
         </div>
         <div class="unrival-row-ctl">
          <input type="text" id="unrivalDbgSink" class="unrival-input unrival-input-text" autocomplete="off">
         </div>
        </div>

        <!--v1.13.4：风控与节奏（可选，默认全关；默认关时行为与上一版逐字等价）-->
        <div class="unrival-row" data-cfg-key="guardRandomDelay">
         <div class="unrival-row-main">
          <span class="unrival-cfg-title"></span>
          <span class="unrival-cfg-desc"></span>
         </div>
         <div class="unrival-row-ctl">
          <select id="unrivalGuardRandomDelaySel" class="unrival-select">
           <option value="off">关（不额外等待）</option>
           <option value="low">低（1~3 秒）</option>
           <option value="mid">中（3~8 秒）</option>
           <option value="high">高（8~20 秒）</option>
          </select>
         </div>
        </div>

        <div class="unrival-row" data-cfg-key="guardPerQDelay">
         <div class="unrival-row-main">
          <span class="unrival-cfg-title"></span>
          <span class="unrival-cfg-desc"></span>
         </div>
         <div class="unrival-row-ctl">
          <input type="number" id="unrivalGuardPerQDelay" class="unrival-input unrival-input-num" min="0" max="120" step="1">
         </div>
        </div>

        <div class="unrival-row" data-cfg-key="guardDailyLimit">
         <div class="unrival-row-main">
          <span class="unrival-cfg-title"></span>
          <span class="unrival-cfg-desc"></span>
         </div>
         <div class="unrival-row-ctl">
          <input type="number" id="unrivalGuardDailyLimit" class="unrival-input unrival-input-num" min="0" max="1440" step="1">
         </div>
        </div>

        <div class="unrival-row" data-cfg-key="guardWrongRate">
         <div class="unrival-row-main">
          <span class="unrival-cfg-title"></span>
          <span class="unrival-cfg-desc"></span>
         </div>
         <div class="unrival-row-ctl">
          <input type="number" id="unrivalGuardWrongRate" class="unrival-input unrival-input-num" min="0" max="30" step="1">
         </div>
        </div>

        <div class="unrival-row unrival-row-switch" data-cfg-key="guardRealTime">
         <div class="unrival-row-main">
          <label class="unrival-cfg-title" for="unrivalGuardRealTime"></label>
          <span class="unrival-cfg-desc"></span>
         </div>
         <div class="unrival-row-ctl">
          <span class="unrival-switch">
           <input type="checkbox" id="unrivalGuardRealTime">
           <span class="unrival-switch-track"><span class="unrival-switch-knob"></span></span>
          </span>
         </div>
        </div>

       </div>
       <div class="unrival-group-ft"><span id="dbgStatusText" class="unrival-status"></span></div>
      </section>

     </div>
    </div>

    <!-- 配置备份与恢复 -->
    <section class="unrival-group unrival-group-io">
     <div class="unrival-group-hd">
      <span class="unrival-group-dot"></span>
      <h3 class="unrival-group-name">配置备份与恢复</h3>
      <span class="unrival-group-note">导出的 JSON 只含设置项本身</span>
     </div>
     <div class="unrival-group-bd">
      <div class="unrival-io-actions">
       <button type="button" id="unrivalCfgExport" class="unrival-btn unrival-btn-sm">导出配置</button>
       <button type="button" id="unrivalCfgImport" class="unrival-btn unrival-btn-sm">展开导入框</button>
       <button type="button" id="unrivalCfgDoImport" class="unrival-btn unrival-btn-sm btn unrival-primary">导入并应用</button>
       <button type="button" id="unrivalCfgCopy" class="unrival-btn unrival-btn-sm">复制</button>
       <button type="button" id="unrivalCfgIoClose" class="unrival-btn unrival-btn-sm">收起</button>
       <button type="button" id="unrivalCfgReset" class="unrival-btn unrival-btn-sm unrival-btn-danger">恢复默认</button>
      </div>
      <div id="unrivalCfgIo">
       <textarea id="unrivalCfgText" class="unrival-io-text" spellcheck="false"></textarea>
      </div>
     </div>
    </section>

   </div>
  </div>

  <!-- ===================== 隐藏面板 ===================== -->
  <div id="videoTime" class="unrival-modal">
   <div class="unrival-modal-card">
    <div class="unrival-modal-hd">学习进度</div>
    <iframe id="videoTimeContent" class="unrival-modal-frame"></iframe>
   </div>
  </div>

  <div id="workPanel" class="unrival-modal">
   <div class="unrival-modal-card">
    <div class="unrival-modal-hd">章节测试</div>
    <iframe id="frame_content" class="unrival-modal-frame"></iframe>
   </div>
  </div>

  <!-- ===================== 兼容层（不可见，落盘靠脚本点这些按钮） ===================== -->
  <div class="unrival-compat">
   <a id="updateRateButton"></a>
   <a id="saveCtButton"></a>
   <a id="saveAiButton"></a>
   <a id="saveWorkAutoButton"></a>
   <a id="saveExButton"></a>
   <a id="saveDbgButton"></a>
   <a id="fuckMeModeButton" target="view_window" title="当前版本没有接通"></a>
  </div>
 </div>
</div>
    </div>
    </body>
</html>`;

var extras = {

        cfg: {
            paste: GM_getValue('unrivalExPaste', '0') == '1', //强制启用复制粘贴
            exam: GM_getValue('unrivalExExam', '0') == '1', //考试/作业端自动作答（未验证）
            //v1.12.5：考试页 DOM 探针（只读，只读取结构、不点任何选项、不作答）
            examProbe: GM_getValue('unrivalExExamProbe', '0') == '1',
            //v1.12.8：考试端强制重答（覆盖本场考试已有的答案；**默认关**）
            examForce: GM_getValue('unrivalExExamForce', '0') == '1',
            keep: GM_getValue('unrivalExKeep', '0') == '1', //阅读/图书/自定义任务页保活（未验证）
            keepKeys: GM_getValue('unrivalExKeepKeys', '') || '', //自定义任务页关键词（逗号分隔）
            scrollSec: parseInt(GM_getValue('unrivalExScrollSec', 8), 10) || 8 //阅读滚动间隔（秒）
        },
        //===== 考试/作业端（v1.12.4）：实现已整体搬到 examDom（见 src/modules/exam.v1.12.4.js）=====
        //  旧的那套选择器（.TiMu / .Cy_TItle .clearfix / h3 div / input[name^=type]）
        //  与实测的新版考试页对不上，已在 examDom 里按真实 DOM 重写。
        //===== 强制复制粘贴（移植自上游 pasteEnabler，ES5 改写）=====
        paste: {
            init: function () {
                this.removeGlobalRestrictions();
                this.injectGlobalStyles();
                this.enableExistingElements();
                this.startMutationObserver();
            },
            removeGlobalRestrictions: function () {
                var evts = ['paste', 'contextmenu', 'selectstart', 'dragstart', 'copy', 'cut'];
                for (var i = 0; i < evts.length; i++) {
                    try { _d['on' + evts[i]] = null; } catch (e) { }
                }
                //允许右键菜单（部分页面用 addEventListener 阻止右键）
                try {
                    _d.addEventListener('contextmenu', function (e) { e.stopPropagation(); }, true);
                } catch (e) { }
                try { this.removeElementRestrictions(_d.body); } catch (e) { }
            },
            injectGlobalStyles: function () {
                try {
                    var style = _d.createElement('style');
                    style.textContent = '*{-webkit-user-select:text!important;-moz-user-select:text!important;-ms-user-select:text!important;user-select:text!important;} input,textarea,[contenteditable]{user-select:text!important;pointer-events:auto!important;}';
                    (_d.head || _d.documentElement).appendChild(style);
                } catch (e) { }
            },
            removeElementRestrictions: function (el) {
                if (!el) return;
                var evts = ['paste', 'contextmenu', 'keydown', 'selectstart', 'dragstart', 'copy', 'cut'];
                for (var i = 0; i < evts.length; i++) {
                    try {
                        el['on' + evts[i]] = null;
                        el.removeAttribute('on' + evts[i]);
                    } catch (e) { }
                }
                try { el.removeAttribute('readonly'); } catch (e) { }
                try { el.removeAttribute('disabled'); } catch (e) { }
                try {
                    el.style.userSelect = 'text';
                    el.style.webkitUserSelect = 'text';
                    el.style.pointerEvents = 'auto';
                } catch (e) { }
            },
            enableExistingElements: function () {
                try {
                    var els = _d.querySelectorAll('input, textarea, [contenteditable]');
                    for (var i = 0; i < els.length; i++) this.removeElementRestrictions(els[i]);
                } catch (e) { }
            },
            startMutationObserver: function () {
                var self = this;
                try {
                    var obs = new MutationObserver(function (muts) {
                        for (var m = 0; m < muts.length; m++) {
                            var nodes = muts[m].addedNodes;
                            for (var n = 0; n < nodes.length; n++) {
                                var node = nodes[n];
                                if (!node || node.nodeType !== 1) continue;
                                try {
                                    if (node.matches && node.matches('input, textarea, [contenteditable]')) self.removeElementRestrictions(node);
                                    var sub = node.querySelectorAll ? node.querySelectorAll('input, textarea, [contenteditable]') : [];
                                    for (var s = 0; s < sub.length; s++) self.removeElementRestrictions(sub[s]);
                                } catch (e) { }
                            }
                        }
                    });
                    obs.observe(_d.body || _d.documentElement, { childList: true, subtree: true });
                } catch (e) { }
            }
        },
        //===== 任务页识别（阅读/图书 + 自定义关键词：直播等）=====
        matchTaskPage: function (href, extraKeys) {
            href = href || '';
            if (href.indexOf('/ztnodedetailcontroller/visitnodedetail') >= 0) return 'reading';
            if (href.indexOf('/mooc-ans/zt/portal/') >= 0) return 'readingCatalog';
            if (/\/course\/\d+\.html/i.test(href)) return 'readingCatalog';
            var keys = String(extraKeys || '').split(/[,，\s]+/);
            for (var i = 0; i < keys.length; i++) {
                var k = keys[i];
                if (k && href.toLowerCase().indexOf(k.toLowerCase()) >= 0) return 'custom';
            }
            return '';
        },
        //===== 任务页保活 =====
        keep: {
            start: function (kind) {
                var self = this;
                this.kind = kind;
                this.elapsed = parseInt(GM_getValue('unrivalExKeepSec', '0'), 10) || 0;
                if (kind === 'reading') this.autoScroll();
                this.timer = setInterval(function () {
                    self.elapsed += 1;
                    GM_setValue('unrivalExKeepSec', String(self.elapsed));
                    if (self.elapsed % 60 === 0) {
                        aiLog('[运行] 任务页保活：已停留 ' + Math.floor(self.elapsed / 60) + ' 分钟（本地计时，超星侧是否计入未验证）', 'blue');
                    }
                }, 1000);
            },
            autoScroll: function () {
                var self = this;
                var roots = ['.read_content', '.article', '.content', '#content', '.node-content', '.chapter-content', '.ans-cc', 'main'];
                var step = function () {
                    var target = null;
                    for (var i = 0; i < roots.length; i++) {
                        try { target = _d.querySelector(roots[i]); } catch (e) { target = null; }
                        if (target) break;
                    }
                    if (target) {
                        try {
                            var ps = target.querySelectorAll('p, .para, [class*=para]');
                            if (ps && ps.length) {
                                var idx = self._paraIdx || 0;
                                if (idx >= ps.length) idx = 0;
                                ps[idx].scrollIntoView({ behavior: 'smooth', block: 'center' });
                                self._paraIdx = idx + 1;
                            } else {
                                try { _w.scrollBy(0, 400); } catch (e) {
                                    try { _d.documentElement.scrollTop += 400; _d.body.scrollTop += 400; } catch (e2) { }
                                }
                            }
                        } catch (e) { }
                    }
                    setTimeout(step, Math.max(3, self.cfg.scrollSec) * 1000);
                };
                setTimeout(step, 1500);
            }
        },
        //===== 入口 =====
        init: function () {
            try {
                if (this.cfg.paste) {
                    this.paste.init();
                    aiLog('[设置] 附加功能：已启用强制复制粘贴', 'green');
                }
                //v1.13.8：考试页**一律**接管（哪怕自动作答与探针都没开）——
                //   用户在考场里就能点开「考试设置」临时改开关，
                //   不用为了改一个开关先回设置中心、刷新、再回来。
                //   「要不要真的作答」仍由考试面板上的「开始」按钮 + 自动作答开关决定。
                var kind = examDom.matchExamPage(_l.pathname, _l.href);
                if (kind) {
                    var examMode = this.cfg.examProbe ? (this.cfg.exam ? 'both' : 'probe') : 'answer';
                    examDom.start(kind, examMode);
                }
                if (this.cfg.keep) {
                    var tk = this.matchTaskPage(_l.href, this.cfg.keepKeys);
                    if (tk) this.keep.start(tk);
                }
            } catch (e) {
                console.log(e);
            }
        }
    };
    //==================== v1.3 附加模块结束 ====================
    //==================== AI 答题模块结束 ====================
    //==================== v1.8 面板布局整理开始 ====================
    // 【v1.8 相比 v1.6 改了什么】
    //   ① 折叠按钮重做：v1.6 只是在标题右边浮一个灰色 ▾ 字符 —— 又小又灰、看不出是能点的，
    //      还得瞄准那个字符点。v1.8 改成「点标题文字即可折叠」，箭头做成带底色的小按钮、
    //      hover 变色、鼠标手型，一眼能看出可点。
    //   ② 「任务配置」区块不再折叠（用户反馈：这个区块本来就短，折叠反而多一步操作）。
    //   ③ 保留 v1.6 的限高滚动条（运行日志 260px / 任务列表 220px / 章节测试 iframe 520px）。
    //
    // 【只动脚本自己的面板】
    //   靠标题 id=unrivalTitle 所在的 col-md-6 容器定位，不碰超星页面本身的 DOM。
    var layoutFix = {
        findRoot: function () {
            try {
                var t = _d.getElementById('unrivalTitle');
                if (!t) return null;
                var p = t;
                while (p && p.parentNode) {
                    if (p.className && String(p.className).indexOf('col-md-6') >= 0) return p;
                    //v1.13.2：新面板的根容器是 .unrival-ui
                    if (p.className && String(p.className).indexOf('unrival-ui') >= 0) return p;
                    p = p.parentNode;
                }
                return (t.parentNode && t.parentNode.parentNode) ? t.parentNode.parentNode : null;
            } catch (e) {
                return null;
            }
        },
        //===== 折叠开关（点标题或箭头都生效）=====
        toggle: function (panel, head, arrow) {
            try {
                var collapsed = String(panel.className || '').indexOf('unrival-collapsed') >= 0;
                if (collapsed) {
                    panel.className = String(panel.className || '').replace(/\s*unrival-collapsed\s*/, ' ').replace(/\s+$/, '');
                    arrow.innerHTML = '▾';
                    if (head) head.setAttribute('title', '点击收起');
                } else {
                    panel.className = (String(panel.className || '') + ' unrival-collapsed').replace(/\s+/g, ' ');
                    arrow.innerHTML = '▸';
                    if (head) head.setAttribute('title', '点击展开');
                }
            } catch (e) { }
        },
        init: function () {
            try {
                var root = this.findRoot();
                if (!root) return false;
                var panels = [];
                //v1.13.2：新面板的卡片是 .unrival-card（不再用 Bootstrap 的 .panel）
                var _pl = root.getElementsByClassName('panel');
                for (var _i = 0; _i < _pl.length; _i++) panels.push(_pl[_i]);
                var _uc = root.getElementsByClassName('unrival-card');
                for (var _j = 0; _j < _uc.length; _j++) panels.push(_uc[_j]);
                var arrows = 0;
                for (var i = 0; i < panels.length; i++) {
                    var panel = panels[i];
                    if (panel.getAttribute('data-unrival-toggle') == '1') continue;
                    var head = null, body = null;
                    for (var j = 0; j < panel.children.length; j++) {
                        var c = panel.children[j];
                        var cn = String(c.className || '');
                        if (!head && (cn.indexOf('panel-heading') >= 0 || cn.indexOf('unrival-card-hd') >= 0)) head = c;
                        if (!body && (cn.indexOf('panel-body') >= 0 || cn.indexOf('unrival-card-bd') >= 0)) body = c;
                    }
                    if (!head || !body) continue;
                    //v1.8：「任务配置」不折叠
                    var headText = String(head.textContent || '');
                    if (headText.indexOf('任务配置') >= 0) continue;
                    panel.setAttribute('data-unrival-toggle', '1');
                    var arrow = _d.createElement('span');
                    arrow.className = 'unrival-arrow';
                    arrow.innerHTML = '▾';
                    head.appendChild(arrow);
                    head.className = (String(head.className || '') + ' unrival-clickable').replace(/\s+/g, ' ');
                    head.setAttribute('title', '点击收起');
                    arrows++;
                    //v1.8：点标题整行都能折叠（箭头自身 pointer-events:none，避免触发两次）
                    var self = this;
                    head.onclick = function (ev) {
                        try { if (ev && ev.stopPropagation) ev.stopPropagation(); } catch (e) { }
                        //v1.13.2：标题行里可能有按钮（清空运行日志），点它不折叠
                        try {
                            var tg = ev && ev.target;
                            if (tg && tg.tagName && String(tg.tagName).toUpperCase() === 'BUTTON') return;
                        } catch (e2) { }
                        var p = this.parentNode;
                        var a = this.getElementsByClassName('unrival-arrow')[0];
                        if (p && a) self.toggle(p, this, a);
                    };
                }
                // 日志区 / 任务列表：限高 + 滚动条
                try {
                    var logWrap = root.querySelector('#result');
                    if (logWrap) {
                        logWrap.style.maxHeight = '260px';
                        logWrap.style.overflowY = 'auto';
                    }
                    var joblist = root.querySelector('#joblist');
                    if (joblist) {
                        joblist.style.maxHeight = '220px';
                        joblist.style.overflowY = 'auto';
                    }
                } catch (e) { }
                // 自检：折叠箭头加了多少个（配合调试模式落到日志里，便于核对渲染结果）
                try {
                    if (typeof dbg != 'undefined') {
                        dbg.log('info', '面板整理：已加折叠箭头 ' + arrows + ' 个（任务配置除外）；日志区/任务列表已限高');
                    }
                } catch (e2) { }
                return true;
            } catch (e) {
                console.log(e);
                return false;
            }
        },
        start: function () {
            var self = this;
            var tries = 0;
            var wait = function () {
                tries++;
                if (self.init()) return;
                if (tries < 30) setTimeout(wait, 500);
            };
            setTimeout(wait, 500);
        }
    };
    try {
        layoutFix.start();
    } catch (e) {
        console.log(e);
    }
    //==================== v1.8 面板布局整理结束 ====================
    //==================== v1.8 面板版本号动态化开始 ====================
    // 【解决什么】
    //   v1.7 装上后，面板大标题却还写着「超星学习通小助手 v1.6（AI 版）」——
    //   因为标题里的版本号是**写死在补丁里的字符串**，每次升版本都得手工改，
    //   漏改一次就会像这次一样「脚本已是 1.7、界面还写着 1.6」。
    //
    // 【怎么改】
    //   标题里只留一个占位 <span id="unrivalVer"></span>，
    //   版本号在运行时从 GM_info.script.version 取 —— 以后无论升到哪一版，
    //   界面自动跟着变，不需要再动补丁。
    //
    // 【注意】
    //   只处理脚本自己注入的主面板（靠 id=unrivalTitle 定位）；
    //   挂机小助手那个独立页面（unrivalxxtbackground）不碰。
    var panelVer = {
        //从 GM_info 取真实版本号，取不到就显示未知
        raw: function () {
            try {
                var v = (GM_info && GM_info.script && GM_info.script.version) || '';
                return String(v);
            } catch (e) {
                return '';
            }
        },
        //显示成「1.8」这样的短版本（1.8.0-AI → 1.8）
        short: function (v) {
            var m = String(v || '').match(/(\d+)\.(\d+)/);
            return m ? (m[1] + '.' + m[2]) : '';
        },
        apply: function () {
            try {
                var el = _d.getElementById('unrivalVer');
                if (!el) return false;
                var v = this.raw();
                var s = this.short(v);
                el.innerHTML = s ? ('v' + s) : 'v?';
                //浏览器标签页标题也跟着走
                try {
                    var t = _d.title || '';
                    if (t.indexOf('超星学习通小助手') >= 0) {
                        _d.title = '超星学习通小助手 v' + (s || '?') + '（AI 版）';
                    }
                } catch (e2) { }
                return true;
            } catch (e) {
                return false;
            }
        },
        start: function () {
            var self = this;
            var tries = 0;
            var wait = function () {
                tries++;
                if (self.apply()) return;
                if (tries < 30) setTimeout(wait, 500);
            };
            setTimeout(wait, 500);
        }
    };
    try {
        panelVer.start();
    } catch (e) {
        console.log(e);
    }
    //==================== v1.8 面板版本号动态化结束 ====================


    //==================== v1.5 调试日志模块开始 ====================
    // 【为什么加这个】
    //   脚本的「运行日志」面板只存在于超星页面里，而脚本每翻一章就 reload 一次页面，
    //   日志随之被清空 —— 想抓某一章的日志只能靠截图抢那一帧，经常抓不到。
    //   这个模块把面板里的每一行日志**实时发到本机 HTTP 接收端**，
    //   由 node src/tools/log-sink.cjs 落盘成文件，命令行里 tail 一下就有完整记录。
    //
    // 【怎么用】
    //   1) 在项目根目录起接收端：node src/tools/log-sink.cjs
    //      （默认 http://127.0.0.1:8124，日志写到 logs/debug-<时间戳>.log）
    //   2) 面板「调试模式」区块勾选「调试模式」并保存（默认关闭）
    //   3) 之后脚本每一条日志都会实时落盘；换页/翻章不会丢
    //
    // 【边界】
    //   · 走 GM_xmlhttpRequest（扩展特权通道），不受 https 页面→http 本机的混合内容限制；
    //     脚本元数据里已有 `// @connect *`，无需再改 connect 列表。
    //   · 只往外发日志文本，不发 AI Key / 题库 Token —— 发送前统一不过滤，
    //     但面板里的日志本来就不含这些敏感值（Key 只存在输入框里，不进日志）。
    //   · 接收端不可达时静默重试，不影响脚本本身运行。
    var dbg = {
        cfg: {
            enabled: GM_getValue('unrivalDbgEnabled', '0') == '1',
            sink: GM_getValue('unrivalDbgSink', 'http://127.0.0.1:8124'),
            flushMs: 1200,
            maxBatch: 60
        },
        _queue: [],
        _pending: null,
        _timer: null,
        _attached: false,
        _failCount: 0,
        _ctx: '',
        _url: '',
        _ver: (GM_info && GM_info.script && GM_info.script.version) || 'unknown',
        setCtx: function (s) {
            this._ctx = String(s || '');
        },
        _now: function () {
            return new Date().toISOString();
        },
        log: function (level, msg) {
            if (!this.cfg.enabled) return;
            try {
                this._queue.push({
                    t: this._now(),
                    lv: String(level || 'info'),
                    ch: this._ctx,
                    msg: String(msg == null ? '' : msg).replace(/\s+/g, ' ').trim()
                });
                if (this._queue.length >= this.cfg.maxBatch) {
                    this.flush();
                } else {
                    this._schedule();
                }
            } catch (e) { }
        },
        _schedule: function () {
            if (this._timer) return;
            var self = this;
            this._timer = setTimeout(function () {
                self._timer = null;
                self.flush();
            }, this.cfg.flushMs);
        },
        flush: function () {
            if (!this.cfg.enabled) return;
            try {
                if (!this._pending && this._queue.length) {
                    this._pending = this._queue.splice(0, this._queue.length);
                }
                if (!this._pending || !this._pending.length) return;
                var batch = this._pending;
                var self = this;
                GM_xmlhttpRequest({
                    method: 'POST',
                    url: String(this.cfg.sink || '').replace(/\/+$/, '') + '/__log',
                    headers: { 'Content-Type': 'application/json' },
                    data: JSON.stringify({
                        type: 'lines',
                        v: this._ver,
                        url: this._url,
                        lines: batch
                    }),
                    timeout: 5000,
                    onload: function () {
                        self._failCount = 0;
                        self._pending = null;
                        if (self._queue.length) self._schedule();
                    },
                    onerror: function (err) {
                        self._fail(err && err.error ? err.error : 'error');
                    },
                    ontimeout: function () {
                        self._fail('timeout');
                    }
                });
            } catch (e) {
                this._fail(String(e));
            }
        },
        _fail: function (err) {
            this._failCount++;
            try {
                if (this._failCount == 1) console.warn('[调试日志] 接收端不可达：' + err);
            } catch (e) { }
            // 连续失败 3 次就丢掉这一批，避免无限堆积占内存
            if (this._failCount > 3) {
                this._pending = null;
                this._failCount = 0;
            }
        },
        attach: function () {
            if (this._attached) return;
            try {
                var orig = logs.addLog;
                if (typeof orig != 'function') return;   // logs 还没定义好，等下一轮再挂
                var self = this;
                logs.addLog = function (str, color) {
                    try { self.log(color || 'info', str); } catch (e) { }
                    return orig.apply(this, arguments);
                };
                this._attached = true;
                this.log('info', '页面就绪：脚本 ' + this._ver + ' | ' + this._url);
                // 回填：挂上之前已经产生的日志（上游最多留 50 条在 logArry 里）
                var arr = logs.logArry || [];
                for (var i = 0; i < arr.length; i++) {
                    try {
                        var txt = String(arr[i])
                            .replace(/<br\s*\/?>/gi, ' ')
                            .replace(/<[^>]*>/g, '')
                            .replace(/&nbsp;/g, ' ')
                            .trim();
                        if (txt) this.log('backfill', txt);
                    } catch (e) { }
                }
            } catch (e) { }
        },
        init: function () {
            try {
                // _l 有时取不到 href（不同分支里定义不同），这里多路兜底
                var href = '';
                try { if (typeof location != 'undefined') href = String(location.href || ''); } catch (e) { }
                if (!href) { try { href = String(_l && _l.href || ''); } catch (e2) { } }
                if (!href) { try { href = String(_w && _w.location && _w.location.href || ''); } catch (e3) { } }
                this._url = href;
                var m = href.match(/chapterId=(\d+)/);
                var title = '';
                try { title = String(_d.title || ''); } catch (e4) { }
                this.setCtx('chapter=' + (m ? m[1] : '?') + ' | ' + title);
            } catch (e) { }
            this.attach();
            var self = this;
            // logs 在脚本体内较后面才赋值，这里补两次挂载
            setTimeout(function () { self.attach(); }, 0);
            setTimeout(function () { self.attach(); }, 400);
            try {
                _w.addEventListener('error', function (e) {
                    dbg.log('jserror', (e.message || 'error') + ' @ ' + (e.filename || '') + ':' + (e.lineno || ''));
                });
            } catch (e) { }
        }
    };
    try {
        dbg.init();
    } catch (e) {
        console.log(e);
    }
    //==================== v1.5 调试日志模块结束 ====================
    //==================== v1.11.2 日志规范开始 ====================
    // 【v1.11.2 给「运行日志」立的规矩】
    //   ① 行格式统一为：  [时间] [标签] 句子
    //      标签让用户一眼看出这条属于哪一类（视频 / 文档 / 测验 / 阅读 / 托管 / 运行 …）。
    //   ② 标签集固定 12 个，见 TAGS；不在集合里的不算标签。
    //   ③ 句式统一为「动作 + 对象 + 结果（+ 原因）」，标点用中文全角，不用感叹号叠用。
    //   ④ 开发自检类信息（页面就绪、面板整理、调试命令回显）只走调试通道，不进用户日志。
    //   ⑤ 连续重复的同一条消息合并计数（显示成「原文（×N）」），不刷屏。
    //
    // 【为什么分成「源码改写」和「运行时兜底」两半】
    //   · 绝大多数文案是在 src/patches/patch-v1.11.2.ps1 里**逐条改写**的：
    //     改写点都有命中次数断言，能审、能测、能回溯。
    //   · 这个模块只负责「改不到的那部分」：
    //       · 动态拼出来的消息（题目文本、超星原文告警等）补标签；
    //       · 空白折叠、空消息丢弃；
    //       · 万一有漏网的无标签消息，兜底补一个 [系统] 标签，不让格式乱掉。
    //
    // 【不做什么】
    //   · 不做「关键词自动分类」—— 那类规则既不可测也不可审，漏一条就悄悄变形；
    //   · 不改日志的存储语义（仍是按标签页会话，见 loghist.v1.11.2.js）。
    var logSpec = {
        //标签集：用户日志里每一行的标签只能是这 12 个之一
        TAGS: ['视频', '文档', '测验', '答题', '题库', 'AI', '阅读', '托管', '翻章', '运行', '设置', '系统'],
        //行首标签的写法：[标签] 后面跟一个空格
        TAG_RE: /^\[([^\]\s]{1,8})\]\s*/,
        //清理：换行/制表符/不换行空格压成空格，连续空格压成一个，首尾去空白
        clean: function (text) {
            var s = (text == null ? '' : String(text));
            s = s.replace(/[\r\n\t]+/g, ' ');
            s = s.replace(/\u00a0/g, ' ');
            s = s.replace(/ {2,}/g, ' ');
            return s.replace(/^\s+|\s+$/g, '');
        },
        //是不是已经带了合法标签
        hasTag: function (text) {
            var m = this.TAG_RE.exec(this.clean(text));
            return !!(m && this.TAGS.indexOf(m[1]) >= 0);
        },
        //补标签（已经有合法标签就原样返回；标签不在集合里算「系统」）
        tag: function (text, tag) {
            var s = this.clean(text);
            if (!s) return '';
            if (this.hasTag(s)) return s;
            var t = (tag && this.TAGS.indexOf(tag) >= 0) ? tag : '系统';
            return '[' + t + '] ' + s;
        },
        //兜底规范化：没标签的补 [系统]
        normalize: function (text) {
            var s = this.clean(text);
            if (!s) return '';
            if (this.hasTag(s)) return s;
            return '[系统] ' + s;
        }
    };
    //==================== v1.11.2 日志规范结束 ====================
    //==================== v1.11.2 运行日志（按标签页会话）开始 ====================
    // 【v1.11.2 相比 v1.10 改了什么】
    //   存储语义一个字没动（还是「按标签页会话」：翻章保留、关标签页清空），
    //   改的是**写进去之前**和**画出来之后**这两头：
    //     ① 写进去之前：统一规范化（logSpec.normalize）——
    //        空白折叠、空消息丢弃、没标签的补 [系统]；
    //     ② 写进去的时候：连续重复的同一条消息**合并计数**，
    //        只加一条不再加行，渲染成「原文（×N）」，不刷屏；
    //     ③ 合并写入（父子页并发写）时按「时间+颜色+正文」去重，
    //        计数取大的那个，避免并发把次数写乱。
    //
    // 【为什么合并计数只认「连续」的两条】
    //   隔了几条之后再出现同一句话，多半是新的一次事件（比如换了一章又遇到同样的提示），
    //   那是两件事，不该并成一条。只有紧挨着的重复才是刷屏。
    //
    // 【v1.10 保留的语义（一个字没改）】
    //   · 日志的「存活范围」：同一标签页里换页/翻章还在，关掉标签页就没了；
    //   · 用 sessionStorage，隐私模式下不可用时退回 GM 存储（永久保留），日志功能不挂；
    //   · 面板上最新的那条排在最上面（倒序渲染）。
    var logHist = {
        KEY: 'unrivalLogHistory',
        MAX: 500,
        _lines: [],
        _loaded: false,
        _attached: false,
        _saveTimer: null,
        _store: null,          // 'session' = sessionStorage；'gm' = 退回 GM 存储
        _legacyCleared: false,
        // 取当前标签页的 sessionStorage（拿不到就返回 null，走 GM 兜底）
        _ss: function () {
            try {
                if (typeof sessionStorage != 'undefined' && sessionStorage) return sessionStorage;
                if (typeof _w != 'undefined' && _w && _w.sessionStorage) return _w.sessionStorage;
            } catch (e) { }
            return null;
        },
        load: function () {
            if (this._loaded) return;
            this._loaded = true;
            var ss = this._ss();
            if (ss) {
                this._store = 'session';
                try {
                    var raw = ss.getItem(this.KEY);
                    if (raw) {
                        var arr = JSON.parse(raw);
                        if (arr && arr.length) this._lines = arr;
                    }
                } catch (e) { }
                //清掉 v1.8.1 留在 GM 存储里的旧历史（会话模式下已经看不到了）
                if (!this._legacyCleared) {
                    this._legacyCleared = true;
                    try {
                        if (GM_getValue(this.KEY, '')) GM_setValue(this.KEY, '[]');
                    } catch (e1) { }
                }
                return;
            }
            this._store = 'gm';
            try {
                var rawG = GM_getValue(this.KEY, '');
                if (rawG) {
                    var arrG = JSON.parse(rawG);
                    if (arrG && arrG.length) this._lines = arrG;
                }
            } catch (e2) { }
        },
        save: function () {
            var self = this;
            if (this._saveTimer) return;
            this._saveTimer = setTimeout(function () {
                self._saveTimer = null;
                try {
                    //合并写入，而不是整份覆盖：
                    //  · 章节测验 iframe 与父页面可能同时在写同一份历史，
                    //    直接覆盖会把对方的行冲掉。
                    var merged = [], seen = {};
                    var push = function (l) {
                        if (!l || typeof l != 'object') return;
                        var k = (l.t || '') + '|' + (l.c || '') + '|' + (l.s || '');
                        if (seen[k]) {
                            //同一条被两个来源各写了一份：计数取大的那个
                            var ex = seen[k];
                            if ((l.n || 1) > (ex.n || 1)) ex.n = l.n;
                            return;
                        }
                        seen[k] = l;
                        merged.push(l);
                    };
                    var stored = [];
                    try {
                        var raw = '';
                        var ss = self._ss();
                        if (self._store == 'session' && ss) {
                            raw = ss.getItem(self.KEY) || '';
                        } else {
                            raw = GM_getValue(self.KEY, '');
                        }
                        if (raw) {
                            var a = JSON.parse(raw);
                            if (a && a.length) stored = a;
                        }
                    } catch (e0) { }
                    for (var i = 0; i < stored.length; i++) push(stored[i]);
                    for (var j = 0; j < self._lines.length; j++) push(self._lines[j]);
                    while (merged.length > self.MAX) merged.shift();
                    self._lines = merged;
                    var payload = JSON.stringify(merged);
                    if (self._store == 'session' && self._ss()) {
                        try { self._ss().setItem(self.KEY, payload); } catch (e1) { }
                    } else {
                        try { GM_setValue(self.KEY, payload); } catch (e2) { }
                    }
                } catch (e) { }
            }, 400);
        },
        stamp: function () {
            var d = new Date();
            var p = function (n) { return (n < 10 ? '0' : '') + n; };
            return p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
        },
        escape: function (s) {
            return String(s == null ? '' : s)
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;');
        },
        //写进历史之前统一规范化（标签、空白、空消息）
        normalize: function (str) {
            try {
                if (typeof logSpec != 'undefined' && logSpec && logSpec.normalize) return logSpec.normalize(str);
            } catch (e) { }
            return String(str == null ? '' : str);
        },
        push: function (str, color) {
            try {
                this.load();
                var text = this.normalize(str);
                if (!text) return;                 // 空消息直接丢掉，不占一行
                var last = this._lines.length ? this._lines[this._lines.length - 1] : null;
                if (last && last.s === text) {
                    //紧挨着的同一句：只加计数，不再加行
                    last.n = (last.n || 1) + 1;
                    while (this._lines.length > this.MAX) this._lines.shift();
                    this.save();
                    return;
                }
                this._lines.push({
                    t: this.stamp(),
                    c: String(color || 'black'),
                    s: text,
                    n: 1
                });
                while (this._lines.length > this.MAX) this._lines.shift();
                this.save();
            } catch (e) { }
        },
        render: function () {
            try {
                var el = _d.getElementById('log');
                if (!el) return false;
                var html = '';
                //倒序渲染 —— 最上面一条永远是最新的
                for (var i = this._lines.length - 1; i >= 0; i--) {
                    var l = this._lines[i];
                    //重复过的消息后面带一个计数
                    var cnt = (l.n && l.n > 1) ? ('（×' + l.n + '）') : '';
                    html += "<span style='color: " + l.c + "'>[" + l.t + "] " + this.escape(l.s) + cnt + '</span><br>';
                }
                el.innerHTML = html;
                el.scrollTop = 0;   // 停在顶部，最新的一条一直可见
                return true;
            } catch (e) {
                return false;
            }
        },
        clear: function () {
            this._lines = [];
            this._loaded = true;
            //先撤掉待写入的防抖定时器，避免清空后又被旧内容写回去
            try {
                if (this._saveTimer) {
                    clearTimeout(this._saveTimer);
                    this._saveTimer = null;
                }
            } catch (e0) { }
            try {
                var ss = this._ss();
                if (this._store == 'session' && ss) {
                    ss.removeItem(this.KEY);
                } else {
                    GM_setValue(this.KEY, '[]');
                }
            } catch (e) { }
            this.render();
        },
        attach: function () {
            try {
                if (this._attached) return;
                var orig = logs.addLog;
                if (typeof orig != 'function') return;   // logs 还没定义好，等下一轮再挂
                var self = this;
                logs.addLog = function (str, color) {
                    var r;
                    try { r = orig.apply(this, arguments); } catch (e) { }
                    try { self.push(str, color); } catch (e2) { }
                    try { self.render(); } catch (e3) { }
                    return r;
                };
                this._attached = true;
            } catch (e) { }
        },
        //「清空运行日志」按钮（日志持久化之后必须留一个手动清理的入口）
        bindClear: function () {
            try {
                var btn = _d.getElementById('clearLogButton');
                if (!btn) return false;
                if (btn.getAttribute('data-unrival-bound') == '1') return true;
                btn.setAttribute('data-unrival-bound', '1');
                var self = this;
                btn.onclick = function () {
                    self.clear();
                    try { logs.addLog('[系统] 运行日志已清空', 'gray'); } catch (e) { }
                };
                return true;
            } catch (e) {
                return false;
            }
        },
        init: function () {
            try { this.load(); } catch (e) { }
            this.attach();
            var self = this;
            // logs 在脚本体内较后面才赋值，这里补两次挂载
            setTimeout(function () { try { self.attach(); } catch (e) { } }, 0);
            setTimeout(function () { try { self.attach(); } catch (e) { } }, 400);
            // 面板注入后回填一次历史（面板是 setInterval 轮询注入的，可能晚于脚本）
            setTimeout(function () { try { self.attach(); self.render(); self.bindClear(); } catch (e) { } }, 1200);
            setTimeout(function () { try { self.attach(); self.render(); self.bindClear(); } catch (e) { } }, 3000);
            setTimeout(function () { try { self.attach(); self.render(); self.bindClear(); } catch (e) { } }, 6000);
        }
    };
    try {
        logHist.init();
    } catch (e) {
        console.log(e);
    }
    //==================== v1.11.2 运行日志（按标签页会话）结束 ====================
    //==================== v1.11.2 全程托管模式开始 ====================
    // 【要解决的问题】
    //   原脚本遇到「不支持的任务类型」（直播/阅读等）会**主动停下等人**：
    //   v1.6 的设计是「绝不能悄悄把还有任务点的章节跳过去」，
    //   所以脚本会打一行红字、然后 pauseCtl.set(true) 自己停住，等人工处理完再点「继续」。
    //   对「想让它自己从头刷到尾」的用户来说，这就等于刷一半不刷了 —— 进度卡住还得守着。
    //
    // 【全程托管模式换一个取舍】
    //   遇到做不了的任务（直播/阅读/自定义任务）就**跳过并记账**，继续往下推进，
    //   直到没有下一节为止。被跳过的任务会写进日志和任务列表，不会静默吞掉。
    //
    // 【开启后行为差异（三处）】
    //   ① 不支持的任务类型：不再暂停，改为跳过并继续；
    //   ② 超星说「章节未开放」（闯关锁定）时：不再直接退出脚本，改为记录后继续；
    //   ③ 本章任务做完后超星没放行（没有下一节 / 上一节有未完成的任务点）：
    //      每 20 秒重试一次跳转，日志限频，不会静默卡住不动。
    //
    // 【边界（别误以为能全自动刷完所有任务点）】
    //   · 跳过的章节，其任务点不会被点亮 —— 闯关模式下超星可能不放行到下一节；
    //     这时脚本会持续重试并写日志，需要人工把那一节的任务点补上才能继续往下。
    //   · 直播类任务即使跳过，也要超星那边自己到期才算完成，脚本替代不了。
    //   · 默认关闭（unrivalAutoRun = '0'），不改变原来的行为。
    //
    // 【v1.11.2 改了什么】
    //   只改了日志文案：按 v1.11.2 的日志规范统一加 [托管] 标签、统一句式。
    //   行为一个字没动。
    var autoRun = {
        KEY: 'unrivalAutoRun',
        INTERVAL: 20000,      // 重试间隔：20 秒
        LOG_EVERY: 60000,     // 日志限频：最多每分钟一条
        LOG_EVERY_LATE: 300000, // 重试多了以后，日志放宽到每 5 分钟一条
        _timer: null,
        _lastLog: 0,
        _tries: 0,
        enabled: function () {
            try { return GM_getValue(this.KEY, '0') == '1'; } catch (e) { return false; }
        },
        setEnabled: function (on) {
            try { GM_setValue(this.KEY, on ? '1' : '0'); } catch (e) { }
            //让顶层窗口也知道（调试状态里要能看到）
            try { _w.top.unrivalAutoRun = on ? '1' : '0'; } catch (e1) { }
        },
        //写日志：面板还没建好时（logs 未定义）就跳过，不能因此抛错
        log: function (msg, color) {
            try {
                if (typeof logs != 'undefined' && logs && logs.addLog) {
                    logs.addLog(msg, color || 'black');
                }
            } catch (e) { }
        },
        //本章的任务是不是都做完了（做完了才谈得上「推进下一节」）
        chapterDone: function () {
            try {
                if (typeof busyThread != 'undefined' && busyThread > 0) return false;
                if (typeof missionList == 'undefined' || !missionList) return false;
                for (var k in missionList) {
                    if (!missionList[k]['done']) return false;
                }
                return true;
            } catch (e) { return false; }
        },
        //看门狗：本章做完了但超星没把我们带到下一节 → 定期重试
        _watchTick: function () {
            try {
                if (!this.enabled()) return;
                if (typeof pauseCtl != 'undefined' && pauseCtl.isPaused()) return;   // 用户暂停了就不催
                if (typeof jumpType != 'undefined' && jumpType == 2) return;          // 「不跳转」模式不催
                if (!this.chapterDone()) return;                                     // 本章还没做完
                this._tries++;
                //再要一次跳转（跟脚本平时用的同一套机制）
                try { _w.top.jump = true; } catch (e1) { }
                var now = Date.now();
                var gap = (this._tries > 5) ? this.LOG_EVERY_LATE : this.LOG_EVERY;
                if (now - this._lastLog < gap) return;
                this._lastLog = now;
                var msg = '[托管] 这一节的任务已做完，但超星没有跳到下一节（第 ' + this._tries + ' 次重试）';
                if (this._tries > 5) {
                    msg += '。可能已经到最后一节，也可能上一节还有没完成的任务点（脚本做不了的那种），需要人工补上才会继续';
                }
                this.log(msg, 'orange');
            } catch (e) { }
        },
        start: function () {
            var self = this;
            if (this._timer) return;
            //只有超星的章节列表页才需要看门狗（别的页面没有任务循环）
            try {
                if (typeof _l == 'undefined' || !_l || _l.href.indexOf('knowledge/cards') < 0) return;
            } catch (e) { return; }
            this._timer = setInterval(function () {
                try { self._watchTick(); } catch (e2) { }
            }, this.INTERVAL);
        }
    };
    try {
        autoRun.start();
    } catch (e) {
        console.log(e);
    }
    //==================== v1.11.2 全程托管模式结束 ====================
    //==================== v1.11.2 阅读助手开始 ====================
    // 【v1.11.2 相比 v1.11.1 改了什么】
    //   ① 每段停留秒数的**默认值从 1 秒改成 10 秒**；
    //      老用户如果还停在 v1.11.1 的默认值 1 秒上，升级时自动改成 10 秒，
    //      自己设过别的值的一律不动（见 migrate）。
    //   ② **把整篇读完**：超星的正文页是往下滚才加载出后面的内容，
    //      v1.11.1 只在开头收集一次元素，读完那一批就结束 ——
    //      后半篇根本没读到。现在读完一批之后会去页面底部触发懒加载，
    //      等新内容出来就接着读，**一直读到再也加载不出新内容为止**。
    //   ③ 日志按 v1.11.2 的规范统一成「[阅读] …」。
    //
    // 【它做什么】
    //   · 在「阅读正文页」（/ztnodedetailcontroller/visitnodedetail）：
    //     收集正文元素（段落/标题/图/视频），逐个滚过去，直到读完（含懒加载出来的）；
    //   · 在「阅读任务目录页」（/mooc-ans/zt/portal/ 等）：自动找到目录里的阅读入口并点进去；
    //   · 读完：写日志；页面里有「下一章」按钮时点它（与参考实现一致）。
    //
    // 【重要边界 —— 写清楚，别让人误以为能秒过】
    //   全程**不发任何完成上报请求**（与参考实现一致）：
    //   超星是按**真实浏览时长**判定阅读任务完成的，脚本只能把内容真的滚过去 ——
    //   读多久就是多久，不能加速、不能秒过。
    //   任务点已经亮过（这一节之前读过了）也一样照读 —— 这是用户要的效果：
    //   按面板上的「每段 N 秒」把整篇再滚一遍，把阅读时长拉满。
    //
    // 【默认关闭】
    //   开关 unrivalReadAssist（面板「附加功能」里），默认 '0'。
    //   关掉开关会立刻停止正在进行的滚动（每一步都会检查开关）。
    var readAssist = {
        KEY: 'unrivalReadAssist',
        SPEED_KEY: 'unrivalReadSpeed',     // 每个段落停留多少秒（默认 10）
        SPEED_VER_KEY: 'unrivalReadSpeedVer', // 迁移标记：只为一次性把旧默认值改成 10
        MODE_KEY: 'unrivalReadMode',       // 'paragraph'（逐段，默认）| 'page'（整页）
        OLD_DEFAULT_SPEED: 1,              // v1.11.1 的默认值
        DEFAULT_SPEED: 10,                 // v1.11.2 起：默认每段 10 秒
        MIN_SPEED: 0.3,
        MAX_SPEED: 10,
        EXTEND_TRIES: 6,                    // 最多连续尝试 6 次拉新内容（每次等 1.5 秒）
        EXTEND_WAIT: 1500,                  // 每次等待懒加载的时间（毫秒）
        //正文容器候选（取第一个「里面确实有段落」的）
        CONTENT_ROOT_SELECTORS: ['.read_content', '.article', '.content', '#content', '.node-content', '.chapter-content', '.ans-cc', 'main'],
        //这些区域里的东西不算正文（导航栏、悬浮控件等）
        CONTENT_EXCLUDE_SELECTOR: '.ztop,.zt_center,.zt_user,.zt_u_abs,header,nav,.header,.nav',
        //「下一章」按钮的候选选择器
        NEXT_SELECTORS: ['.nodeItem.r a', '.nodeItem.r i', 'a[title="下一章"]', 'a[title="下一节"]',
            '.next_btn', '.nextBtn', 'a.next', '.pager_next a', '.next_chapter a'],
        //目录页里的阅读入口候选
        LINK_SELECTORS: 'a[href*="/ztnodedetailcontroller/visitnodedetail"],.catalog_detail a,.chapter_item a,.nodeItem a,.posCatalog_name a',
        _elements: [],
        _seen: [],
        _index: 0,
        _extendTries: 0,
        _timer: null,
        _jumpTimer: null,
        _observer: null,
        _running: false,
        //===== 开关与参数 =====
        enabled: function () {
            try { return GM_getValue(this.KEY, '0') == '1'; } catch (e) { return false; }
        },
        //一次性迁移：只有「还停在 v1.11.1 的默认值 1 秒」时才改成 10 秒，
        //用户自己设过的值（5 秒、0.5 秒…）一律不动。
        migrate: function () {
            try {
                if (GM_getValue(this.SPEED_VER_KEY, '') === '1.11.2') return false;
                var raw = GM_getValue(this.SPEED_KEY, '');
                var v = parseFloat(raw);
                if (!raw || isNaN(v) || v === this.OLD_DEFAULT_SPEED) {
                    GM_setValue(this.SPEED_KEY, String(this.DEFAULT_SPEED));
                }
                GM_setValue(this.SPEED_VER_KEY, '1.11.2');
                return true;
            } catch (e) { return false; }
        },
        speed: function () {
            try {
                this.migrate();
                var v = parseFloat(GM_getValue(this.SPEED_KEY, String(this.DEFAULT_SPEED)));
                if (isNaN(v) || v <= 0) v = this.DEFAULT_SPEED;
                if (v < this.MIN_SPEED) v = this.MIN_SPEED;
                if (v > this.MAX_SPEED) v = this.MAX_SPEED;
                return v;
            } catch (e) { return this.DEFAULT_SPEED; }
        },
        mode: function () {
            try { return String(GM_getValue(this.MODE_KEY, 'paragraph')) == 'page' ? 'page' : 'paragraph'; } catch (e) { return 'paragraph'; }
        },
        //===== 页面判定（纯函数，可单测）=====
        isReadingPage: function (href) {
            return String(href || '').indexOf('/ztnodedetailcontroller/visitnodedetail') >= 0;
        },
        isReadingTaskPage: function (href) {
            href = String(href || '');
            if (href.indexOf('/mooc-ans/zt/portal/') >= 0) return true;
            if (href.indexOf('/mooc-ans/course/') >= 0 && href.indexOf('.html') >= 0) return true;
            var path = href.split('?')[0].split('#')[0];
            return /\/course\/\d+\.html/i.test(path);
        },
        //===== 日志：面板有 logs 就写面板，没有就写调试通道/控制台 =====
        log: function (msg, color) {
            try {
                if (typeof logs != 'undefined' && logs && logs.addLog) logs.addLog(msg, color || 'black');
            } catch (e) { }
            try {
                if (typeof dbg != 'undefined' && dbg && dbg.log) dbg.log('info', msg);
            } catch (e1) { }
            try { console.log('[阅读助手] ' + msg); } catch (e2) { }
        },
        //===== 正文容器 =====
        contentRoot: function () {
            try {
                for (var i = 0; i < this.CONTENT_ROOT_SELECTORS.length; i++) {
                    var el = _d.querySelector(this.CONTENT_ROOT_SELECTORS[i]);
                    if (el && el.querySelector('p, h1, h2, h3, h4, h5, h6')) return el;
                }
                return _d.body;
            } catch (e) {
                return null;
            }
        },
        //===== 扫一遍正文元素（过滤 + 按位置排序）=====
        scanElements: function () {
            var root = this.contentRoot();
            if (!root) return [];
            var selectors = ['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'img', 'video'];
            var list = [];
            for (var s = 0; s < selectors.length; s++) {
                var nodes = root.querySelectorAll(selectors[s]);
                for (var i = 0; i < nodes.length; i++) {
                    var el = nodes[i];
                    if (el.closest && el.closest(this.CONTENT_EXCLUDE_SELECTOR)) continue;
                    if (!el.offsetHeight || !el.offsetWidth) continue;
                    if (el.offsetHeight <= 20 || el.offsetWidth <= 20) continue;
                    if (selectors[s] == 'p') {
                        var txt = String(el.textContent || '').trim();
                        if (txt.length < 4) continue;
                    }
                    list.push(el);
                }
            }
            list.sort(function (a, b) {
                return a.getBoundingClientRect().top - b.getBoundingClientRect().top;
            });
            return list;
        },
        //===== 收集正文元素（开头用，整篇重来一次）=====
        collectContent: function () {
            try {
                var list = this.scanElements();
                this._elements = list;
                this._seen = list.slice(0);
                this._index = 0;
                this._extendTries = 0;
                return list.length;
            } catch (e) {
                return 0;
            }
        },
        //===== 增量收集：把「之前没见过的新元素」接到队尾 =====
        //  超星正文页往下滚会懒加载出之前没有的段落，
        //  只在开头收集一次会漏掉后半篇，所以每读完一批就再扫一遍。
        refreshContent: function () {
            try {
                var list = this.scanElements();
                var added = 0;
                for (var i = 0; i < list.length; i++) {
                    var el = list[i];
                    if (this._seen.indexOf(el) >= 0) continue;
                    this._seen.push(el);
                    this._elements.push(el);
                    added++;
                }
                return added;
            } catch (e) {
                return 0;
            }
        },
        //每个段落的停留时间加一点随机（避免节奏太机械，上下浮动 10%）
        jitter: function (baseMs) {
            return Math.max(200, Math.round(baseMs * (0.9 + Math.random() * 0.2)));
        },
        //===== 逐段阅读 =====
        scrollToNext: function () {
            var self = this;
            try {
                if (!this.enabled()) { this.stop(); return; }
                if (this._index >= this._elements.length) { this.extend(); return; }
                var el = this._elements[this._index];
                try { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) { }
                this._index++;
                this._timer = setTimeout(function () { self.scrollToNext(); }, this.jitter(this.speed() * 1000));
            } catch (e1) {
                this.complete();
            }
        },
        //===== 读到加载不出来为止 =====
        //  读完当前这一批之后：滚到页面底部触发懒加载 → 等一会儿 → 再扫一遍。
        //  扫出新内容就接着读；连着几次都扫不出新内容，才算真的读到底了。
        extend: function () {
            var self = this;
            try {
                if (!this.enabled()) { this.stop(); return; }
                if (this._extendTries >= this.EXTEND_TRIES) {
                    this.log('已经读到底：连续 ' + this.EXTEND_TRIES + ' 次尝试都没有再加载出新内容', 'green');
                    this.complete();
                    return;
                }
                this._extendTries++;
                //滚到页面底部，触发懒加载
                try {
                    var h = _d.documentElement ? _d.documentElement.scrollHeight : 0;
                    if (h) _w.scrollTo({ top: h, behavior: 'smooth' });
                } catch (e) { }
                this._timer = setTimeout(function () {
                    try {
                        if (!self.enabled()) { self.stop(); return; }
                        var added = self.refreshContent();
                        if (added > 0) {
                            self._extendTries = 0;
                            self.log('页面又加载出 ' + added + ' 段新内容，继续往下读', 'blue');
                            self.scrollToNext();
                            return;
                        }
                        //还没加载出来：再等一轮
                        self.extend();
                    } catch (e1) { self.complete(); }
                }, self.EXTEND_WAIT);
            } catch (e) {
                this.complete();
            }
        },
        //===== 整页阅读 =====
        pageScroll: function () {
            var self = this;
            try {
                if (!this.enabled()) { this.stop(); return; }
                var total = _d.documentElement.scrollHeight - _w.innerHeight - 50;
                if (total <= 0) { this.complete(); return; }
                var step = total / (this.speed() * 10);
                if (!this._scrollTop) this._scrollTop = 0;
                var scroll = function () {
                    try {
                        if (!self.enabled()) { self.stop(); return; }
                        self._scrollTop += step;
                        if (self._scrollTop >= total) {
                            self.complete();
                        } else {
                            _w.scrollTo({ top: self._scrollTop, behavior: 'smooth' });
                            self._timer = setTimeout(scroll, self.jitter(100));
                        }
                    } catch (e) { self.complete(); }
                };
                scroll();
            } catch (e1) {
                this.complete();
            }
        },
        //===== 读完 =====
        complete: function () {
            var self = this;
            try { this.stop(); } catch (e) { }
            this._running = false;
            this.log('正文已读完（超星按真实浏览时长判定，脚本不发任何完成上报请求）', 'green');
            //通知顶层（同一标签页里的其它页面可以据此继续）
            try { _w.top.unrivalReadDone = 1; } catch (e1) { }
            //页面里有「下一章」按钮就点它（与参考实现一致）
            try {
                setTimeout(function () {
                    try {
                        for (var i = 0; i < self.NEXT_SELECTORS.length; i++) {
                            var btn = _d.querySelector(self.NEXT_SELECTORS[i]);
                            if (btn) {
                                self.log('找到「下一章」按钮，正在跳转', 'green');
                                btn.click();
                                return;
                            }
                        }
                        self.log('没有找到「下一章」按钮，阅读结束', 'gray');
                    } catch (e2) { }
                }, 2000);
            } catch (e3) { }
        },
        stop: function () {
            try { if (this._timer) { clearTimeout(this._timer); this._timer = null; } } catch (e) { }
            this._running = false;
        },
        //===== 目录页：自动找到阅读入口并点进去 =====
        autoJump: function () {
            var self = this;
            try {
                if (this._observer) return;
                this.log('检测到阅读任务目录页，准备进入正文', 'blue');
                this._observer = new MutationObserver(function () {
                    try {
                        var link = _d.querySelector(self.LINK_SELECTORS);
                        if (link) {
                            self.log('找到阅读入口，正在进入', 'green');
                            try { self._observer.disconnect(); } catch (e) { }
                            self._observer = null;
                            link.click();
                        }
                    } catch (e1) { }
                });
                this._observer.observe(_d.body, { childList: true, subtree: true });
                this._jumpTimer = setTimeout(function () {
                    try { if (self._observer) { self._observer.disconnect(); self._observer = null; } } catch (e) { }
                    self.log('目录页等待阅读入口超时，停止监听', 'orange');
                }, 60000);
            } catch (e) { }
        },
        //===== 启动 =====
        start: function () {
            var self = this;
            try {
                if (!this.enabled()) return;             // 默认关闭
                var href = '';
                try { href = String(_w.location.href || ''); } catch (e0) { href = ''; }
                if (this.isReadingTaskPage(href)) { this.autoJump(); return; }
                if (!this.isReadingPage(href)) return;
                //正文可能异步加载：多试几次，拿到内容再开始
                var tries = 0;
                var tryStart = function () {
                    tries++;
                    var n = self.collectContent();
                    if (n > 0) {
                        self._running = true;
                        self.log('开始阅读：共 ' + n + ' 个内容元素，每段停留 ' + self.speed() + ' 秒', 'blue');
                        if (self.mode() == 'page') self.pageScroll(); else self.scrollToNext();
                        return;
                    }
                    if (tries < 6) { setTimeout(tryStart, 1500); return; }
                    self.log('没找到正文内容，放弃（这页可能不是阅读正文页）', 'orange');
                };
                setTimeout(tryStart, 800);
            } catch (e) {
                console.log(e);
            }
        }
    };
    try {
        readAssist.start();
    } catch (e) {
        console.log(e);
    }
    //==================== v1.11.2 阅读助手结束 ====================

    //==================== v1.8.2 调试命令通道开始 ====================
    // 【v1.8.2 相比 v1.7 改了什么】
    //   ① 修「版本自检通知」的空参数 bug
    //      v1.7 的接收端把版本号和安装地址放在命令对象的**独立字段**里
    //      （{cmd:'newversion', version:'…', url:'…'}），
    //      而脚本这边是按**字符串**解析命令的（cmd + 空格分隔的参数），
    //      于是 arg[0]/arg[1] 全是 undefined ⇒ 日志里打出来是
    //      「★ 发现新版本 ?： —— 在脚本猫里打开该地址点「安装」即可升级」。
    //      现在两边都改成字符串命令，并且脚本端额外兼容对象字段。
    //   ② 发现新版本后**自动打开安装页**（GM_openInTab）
    //      ⇒ 不用再手动找地址，脚本自己把安装页顶出来，用户点一下「重新安装」即可。
    //   ③ 新增 `dump` 命令：把当前章节的任务清单、附件属性、目录里的
    //      阅读/直播链接全部打出来 —— 这是研究「直播/阅读任务」的基本探针。
    //   ④ 远程命令 `set jumpType` 改走独立键 unrivalJumpTypeReal
    //      （v1.7 那版直接写老键，会把 v1.8 修掉的「暂停污染用户设置」又请回来）。
    //
    // 【v1.7 的设计回顾】
    //   调试模式从「只读日志」升级成「可远程操控」：
    //   脚本每 2 秒轮询本机接收端的 /__cmd?since=<已执行序号>，
    //   拿到命令后执行并把结果写回日志文件；
    //   支持 pause / resume / status / reload / goto <chapterId> /
    //         set <key> <val> / log <text> / help。
    //   接收端（src/tools/log-sink.cjs）同步升级：
    //   POST /__cmd 投递命令、GET /__cmd 取命令、GET /__status 看状态。
    //
    // 【边界】
    //   只有勾选「调试模式」的实例才轮询；普通用户零影响。
    //   已执行序号存 GM 存储（unrivalDbgCmdSeq），翻章 reload 不会重复执行旧命令。
    //
    // 【可用命令】
    //   pause             暂停（自动翻章 / 自动作答 / 自动提交 全停）
    //   resume            继续
    //   status            把当前状态写进日志（版本/章节/暂停/翻章模式/AI配置/题库熔断/正确率门槛）
    //   reload            刷新当前页面
    //   goto <chapterId>  跳到指定章节（走超星自己的 getTeacherAjax）
    //   set <key> <val>   改设置：accuracy / jumpType / ctFailLimit / ctFailCooldown / aiModel / aiBaseUrl
    //   log <text>        往日志里插一行（打标记用）
    //   dump              导出当前章节的任务清单与阅读/直播链接（研究用）
    //   help              列出命令
    //   newversion <v> <url>   接收端自动排入的版本提示：记日志 + 自动打开安装页
    var dbgCmd = {
        cfg: {
            sink: GM_getValue('unrivalDbgSink', 'http://127.0.0.1:8124'),
            pollMs: 2000
        },
        _timer: null,
        _busy: false,
        _seq: 0,
        base: function () {
            return String(this.cfg.sink || '').replace(/\/+$/, '');
        },
        say: function (msg) {
            try {
                dbg.log('cmd', msg);
            } catch (e) { }
        },
        enabled: function () {
            try {
                return typeof dbg != 'undefined' && dbg.cfg && dbg.cfg.enabled;
            } catch (e) {
                return false;
            }
        },
        status: function () {
            var s = [];
            try { s.push('版本=' + ((GM_info && GM_info.script && GM_info.script.version) || '?')); } catch (e) { }
            var href = '';
            try { href = String(location.href || ''); } catch (e) { }
            try { var m = href.match(/chapterId=(\d+)/); s.push('chapterId=' + (m ? m[1] : '?')); } catch (e) { }
            try { s.push('暂停=' + (pauseCtl.isPaused() ? '是' : '否')); } catch (e) { }
            try { s.push('翻章模式=' + (jumpType == 2 ? '不跳转' : (jumpType == 0 ? '智能' : '遍历'))); } catch (e) { }
            try { s.push('AI=' + aiState.model + '@' + aiState.baseUrl + ' key=' + (aiState.key ? '已填' : '空')); } catch (e) { }
            try { s.push('题库熔断=' + aiState.ctFail + '/' + ctFailLimit + ' 剩余' + Math.max(0, Math.round((aiState.ctOffUntil - Date.now()) / 1000)) + '秒'); } catch (e) { }
            try { s.push('正确率门槛=' + accuracy); } catch (e) { }
            try { s.push('自动作答=' + (workAuto.cfg.enable ? '开' : '关') + ' 自动提交=' + (workAuto.cfg.submit ? '开' : '关')); } catch (e) { }
            try { s.push('全程托管=' + (autoRun.enabled() ? '开' : '关')); } catch (e1) { }
            try { s.push('阅读助手=' + (readAssist.enabled() ? '开' : '关')); } catch (e2) { }
            try { s.push('直播助手=' + (liveAssist.enabled() ? '开' : '关')); } catch (e3) { }
            //v1.12.2：当前直播模式（真实播放 / 无人值守）
            try { s.push('直播模式=' + (liveAssist.mode() === liveAssist.MODE_AUTO ? '无人值守' : '真实播放')); } catch (e3c) { }
            //v1.12.1：一眼看出「播放页接管」有没有生效
            try { s.push('直播接管=' + (typeof livePlayer !== 'undefined' && livePlayer && livePlayer._armed ? '已接管' : '未接管')); } catch (e3b) { }
            return s.join(' | ');
        },
        //===== 研究用探针：把当前章节的任务结构打出来 =====
        // 【设计】每个探针是一个独立的小方法，返回一段文本；
        //         dump() 按顺序拼起来。以后要查新的东西，
        //         加一个 _probeXxx 方法、再往 dump 的列表里加一行即可，
        //         不用改动已有探针。
        // 探针 1：超星下发的任务附件清单（每个任务的类型/名字/关键属性）
        _probeTasks: function () {
            var out = [];
            try {
                var pd = JSON.parse(param);
                var atts = pd['attachments'] || [];
                out.push('attachments=' + atts.length);
                for (var i = 0; i < atts.length && i < 20; i++) {
                    var it = atts[i] || {};
                    var p = it['property'] || {};
                    var keys = [];
                    for (var k in p) { keys.push(k); }
                    out.push('#' + i + ' type=' + it['type'] +
                        ' job=' + it['job'] +
                        ' passed=' + it['isPassed'] +
                        ' name=' + String(p['name'] || p['title'] || '') +
                        ' jobid=' + it['jobid'] +
                        ' objectid=' + (p['objectid'] || it['objectid'] || '') +
                        ' workid=' + (p['workid'] || '') +
                        ' prop=[' + keys.join(',') + ']');
                }
            } catch (e) {
                out.push('attachments 解析失败：' + (e && e.message ? e.message : e));
            }
            return out.join('\n');
        },
        // 探针 2：目录里的阅读 / 直播入口链接
        _probeLinks: function () {
            var out = [];
            try {
                var links = _d.getElementsByTagName('a');
                var hits = [];
                for (var j = 0; j < links.length && hits.length < 12; j++) {
                    var h = String(links[j].getAttribute('href') || '');
                    if (h.indexOf('ztnodedetail') >= 0 || h.indexOf('visitnodedetail') >= 0 ||
                        h.indexOf('live') >= 0 || h.indexOf('/live/') >= 0) {
                        hits.push(String(links[j].textContent || '').trim().slice(0, 24) + '→' + h.slice(0, 110));
                    }
                }
                out.push('阅读/直播链接=' + (hits.length ? hits.join(' | ') : '（本页没找到）'));
            } catch (e) { }
            return out.join('\n');
        },
        // 探针 3：iframe（超星把直播/阅读塞在 iframe 里的情况）
        _probeFrames: function () {
            var out = [];
            try {
                var ifr = _d.getElementsByTagName('iframe');
                var fs = [];
                for (var m2 = 0; m2 < ifr.length && fs.length < 8; m2++) {
                    fs.push(String(ifr[m2].getAttribute('id') || '') + '=' + String(ifr[m2].getAttribute('src') || '').slice(0, 110));
                }
                out.push('iframe=' + (fs.length ? fs.join(' | ') : '（无）'));
            } catch (e) { }
            return out.join('\n');
        },
        // 探针 4：脚本自己认出来的任务（missionList）——能对上就是脚本已在处理的任务
        _probeMissions: function () {
            var out = [];
            try {
                var ml = [];
                for (var mid in missionList) {
                    var mi = missionList[mid] || {};
                    ml.push(mid + ':' + mi['type'] + ':' + String(mi['name'] || '').slice(0, 20) +
                        ':done=' + (mi['done'] ? 1 : 0) + ':running=' + (mi['running'] ? 1 : 0));
                }
                out.push('missionList=' + (ml.length ? ml.join(' | ') : '（空）'));
            } catch (e) { }
            return out.join('\n');
        },
        dump: function () {
            var out = [];
            try { out.push('URL=' + String(location.href).slice(0, 180)); } catch (e) { }
            try { out.push('TITLE=' + String(_d.title || '')); } catch (e) { }
            out.push(this._probeTasks());
            out.push(this._probeLinks());
            out.push(this._probeFrames());
            out.push(this._probeMissions());
            return out.join('\n');
        },
        exec: function (c) {
            var parts = String((c && c.cmd) || '').trim().split(/\s+/);
            var cmd = parts[0] || '';
            var arg = parts.slice(1);
            try {
                switch (cmd) {
                    case 'pause':
                        pauseCtl.set(true);
                        this.say('命令 pause：已暂停');
                        break;
                    case 'resume':
                        pauseCtl.set(false);
                        this.say('命令 resume：已继续');
                        break;
                    case 'status':
                        this.say('命令 status：' + this.status());
                        break;
                    case 'reload':
                        this.say('命令 reload：刷新页面');
                        setTimeout(function () { location.reload(); }, 300);
                        break;
                    case 'goto':
                        if (!arg[0]) { this.say('命令 goto：缺少 chapterId'); break; }
                        try {
                            var cid = String(arg[0]).replace(/^cur/, '');
                            _w.getTeacherAjax(courseId, classId, cid);
                            this.say('命令 goto：已请求跳到 ' + cid);
                        } catch (e) {
                            this.say('命令 goto 失败：' + e.message);
                        }
                        break;
                    case 'set':
                        this.setOpt(arg[0], arg[1]);
                        break;
                    case 'log':
                        this.say('命令 log：' + arg.join(' '));
                        break;
                    case 'dump':
                        this.say('命令 dump：\n' + this.dump());
                        break;
                    case 'liveprobe':
                        //v1.12.0：读直播播放器的真实状态
                        //（画面在动 ≠ 心跳在发，必须读 paused / currentTime / watchTime）
                        try {
                            this.say('命令 liveprobe：\n' + liveAssist.probe());
                        } catch (e3) {
                            this.say('命令 liveprobe 执行异常：' + (e3 && e3.message ? e3.message : e3));
                        }
                        break;
                    case 'help':
                        this.say('可用命令：pause / resume / status / reload / goto <chapterId> / set <key> <val> / log <text> / dump / liveprobe / help');
                        break;
                    case 'newversion':
                        //v1.8.2：兼容两种传参（字符串命令 / 对象字段），并自动打开安装页
                        var _v = arg[0] || (c && c.version) || '?';
                        var _u = arg[1] || (c && c.url) || '';
                        this.say('★ 发现新版本 ' + _v + '：' + _u);
                        if (_u) {
                            try {
                                GM_openInTab(_u, { active: true, insert: true });
                                this.say('已自动打开安装页，在脚本猫里点「重新安装」即可升级');
                            } catch (e2) {
                                this.say('自动打开安装页失败（' + e2.message + '），请手动打开：' + _u);
                            }
                        }
                        break;
                    default:
                        this.say('命令 ' + cmd + '：不认识，输入 help 看列表');
                }
            } catch (e) {
                this.say('命令 ' + cmd + ' 执行异常：' + e.message);
            }
        },
        setOpt: function (k, v) {
            if (!k) { this.say('命令 set：缺少键'); return; }
            var val = parseInt(v, 10);
            switch (k) {
                case 'accuracy':
                    if (isNaN(val) || val < 0) val = 80;
                    if (val > 100) val = 100;
                    accuracy = val;
                    GM_setValue('unrivalaccuracy', accuracy);
                    this.say('命令 set accuracy = ' + accuracy);
                    break;
                case 'jumpType':
                    //v1.8.2：写独立键 unrivalJumpTypeReal；暂停中不改动运行时翻章模式
                    //（v1.7 那版直接写老键 unrivaljumpType，会把 v1.8 修掉的「暂停污染用户设置」又请回来）
                    var _jtCmd = jumpMode.set(val);
                    jumpType = (pauseCtl.isPaused()) ? 2 : (_jtCmd === '2' ? 2 : 1);
                    this.say('命令 set jumpType = ' + jumpType);
                    break;
                case 'ctFailLimit':
                    if (isNaN(val) || val < 1) val = 3;
                    ctFailLimit = val;
                    GM_setValue('unrivalCtFailLimit', ctFailLimit);
                    this.say('命令 set ctFailLimit = ' + ctFailLimit);
                    break;
                case 'ctFailCooldown':
                    if (isNaN(val) || val < 1000) val = 600000;
                    ctFailCooldown = val;
                    GM_setValue('unrivalCtFailCooldown', ctFailCooldown);
                    this.say('命令 set ctFailCooldown = ' + ctFailCooldown + 'ms');
                    break;
                case 'aiModel':
                    aiState.model = String(v || '');
                    GM_setValue('unrivalAiModel', aiState.model);
                    this.say('命令 set aiModel = ' + aiState.model);
                    break;
                case 'aiBaseUrl':
                    aiState.baseUrl = String(v || '');
                    GM_setValue('unrivalAiBaseUrl', aiState.baseUrl);
                    this.say('命令 set aiBaseUrl = ' + aiState.baseUrl);
                    break;
                default:
                    this.say('命令 set：未知键 ' + k + '（可用：accuracy / jumpType / ctFailLimit / ctFailCooldown / aiModel / aiBaseUrl）');
            }
        },
        poll: function () {
            if (!this.enabled() || this._busy) return;
            this._busy = true;
            var self = this;
            try {
                GM_xmlhttpRequest({
                    method: 'GET',
                    url: this.base() + '/__cmd?since=' + this._seq,
                    timeout: 5000,
                    onload: function (res) {
                        self._busy = false;
                        try {
                            var obj = JSON.parse(res.responseText || '{}');
                            var cmds = obj.cmds || [];
                            for (var i = 0; i < cmds.length; i++) {
                                self._seq = Math.max(self._seq, cmds[i].seq || 0);
                                GM_setValue('unrivalDbgCmdSeq', String(self._seq));
                                self.exec(cmds[i]);
                            }
                        } catch (e) { }
                    },
                    onerror: function () { self._busy = false; },
                    ontimeout: function () { self._busy = false; }
                });
            } catch (e) {
                this._busy = false;
            }
        },
        start: function () {
            var self = this;
            try {
                this._seq = parseInt(GM_getValue('unrivalDbgCmdSeq', '0'), 10) || 0;
            } catch (e) { this._seq = 0; }
            if (this._timer) return;
            this._timer = setInterval(function () { self.poll(); }, this.cfg.pollMs);
            setTimeout(function () { self.poll(); }, 800);
        }
    };
    try {
        dbgCmd.start();
    } catch (e) {
        console.log(e);
    }
    //==================== v1.8.2 调试命令通道结束 ====================
    //==================== v1.8.1 章节测试提交结果回报开始 ====================
    // 【v1.8.1 相比 v1.8 改了什么】
    //   v1.8 的第一版读不到成绩，日志打的是「没读到成绩文字（可能跨域或页面无提示）」。
    //   但同一行里的页面路径**已经读到了**：`ans/work/phone/selectWorkQuestionYiPiYue`
    //   —— 说明**不是跨域**（同源，location.href 读得到），而是**读得太早**：
    //   父页面板每 500ms 轮询一次，作业 iframe 刚跳到成绩页、页面正文还没渲染出来，
    //   此刻 body 里是空的。v1.8 读一次就放弃了。
    //
    // 【v1.8.1 怎么改】
    //   ① 读不到就重试（最多 7 次、每次隔 400ms，约 3 秒）；
    //   ② 为了给重试留时间，iframe 的清空推迟到读完之后再执行（由 done 回调完成）；
    //   ③ 报告分级，不再含糊：
    //      · 命中成绩关键词 → 直接给成绩文字；
    //      · 没命中但有正文 → 给页面首段文字（看得出这是哪个页面、显示了什么）；
    //      · 连正文都读不到 → 明确说是跨域、还是文档没 body、还是读取异常。
    //
    // 【为什么要留这个模块】
    //   v1.8 实跑已经证明：iframe 提交后确实跳到了成绩页 selectWorkQuestionYiPiYue
    //   ⇒ **提交动作是成功的**，任务点也确实完成了。
    //   这个模块的作用从「查提交有没有成功」变成「把成绩读出来」，
    //   顺带留下一条可复核的证据链。
    //
    // 【边界】
    //   · 只读 iframe 的 DOM，不点任何按钮、不改任何数据；
    //   · 全程 try/catch，读不到就跳过，绝不影响正常刷课流程；
    //   · 重试期间作业 iframe 会多停留几秒（任务标记 done 仍是 +5s，不受影响）。
    var workResult = {
        KEYWORDS: ['正确率', '分数', '成绩', '得分', '通过', '未通过', '不合格', '及格', '次数', '排名', '答对', '答错'],
        MAX_TRY: 7,
        INTERVAL: 400,
        SNIPPET: 90,
        //读一次作业 iframe 的当前页面
        read: function () {
            try {
                var fr = _d.getElementById('frame_content');
                if (!fr) return { ok: false, why: '找不到作业 iframe', url: '', text: '', len: 0 };
                var win = null;
                try { win = fr.contentWindow; } catch (e0) { }
                if (!win) return { ok: false, why: '拿不到 iframe 的窗口对象', url: '', text: '', len: 0 };
                var url = '';
                try { url = String(win.location.href || ''); } catch (e1) { }
                var doc = null;
                try { doc = win.document; } catch (e2) { }
                if (!doc) return { ok: false, why: '跨域，读不到 iframe 文档', url: url, text: '', len: 0 };
                var body = null;
                try { body = doc.body; } catch (e3) { }
                if (!body) return { ok: false, why: 'iframe 文档还没有 body（页面没渲染完）', url: url, text: '', len: 0 };
                var txt = '';
                try { txt = String(body.innerText || ''); } catch (e4) { }
                if (!txt) { try { txt = String(body.textContent || ''); } catch (e5) { } }
                txt = txt.replace(/\s+/g, ' ').trim();
                return { ok: true, why: '', url: url, text: txt, len: txt.length };
            } catch (e) {
                return { ok: false, why: '读取异常：' + (e && e.message ? e.message : e), url: '', text: '', len: 0 };
            }
        },
        //从正文里挑出与成绩有关的句子
        pick: function (text) {
            try {
                var segs = String(text || '').split(/[。；;！!？?\n]/);
                var out = [];
                for (var i = 0; i < segs.length && out.length < 5; i++) {
                    var s = segs[i].trim();
                    if (!s || s.length > 60) continue;
                    for (var k = 0; k < this.KEYWORDS.length; k++) {
                        if (s.indexOf(this.KEYWORDS[k]) >= 0) { out.push(s); break; }
                    }
                }
                return out.join(' / ');
            } catch (e) { return ''; }
        },
        shortUrl: function (u) {
            try {
                var s = String(u || '');
                if (!s) return '未知';
                s = s.replace(/^https?:\/\//, '').split('?')[0];
                return s.slice(-46);
            } catch (e) { return '未知'; }
        },
        say: function (msg) {
            try { logs.addLog(logSpec.tag(msg, '测验'), 'blue'); } catch (e) { }
        },
        //where：前缀；done：读完之后要执行的收尾（清空 iframe）
        report: function (where, done) {
            var self = this;
            var tries = 0;
            var best = null;
            var last = null;
            var finish = function () { try { if (done) done(); } catch (e) { } };
            var once = function () {
                var g = self.read();
                last = g;
                if (g.ok && g.len > 0) {
                    if (!best || g.len > best.len) best = g;
                    var hits = self.pick(g.text);
                    if (hits) {
                        self.say((where || '章节测试') + '提交后：超星页面显示「' + hits + '」（页面 ' + self.shortUrl(g.url) + '）');
                        finish();
                        return;
                    }
                }
                tries++;
                if (tries < self.MAX_TRY) { setTimeout(once, self.INTERVAL); return; }
                // 读不到有用的文字：把能拿到的原样报出来
                if (best && best.len > 0) {
                    var snip = best.text.slice(0, self.SNIPPET);
                    self.say((where || '章节测试') + '提交后：页面正文里没找到成绩文字，首段是「' + snip + '」（页面 ' + self.shortUrl(best.url) + '）');
                } else {
                    var why = (last && last.why) ? last.why : '没读到正文';
                    self.say((where || '章节测试') + '提交后：' + why + '（页面 ' + self.shortUrl(last && last.url) + '）');
                }
                finish();
            };
            try { once(); } catch (e) { finish(); }
        }
    };
    //==================== v1.8.1 章节测试提交结果回报结束 ====================



    //==================== v1.5 暂停控制模块开始 ====================
    // 【为什么加这个】
    //   「遍历」翻章模式下脚本会自己跑个不停：答完 → 5秒后自动下一章 → 再答 → 再跳 …
    //   循环下去停不下来，想停只能关扩展或刷新页面（会丢掉当前章的进度）。
    //   上游唯一的出口是 jumpType=2「不跳转」，但它会把「翻章模式」这个设置本身改掉，
    //   语义混在一起，用完还得手动改回来。
    //   这里加一个独立的「暂停」开关：
    //     · 状态存 GM 存储 —— 翻章 reload 后仍然是暂停的（不会一翻页就复活）
    //     · 运行时把 jumpType 压成 2，并拦掉上游写 `_w.jump = true` 的动作（双保险）
    //     · 同时让 workAuto 停下：不再自动作答、不再自动提交
    //     · 点「继续」恢复原来的翻章模式（读回存储里的 unrivaljumpType）
    var pauseCtl = {
        KEY: 'unrivalPaused',
        _guardInstalled: false,
        isPaused: function () {
            try {
                return GM_getValue(this.KEY, '0') == '1';
            } catch (e) {
                return false;
            }
        },
        apply: function (paused) {
            try {
                if (paused) {
                    jumpType = 2;                                  // 上游的「不跳转」模式
                    try { _w.jump = false; } catch (e) { }
                    try { _w.top.jump = false; } catch (e) { }
                } else {
                    var m = String(GM_getValue('unrivaljumpType', '1'));
                    jumpType = (m === '2') ? 2 : ((m === '0') ? 0 : 1);
                }
            } catch (e) { }
        },
        set: function (paused) {
            try {
                GM_setValue(this.KEY, paused ? '1' : '0');
                this.apply(paused);
            } catch (e) { }
        },
        installGuard: function () {
            // 拦掉上游的 `_w.jump = true`：暂停时不允许再触发自动翻章
            // （上游在 3 个地方写它：任务做完 / 本页无任务 / 正确率不达标已保存）
            try {
                if (this._guardInstalled) return;
                var self = this;
                var val = false;
                try { val = _w.jump; } catch (e) { }
                Object.defineProperty(_w, 'jump', {
                    configurable: true,
                    enumerable: true,
                    get: function () {
                        return val;
                    },
                    set: function (v) {
                        if (v === true && self.isPaused()) {
                            val = false;
                            return;
                        }
                        val = v;
                    }
                });
                this._guardInstalled = true;
            } catch (e) { }
        },
        init: function () {
            try {
                this.installGuard();
                if (this.isPaused()) {
                    this.apply(true);
                    setTimeout(function () {
                        try {
                            logs.addLog('[运行] 已处于暂停状态：不会自动翻到下一章，也不会自动作答或提交', 'orange');
                        } catch (e) { }
                    }, 500);
                }
            } catch (e) { }
        }
    };
    try {
        pauseCtl.init();
    } catch (e) {
        console.log(e);
    }
    //==================== v1.5 暂停控制模块结束 ====================

    try {
        extras.init();
    } catch (e) {
        console.log(e);
    }
    try {
        workAuto.init();
    } catch (e) {
        console.log(e);
    }
    _w.confirm = (msg) => {
        return true;
    }
    setInterval(function () {
        _w.confirm = (msg) => {
            return true;
        }
    }, 2000);
    if (parseFloat(rate) == parseInt(rate)) {
        rate = parseInt(rate);
    } else {
        rate = parseFloat(rate);
    }
    try {
        _w.top.unrivalReviewMode = GM_getValue('unrivalreview', '0') || '0';
        _w.top.unrivalDoWork = GM_getValue('unrivaldowork', '1') || '1';
        _w.top.unrivalAutoSubmit = GM_getValue('unrivalautosubmit', '1') || '1';
        _w.top.unrivalAutoSave = GM_getValue('unrivalautosave', '0') || '0';
    } catch (e) { }
    if (_l.href.indexOf("knowledge/cards") > 0) {
        let allowBackground = false,
            spans = _d.getElementsByTagName('span');
        for (let i = 0, l = spans.length; i < l; i++) {
            if (spans[i].innerHTML.indexOf('章节未开放') != -1) {
                if (_l.href.indexOf("ut=s") != -1) {
                    _l.href = _l.href.replace("ut=s", "ut=t").replace(/&cpi=[0-9]{1,10}/, '');
                } else if (_l.href.indexOf("ut=t") != -1) {
                    spans[i].innerHTML = '此课程为闯关模式，请回到上一章节完成学习任务！'
                    //v1.11：全程托管模式下不退出脚本 —— 记录后继续往下走，
                    //      让脚本有机会把这一节做完并继续推进（默认行为仍是直接退出）
                    if (typeof autoRun != 'undefined' && autoRun.enabled()) {
                        try {
                            if (typeof logs != 'undefined' && logs && logs.addLog) {
                                logs.addLog('[托管] 超星提示本章未开放（闯关模式，上一节可能有未完成的任务点），脚本继续尝试推进', 'orange');
                            }
                        } catch (e0) { }
                    } else {
                        return;
                    }
                }
                break;
            }
        }
        _w.top.unrivalPageRd = String(Math.random());
        if (!isFf) {
            try {
                cVersion = parseInt(navigator.userAgent.match(/Chrome\/[0-9]{2,3}./)[0].replace('Chrome/', '')
                    .replace('.', ''));
            } catch (e) { }
        }
        var busyThread = 0,
            getStr = (str, start, end) => {
                let res = str.substring(str.indexOf(start), str.indexOf(end)).replace(start, '');
                return res;
            },
            scripts = _d.getElementsByTagName('script'),
            param = null;
        for (let i = 0, l = scripts.length; i < l; i++) {
            if (scripts[i].innerHTML.indexOf('mArg = "";') != -1 && scripts[i].innerHTML.indexOf(
                '==UserScript==') == -1) {
                param = getStr(scripts[i].innerHTML, 'try{\n    mArg = ', ';\n}catch(e){');
            }
        }
        if (param == null) {
            return;
        }
        try {
            vrefer = _d.getElementsByClassName('ans-attach-online ans-insertvideo-online')[0].src;
        } catch (e) {
            vrefer = _p + '//' + _h + '/ananas/modules/video/index.html?v=2022-1118-1729';
        }
        GM_setValue('vrefer', vrefer);
        GM_setValue('host', _h);
        _d.getElementsByTagName("html")[0].innerHTML = UNRIVAL_PANEL_HTML;
        //v1.10.0：运行控制两个按钮的状态统一在这里维护
        //  · 运行中：「开始/继续」置灰（脚本本身就在跑），「暂停」可点；
        //  · 已暂停：「开始/继续」可点，「暂停」置灰。
        var _syncPauseUI = function () {
            try {
                var paused = pauseCtl.isPaused();
                var btnStart = _d.getElementById('pauseStartButton');
                var btnPause = _d.getElementById('pauseToggleButton');
                var txt = _d.getElementById('pauseStatusText');
                if (btnStart) {
                    //v1.11.2：主按钮大号（btn-lg btn-block），次按钮小号（btn-sm btn-block）
                    btnStart.setAttribute('class', paused ? 'btn btn-success btn-lg btn-block' : 'btn btn-success btn-lg btn-block disabled');
                    btnStart.setAttribute('aria-disabled', paused ? 'false' : 'true');
                }
                if (btnPause) {
                    btnPause.setAttribute('class', paused ? 'btn btn-danger btn-sm btn-block disabled' : 'btn btn-danger btn-sm btn-block');
                    btnPause.setAttribute('aria-disabled', paused ? 'true' : 'false');
                }
                if (txt) txt.innerHTML = paused ? '已暂停' : '运行中';
            } catch (e) { }
        };
        var logs = {
            "logArry": [],
            "addLog": function (str, color = "black") {
                if (this.logArry.length >= 50) {
                    this.logArry.splice(0, 1);
                }
                var nowTime = new Date();
                var nowHour = (Array(2).join(0) + nowTime.getHours()).slice(-2);
                var nowMin = (Array(2).join(0) + nowTime.getMinutes()).slice(-2);
                var nowSec = (Array(2).join(0) + nowTime.getSeconds()).slice(-2);
                this.logArry.push("<span style='color: " + color + "'>[" + nowHour + ":" + nowMin + ":" +
                    nowSec + "] " + str + "</span>");
                let logStr = "";
                for (let logI = 0, logLen = this.logArry.length; logI < logLen; logI++) {
                    logStr += this.logArry[logI] + "<br>";
                }
                _d.getElementById('log').innerHTML = logStr;
                var logElement = _d.getElementById('log');
                logElement.scrollTop = logElement.scrollHeight;
            }
        },
            htmlHook = setInterval(function () {
                if (_d.getElementById('unrivalLiveAssist') && _d.getElementById('unrivalRate') && _d.getElementById('updateRateButton') && _d
                    .getElementById('reviewModeButton') && _d.getElementById('autoDoWorkButton') && _d
                        .getElementById('autoSubmitButton') && _d.getElementById('autoSaveButton') && _d.getElementById('saveCtButton') && _d.getElementById('saveAiButton') && _d.getElementById('pauseStartButton') && _d.getElementById('unrivalAutoRun') && _d.getElementById('unrivalReadAssist') && _d.getElementById('testAiButton')) {
                    if (!backGround) {
                        _d.getElementById('fuckMeModeButton').style.display = "none";
                    }
                    allowBackground = Math.round(new Date() / 1000) - parseInt(GM_getValue(
                        'unrivalBackgroundVideoEnable',
                        '6')) < 15;
                    if (allowBackground) {
                        _d.getElementById('fuckMeModeButton').setAttribute('href', 'unrivalxxtbackground/');
                    }
                    clearInterval(htmlHook);
                    if (cVersion < 86) {
                        logs.addLog(
                            '[系统] 您的浏览器内核过老，请更新版本或使用主流浏览器（推荐 Edge / Chrome）',
                            'red');
                        stop = true;
                        return;
                    }
                    if (isMobile) {
                        logs.addLog('[系统] 手机浏览器不保证能正常运行此脚本', 'orange');
                    }
                    _d.addEventListener('visibilitychange', function () {
                        let isH = _d.hidden;
                        if (!isH) {
                            logs.addLog('[系统] 挂机功能不稳定，不建议长时间最小化窗口', 'orange');
                        }
                    });
                    _d.getElementById('unrivalRate').value = rate;
                    //v1.12.9：多供应商 —— 先把老键那套收编成第一个供应商（只在列表为空时做一次），
                    //再把「当前生效的那一套」回填到面板
                    try {
                        var _aiArr = aiProv.adoptLegacy();
                        var _aiSel = _d.getElementById('unrivalAiProviderSel');
                        if (_aiSel) {
                            _aiSel.innerHTML = '';
                            for (var _aiI = 0; _aiI < _aiArr.length; _aiI++) {
                                var _aiOp = document.createElement('option');
                                _aiOp.value = String(_aiArr[_aiI].id);
                                _aiOp.textContent = String(_aiArr[_aiI].name || ('供应商 ' + (_aiI + 1)));
                                _aiSel.appendChild(_aiOp);
                            }
                            if (_aiArr.length) _aiSel.value = aiState.providerId || String(_aiArr[0].id);
                        }
                        aiReload();
                        var _aiNameEl = _d.getElementById('unrivalAiProviderName');
                        if (_aiNameEl) _aiNameEl.value = aiState.providerName || '';
                    } catch (e0p) { }
                    _d.getElementById('unrivalAiBaseUrl').value = aiState.baseUrl;
                    _d.getElementById('unrivalAiModel').value = aiState.model;
                    _d.getElementById('unrivalAiKey').value = aiState.key;
                    _d.getElementById('unrivalCtToken').value = token || '';
                    _d.getElementById('unrivalAccuracy').value = accuracy;
                    _d.getElementById('unrivalJumpType').value = jumpMode.get();
                    _d.getElementById('unrivalExPaste').checked = extras.cfg.paste;
                    _d.getElementById('unrivalExExam').checked = extras.cfg.exam;
                    //v1.12.5：考试页 DOM 探针开关
                    var _exProbeEl = _d.getElementById('unrivalExExamProbe');
                    if (_exProbeEl) _exProbeEl.checked = extras.cfg.examProbe;
                    //v1.12.8：考试端强制重答开关
                    var _exForceEl = _d.getElementById('unrivalExExamForce');
                    if (_exForceEl) _exForceEl.checked = extras.cfg.examForce;
                    //v1.12.9：AI 不可用时的兜底策略（默认保留原答案、不作答）
                    var _exFbEl = _d.getElementById('unrivalAiFallback');
                    if (_exFbEl) {
                        var _fb = 'keep';
                        try {
                            _fb = (typeof examDom !== 'undefined' && examDom.fallbackMode) ? examDom.fallbackMode()
                                : ((String(GM_getValue('unrivalAiFallback', 'keep')) === 'first') ? 'first' : 'keep');
                        } catch (e0f) { }
                        _exFbEl.value = _fb;
                    }
                    //v1.12.9：附加功能状态文案**按当前设置回填**
                    //（原来载入时写死「全部关闭」，与实际开关不符 —— 第 4 轮实测发现）
                    //  第 5 轮真机复核又发现：**清单要和「保存附加功能」时写的那一份完全一致** ——
                    //  原来载入时漏了「考试页探针 / 阅读助手 / 直播任务点」三项。
                    try {
                        var _on0 = [];
                        if (extras.cfg.paste) _on0.push('复制粘贴');
                        if (extras.cfg.exam) _on0.push('考试端');
                        if (extras.cfg.examProbe) _on0.push('考试页探针');
                        if (extras.cfg.examForce) _on0.push('强制重答');
                        try { if (readAssist.enabled()) _on0.push('阅读助手'); } catch (e0r) { }
                        if (extras.cfg.keep) _on0.push('任务页保活');
                        try { if (liveAssist.enabled()) _on0.push('直播任务点'); } catch (e0l) { }
                        var _exSt = _d.getElementById('exStatusText');
                        if (_exSt) _exSt.innerHTML = _on0.length ? ('已开启：' + _on0.join('、')) : '全部关闭';
                    } catch (e0x) { }
                    //v1.11.1：阅读助手开关与每段停留秒数
                    _d.getElementById('unrivalReadAssist').checked = readAssist.enabled();
                    _d.getElementById('unrivalReadSpeed').value = readAssist.speed();
                    //v1.12.0：直播任务点助手开关与达标线
                    try {
                        _d.getElementById('unrivalLiveAssist').checked = liveAssist.enabled();
                        _d.getElementById('unrivalLiveRatio').value = liveAssist.ratio();
                        //v1.12.2：直播模式回填（真实播放 / 无人值守）
                        try { _d.getElementById('unrivalLiveMode').value = liveAssist.mode(); } catch (e0b) { }
                    } catch (e0) { }
                    //v1.6：「阅读/图书任务页保活」选项已移除（实测对超星任务状态无效），这里做空值保护
                    var _exKeepEl = _d.getElementById('unrivalExKeep');
                    if (_exKeepEl) _exKeepEl.checked = extras.cfg.keep;
                    var _exKeysEl = _d.getElementById('unrivalExKeepKeys');
                    if (_exKeysEl) _exKeysEl.value = extras.cfg.keepKeys;
                    var _exSecEl = _d.getElementById('unrivalExScrollSec');
                    if (_exSecEl) _exSecEl.value = extras.cfg.scrollSec;
                    _d.getElementById('unrivalWorkAuto').checked = workAuto.cfg.enable;
                    _d.getElementById('unrivalWorkSubmit').checked = workAuto.cfg.submit;
                    //v1.10.0：两个按钮的状态统一由 _syncPauseUI 维护
                    _syncPauseUI();
                    _d.getElementById('ctStatusText').innerHTML = '门槛 ' + accuracy + '%' + (token ? '，题库并发已提升' : '，未填题库 Token');
                    //v1.11：全程托管开关（默认关闭）
                    _d.getElementById('unrivalAutoRun').checked = autoRun.enabled();
                    _d.getElementById('unrivalAutoRun').onchange = function () {
                        var _on = !!this.checked;
                        autoRun.setEnabled(_on);
                        logs.addLog(_on ? '[设置] 全程托管已开启：做不了的任务（直播/阅读等）会跳过，脚本一路推进到最后一节' : '[设置] 全程托管已关闭：遇到做不了的任务会停下等你处理', _on ? 'green' : 'orange');
                    };
                    _d.getElementById('unrivalDbgEnabled').checked = dbg.cfg.enabled;
                    _d.getElementById('unrivalDbgSink').value = dbg.cfg.sink;
                    aiReload();
                    //v1.10.0：题库设置与 AI 设置分成两个模块，各自一个保存按钮
                    //  题库块（不用 AI 也能答）：题库 Token / 正确率门槛 / 翻章模式
                    _d.getElementById('saveCtButton').onclick = function () {
                        token = _d.getElementById('unrivalCtToken').value.trim();
                        GM_setValue('tikutoken', token);
                        var newAccuracy = parseInt(_d.getElementById('unrivalAccuracy').value, 10);
                        if (isNaN(newAccuracy) || newAccuracy < 0) newAccuracy = 80;
                        if (newAccuracy > 100) newAccuracy = 100;
                        accuracy = newAccuracy;
                        GM_setValue('unrivalaccuracy', accuracy);
                        //v1.8：只写真实设置键；暂停中不改动运行时翻章模式（否则会把暂停"解掉"）
                        var _jtReal = jumpMode.set(_d.getElementById('unrivalJumpType').value);
                        jumpType = (pauseCtl.isPaused()) ? 2 : (_jtReal === '2' ? 2 : 1);
                        var _ctTxt = '门槛 ' + accuracy + '%' + (token ? '，题库并发已提升' : '，未填题库 Token');
                        _d.getElementById('ctStatusText').innerHTML = _ctTxt;
                        logs.addLog('[设置] 题库设置已保存：' + _ctTxt, 'green');
                    }
                    //  AI 块：Base URL / 模型 / API Key（不填就退回纯题库模式）
                    //  AI 块：多供应商（名称 / Base URL / 模型 / API Key）+ 兼容老键
                    _d.getElementById('saveAiButton').onclick = function () {
                        var _aiB = _d.getElementById('unrivalAiBaseUrl').value.trim();
                        var _aiM = _d.getElementById('unrivalAiModel').value.trim();
                        var _aiK = _d.getElementById('unrivalAiKey').value.trim();
                        var _aiNmEl = _d.getElementById('unrivalAiProviderName');
                        var _aiNm = _aiNmEl ? _aiNmEl.value.trim() : '';
                        var _aiSelEl = _d.getElementById('unrivalAiProviderSel');
                        var _aiId = _aiSelEl ? String(_aiSelEl.value || '') : '';
                        var _aiArr = aiProv.adoptLegacy();
                        var _aiHit = null;
                        for (var _aiJ = 0; _aiJ < _aiArr.length; _aiJ++) {
                            if (String(_aiArr[_aiJ].id) === _aiId) { _aiHit = _aiArr[_aiJ]; break; }
                        }
                        if (!_aiHit) {
                            if (!_aiArr.length) {
                                _aiHit = { id: aiProv.newId(), name: '默认', baseUrl: '', model: '', key: '' };
                                _aiArr.push(_aiHit);
                            } else {
                                _aiHit = _aiArr[0];
                            }
                        }
                        _aiHit.name = _aiNm || _aiHit.name || '默认';
                        _aiHit.baseUrl = _aiB;
                        _aiHit.model = _aiM;
                        _aiHit.key = _aiK;
                        aiProv.save(_aiArr);
                        aiProv.setActive(String(_aiHit.id));
                        //兼容老键：旧版本脚本 / 别的工具读到的仍是同一套
                        GM_setValue('unrivalAiBaseUrl', _aiB);
                        GM_setValue('unrivalAiModel', _aiM);
                        GM_setValue('unrivalAiKey', _aiK);
                        aiReload();
                        var aiOkCfg = (aiState.baseUrl && aiState.model && aiState.key);
                        logs.addLog(aiOkCfg ? ('[设置] AI 设置已保存（供应商「' + aiState.providerName + '」）：' + aiState.model + ' @ ' + aiState.baseUrl) : '[设置] AI 设置已保存，但配置不完整（缺 Base URL / 模型 / API Key），将退回纯题库模式', aiOkCfg ? 'green' : 'orange');
                    }
                    //v1.12.9：切换供应商（只切换，不写盘 —— 要点「保存AI设置」才生效）
                    var _aiSelBox = _d.getElementById('unrivalAiProviderSel');
                    if (_aiSelBox) {
                        _aiSelBox.onchange = function () {
                            var _aiCur = aiProv.byId(String(this.value || ''));
                            if (!_aiCur) return;
                            _d.getElementById('unrivalAiBaseUrl').value = String(_aiCur.baseUrl || '');
                            _d.getElementById('unrivalAiModel').value = String(_aiCur.model || '');
                            _d.getElementById('unrivalAiKey').value = String(_aiCur.key || '');
                            var _aiNm2 = _d.getElementById('unrivalAiProviderName');
                            if (_aiNm2) _aiNm2.value = String(_aiCur.name || '');
                            aiProv.setActive(String(this.value || ''));
                            aiReload();
                            logs.addLog('[设置] 已切到供应商「' + (aiState.providerName || _aiCur.name || '') + '」，已立即生效', 'black');
                        };
                    }
                    //v1.12.9：新增供应商（建一个空壳，选中它再填）
                    _d.getElementById('addAiProviderButton').onclick = function () {
                        var _aiArr2 = aiProv.adoptLegacy();
                        var _aiNew = aiProv.newId();
                        _aiArr2.push({ id: _aiNew, name: '新供应商', baseUrl: '', model: '', key: '' });
                        aiProv.save(_aiArr2);
                        aiProv.setActive(_aiNew);
                        aiReload();
                        var _aiSel2 = _d.getElementById('unrivalAiProviderSel');
                        if (_aiSel2) {
                            _aiSel2.innerHTML = '';
                            for (var _aiK2 = 0; _aiK2 < _aiArr2.length; _aiK2++) {
                                var _aiOp2 = document.createElement('option');
                                _aiOp2.value = String(_aiArr2[_aiK2].id);
                                _aiOp2.textContent = String(_aiArr2[_aiK2].name || ('供应商 ' + (_aiK2 + 1)));
                                _aiSel2.appendChild(_aiOp2);
                            }
                            _aiSel2.value = _aiNew;
                        }
                        _d.getElementById('unrivalAiBaseUrl').value = '';
                        _d.getElementById('unrivalAiModel').value = '';
                        _d.getElementById('unrivalAiKey').value = '';
                        var _aiNm3 = _d.getElementById('unrivalAiProviderName');
                        if (_aiNm3) _aiNm3.value = '新供应商';
                        logs.addLog('[设置] 已新增一个空供应商，填好 Base URL / 模型 / Key 即时保存', 'black');
                    }
                    //v1.12.9：删除当前供应商（会连 Key 一起删 —— 先确认）
                    _d.getElementById('delAiProviderButton').onclick = function () {
                        var _aiArr3 = aiProv.adoptLegacy();
                        if (_aiArr3.length <= 1) {
                            logs.addLog('[设置] 至少保留一套供应商配置，未删除', 'orange');
                            return;
                        }
                        var _aiSel3 = _d.getElementById('unrivalAiProviderSel');
                        var _aiDelId = _aiSel3 ? String(_aiSel3.value || '') : '';
                        var _aiKeep = [];
                        for (var _aiM2 = 0; _aiM2 < _aiArr3.length; _aiM2++) {
                            if (String(_aiArr3[_aiM2].id) !== _aiDelId) _aiKeep.push(_aiArr3[_aiM2]);
                        }
                        var _aiOk = true;
                        try {
                            _aiOk = window.confirm('确定删除供应商「' + aiState.providerName + '」？该供应商的 Key 会一起删掉。');
                        } catch (e0d) { _aiOk = false; }
                        if (!_aiOk) return;
                        aiProv.save(_aiKeep);
                        aiProv.setActive(_aiKeep.length ? String(_aiKeep[0].id) : '');
                        aiReload();
                        var _aiSel4 = _d.getElementById('unrivalAiProviderSel');
                        if (_aiSel4) {
                            _aiSel4.innerHTML = '';
                            for (var _aiM3 = 0; _aiM3 < _aiKeep.length; _aiM3++) {
                                var _aiOp3 = document.createElement('option');
                                _aiOp3.value = String(_aiKeep[_aiM3].id);
                                _aiOp3.textContent = String(_aiKeep[_aiM3].name || ('供应商 ' + (_aiM3 + 1)));
                                _aiSel4.appendChild(_aiOp3);
                            }
                            if (_aiKeep.length) _aiSel4.value = String(_aiKeep[0].id);
                        }
                        _d.getElementById('unrivalAiBaseUrl').value = aiState.baseUrl;
                        _d.getElementById('unrivalAiModel').value = aiState.model;
                        _d.getElementById('unrivalAiKey').value = aiState.key;
                        var _aiNm4 = _d.getElementById('unrivalAiProviderName');
                        if (_aiNm4) _aiNm4.value = aiState.providerName || '';
                        logs.addLog('[设置] 已删除该供应商，当前生效的是「' + (aiState.providerName || '') + '」', 'orange');
                    }
                    _d.getElementById('saveExButton').onclick = function () {
                        extras.cfg.paste = _d.getElementById('unrivalExPaste').checked;
                        extras.cfg.exam = _d.getElementById('unrivalExExam').checked;
                        //v1.12.5：考试页 DOM 探针开关（只读）
                        var _exProbeEl2 = _d.getElementById('unrivalExExamProbe');
                        extras.cfg.examProbe = _exProbeEl2 ? _exProbeEl2.checked : false;
                        //v1.12.8：考试端强制重答开关（默认关）
                        var _exForceEl2 = _d.getElementById('unrivalExExamForce');
                        extras.cfg.examForce = _exForceEl2 ? _exForceEl2.checked : false;
                        //v1.12.9：AI 不可用时的兜底策略（默认 keep = 保留原答案、不作答）
                        var _exFbEl2 = _d.getElementById('unrivalAiFallback');
                        GM_setValue('unrivalAiFallback', (_exFbEl2 && _exFbEl2.value === 'first') ? 'first' : 'keep');
                        //v1.11.1：阅读助手一起存（默认关闭）
                        var _readOn = !!_d.getElementById('unrivalReadAssist').checked;
                        GM_setValue('unrivalReadAssist', _readOn ? '1' : '0');
                        var _readSpeed = parseFloat(_d.getElementById('unrivalReadSpeed').value);
                        //v1.11.2：每段停留秒数的默认值从 1 秒改成 10 秒
                        if (isNaN(_readSpeed) || _readSpeed <= 0) _readSpeed = 10;
                        if (_readSpeed < 0.3) _readSpeed = 0.3;
                        if (_readSpeed > 10) _readSpeed = 10;
                        GM_setValue('unrivalReadSpeed', String(_readSpeed));
                        //v1.12.0：直播任务点助手一起存（默认关闭）
                        try {
                            var _liveOn = !!_d.getElementById('unrivalLiveAssist').checked;
                            GM_setValue('unrivalLiveAssist', _liveOn ? '1' : '0');
                            var _liveRatio = parseFloat(_d.getElementById('unrivalLiveRatio').value);
                            if (isNaN(_liveRatio) || _liveRatio <= 0) _liveRatio = 0.9;
                            if (_liveRatio > 1) _liveRatio = 1;
                            GM_setValue('unrivalLiveRatio', String(_liveRatio));
                            //v1.12.2：直播模式（真实播放 / 无人值守）
                            try {
                                var _liveMode = String(_d.getElementById('unrivalLiveMode').value || 'play');
                                GM_setValue('unrivalLiveMode', _liveMode === 'auto' ? 'auto' : 'play');
                            } catch (e0c) { }
                            //v1.12.1：v1.12.0 在这里 on.push('直播任务点')，
                            //   但基线代码后面还有一句 `var on = [];` 会把数组整个重建 → push 被清空，
                            //   状态文字与保存日志里就永远只剩「阅读助手」。
                            //   v1.12.1：这里只负责存开关 + 立刻重新接管本章的直播任务点；
                            //   「直播任务点」这几个字挪到 on 数组真正被使用之前再 push（见下面第 4 步）。
                            try { liveAssist.retry(); } catch (e0b) { }
                        } catch (e0) { }
                        var _exKeepEl2 = _d.getElementById('unrivalExKeep');
                        var _exKeysEl2 = _d.getElementById('unrivalExKeepKeys');
                        var _exSecEl2 = _d.getElementById('unrivalExScrollSec');
                        extras.cfg.keep = _exKeepEl2 ? _exKeepEl2.checked : false;
                        extras.cfg.keepKeys = _exKeysEl2 ? _exKeysEl2.value.trim() : '';
                        var sec = _exSecEl2 ? parseInt(_exSecEl2.value, 10) : 8;
                        if (isNaN(sec) || sec < 3) sec = 8;
                        if (sec > 120) sec = 120;
                        extras.cfg.scrollSec = sec;
                        GM_setValue('unrivalExPaste', extras.cfg.paste ? '1' : '0');
                        GM_setValue('unrivalExExam', extras.cfg.exam ? '1' : '0');
                        GM_setValue('unrivalExExamProbe', extras.cfg.examProbe ? '1' : '0');
                        GM_setValue('unrivalExExamForce', extras.cfg.examForce ? '1' : '0');
                        GM_setValue('unrivalExKeep', extras.cfg.keep ? '1' : '0');
                        GM_setValue('unrivalExKeepKeys', extras.cfg.keepKeys);
                        GM_setValue('unrivalExScrollSec', String(extras.cfg.scrollSec));
                        var on = [];
                        if (extras.cfg.paste) on.push('复制粘贴');
                        if (extras.cfg.exam) on.push('考试端');
                        if (extras.cfg.examProbe) on.push('考试页探针');
                        if (extras.cfg.examForce) on.push('强制重答');
                        if (_readOn) on.push('阅读助手');
                        if (extras.cfg.keep) on.push('任务页保活');
                        //v1.12.1：必须在 var on = []; 之后 push，否则会被清空
                        if (typeof _liveOn !== 'undefined' && _liveOn) on.push('直播任务点');
                        _d.getElementById('exStatusText').innerHTML = on.length ? ('已开启：' + on.join('、')) : '全部关闭';
                        logs.addLog('[设置] 附加功能设置已保存（' + (on.length ? on.join('、') : '全部关闭') + '），部分功能尚未在真实页面验证', on.length ? 'orange' : 'green');
                    }
                    //v1.10.0：原「暂停/继续」切换按钮拆成两个 —— 「开始/继续」与「暂停」
                    _d.getElementById('pauseStartButton').onclick = function () {
                        if (!pauseCtl.isPaused()) {
                            logs.addLog('[运行] 已在运行中，无需重复开始', 'gray');
                            return;
                        }
                        pauseCtl.set(false);
                        _syncPauseUI();
                        //v1.12.1：恢复运行时顺带把本章的直播任务点接回来
                        //   （开关是在页面枚举之后才打开的，不重试就永远轮不到它）
                        try { liveAssist.retry(); } catch (e9) { }
                        // 恢复时把「翻章模式」下拉框同步回存储里的真实设置
                        try {
                            _d.getElementById('unrivalJumpType').value = jumpMode.get();
                        } catch (e) { }
                        logs.addLog('[运行] 已继续：恢复自动翻章 / 作答 / 提交', 'green');
                    };
                    _d.getElementById('pauseToggleButton').onclick = function () {
                        if (pauseCtl.isPaused()) {
                            logs.addLog('[运行] 已处于暂停状态，无需重复暂停', 'gray');
                            return;
                        }
                        pauseCtl.set(true);
                        _syncPauseUI();
                        logs.addLog('[运行] 已暂停：不再自动翻章 / 作答 / 提交', 'orange');
                    };
                    _d.getElementById('saveDbgButton').onclick = function () {
                        dbg.cfg.enabled = _d.getElementById('unrivalDbgEnabled').checked;
                        dbg.cfg.sink = _d.getElementById('unrivalDbgSink').value.trim() || 'http://127.0.0.1:8124';
                        GM_setValue('unrivalDbgEnabled', dbg.cfg.enabled ? '1' : '0');
                        GM_setValue('unrivalDbgSink', dbg.cfg.sink);
                        _d.getElementById('dbgStatusText').innerHTML = dbg.cfg.enabled
                            ? ('已开启 → ' + dbg.cfg.sink)
                            : '已关闭';
                        dbg.attach();
                        dbg.log('info', '调试设置已保存：enabled=' + dbg.cfg.enabled + ' sink=' + dbg.cfg.sink);
                        logs.addLog('[设置] 调试设置已保存（' + (dbg.cfg.enabled ? '已开启 → ' + dbg.cfg.sink : '已关闭') + '）', 'green');
                    }
                    _d.getElementById('saveWorkAutoButton').onclick = function () {
                        workAuto.cfg.enable = _d.getElementById('unrivalWorkAuto').checked;
                        workAuto.cfg.submit = _d.getElementById('unrivalWorkSubmit').checked;
                        GM_setValue('unrivalWorkAuto', workAuto.cfg.enable ? '1' : '0');
                        GM_setValue('unrivalWorkSubmit', workAuto.cfg.submit ? '1' : '0');
                        var won = [];
                        if (workAuto.cfg.enable) won.push('自动作答');
                        if (workAuto.cfg.submit) won.push('自动提交');
                        _d.getElementById('workAutoStatusText').innerHTML = won.length ? ('已开启：' + won.join('、')) : '已关闭';
                        logs.addLog('[设置] 自动作答设置已保存（' + (won.length ? won.join('、') : '已关闭') + '）', 'green');
                    }
                    _d.getElementById('testAiButton').onclick = function () {
                        aiReload();
                        if (!aiState.baseUrl || !aiState.model || !aiState.key) {
                            logs.addLog('[AI] 配置不完整，请先填写 Base URL / 模型 / API Key', 'red');
                            return;
                        }
                        logs.addLog('[AI] 正在测试连通性…', 'black');
                        aiTest(function (aiTestOk, aiTestMsg) {
                            logs.addLog(aiTestOk ? ('[AI] 连通性正常（' + aiTestMsg + '）') : ('[AI] 连通性测试失败：' + aiTestMsg), aiTestOk ? 'green' : 'red');
                        });
                    }
                    _d.getElementById('updateRateButton').onclick = function () {
                        let urate = _d.getElementById('unrivalRate').value;
                        if (parseFloat(urate) == parseInt(urate)) {
                            urate = parseInt(urate);
                        } else {
                            urate = parseFloat(urate);
                        }
                        GM_setValue('unrivalrate', urate);
                        rate = urate;
                        if (urate > 0) {
                            logs.addLog('[设置] 视频倍速已更新为 ' + urate + ' 倍，将在 3 秒内生效', 'green');
                        } else {
                            logs.addLog('[视频] 倍速数值异常（不在允许区间），该视频将自动跳过', 'orange');
                        }
                    }
                    _d.getElementById('backGround').onclick = function () {
                        logs.addLog('[系统] 挂机激活成功，现在可以最小化页面了', 'green');
                        _w.top.backNow = 1;
                    }
                    //v1.12.6：这四个开关在面板上改成了 checkbox（原来是「按钮变绿」表示开）。
                    //  行为保持等价：存储键、运行时全局变量、日志文案一律不变。
                    _d.getElementById('reviewModeButton').onchange = function () {
                        if (this.checked) {
                            logs.addLog('[设置] 复习模式已开启：遇到已完成的视频任务不会跳过', 'green');
                            GM_setValue('unrivalreview', '1');
                            _w.top.unrivalReviewMode = '1';
                        } else {
                            logs.addLog('[设置] 复习模式已关闭：遇到已完成的视频任务会自动跳过', 'green');
                            GM_setValue('unrivalreview', '0');
                            _w.top.unrivalReviewMode = '0';
                        }
                    }
                    _d.getElementById('autoDoWorkButton').onchange = function () {
                        if (this.checked) {
                            logs.addLog('[设置] 章节测试自动作答已开启', 'green');
                            GM_setValue('unrivaldowork', '1');
                            _w.top.unrivalDoWork = '1';
                        } else {
                            logs.addLog('[设置] 章节测试自动作答已关闭', 'green');
                            GM_setValue('unrivaldowork', '0');
                            _w.top.unrivalDoWork = '0';
                        }
                    }
                    _d.getElementById('autoSubmitButton').onchange = function () {
                        if (this.checked) {
                            logs.addLog('[设置] 符合提交标准的章节测试将自动提交', 'green');
                            GM_setValue('unrivalautosubmit', '1');
                            _w.top.unrivalAutoSubmit = '1';
                        } else {
                            logs.addLog('[设置] 章节测试不自动提交', 'green');
                            GM_setValue('unrivalautosubmit', '0');
                            _w.top.unrivalAutoSubmit = '0';
                        }
                    }
                    _d.getElementById('autoSaveButton').onchange = function () {
                        if (this.checked) {
                            logs.addLog('[设置] 不符合提交标准的章节测试将自动保存', 'green');
                            GM_setValue('unrivalautosave', '1');
                            _w.top.unrivalAutoSave = '1';
                        } else {
                            logs.addLog('[设置] 不符合提交标准的章节测试不自动保存，请自行操作', 'green');
                            GM_setValue('unrivalautosave', '0');
                            _w.top.unrivalAutoSave = '0'; //v1.1修复：原为'1'，导致关闭自动保存后依然生效
                        }
                    }
                    _d.getElementById('videoTimeButton').onclick = function () {
                        _d.getElementById('videoTime').style.display = 'block';
                        _d.getElementById('videoTimeContent').src = _p +
                            '//stat2-ans.chaoxing.com/task/s/index?courseid=' + courseId + '&clazzid=' +
                            classId;
                    }
                    //v1.13.0：设置中心初始化（放在旧面板处理器全部绑定之后 —— 即时保存要触发它们）
                    try { settingsCenter.init(); } catch (e0cfg) { }
                }
            }, 100),
            loopjob = () => {
                if (_w.top.unrivalScriptList.length > 1) {
                    logs.addLog('[系统] 检测到同时开启了多个刷课脚本，可能导致进度异常（挂科）', 'red');
                }
                if (cVersion < 8.6 * 10) {
                    logs.addLog(
                        '[系统] 您的浏览器内核过老，请更新版本或使用主流浏览器（推荐 Edge / Chrome）',
                        'red');
                    stop = true;
                    return;
                }
                if (stop) {
                    return;
                }
                let missionli = missionList;
                if (missionli == []) {
                    setTimeout(loopjob, 500);
                    return;
                }
                for (let itemName in missionli) {
                    if (missionli[itemName]['running']) {
                        setTimeout(loopjob, 500);
                        return;
                    }
                }
                for (let itemName in missionli) {
                    if (!missionli[itemName]['done']) {
                        switch (missionli[itemName]['type']) {
                            case 'video':
                                doVideo(missionli[itemName]);
                                break;
                            case 'document':
                                doDocument(missionli[itemName]);
                                break;
                            case 'work':
                                doWork(missionli[itemName]);
                                break;
                        }
                        setTimeout(loopjob, 500);
                        return;
                    }
                }
                if (busyThread <= 0) {
                    if (jumpType != 2) {
                        _w.top.jump = true;
                        logs.addLog('[翻章] 所有任务处理完毕，5 秒后自动跳到下一章', 'green');
                    } else if (pauseCtl.isPaused()) {
                        logs.addLog('[翻章] 所有任务处理完毕，已暂停：不跳转下一章，点右侧「开始/继续」恢复', 'orange');
                    } else {
                        logs.addLog('[翻章] 所有任务处理完毕，翻章模式设为「不跳转」，脚本已结束运行；如需自动跳转请在面板改回「遍历」', 'green');
                    }
                    clearInterval(loopjob);
                } else {
                    setTimeout(loopjob, 500);
                }
            },
            readyCheck = () => {
                setTimeout(function () {
                    try {
                        if (!isCat) {
                            logs.addLog(
                                '[系统] 推荐使用 <a href="https://docs.scriptcat.org/use/#%E5%AE%89%E8%A3%85%E6%89%A9%E5%B1%95" target="view_window">脚本猫</a> 运行此脚本，其他脚本管理器不保证能正常运行',
                                'orange');
                        }
                        //v1.12.6：四个开关改成 checkbox 之后，这里按存储值回填勾选状态
                        //  （原来是靠换 class 表示开关；日志文案照旧不在这里重复打）
                        _d.getElementById('reviewModeButton').checked = (_w.top.unrivalReviewMode == '1');
                        _d.getElementById('autoDoWorkButton').checked = (_w.top.unrivalDoWork == '1');
                        _d.getElementById('autoSubmitButton').checked = (_w.top.unrivalAutoSubmit == '1');
                        _d.getElementById('autoSaveButton').checked = (_w.top.unrivalAutoSave == '1');
                    } catch (e) {
                        console.log(e);
                        readyCheck();
                        return;
                    }
                }, 500);
            }
        readyCheck();
        try {
            var pageData = JSON.parse(param);
        } catch (e) {
            if (jumpType != 2) {
                _w.top.jump = true;
                logs.addLog('[翻章] 本页没有任务（页面数据没解析出来），5 秒后自动跳到下一章', 'green');
            } else if (pauseCtl.isPaused()) {
                logs.addLog('[翻章] 本页没有任务（页面数据没解析出来），已暂停：不跳转下一章，点右侧「开始/继续」恢复', 'orange');
            } else {
                logs.addLog('[翻章] 本页没有任务（页面数据没解析出来），翻章模式设为「不跳转」，脚本已结束运行；如需自动跳转请在面板改回「遍历」', 'green');
            }
            return;
        }
        var data = pageData['defaults'],
            jobList = [],
            classId = data['clazzId'],
            chapterId = data['knowledgeid'],
            reportUrl = data['reportUrl'],
            ktoken = data['ktoken'];
        UID = UID || data['userid'];
        FID = FID || data['fid'];
        for (let i = 0, l = pageData['attachments'].length; i < l; i++) {
            let item = pageData['attachments'][i];
            if (item['job'] != true || item['isPassed'] == true) {
                if (_w.top.unrivalReviewMode == '1' && item['type'] == 'video') {
                    jobList.push(item);
                }
                continue;
            } else {
                jobList.push(item);
            }
        }
        var video_getReady = (item) => {
            let statusUrl = _p + '//' + _h + '/ananas/status/' + item['property']['objectid'] + '?k=' +
                FID + '&flag=normal&_dc=' + String(Math.round(new Date())),
                doubleSpeed = item['property']['doublespeed'];
            busyThread += 1;
            GM_xmlhttpRequest({
                method: "get",
                headers: {
                    'Host': _h,
                    'Referer': vrefer,
                    'Sec-Fetch-Site': 'same-origin'
                },
                url: statusUrl,
                onload: function (res) {
                    try {
                        busyThread -= 1;
                        let videoInfo = JSON.parse(res.responseText),
                            duration = videoInfo['duration'],
                            dtoken = videoInfo['dtoken'];
                        if (duration == undefined) {
                            _d.getElementById('joblist').innerHTML += `
                            <div class="panel panel-default">
                                <div class="panel-body">
                                    ` + '[无效视频]' + item['property']['name'] + `
                                </div>
                            </div>`
                            return;
                        }
                        missionList['m' + item['jobid']] = {
                            'module': item['property']['module'],
                            'type': 'video',
                            'dtoken': dtoken,
                            'duration': duration,
                            'objectId': item['property']['objectid'],
                            'rt': item['property']['rt'] || '0.9',
                            'otherInfo': item['otherInfo'],
                            'doublespeed': doubleSpeed,
                            'jobid': item['jobid'],
                            'name': item['property']['name'],
                            'done': false,
                            'running': false
                        };
                        _d.getElementById('joblist').innerHTML += `
                            
                            <div class="panel panel-default">
                                <div class="panel-body">
                                    ` + '[视频]' + item['property']['name'] + `
                                </div>
                            </div>`
                    } catch (e) { }
                },
                onerror: function (err) {
                    console.log(err);
                    if (err.error.indexOf('@connect list') >= 0) {
                        logs.addLog('[系统] 请添加安全网址：把 【 //@connect      ' + _h + ' 】方括号里的内容（不含方括号）加到脚本代码里指定位置，否则脚本无法正常运行。示例图：<img src="https://pan-yz.chaoxing.com/thumbnail/0,0,0/609a8b79cbd6a91d10c207cf2b5f368d">', 'red');
                        stop = true;
                    } else {
                        logs.addLog('[系统] 获取任务详情失败', 'red');
                        logs.addLog('[系统] 错误原因：' + err.error, 'red');
                    }
                }
            });
        },
            doVideo = (item) => {
                if (rate <= 0) {
                    missionList['m' + item['jobid']]['running'] = true;
                    logs.addLog('[视频] 倍速设置无效，该视频已自动跳过', 'orange');
                    setTimeout(function () {
                        missionList['m' + item['jobid']]['running'] = false;
                        missionList['m' + item['jobid']]['done'] = true;
                    }, 5000);
                    return;
                }
                if (allowBackground && backGround) {
                    if (_w.top.document.getElementsByClassName('catalog_points_sa').length > 0 || _w.top.document
                        .getElementsByClassName('lock').length > 0) {
                        logs.addLog('[系统] 本课程为闯关模式，不支持后台挂机，改为在线运行', 'blue');
                    } else {
                        item['userid'] = UID;
                        item['classId'] = classId;
                        item['review'] = [false, true][_w.top.unrivalReviewMode];
                        item['reportUrl'] = reportUrl;
                        item['rt'] = missionList['m' + item['jobid']]['rt'];
                        GM_setValue('unrivalBackgroundVideo', item);
                        _d.cookie = "videojs_id=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;";
                        logs.addLog(
                            '[系统] 已添加至后台任务，<a href="unrivalxxtbackground/" target="view_window">点我查看后台</a>',
                            'green');
                        missionList['m' + item['jobid']]['running'] = true;
                        setTimeout(function () {
                            missionList['m' + item['jobid']]['running'] = false;
                            missionList['m' + item['jobid']]['done'] = true;
                        }, 5000);
                        return;
                    }
                }
                let videojs_id = String(parseInt(Math.random() * 9999999));
                _d.cookie = 'videojs_id=' + videojs_id + ';path=/'
                logs.addLog('[视频] 开始刷视频：' + item['name'] + '，倍速：' + String(rate) + '倍');
                logs.addLog('[视频] 观看进度每 60 秒上报一次，请耐心等待', 'green');
                logs.addLog('[系统] 如遇异常，请确认脚本为最新版本：<a href="https://scriptcat.org/script-show-page/949" target="_blank">点此检查</a>', 'orange');
                if (disableMonitor) {
                    logs.addLog('[系统] 解除多端学习监控有清除进度的风险，请谨慎使用', 'orange');
                }
                let dtype = 'Video';
                if (item['module'].includes('audio')) {
                    dtype = 'Audio';
                    rt = '';
                }
                let playTime = 0,
                    playsTime = 0,
                    isdrag = '3',
                    times = 0,

                    first = true,
                    loop = setInterval(function () {
                        if (rate <= 0) {
                            clearInterval(loop);
                            logs.addLog('[视频] 倍速在播放中失效，该视频已自动跳过', 'orange');
                            setTimeout(function () {
                                missionList['m' + item['jobid']]['running'] = false;
                                missionList['m' + item['jobid']]['done'] = true;
                            }, 5000);
                            return;
                        } else if (item['doublespeed'] == 0 && rate > 1 && _w.top.unrivalReviewMode == '0') {
                            rate = 1;
                            logs.addLog('[视频] 该视频不允许倍速播放，已恢复为一倍速；高倍速可能导致进度被清空', 'red');
                        }
                        rt = missionList['m' + item['jobid']]['rt'];
                        playsTime += rate;
                        playTime = Math.ceil(playsTime);
                        if (times == 0 || times % 60 == 0 || playTime >= item['duration']) {
                            if (first) {
                                playTime = 0;
                            }
                            if (playTime >= item['duration']) {
                                clearInterval(loop);
                                playTime = item['duration'];
                                isdrag = '4';
                            } else if (playTime > 0) {
                                isdrag = '0';
                            }

                            busyThread += 1;
                            var _bold_playTime = playTime;
                            function ecOnload(res) {
                                let enc = '';
                                if (res && res.status == 200) {
                                    enc = res.responseText;
                                    if (enc.includes('--#')) {
                                        let warnInfo = enc.match(new RegExp('--#(.*?)--#', "ig"))[0]
                                            .replace(/--#/ig, '');
                                        logs.addLog(logSpec.tag(warnInfo, '视频'), 'red');
                                        enc = enc.replace(/--#(.*?)--#/ig, '');
                                    }
                                    if (enc.indexOf('.stop') >= 0) {
                                        clearInterval(loop);
                                        stop = true;
                                        return;
                                    }
                                } else {
                                    strEc = `[${classId}][${UID}][${item['jobid']}][${item['objectId']}][${playTime * 1000}][d_yHJ!$pdA~5][${item['duration'] * 1000}][0_${item['duration']}]`,
                                        enc = jq.md5(strEc);
                                }
                                if (enc.length != 32) {
                                    clearInterval(loop);
                                    stop = true;
                                    return;
                                }
                                let reportsUrl = reportUrl + '/' + item['dtoken'] +
                                    '?clazzId=' + classId + '&playingTime=' + playTime +
                                    '&duration=' + item['duration'] + '&clipTime=0_' + item[
                                    'duration'] + '&objectId=' + item['objectId'] +
                                    '&otherInfo=' + item['otherInfo'] + '&jobid=' + item[
                                    'jobid'] + '&userid=' + UID + '&isdrag=' + isdrag +
                                    '&view=pc&enc=' + enc + '&rt=' + rt + '&dtype=' + dtype +
                                    '&_t=' + String(Math.round(new Date()));
                                GM_xmlhttpRequest({
                                    method: "get",
                                    headers: {
                                        'Host': _h,
                                        'Referer': vrefer,
                                        'Sec-Fetch-Site': 'same-origin',
                                        'Content-Type': 'application/json'
                                    },
                                    url: reportsUrl,
                                    onload: function (res) {
                                        try {
                                            let today = new Date(),
                                                todayStr = today.getFullYear() +
                                                    'd' + today.getMonth() + 'd' + today
                                                        .getDate(),
                                                timelong = GM_getValue(
                                                    'unrivaltimelong', {});
                                            if (timelong[UID] == undefined ||
                                                timelong[UID]['today'] != todayStr
                                            ) {
                                                timelong[UID] = {
                                                    'time': 0,
                                                    'today': todayStr
                                                };
                                            } else {
                                                timelong[UID]['time']++;
                                            }
                                            GM_setValue('unrivaltimelong',
                                                timelong);
                                            busyThread -= 1;
                                            if (timelong[UID]['time'] / 60 > 22 &&
                                                item['doublespeed'] == 0 && _w.top
                                                    .unrivalReviewMode == '0') {
                                                clearInterval(loop);
                                                logs.addLog(
                                                    '[系统] 今日学习时间过长，继续学习会导致进度被清空，请明天再来',
                                                    'red');
                                                setTimeout(function () {
                                                    missionList['m' + item[
                                                        'jobid']][
                                                        'running'
                                                    ] = false;
                                                    missionList['m' + item[
                                                        'jobid']][
                                                        'done'
                                                    ] = true;
                                                }, 5000);
                                                return;
                                            }
                                            let ispass = JSON.parse(res
                                                .responseText);
                                            first = false;
                                            if (ispass['isPassed'] && _w.top
                                                .unrivalReviewMode == '0') {
                                                logs.addLog('[视频] 视频任务已完成', 'green');
                                                missionList['m' + item['jobid']]['running'] = false;
                                                missionList['m' + item['jobid']]['done'] = true;
                                                clearInterval(loop);
                                                return;
                                            } else if (isdrag == '4') {
                                                if (_w.top.unrivalReviewMode ==
                                                    '1') {
                                                    logs.addLog('[视频] 视频已观看完毕', 'green');
                                                } else {
                                                    logs.addLog('[视频] 视频已观看完毕，但任务点未完成',
                                                        'red');
                                                }
                                                missionList['m' + item['jobid']][
                                                    'running'
                                                ] = false;
                                                missionList['m' + item['jobid']][
                                                    'done'
                                                ] = true;
                                                try {
                                                    clearInterval(loop);
                                                } catch (e) {

                                                }
                                            } else {
                                                logs.addLog('[视频] ' + item['name'] + ' 已观看 ' +
                                                    _bold_playTime + '秒，剩余大约' +
                                                    String(item['duration'] -
                                                        _bold_playTime) + '秒');
                                            }
                                        } catch (e) {
                                            console.log(e);
                                            if ((typeof window !== 'undefined' && window.unrivalGuardHooks) ? window.unrivalGuardHooks.isRisk(res.responseText) : (res.responseText.indexOf('验证码') >= 0)) {
                                                logs.addLog('[系统] 已被超星风控，请 <a href="' +
                                                    reportsUrl +
                                                    '" target="_blank">点我处理</a>，60秒后自动刷新页面',
                                                    'red');
                                                missionList['m' + item['jobid']][
                                                    'running'
                                                ] = false;
                                                clearInterval(loop);
                                                stop = true;
                                                setTimeout(function () {
                                                    _l.reload();
                                                }, 60000);
                                                return;
                                            }
                                            logs.addLog('[系统] 超星返回错误信息，10 秒后重试', 'red');
                                            times = -10;
                                            return;
                                        }
                                    },
                                    onerror: function (err) {
                                        console.log(err);
                                        if (err.error.indexOf('@connect list') >=
                                            0) {
                                            logs.addLog('[系统] 请添加安全网址：把 【 //@connect      ' + _h + ' 】方括号里的内容（不含方括号）加到脚本代码里指定位置，否则脚本无法正常运行。示例图：<img src="https://pan-yz.chaoxing.com/thumbnail/0,0,0/609a8b79cbd6a91d10c207cf2b5f368d">', 'red');
                                            stop = true;
                                        } else {
                                            logs.addLog('[视频] 观看视频失败', 'red');
                                            logs.addLog('[系统] 错误原因：' + err.error, 'red');
                                        }
                                        missionList['m' + item['jobid']][
                                            'running'
                                        ] = false;
                                        clearInterval(loop);
                                    }
                                });
                            };
                            //v1.9.0：不再向第三方地址取签名令牌（原版请求里带着 classId / UID / 学习进度，明文 HTTP）。
                            //那个服务器早已下线，脚本实际一直走的是 ecOnload(false) 的本地 md5 分支，两者等价。
                            ecOnload(false);
                        }
                        times += 1;
                    }, 1000);
                missionList['m' + item['jobid']]['running'] = true;
            },
            doDocument = (item) => {
                missionList['m' + item['jobid']]['running'] = true;
                logs.addLog('[文档] 开始刷文档：' + item['name']);
                setTimeout(function () {
                    busyThread += 1;
                    GM_xmlhttpRequest({
                        method: "get",
                        url: _p + '//' + _h + '/ananas/job/document?jobid=' + item['jobid'] +
                            '&knowledgeid=' + chapterId + '&courseid=' + courseId + '&clazzid=' +
                            classId + '&jtoken=' + item['jtoken'],
                        onload: function (res) {
                            try {
                                busyThread -= 1;
                                let ispass = JSON.parse(res.responseText);
                                if (ispass['status']) {
                                    logs.addLog('[文档] 文档任务已完成', 'green');
                                } else {
                                    logs.addLog('[文档] 文档已读完，但任务点未完成', 'red');
                                }

                            } catch (err) {
                                console.log(err);
                                console.log(res.responseText);
                                logs.addLog('[文档] 解析文档内容失败', 'red');
                            }
                            missionList['m' + item['jobid']]['running'] = false;
                            missionList['m' + item['jobid']]['done'] = true;
                        },
                        onerror: function (err) {
                            console.log(err);
                            if (err.error.indexOf('@connect list') >= 0) {
                                logs.addLog('[系统] 请添加安全网址：把 【 //@connect      ' + _h + ' 】方括号里的内容（不含方括号）加到脚本代码里指定位置，否则脚本无法正常运行。示例图：<img src="https://pan-yz.chaoxing.com/thumbnail/0,0,0/609a8b79cbd6a91d10c207cf2b5f368d">', 'red');
                                stop = true;
                            } else {
                                logs.addLog('[文档] 阅读文档失败', 'red');
                                logs.addLog('[系统] 错误原因：' + err.error, 'red');
                            }
                            missionList['m' + item['jobid']]['running'] = false;
                            missionList['m' + item['jobid']]['done'] = true;
                        }
                    });
                }, parseInt(Math.random() * 2000 + 9000, 10))
            },
            doWork = (item) => {
                missionList['m' + item['jobid']]['running'] = true;
                logs.addLog('[测验] 开始刷章节测试：' + item['name']);
                logs.addLog('[测验] 答题正确率门槛为 ' + String(accuracy) + '%，高于该值才自动提交测试', 'blue');
                _d.getElementById('workPanel').style.display = 'block';
                _d.getElementById('frame_content').src = _p + '//' + _h + '/work/phone/work?workId=' + item['jobid']
                    .replace('work-', '') + '&courseId=' + courseId + '&clazzId=' + classId + '&knowledgeId=' +
                    chapterId + '&jobId=' + item['jobid'] + '&enc=' + item['enc'];
                _w.top.unrivalWorkInfo = '';
                _w.top.unrivalDoneWorkId = '';
                setInterval(function () {
                    if (_w.top.unrivalWorkInfo != '') {
                        logs.addLog(logSpec.tag(_w.top.unrivalWorkInfo, '答题'));
                        _w.top.unrivalWorkInfo = '';
                    }
                }, 100);
                let checkcross = setInterval(function () {
                    if (_w.top.unrivalWorkDone == false) {
                        clearInterval(checkcross);
                        return;
                    }
                    let ifW = _d.getElementById('frame_content').contentWindow;
                    try {
                        ifW.location.href;
                    } catch (e) {
                        console.log(e);
                        if (e.message.indexOf('cross-origin') != -1) {
                            clearInterval(checkcross);
                            _w.top.unrivalWorkDone = true;
                            return;
                        }
                    }
                }, 2000);
                let workDoneInterval = setInterval(function () {
                    if (_w.top.unrivalWorkDone) {
                        _w.top.unrivalWorkDone = false;
                        clearInterval(workDoneInterval);
                        _w.top.unrivalDoneWorkId = '';
                        //v1.8.1：趁 iframe 还没被清空，把提交结果页上的成绩读出来；
                        //读不到会重试几次，所以 iframe 的清空推迟到读完（done 回调）再执行
                        try {
                            workResult.report('章节测试', function () {
                                try { _d.getElementById('frame_content').src = ''; } catch (e2) { }
                            });
                        } catch (e) { }
                        _d.getElementById('workPanel').style.display = 'none';
                        setTimeout(function () {
                            missionList['m' + item['jobid']]['running'] = false;
                            missionList['m' + item['jobid']]['done'] = true;
                        }, 5000);
                    }
                }, 500);
            },
            missionList = [];
        if (jobList.length <= 0) {
            if (jumpType != 2) {
                _w.top.jump = true;
                logs.addLog('[翻章] 本页没有任务，5 秒后自动跳到下一章', 'green');
            } else if (pauseCtl.isPaused()) {
                logs.addLog('[翻章] 本页没有任务，已暂停：不跳转下一章，点右侧「开始/继续」恢复', 'orange');
            } else {
                logs.addLog('[翻章] 本页没有任务，翻章模式设为「不跳转」，脚本已结束运行；如需自动跳转请在面板改回「遍历」', 'green');
            }
            return;
        }
        for (let i = 0, l = jobList.length; i < l; i++) {
            let item = jobList[i];
            if (item['type'] == 'video') {
                video_getReady(item);
            } else if (item['type'] == 'document') {
                missionList['m' + item['jobid']] = {
                    'type': 'document',
                    'jtoken': item['jtoken'],
                    'jobid': item['jobid'],
                    'name': item['property']['name'],
                    'done': false,
                    'running': false
                };
                _d.getElementById('joblist').innerHTML += `
                            <div class="panel panel-default">
                                <div class="panel-body">
                                    ` + '[文档]' + item['property']['name'] + `
                                </div>
                            </div>`
            } else if (item['type'] == 'workid' && _w.top.unrivalDoWork == '1') {
                missionList['m' + item['jobid']] = {
                    'type': 'work',
                    'workid': item['property']['workid'],
                    'jobid': item['jobid'],
                    'name': item['property']['title'],
                    'enc': item['enc'],
                    'done': false,
                    'running': false
                };
                _d.getElementById('joblist').innerHTML += `
                            <div class="panel panel-default">
                                <div class="panel-body">
                                    ` + '[章节测试]' + item['property']['title'] + `
                                </div>
                            </div>`
            } else if (item['type'] == 'live') {
                //v1.12.0：直播任务点 —— 交给直播助手（后台打开官方回放页 + 盯服务端账本）
                try {
                    var _liveStarted = liveAssist.start(pageData, item);
                    if (_liveStarted) {
                        missionList['m' + item['jobid']] = {
                            'type': 'live',
                            'jobid': item['jobid'],
                            'name': item['property']['name'] || item['property']['title'] || '直播',
                            'done': false,
                            'running': true
                        };
                        _d.getElementById('joblist').innerHTML += `
                            <div class="panel panel-default">
                                <div class="panel-body">
                                    ` + '[直播]' + (item['property']['name'] || item['property']['title'] || '直播') + `
                                </div>
                            </div>`
                        continue;
                    }
                } catch (e1) { console.log(e1); }
                //直播助手没能接管 → 落回「未支持」处理（停下等人工，绝不静默跳过）
            } else {
                //v1.6：未支持的任务类型（阅读等）——把类型打出来，并停下等人工处理，
                //      绝不能悄悄把还有任务点的章节跳过去。
                try {
                    let jobName = item['property']['name'];
                    if (jobName == undefined) {
                        jobName = item['property']['title'];
                    }
                    let jobType = String(item['type'] || 'unknown');
                    if (typeof autoRun != 'undefined' && autoRun.enabled()) {
                        //v1.11：全程托管 —— 跳过做不了的任务，继续往下推进（跳过的会记账，不静默吞掉）
                        _d.getElementById('joblist').innerHTML += `
                            <div class="panel panel-default">
                                <div class="panel-body">
                                    ` + '已跳过（' + jobType + '）：' + jobName + `
                                </div>
                            </div>`
                        logs.addLog('[托管] 跳过不支持的任务类型 [' + jobType + ']：' + jobName + ' —— 这类任务脚本做不了（直播要人工看、阅读要人工读），已跳过并继续', 'orange');
                        //v1.11.1：如果是阅读类任务，给一句能照做的提示
                        try {
                            if (/read|book|zt|node/i.test(String(jobType)) || /阅读|图书|材料/i.test(String(jobName))) {
                                logs.addLog('[阅读] 提示：这像是阅读任务 —— 在「附加功能」里开启「阅读助手」后，打开阅读正文页即可自动逐段滚读完', 'blue');
                            }
                        } catch (e3) { }
                    } else {
                        //v1.6：默认停下等人工处理，绝不能悄悄把还有任务点的章节跳过去
                        _d.getElementById('joblist').innerHTML += `
                            <div class="panel panel-default">
                                <div class="panel-body">
                                    ` + '未支持的任务（' + jobType + '）：' + jobName + `
                                </div>
                            </div>`
                        logs.addLog('[运行] 未支持的任务类型 [' + jobType + ']：' + jobName + ' —— 脚本无法自动完成（直播要人工看、阅读要人工读）', 'red');
                        logs.addLog('[运行] 已停止自动翻章：请人工处理完这一章后，点右侧「开始/继续」恢复', 'orange');
                        try {
                            if (typeof pauseCtl != 'undefined') pauseCtl.set(true);
                        } catch (e2) { }
                    }
                } catch (e) { }
            }
        }
        loopjob();
    } else if (_l.href.includes("mycourse/studentstudy")) {
        var audiofile =
            'data:audio/ogg;base64,T2dnUwACAAAAAAAAAABwRPFFAAAAAGFtEqwBHgF2b3JiaXMAAAAAAUAfAAAAAAAAUHgAAAAAAACZAU9nZ1MAAAAAAAAAAAAAcETxRQEAAAA7J4IBDP8F////////////tQN2b3JiaXMvAAAAWGlwaC5PcmcgbGliVm9yYmlzIEkgMjAxNDAxMjIgKFR1cnBha8OkcsOkamlpbikGAAAAJQAAAEVOQ09ERVI9U291bmQgU3R1ZGlvLCBsaWJWb3JiaXMgMS4zLjEbAAAAQUxCVU0gQVJUSVNUPUFkdmVudHVyZSBMYW5kFAAAAEFMQlVNPUFkdmVudHVyZSBMYW5kIQAAAEVOQ09ESU5HIEFQUExJQ0FUSU9OPVNvdW5kIFN0dWRpbxUAAABBUlRJU1Q9QWR2ZW50dXJlIExhbmQjAAAAVElUTEU9RW1wdHkgTG9vcCBGb3IgSlMgUGVyZm9ybWFuY2UBBXZvcmJpcxJCQ1YBAAABAAxSFCElGVNKYwiVUlIpBR1jUFtHHWPUOUYhZBBTiEkZpXtPKpVYSsgRUlgpRR1TTFNJlVKWKUUdYxRTSCFT1jFloXMUS4ZJCSVsTa50FkvomWOWMUYdY85aSp1j1jFFHWNSUkmhcxg6ZiVkFDpGxehifDA6laJCKL7H3lLpLYWKW4q91xpT6y2EGEtpwQhhc+211dxKasUYY4wxxsXiUyiC0JBVAAABAABABAFCQ1YBAAoAAMJQDEVRgNCQVQBABgCAABRFcRTHcRxHkiTLAkJDVgEAQAAAAgAAKI7hKJIjSZJkWZZlWZameZaouaov+64u667t6roOhIasBADIAAAYhiGH3knMkFOQSSYpVcw5CKH1DjnlFGTSUsaYYoxRzpBTDDEFMYbQKYUQ1E45pQwiCENInWTOIEs96OBi5zgQGrIiAIgCAACMQYwhxpBzDEoGIXKOScggRM45KZ2UTEoorbSWSQktldYi55yUTkompbQWUsuklNZCKwUAAAQ4AAAEWAiFhqwIAKIAABCDkFJIKcSUYk4xh5RSjinHkFLMOcWYcowx6CBUzDHIHIRIKcUYc0455iBkDCrmHIQMMgEAAAEOAAABFkKhISsCgDgBAIMkaZqlaaJoaZooeqaoqqIoqqrleabpmaaqeqKpqqaquq6pqq5seZ5peqaoqp4pqqqpqq5rqqrriqpqy6ar2rbpqrbsyrJuu7Ks256qyrapurJuqq5tu7Js664s27rkearqmabreqbpuqrr2rLqurLtmabriqor26bryrLryratyrKua6bpuqKr2q6purLtyq5tu7Ks+6br6rbqyrquyrLu27au+7KtC7vourauyq6uq7Ks67It67Zs20LJ81TVM03X9UzTdVXXtW3VdW1bM03XNV1XlkXVdWXVlXVddWVb90zTdU1XlWXTVWVZlWXddmVXl0XXtW1Vln1ddWVfl23d92VZ133TdXVblWXbV2VZ92Vd94VZt33dU1VbN11X103X1X1b131htm3fF11X11XZ1oVVlnXf1n1lmHWdMLqurqu27OuqLOu+ruvGMOu6MKy6bfyurQvDq+vGseu+rty+j2rbvvDqtjG8um4cu7Abv+37xrGpqm2brqvrpivrumzrvm/runGMrqvrqiz7uurKvm/ruvDrvi8Mo+vquirLurDasq/Lui4Mu64bw2rbwu7aunDMsi4Mt+8rx68LQ9W2heHVdaOr28ZvC8PSN3a+AACAAQcAgAATykChISsCgDgBAAYhCBVjECrGIIQQUgohpFQxBiFjDkrGHJQQSkkhlNIqxiBkjknIHJMQSmiplNBKKKWlUEpLoZTWUmotptRaDKG0FEpprZTSWmopttRSbBVjEDLnpGSOSSiltFZKaSlzTErGoKQOQiqlpNJKSa1lzknJoKPSOUippNJSSam1UEproZTWSkqxpdJKba3FGkppLaTSWkmptdRSba21WiPGIGSMQcmck1JKSamU0lrmnJQOOiqZg5JKKamVklKsmJPSQSglg4xKSaW1kkoroZTWSkqxhVJaa63VmFJLNZSSWkmpxVBKa621GlMrNYVQUgultBZKaa21VmtqLbZQQmuhpBZLKjG1FmNtrcUYSmmtpBJbKanFFluNrbVYU0s1lpJibK3V2EotOdZaa0ot1tJSjK21mFtMucVYaw0ltBZKaa2U0lpKrcXWWq2hlNZKKrGVklpsrdXYWow1lNJiKSm1kEpsrbVYW2w1ppZibLHVWFKLMcZYc0u11ZRai621WEsrNcYYa2415VIAAMCAAwBAgAlloNCQlQBAFAAAYAxjjEFoFHLMOSmNUs45JyVzDkIIKWXOQQghpc45CKW01DkHoZSUQikppRRbKCWl1losAACgwAEAIMAGTYnFAQoNWQkARAEAIMYoxRiExiClGIPQGKMUYxAqpRhzDkKlFGPOQcgYc85BKRljzkEnJYQQQimlhBBCKKWUAgAAChwAAAJs0JRYHKDQkBUBQBQAAGAMYgwxhiB0UjopEYRMSielkRJaCylllkqKJcbMWomtxNhICa2F1jJrJcbSYkatxFhiKgAA7MABAOzAQig0ZCUAkAcAQBijFGPOOWcQYsw5CCE0CDHmHIQQKsaccw5CCBVjzjkHIYTOOecghBBC55xzEEIIoYMQQgillNJBCCGEUkrpIIQQQimldBBCCKGUUgoAACpwAAAIsFFkc4KRoEJDVgIAeQAAgDFKOSclpUYpxiCkFFujFGMQUmqtYgxCSq3FWDEGIaXWYuwgpNRajLV2EFJqLcZaQ0qtxVhrziGl1mKsNdfUWoy15tx7ai3GWnPOuQAA3AUHALADG0U2JxgJKjRkJQCQBwBAIKQUY4w5h5RijDHnnENKMcaYc84pxhhzzjnnFGOMOeecc4wx55xzzjnGmHPOOeecc84556CDkDnnnHPQQeicc845CCF0zjnnHIQQCgAAKnAAAAiwUWRzgpGgQkNWAgDhAACAMZRSSimllFJKqKOUUkoppZRSAiGllFJKKaWUUkoppZRSSimllFJKKaWUUkoppZRSSimllFJKKaWUUkoppZRSSimllFJKKaWUUkoppZRSSimllFJKKaWUUkoppZRSSimllFJKKaWUUkoppZRSSimllFJKKaWUUkoppZRSSimVUkoppZRSSimllFJKKaUAIN8KBwD/BxtnWEk6KxwNLjRkJQAQDgAAGMMYhIw5JyWlhjEIpXROSkklNYxBKKVzElJKKYPQWmqlpNJSShmElGILIZWUWgqltFZrKam1lFIoKcUaS0qppdYy5ySkklpLrbaYOQelpNZaaq3FEEJKsbXWUmuxdVJSSa211lptLaSUWmstxtZibCWlllprqcXWWkyptRZbSy3G1mJLrcXYYosxxhoLAOBucACASLBxhpWks8LR4EJDVgIAIQEABDJKOeecgxBCCCFSijHnoIMQQgghREox5pyDEEIIIYSMMecghBBCCKGUkDHmHIQQQgghhFI65yCEUEoJpZRSSucchBBCCKWUUkoJIYQQQiillFJKKSGEEEoppZRSSiklhBBCKKWUUkoppYQQQiillFJKKaWUEEIopZRSSimllBJCCKGUUkoppZRSQgillFJKKaWUUkooIYRSSimllFJKCSWUUkoppZRSSikhlFJKKaWUUkoppQAAgAMHAIAAI+gko8oibDThwgMQAAAAAgACTACBAYKCUQgChBEIAAAAAAAIAPgAAEgKgIiIaOYMDhASFBYYGhweICIkAAAAAAAAAAAAAAAABE9nZ1MAAAAlAAAAAAAAcETxRQIAAADTrXQwJmt0bGlramxtbHNnb21tbXFzcGtpbmtwcW5zbnVvb2tsdHBta3BlZhbry4DtM3VQAWLUQPUmXo6f2t47/VrSXPrn8ma9e/AsTi3jqbB04Sw1zdUPa1fjBMs6ownQ4fOi7NHbj7EzW18kEcPik1/Hkf6eyyMbbw0MVludxzOcVjQa0tFB03Y3O32eBHsYvVfM2gBiF0vOUGLD1pagBBgAQIxhIGX9+b9y/2nv4/t7D9itr/186PC/E6ve0ZkxrzRb3FpXyv7J9NScZvTM1XbpHSd+Ju08SmIxLbasFJ1T6vnXiRtuqyhS3kmftQgl8tfnGzZLV/1YpYeM+Q6/cNjATi4Vt+3pAGIWvsZgLmYRoMQY9cQ8tT4w9Lvcr++VI4fNwX/fvj3rvN9EuAhnY/OP+CuO9jXMmpysCOMpwj1HBLeq35i+xyq60Nw7d6yBpaSaBDP3jOFoFN/x7/IEcapdaY2sww2nRCfm01ZD+6vEZZJ1DGIXPs6g29Iri4EYY162vvt+VKqlfzH11bP7Z33Xf6S89kRuzB/j5y/PkZOYo3S+5Jm4RvMrpEbbhLmhIaF9rVXiuUxUvHQLPVIveiyU24DGNLhIScNs9cUVfepmowzVOEnm0hDeXAdBN2IXvmTsDHEAxFgB2ooJm4floR8vJ57Y7P377PaW+GvEvSfzdnpqXFlZgjQkZUiMZPw9XnUTwquoN/oWnM29dRtD8cddNHbriDk06c9rSg4SbA2P0ctYSrAO6xeUKJTguQHVnOsW8IVKPT+hYhe+5rFe0VrKAn6M2vHJyT8nr+tDW/u+2cqlY/Lf01fq/85y7Ph7625oxu5CwuLr8dP8ROByyJ0ynbiFw360xxCM0smHfWxuwERtV8yvw+XlnjtWunqGpNh0CZd8NIE0aejlNXRk9+rTBl4XyamwBINdAqgAkWo/Lcfefr48/3H8eNduPV1ei3pQKaZwe+9mQkNnHFZ60vYOjdLfiku5C77tKvu/yWu5yLe206/LF54LvPrPlI8DEbZH5fIn6p72c5aGOumB6KazRYybsEeUAZp4GpTDDWIXvs6Yuh8xd0ACCCId96Oz1g8n5sPTPOOdzY90G8f7zNyaZ7wysba77LWDalPj0Q+3xCXGpZk3nr1GwYv8fbBzZSQfVff5/KvKVnfkizXG6Oj2tDhEbUmIexVn4W90k4QOoa7BA9SDETmTzxhiF77G0O3KBIgxyon3NVPff/3z6I/Dr+WZo+Sffmtr7bUnabprN7LWupJjOXyIqxfq2bzHeG/P+r21Lhk1zy1OGg5lEUne6kB92BzzjU/TTkYUkI9qBfop6DzmDd4UfCN/CGtO8bqvzHfi3Q5iFr7GMHJhIxdpbWNKIwHEmBirTWr/fv/4i8e7L3/dObaz+Soqwfx+/9FIvWbJicnORaLbmDyWxs3usrdwerPppjbD8MlYdOSrBJBnyG+Fv74wYPGhhxwpcpNHKqb6OmwuBIfBdT57kMINGfcpyHHhbX4KYhi+xrDd8DwPiH5MZpnvxLNDH68+7zP7j7m1Pqo1ee3Q49p8G4lVLbL5l+hK7FMPiSPL6OYwyymXkTftNF7HYlctgdsZ90F2oebPv3PJtfue942usdsE4bzeYH5hPY7WFKt8pgm7FmIXvs4gvroAEBOAel4+hCvf3/pnmcprH66dXb69vr3PjGufU9ee9FbnoBPeTYxk2siW9VPD4gf+wje4XE/VTUIgSGZOphQvYco4Mf/qcy0nHRdJ9wFSKmlsyt+tbbm0YHPO7ed5ifVhveYQm+4RTGIXvsbQB/xgtqZAjL7WhCZnHTqetn+/iZ+v21Xn/6+OW8OPkHg8fsz7dyX3h5yecQLrdpnos0RnoO89KZm/5T5CeSFao4DEhQfp+S1IdED7bPGmvL8Kbsz7wLXXx/pGHaahaxB/ya/X4jNG9gZmF0vt4Yu83igoAPwEMLFq9XQzGr3W7tFbd188TU0d5a0frZ0/M3X60sbP0TsneFsLy5OJ5ErSdOP3I20lZaasMvMl6d1Pt9FmExGTftf4zEnKoci+zzKityAgwEqmCfiVnHxoOtR1EDzKKdghXhc+ZNh4tU0AYgwW07i0dfPjQ0f+7W/X2Tnd+sBk7w6vHNo5bjHHnXUzL+yWtR/NTXmaZ0za0uNpVrVctp78reWr55Z8sfl8fXjlxnQk/a6FCCRe5aG0ejw5PqYw5ioa1vapzdtH2f04mWufu2IWvsagDxxYy0GgAsToo/WL882ntybTfjF74unM1bYH/ybTh6+GJV1cpSSHiTPLOnVoddbsfGA5iXv9sMHtqnswpu+iG3cEbKTUdfE061k1Rl8EBHEjLT287bR5LAqC//MULwTHvZxUxjJp88zWZYciYha+zmCuWpu9gxgTQDiJkz9sEqe3jtx5krA5/v+TdHd7X85+kLN7k9bJ5WVf642s9rqy6jS0vPX/O+q35dI7HPK9oVaWzId535hFksfK1DMS5dEh+6z6VKkrxF3+ylydtOjP7jt/e9Nw/Tm7Q83EKE/yAF4WPmTY/NmmPDAAgBgZL+HfX38fsrexy++SL2++llkbxs8yXvdxzz0NQ9jUPb16cfGumzvRknbtYtQjfZJfSqwcTK3dvHiSXwtnv6RTHo2zkKaMGQIMYy3peexdJ/rrkfHZIuO599bwVVbWqYYrYwliFr7OoG10t7QBMUbFw8TpA1Pre2baL5/PePvi6egSnTzrdd1oYWXdfA6BWUiIx3Ui2SOrhC/u96m/xtR5sxXiLuOwBkZgtuBljCKqwFLdqbC5iHL2dF4p6fRlCylFo0rhMTAok2kQ/LAFAWIYvmQwF010EBsgpsad/b4bU7Pf1Yfr/Xa+GG7XWqLse7eepFy273Y2Yl5qu5Ln3tVhL5lbmxjJrJ9f1sNwRveWDM/vy7Q6FbMukSjmD33JHjlvV9fs36BrTpQeyeKp5mNxSogzLV6nCGIXvs6Qi7T0tEdMAHG+YmLn/INc+v+h3f+6sqmTNn9WB28J24/T06tR2sS69cxwM5gJ1UTu/Ai8sLy/soMv6xHdOMPmP8NwM3Lu80xRO8X1nNXoxmG7f7TnYsTG1hLfPXtbriyW07e6wsace9pnYhe+zpzt2bQSwMUYrcKfil90LneuPHjsZkuaL+P4uq584t7pMO2PV1885W+NUchIEj3654qU0M92w3adIFzXHs2OxEmvoPDKARXcs8ZYMaQ9zFb3LOk0o0FwIeuMHzZYHtI9ZGhJS7JU6KRiF0vGoBffEUgA0Td8S7R8mezr+cVb4lbv5/vxaPtyb74trRzMU0+6F8s5e/29d5QMNoPbdPIyEgOReDj8jLDw8jzU0vv6/k9aJTLKj9odBdavRh3L86Pq3m2TOhkVh4jIhH4TLn39ctoU/08W6QYJYhdLzrDqoyyl6wUVIMagCXNn9er2D7t9j9hVpUWGXa+JrX8f2Kje6R1jojVJnGifyV+bj0npjj/ZO98EWoh7bKLswwfm3lJ2R3w73LHZ9Kqx3qZsn/bTQCI9b937t59x0kHCnKGXwsEQDY9IQGBZXApiF77OkAZuPG6ABBDjYshIX32ml18cSX///cvHO+fd16ZYSzz4JNH30vjK6XROfmgdE/ekGM1U2e8CtWzG8LNTdtQOXnQsw9/BHNsm/YvNe7heFyhILNy28v6Mrpy+MDJFk3pEua1ZJQ/09HpVCWIXS2SIkT9OgASEGGNMdlRtj7227Vi/i35pnp9/T1hPuC0HNqmrOJW8fMhyZl4ZJ3bUMqXpO2Pr/Vn8Moans/2xvVsmi9HF66OxZfl4eNTSYQ/m3+0LeSen6QjRplcJe96c+bCgazQz9lfYUEk6xq43j2ZeF+k9GlVGcIQKENUiqTYPvP5xM13K/OJX99bkZp/68tC4+9vWeujzdcvksKJ6op7e4uwfA525rJWXqx+Gbl59twPfke7nPYuLIdJSL5cHFou8hbxHC8KIwb7WGizRZNSnlTe40pFFa/o7DlchHmIXS0bFVwesjAYAKkDUlcejqT2Hrk18fTLr9Uuzamy99bZ1uH/UVjSRhtibu+21YLds6Yh+01l7MddlWXaMVM6e7f1ek2/i++9eMx3vj+/XHXswvGh8BaRH5p6dernxNr/HVHkoHyD648Opbr/aHxvizuSOAGIWvu6hr1IuaP+oAH7siPlh8ixN/4e+j215uD2mvO838fj16cnH6QfXV/abfffCXlt217th7Cc9eZ0fs4ksfmc7Oksnn3xdI0gFB0DFUcOzs/WzWUrBler2Top6FSwso5LFIbgTmX6Kkj1aZ+EOY2JWXIZh4002su/QeRUgRk3K/CY8uDd/6ElK/+OWyY32eHX6Rxr7XU0zle5d3E0zS05iwpoyrAhDvkjGcrnkcH4dpI6IKRPDt1L9DeLtRigRfjxx2AuDCQ4hnDVMOhfEmNXo7co2p3R1mQ2GXMaLDmIXvmRYumh6HYgxitTp6dpD/zz5Noa0R5M3r22daZ3zdHfp7X7qSXQVkJroprmsVcYp63GYVC4gGcXtY3hMkdt04/vhOfmiYycT6S84gQ+fXIbqv21+tNqrMpBsuakRd3kHwXOPTCaROGgGYldcjmG1AZEakwRQAaJ3KtF3Zsf+x7Kx/G+f2q+T7Xre//sp/G7T/R5TjHbeHfr2MZ4bZPPCCj/zmjkP1aq/jBjMsTmb4DbKj779hakKmSqWC2gpyoXi1eLsZD42o23vTstInaZWnekYvHADYhZLxnC9G0gHCSABVABhxvzn3Hwm9hObD1mM9BdHDk1fuXtzZWjtaUifrLI7ulkcrPoMi7EkwjDhdtPNttjrWG3WUiTxRZGcsI1JUkWi5ChCwmF/wqdeMo5lni5XmTU+/fjHT7GC8I72AA2Cj33dSafDvAFiF77OIDa1so0DUAEqQFxM4/bZVau5/Xz69uPbZYvtV2dNnv9JHLmb6LFunJi9Q+q4r9TpDywug2FQdhon1obW6dSy5roF6VjAMn51H/fDzOFkVIPqI+GHUXbYVF5LI2Mfx5STjc5qJIGGzrNnC0cOYhe+zrDBb04REywBALECDITunL//bdv6z6eTYB1tvdtr9puyVr680TehpqTb6Y6bivRPmaIk0dX9kdGTQ+KXK93TlVc2wMeyZy+QiLXflyi7Genmb4ltc5cjn/ztvAk7ezkHC56Ps67mIXZQZ2IXvs6gGUUrQIwxj3w+s//Vex/Yavfysc/9z93uV90nt83+4uP5xN4E3bA9fl2mi5OW0pGKtJyvUUzgp5Ry3SetNTyG91kl1Knli15bRHvk9+Ha/CaDKmcbvw410H5ZRq59wjbR3B4UKFojYhdLxlCuhw5PBYgx1N4TWV26n3b61g/77sbyz8zbp/+Wmbp3J7xl4SYYJyluGn2OvIXLuSWfkVSY2ZGQs7pfmD2mSU3yi2X09NOesxKGeh6i8niN1oMwcBd989JdBpofHyhYU4lggQcVyzvwaj+Xc2IXvu6x8fc+sOsTRD9mHzoz94ZbtUyv+m0X5GTtpF3b1tZazQhfSlP/+KS+hgxEk7CGrbkhqeW0F2RFz5p53OyxyOkyqB2tHpn9FV5Js7puV1NIMV3HWYDuXXYW1I2b5gAnWowBT2dnUwAAAEsAAAAAAABwRPFFAwAAAKvJe/AmamtuZ3lvb2lxbGt0cHZscXFsbW1rb2pqamxvamtqampvaG9ra2tiF77G4NfYCqgAUZ2Iz/LTg/TnV4bXXsw/LemNWT++vNi5Tdpu6c7Jas2Suv7zJCl9POMyHvddZRCZb+TnI5lHZDlcNjvnz9IpQ53vl/aGXP35sFMmqYYsv+slcJroYUdxnp5OcUcSP4lzYhi+znAXclFuEUQ/js14yTKR7mLcSdv/lbeHdk5P+5l3X037ou9T46StYd3oeMzdw3gYJY8UBJ6W4+EG7ZF54jBdnTioi4TjrFHMtO1lt7kr9NOv3WWOLmTR7guDlti1emYXJZ0aaPZDbwJiF77G0NrAgX8NiDHGcHLmVz9bvr7zo+8D3Xfvw49P03H64GRbsk3YysSvON6coHEN7U9xH7GHTpa0YPp8PMzbRD8Wlfj1o+nBe0XekLi2b/e0+ttMOj6CkjGPB0OKepoj9a67yK+XHEpLPAR5jmIXvsawmFCgEWMUdsdT+eed9aejv/eTCel+OTnx7GA8+ds4lNgbPOn50tAPyO8zpDnT5Y+JXyQ9H0l1SyUWdYkcHo73XcIp7RSMTTkgXmD+vKPqg3LaFjVUftV5cllGASshRns8yABiF0vuYWO33ABFwAAQUAESgK/3HT+/8/DOrW23/3m73DPzueVXn3nr3T3TK7vTVw/p7RByb/qlO6jFXnInaSx3+06utkvq+IiYoh3xRJmrYVI2lqQm2jsdZ5Hh/Vm3W8GEGg3r++JBbyK9QT5EGkI7didS8APEh+kYYhe+xrDbZNEwmRATQOzIgXdu+ny57cuP5//2Hx/X6Z7+Npayi7c3up3RqaRd1id+djvGnrRIZy9EnmQbt3H1j2NHBDGFEmopRJhwqXV40H51zzoWlzdryBNvuVC5qZAPcDRcBziO5D2mYw64rNqDYhe+zvgy60tkAJAAonpcWHvf/Vg/7fdp9/r27iu2v7qv3j2rlIuZ+nN3Mg6r2H9NfRVDZzSMdZXoUexVdDY9hL4JPN2X1afhm66Dvswywm6eJOuSuyfo3JN49BE9DRslZx85fYs0PKotUqfnmXoJYlZcjqFrkzwQYzR3ws7q6Medflt7rdLbuz6zf09n88nm/cevLpLx4CQp65fS1G4Zet92Yf5558AHzNpAo+36crks2Scs1EgIXDpKXA2P1vYDEhJyZ5jBQmnPmf1yHfA7CU003TifT1gZYhdLxnBy2Y2PhJgAYjdlSR2++L39463dgytn5mgyx27+99B7UoPR/dg9Tcrl1Uk3Tk42+bH4eveVbv8UibI+fZiwxo5F4WanuFbOmcVIt0NPEuEc8JokPWOl8zLZlnVOF61L4Zj3qdalSK81zXHaUg5iF77GsI/RMwBijE2f+fu4Xk9SD11Jc3f2pv3Ox4286oT3X5ujWflHjyA6eQ4izSDfA7+xT09JGF/LeXqn7vOzRYv4kxP0PTuNUmY9R5iTBNXh1jv4zNvMrgGhfMJ8562zFOOeY+jzDZJ4qTtiF77GMG8GGogxeuBde2Djocmn7enf5zeX097q/tm91GNM98bxV3Wy9nIn5NenDq302vUpzN5x53r1Npe8YSPXb1NfJeL6FPzVvBlPm0xfnXrScYGuroctyfFaMDwd0WV2nSVTRKsLchr9BGIXS8acGcaLdkAFKDogVsvPsFz6k/ZLm6vy0JVfp+ntn4xGT64mbG7Jy+m4vxMTY90w17i82Xk63pZj/7A68d44TyQlYa6yehxzUWw7z6JfN8mXxrOb/WYU3D7zv8BPUYDOezpIZnuPWcFMnWX2ndC/rqgFYhe+ZLih6h1AjHFCc8ql9Qd+fXp1xlcbVz/uWrZ3z/an0rWLH7NO/+ZJPY83o41XpvtYQIxJ6cRqQku/iNPNSdFzbnLC8IyoytW2hpnStUrqlWdeBGOde4tvJOHMexNWd3A25VNvcl7DZQyn1HWbCGIXS8Z4m/TN3IMBoMMAAOJkMU/eH/Twp87lV+++/7j18ysvEgePqTMSy3k2OmIc3qt2YdczHg0Tae7PLec19u4q9t9u6e7axFH7udbGyRp0t7cFtOudtbtmGTZJ0Q52LDWMHK7Baero1deDCserZEVPjcyGbhFiV1zEsO71nU1SFsQY17zmg2nzJz/c54jt3fGMT7vn+8axa2fP5HLNfFyfH7lHyZbET18sdmLC6QS1yYWdsGdUK32JJg1Cr0ZRGAm1xHNbIZm7qdvayVVw58du19x7MCkabjWN7hAX+fORvDRiF77OOKMvujWwMTFGzd8bR34l1tNYUi4fOZh19YGV5djDB9OB5Os3QVdpfm1rQNgONLxOz++9jvK1LW9a1thCjORyi6ukDzzFyOeH6L1LDVHTAhW8deDZI+1z5innRwakHMmsG5zH+5xnPJxaaFi2AmIXS8bog/3KAySACo7olTfmaX993b1t+vOP/x7Znzz88NGTzYdbPekJq5Vc2E6enHsi/QlxWE+ed89ezk+vJ9xGO4mnCc0cxT3P4ZFfHePZRd3yaasEQRb2zKkk0V90O6VaqjRJaPUExNdBjHqAYAUfYhY+xpiZZ7g3SiHGKLWSuy/ma+neH3qe9dPn04ffbNN2Z77+ffNs6RkfOB24HzSxsHhzyBSusXATd2PhMHehZYuf16AJvmMsawu95ijusWbuWVIVWIdim43hmKqHjGR4QgSpgMUp3oMm3BcAYhe+zbBIm7cUhSbGOK5VPd/y+ovP+4dHV68MP62bae5Z+v9qdbRz88W9Q+bGtAFHWnM/wPMTZUMg+ljKU5xE57MjSukp/NMDE+egMXlHKpZkOGAFj65VXhofqvp+tUUbP9yUyGl4CPe9/xsRAV4XPmSY80vBFkg6ECN+6fatj+ktf2Y9pt3qf2dSU+mN+bvbh/bGL9udFH3i5sN6MTA+fdZpZ2HTe/tZ94dzh6KzoNsxsZBCNBHx7DjXRLSWy+ECAYirTFOWNLV54GWoGA5lg/w+rTNeyFn0sAJiVlyGYUSpb2l7CWKMmqiwny695TFNytNb9zlvD13at0tY0490df7KJU6C1QkdIvHfJQWXeZHGIhmzx57cy30S+9BnY3EeYgBoxbAxpPMhMKy+cbXEviOKpeNlMlbMj+ZbOFovrMRmvnoDO2IWvs6YlD6bA3EAcIi+xJRblvT/X/v7J7HX+/CxL3bsZvz4vX66aRz+cWvMfg+/fEgYvkPsdHo7lfc6WknPy89mpuSs/WhRQUdfLus06wVhIbRACIyOkzzlfjYfyDVdRx6MfPmgj/qGEsJWjglhEGIXvsZg841MgBjjziTt4NH2yZ/5/Uv95j02lz/tXtOJLYlJRs+f7KQanovsvAXCFHI4SNgJueCncec5JnGBKCcfXjDXyN+N4uiw5eSOOSOvYH+x83VhwUXAgRhSZuHzjkfmNkkzTBJJ8AFeF8kZbGmVsQ7EGGswTn+f2NofOv7h5/MrZzbbj6U9fjBx8zxbNruXUUuHm0vpZbJ4zdlxkAT38oMu7Fp2dd4p7jUkVEmYeRGp1g4hIerlGstp6EHmg7VPvV1teS7ZpAKWnj74bNDg4GMCYhe+xmBdMyLxiDFSfUajPCP+91ry+/lkql1i65NDT85S+977lLpYy1ZGLpVitvJL6DmqhD/xS7HkNyxRzRXjyxdyyDVsbHHUY+Gnz3KJtEdT2tNyrJ+T4Ps5cXhVdApLd7Z1gB7Mk4hwUmIXvsZgvPEiCRD92IzJ8PRO3uWf3189/OTHkXTpXkn75OrrvY+nyX1NWHrWoxuO58w7oqzEt/BCwi+PYcJsnR/PRbp4hnkk8XT+ioYnFakgadInUbSHWfgdM6dzf3LOh+gSNgSHeAmYj3mNJ2IXvsYwWJ2lDjAAgAoQfZ711sGPq6sPE9XyQ1/+fhuunc5lQi2LHJbb9KTD9OnVfmy7mcTtvJ0wJEgx5XAuc9R798y3hTpt+UwqdkRDho510cr+h8Z52zI+b3Y3TgeohAPamrIoSvB1P4gH/yUtAmIXvs4wOPKIMwwx8H25aKdLrYcH0rz8/26aL7bPvPrr0Omo/+atkyF+d/tUD266biQki1epc7WKYXvBgIuxyKI+k7397btaypHbb7uJ2MKor5TDuS3Wq5Lz3kpdWZOsZcWJ3M2oQ1hy521iF77OeFVaAcQYJ4fUxPqX4QS73w9ce3zLP7+w9J/x4OedS89Sx+tGTxxLEixx6oelc/4g2SNaEstlSf+ugrnZXxftuhRXf6lkVw8mYHP7TnCPotNdZJCS9+XLxDJ7g26O4Q+0i6SqkrwNn2YYy+1hk5TeDRbEGKOzpLaHvurX9+B9Hb50cOnelV/Hfv68/my0Nopd41TGKHuNCRkK3iT/pY+LS2+Lnm8r82YIgP1TgCaJXNAl1BkhmTa6D4dKP5xBu5np3pybllg9O/CmufrkLEXs3BdiV1yGB4m31UjQYoxxtu0/T8o95dWf59hwdO1wytTzvDqbOW7f2y/tf5yfN2nmn7kgwdxSq/dvz7kOzzgewJ624Kw3+jvE/UONYW3Ba3PY5CutzqId+pISk8gdNkW+ud03M9umZRexupsdYhi+xmCb+gNEdRwR9NZjIrn0Wh7bv58e3JsRQrh8/qt7cWkYP0n3pN6pGIOb8qLjJn4qhB39Poz+o07aGv2U9v/xx0ws2mP+Qf7zVwTVyuPk00q7FjlxyiM99ieW8jLDWq8CrboBhFVvAGKXOTUM7wjAeABQAaIoukp7JfX2Zp+/z+8cfXH00lSOo94ncTVhdNZXG4v26OoOe3VLRxfBmjww4yBy99207ExIHKrX5bc4cnAz6l5OeTY2u94UNCUxCo5iT+tm4GBeT+EGSkgdzhDN8SpKlx5XAWJX3Iahsll0k+SrCaijrhlB7vw71Xcirbl5/KftWtvduDKxk/JtNQ9tNMuhiuNZ4nLUIJ2A1tlIoleXj02lu4uGnQnPnq+VS9b8Y4PV2+TKI4Ua57IFr3nkBeu1Olc4aHGXquStAy0AYhe+xvgBUW0dARUgxjZ3WW6nT58PpbMcbYfTDrd2n3SCdS0xaU6eue3uxW7rkf6rRbZ0h9CTWvXlTOZIrv691k9p2nVzC0fnQ7hLgilKNSi4XfBjuyb5gcyLt/OQtrpVEFkaRaLnsfJm+7OJ4w9IXhc+xphmbrjwlkrEGKlxrM3RrRd/7l669c+DnT/j6amPaxcpsxiGdppM+jEP08dLvBKNay0VrzVE0PEXLO8M64G73rVfsD1CUBTemmIbxgyGSn3K5nX8N0PmTJwORTsZYxileTYxBD0eu/piFr7GcJ+m1CHGmOPq1o/uL0ueva07mfohGs+v/Fkqpl2bMTG+PXlyaR1OVQ4vcveT1XXGKQl0GHGe+8xDOPNb59mSjBAu5TIfQ46/sYbWg4sNAyuxt6/bwwumjgP1K944XIU7Zq+wtxTSTWIXvsZQLjYwv4AYY6IN2T58H7XrSe3//Z/eTG5b23m6Y00c7eF4zDardWAbvINwuqDjUMNlJWcfkzCNi6c4Ct7LfKBf5U2k58tM2ffrMGAQxe+mDKMwBg2Doe8fjiHuPgaE8PaVQ7A8V0w+T2dnUwAAAHEAAAAAAABwRPFFBAAAAHza/+smcG5tbmlqa3JtbGtza3BxbnBubG9ub25saHBsbG14b25xbnBsamtiF77OsNyGdAkkgJgAoiQOW2d8ejnjhbH/4M7rXF7ueDh57ddor6rWJtYOlhNLJWf0M4wwaqlz3jSupNO1bliNtr+23uinBZVJmIthKOweF7mp37d9chq5EgMt9whLYYsNotue+rnUi98fTw0PTeoIXhc+ZPSN8MUXQAWIEdp1y9cfr6y/70nG/MCt07m27UdGhIk7l6vdWqP0JAzLvzuLYaznpA6C9uFt/70N0RiQWaETUxI55b4IeIbLii3tfLzK/E0ix1NoO3kPyaq7SUtElLFzkujlHvPHp7cPIQNiVlyOwYg7zaKgAsQE0Drt6f3H8fTkLcvb6Mw23dHerx62/BPXX4t7j0/jTetJzV88EfHTzMJc11fNmEdlY/eH0cwm9QZqdvdqeRp6kdi4URcdTSzxUSIa14PZrPZ1PrXbUBFhZk5JDEchU5IJYha+xqAvFS1LQIzRT9uL8XzNOPx9+/vw/d5Pk08eWL3U/t18s7aTmrTrmO/zqYS2fvvb+qRh6jhuysnka1AySCr/61H/SlzQyTFdBn/QWKy8kYTXJQrv+PhMtordr5exmILUY2QOq/G12Ga5+yNiGL5k6DdzMUxUgOjX+tO4XNq8nManZ8xK/+vpfynnPWdtfCjx0P027KoeeOpmGebcwD7mMrsCRp0E4SKGJoH24ASz6YsLtudqRhv88co4PI0eSVSFA++RF8wtYp0qKXbAj3F56gt2+6NiF77OcNlHMfwCYoyJlkjb6fLvQxMPXX51QxM36+3jMfYyKbaPac1k8s2tSc/Foauf/BUtUu/x9JSnp5iY+p7qp5uuzu0YBAt1D3JCLIkae5OFe0t5FV1OLofNDYtn6p66fZaexTU927IcYha+ZDgtAMQ4AIC2PDv8lkzy4HgGR19JF9P98L7Jl6eG9FltHWzV93LTMPW2+Fq1rE+1pFMaIPzc8zYMHYk3kxbX78nJOi9Mw25C2Xd6sJlo2Q5T1zCGKhed7/YNj6ez3Pj3OpNRi+ZCqQNiF77NuMVUBl4LEAcAECvks9s/H/812sw4M+2s59bnR7Z2fZn1+cqlQ518M2mIaRIWNxKx38pIxHQXmroTg4zGerqaYuq8u20e0f2HpAPctg4XfSO7o+ZkwHfe5s/T3XdeMvYS+JFEg7gOonq8jtgjcQFiF77OYPCXOOiBGGNXY3vfObjU+/D68fvL7+2J37Vz78jFp9GTk2W+c2ssHAZv1zs4R6YTL4y32Zd58OZMjQ6HX1IkXNh2iBm/OVX1uOTiN3073soFmILnvJnWdR38OVznaFdkDUYShOdXMh0DYhe+xnA/NrgGxBiznm1K3/0/3Yntd+TxRe+WazOX97WYdwy7w2K1JGoAFeTTQXIT9VKm1AtHsp/ja6rLuCEAGVtcf10X81XcqUYv7VJnajd5xXsKsQ7FelRcXgDEcSrhGafEq8Rj09rnUWgJYha+9KAbTXQg+jFVc7hZZj09/PC2F0/7Xfni4SNT9hpmdi4N3YPko93m7JVCysxgerQDdDk85+J4HUfulufGvkQzdlAndHlrBWY4i7r2gG+eTxCejP8r0OpegxKFOtjMK4XVY9DlsJU89AFiF0vGUIkom4QJEkCMHsydy2f/dw/ufz585e62vZnJWw+dpjtJpLlVyUnr2Y4vJ12eTMntzV7jw/SGjnZ8v4gg2xvxlAT9OQ8z99z0oLmcmz8LFlbhSf6xh0OH60yuwk6hjS1FH+qKwRWWgmROeDML6eIAYhe+ZLB4SCYgxhh0YrrPh6MX8vz71a1na8+MWXY+f7pVU167/GOne2ChAw+MWSzgLtAtJF04XfK+stBjuN8HDqsLU7mid95k58NYFnAZqcGZXXNWxpuGS+30yVKF8B41nn/6dLTlbCY8EARiGEvGnL92VoAKUAGixPodujXr6dToasfu6st3f7fp7/HO9xNOj9X6eTPmfbYc+mnMV0NnLCFVPJ1PPlkx9A7T+cQcG8dX+bFRXNo256U+alBRi/Ci9bCnQN60pFHS7oQQP1QkqbaBXeQfUrly5IcAYhdLxnC/2prOYTABEKMl+6FsyPVrkx+v9zzc7++55fr0wWvSnXyicduk7XJyVonshrH0G9M9K2E0t+kNyW1PzBP7Qz2yJ2PD6ndVg/eYQDJ+icNhDFj2uYT0uHrmBGaPLdz9Z92PyRcIWJipP3axHwFeFz5kWG+yid4AFSDGodptc9Wu3F6OHOo+nzH71tAv75+nf26q/J6YSjlpu7oZJtusRfK8p910iQa+Kh+MucYtNFOfbJ4zkC0EZ/dNkr34RoMLFxViN6J/HtSlc75007iFcK4fVuvnwzawOtqNAV4XvmSIzaX4BCpAjCQDlk6sZ7Ybs/8kv+j+935G/6th0jzr3z0JfUMi7k729Mj57qe1VdNR2Hq3/5IEvZWDolQyzWOal6TfTjGGoUq2x14zcodRZjrB4/nG4hGHXnBb/YUNmZd2vQNCTrvnej/hDyJiF77G8EPkrEEgxgowWWtpNs737x+ftrHvs+1r0+aB72vXpma+Hf+bk7ujeatdM3GyzM1lpL8HCY6nboF+myjDGwppOv+ZkxM/KXIbyG3JzkEypsoYM0ODWdCNJilBwHJ7RxDV27eDo+2hY7QKBWIXvsawSLoZjUSMFUCccCjN4ZNn/60+Xvp9v4+9vfVpbOODdE8+7iaMu+EqyljD3IgfYihvghBQ1s+BdRJi6m4WkAvjIKjUOpcdRXLFuhPzXJ14tDakHTscls4ibKl82CYn+N60+k0qiKNnF2IWvsYwtUWahpIqQIxzHYU05w9tW3a/sj1UszZ/d3cmDZc929MnaY5Ze9rBk8Np9/jlNSFISAxyx6fBnaOlCaNkn2h5b7mUC/XoMLVTIiWqMAVhM1gkEm0Vd9PfqzB7rCkNVeXiIIRhdRhwuyjaDmIYS86waNvIGANFjOphCInLOuvxhfzfPXzkvGevPo/reMrmPCUl5XuwbNHF12tVLM678mhJW3h7KuSMJxe/4MjoKe76aH5P+2jdcnt+P+BIHIyFPinq2cy33F68qr3a+h1sYuueYzSFh6QoqkABYha+xmit36DXTFSAGIPPzc/r97aurk+ePZv92355myfftgf7p50kqXkymZiwOdR/opOc75Wsx2XyIYx6ffpuFDPf0YSKLJD7AFgKAfqsomsdSqBhOPK4ZYmb/8YSXzCHfVtE5YeBNLXnTB+HTQokYhe+ZOjyo9OhAsQowdj9c+zh2Vcv/rFcfnj21onpH/0mpz7NtrHr7jxedPCDyDDuEeX9jjlamrfclnoT2dE8MH/qvpPo9gbf+OlantMK4YlGRq4QjgfrzKfORun1aa8ooJ5uYeQtw2HbM72jPg9iF77GMN6WeuqZoALE2NZiTr38d0a/qS82bwWJl+3tmt38z+7nO6O2ccI4N9+jtk+tk/XEF+N03HN2M5kKFX2og6NNv5W7hJ82kgc3+Hlo0rNLVOQxkxSD+9qHcvNDnIgg6HrGcsfM/y2mqRliGL7GsC2br9EOxBgxR2nofy2lfZi//vDl/v3eWd5F888QXlpn+9HbKZqPgoRfduo8+OqIVVhTWyo6/iJiwP7T/zeSYNLU3ZpoiG0UctTq25aWaYeMz16WjFmtC3C7lOavVoQ5+nCKAl4X6RmN0Sz6QI8VoAIgB+2DpR2ekX62jT7t81h32vb5kfnLYbtpjm2tadu4ur0+e6KG796NkU72xjaBuNF+VKnZTgCWbOKUsmfnt3Upylqjt+SnEOlGlLIuFC9SerMQwzLKbefXeB4T8walOI/crABiF77G0IaXUI3OJMZYZ8llmO+8vOhs/OzD13bt5cV/j6+bufflTrq9cSYM9n4VYlF4saMcgrAagv7eAaZh02FqzxdXObCNEbaswwBe7q2RMFHM94onIRhCnMjCr6Pols7k2LbLnvMtOvCHxAhiF77OMM2hmUCMUdRvm/o7pTf5Kc2n2Wu7156/XYuj5fTB3lWn51DQh+ca+vKWfJZEzhnCwJdgLg+xnCQ9ji6g4rzkGruUcPbl0zep7NCPr4EQjt6lU7iKubx3T4NyuZFT3QiVvBj+OudVvgReFz5kaMv1KwAVIEaMVt3VF6lfz9ePX5l8vBqPSs/fq1F3dubzmaP71sl4qhPd3W/rraSuxBCtXFdfCIUtvG7OvVFBpGfhMruM+Xn+4KC8Ixl8rnuPJfApfMyI+f5E8TrsnMSt7ARx5YU0Mac3YhdLxpBt0SUtbnEECWAAAHFlfO9Yh5SvfNZ/T79a/W2fT/qeTp30Tdr07Tvl5k0eTnf9/iqvxeQikt+edI7qEO7WaOhps1baNwTZTww/pPOkG2Q9adV7gVCrSqL13Sd+vNxUh7MwY3FOApT9gLTXkMiwTh04+C0BXhc+ZFicy0vGoiDG6CUnE8m/9tsufTmj/dqY8dXh49tfezGZfHou/XtHN5cOvn7l2cLfvWJvznq2naD0Byy0OG0kz47uhgmBHSwsiE5TBnny2cgpSQs670BCqn+vfFhgaz54KrLyGZNzA7Zy8cIKYldchsESMKubmBD9WKtFrBMf548v+v8zmW5v7RXjmqlGyrbE3mFz8iY5/rQtFqI19Nf4QWWK2LYo1S3/xh3DGeqU7gpeBE3Bm2quOWvd77KZEhBd5D2+dcKBcSvulXrgnQUxsD4FRAwTQ2FyVCtiF77GICtLK8FDBbQKUAFGYUif4rbjtdT8/Pb58/B2s9/0vt0Da0v/k7XE7bPpIXHSKYlhuLkk+bPnYVCfXuvttho32tuQtF+LMukdaWYygB/YVKZ0CixFNNGLmyc94TpPzoYOriZ14yDtTJlFntiVA2IXS8YwtdK6GAGxUkDU0Gm9faeXqbtTnUvtU+rmg9OXb0frlcs3j0Z5jK+uluTvTFu3XLgQbbyFMEj+JyE+zv0eLgENJS9FzZluDxhwv6aYk/4U72PKTpDD459uRLx32ISYKASV1DolZVFOpQMTYhe+ZNyZAAwAIMamt3YmfsY2Y8I+P36/dvng88/ux56bns7bYR/PnwY9WFzir1E2lhRLiPObFG/71rNoMRLy9q7Ty/caZ/20bw9NhB2JIj8Tl6RHiXz2DsJ6HY8k6RXVKFAe21mv4tPGeSg67JH0M2IXvs6YG7RKWRWbgBhjOROk+Xm+P+PnxPUtfX/nlAdvbHb7PBsm36ecdJ7Nl3ToKV2KdOnrFOU1quvRFSos9wnN3nFOQA/ncW/xzDQ9vBw59ParWKW6uQd2FUUeyEaBbJRItcawRsLc92Y5MmIWvuahbXKm2UCMau+MljRpvri0tn/r9S/f6TG/Uv+8t+iBbjW2q3XifJe+J7zRGDTdHW4pTbyRT7uLpL1KwzJPXAhri/wpirS1nTANjkL2zo5aO4WVST6dvw1GkT/dFfkmIB37F4h6pgRiF77G0PZ2OBBjrLm+NI2Zp/8eeW53/esHDyf6dJ8u/3TFbs/opyeWZTi85vb6XsdBBgfPPNs5a7v1NdAqZ+R2FehymkM9m+atn2kz3xsOwxZmdHGVEBzE5if5uu4D2M67mGykwklRvOUbBk9nZ1MAAACXAAAAAAAAcETxRQUAAADt8vzOJmZsa2tsa2tua3FtbW5xampua2xvb250anpubW9wbG9ub25ya2hxYhi+xuCHkFOTqADRb7ravTSf2US/X5/Y6GPNf9L6+671Vr9oej3dMZLfKR2NtVTQZJw/xmEENU1LsQnBPrDpOTmncGOkj01rZqE6wekhZPo1qho6GJwEKZNzArlcs40FvLlzxqwAXhfJGSdcEUAFiJG8zEx2Pr02sWZx8+Vr/3/Uh+dTl35cRVI6fePocI9oW6arPX9bz/ZGDCsvAzLWh2MN03PCwAEXhIa3Q9teXig8zppusR/5ZnM3Sq/hUxQNN6vTsNQn1Tii7qLtH6LO6VEFYha+9BA/CqmBChBjzGcH5vT1+ztvV/vduX78yYvf+5N73cvT9kmZYZEZ3d7I7M1imJoYVoIlDozLXmNOAqR+qMKnWEnPpRZ8donmQzK6upqYNoQZKR8kVy3TUH+lG/i6bko9ZYpDSNxc+ARiFz7OA459gIsOYoyi0B5VOhped1P7yoS/99v+vP/BYH+ydzrj9OeJxHWSnL2DTDFKuWc85CqJkjIn5UPgWPc9M72U5S+TjHvzXSEiSYmSxYcC+1TsTdsOj6+ptNozwzj3hyBRgKKmcIpWAGIXvmSw5Ng9oALEqEnf3+nON69MpvycmZhx/PJecvfpkG6vJsdmTztLsjssyd7WRv/anuT1wXTtLTVRmtQhwscqCntRhhs/lTuDOsl4jDodyQPbRPygqTw3CYM3OXFWro9W4SWnAzuRQrjXYGJWXMRgsJ45G1AbIFYA5qqT9/XL8/8/fbW/df+L/fCw+UB8Or8xW5o4+X7jI24bGPpUNJLJxNrKFc9cmhuleS/HdCmVu1ox2B6nncfeJqgQiteRKQNw5Mh3OlWgxc4kKhZB2P64VhfyeI4MYhi+7mFxpTcwC9GPchZt88HPVfKiku9+vPb9QJ2/8tLYOvZr/6Z0J7b2hsvDCFk3wrrbGrput8Yx54SQZWLCmncywHuH3ZtYdDqZ+Kn7fcLP53Tm752j2HWdL5w6tjyHytQRS0KciTfK9BNiF77GsBpanzQQYyR5sbPEk813l23m45k/0z3b7E5//LGaTyQvwnBrPA7ngbuZ03/lggT+ln9uVs7t+zcpeac6hOJeXbKDW/NTUgvY1DyngumnuURkcTqoB4wa3czUz3XgKCCPH0Ke9BUKfkYTGV4XPmS4G7BQU4BYAaKnJnvqYtnS27379VcPvbOmn1/7kewNzZKanF+ttR4tz2Spn5WyK5hQrCXjFmWUjzqafrvJryOptwrv2yFtdMJxqJNf368uECVRoIUSPEdrl2+fiee2MpocbGWy4NxtYhdL5mFLhMh21ogVIAHUbtfmif2nW5ZTc+vzF7aPU88eDte+0z546EolfuT5xEiVbukqhW1CN1Q6P9nQthg72SsRTI97PzuFeDNrN2Wt4RWHgJwhRCdiIUMuLEDyCs7TxEqdq+DVSa1mTwXRiRSumwFiF77GsF/2eECMsa3tJKw9r7w/e3X31X//+cGMh7Z+/fraq83fzfwzX70yGcM61mD7MS99528Su9KGSTqFTg+KzCaGSI/D0ZxjstW9e2Q073C8h1NXp75oucgtnEZMTFop3FNLNqOATrbRZyICYhZ7iaGU+kNAjHHcEnL57M+9xORXD+1/3Jnv/rv0XGnHf/e1naDXRzvZbkBf5nEu152E5SBPP3hW9DLc1D5NNxTN4srfp/ChwiaEHJeukjqKxxdXjQmTMK2AX/Noi/zxJq9mGoHq4gkFmUqRBGIYS8bgatqmASpAjEa1xKeD8W599W7L7e+tnenPt4enNvfl6PlS2ufps3/STeYh0ZtM3E1Od0jWpH7FeAQdx/WXTrxGw5FKuHDT708m+ktwR6yCLxeQR8OSdLQRBer9GMIzuZwb11/TJNYKjXkAYhdL7gdk4CW7R0y6ChCjWYjN906b8fTmPVRmd/9dS59+67+2k3Z99p//eNafmWdnnfFha+zGZBzm/iazwaLxnJ9FYNS5oKuY8Ta6bxZqbKq8lnq0h8JrMoks12IPN7/DbJ6LFK0NMHL1rIZ7xZd9ptliF77GY8EFHA4xRkHq0W76j7ff61v3M3d863x9f8aWV+fvLxtnUdd3tr19khnt4bhZdBwKB3GqYztUFHOe8Entij2aK3uIq9O0fuOZy91rFqo4V74fgFYCybl8lorhur+hr56/Ks/HFqsAYhe+xrCf3dNBrAAx12lNjNJ8sdyk6s5D4y/61E2aJ5v3Yw2p0nNWa/Za3QqJWoUWz1x6cSqs1RvVc40FFXJFTP4Q47qDyNssyBo4UpeXcx/nkDxfptGXjoZY6ovHFhpTBmjvcMz1i6ZWBGIWvs449f9oI0BLAH4MsbMkfn79+d3KfJKcnfREPDw6vDl6cuR2e2/yTi6CDH3bWf3ssYYDlnGPOjuWYkb8W3qwyzpujLlL61fcalfrVLMytunNnrPWBL2X+KTDRMJ87DYHwYmNuOK2jfM/MXwAYhe+xkjDX5r+IMaYlxr69W1p5r9t7/ek7PxOWb9q/erD4/0Hhmyk9B4d7emaHraQB6A8gSKx5vJ8q1habywNRd6lP6UavRRe12nOSB827t5LSaxdcxC/6DTRGCRLjp1L9D0hzl5XoVjJVhFiF77OYMiRN6AxABJAjPN4ZSjz5yjPNKQzT2+/O1jTns/o/X85/H7He6cheHduZOZ54S0kRSLEmbnboCOrZ42Dw0ESauBRb7PlNTZQCrNm6ZM9/0y88BYOS45SM/nsPKOPcT0omqMbFJhHFgBeFz5kuC2DkgMVIMYlTtZWm2fnKV898PqX92wmbdMm+0/+vjhkPP/ZCYfXzXepoets0ZHXhKVXR94ohIP8OU5GHZWIcM5UseN9c1OKH2UnRw2Kw57hIcXvys/2V5a6jbiIosEf/EcLXrxNluU5hxVeFskZ931uVAdIoBMjalnk55OD/tevJH59KdNr6X++JXfrqMVmNbfoumqNUkJiPbVWS/rQKQkelm9/sJ2dO44Wh1I7i2xun64pm8OZ74y20H0WakCRm2k0zUx4hf6b5ZjhtLp0diOujw5wikaX5QViF0vGMMWbURpUgBh1t+VEfHutX+L7ah28f/n+yOz1+eFb+SwbStsJU1tHp31vXz+vja0h6R4frvoXIzQ8VGrbFl0mRzLls3X1T6Y445eun3Tuplm2nvcFW8KkIR5RQZCI8AwVIc4bb9MmlKsvE2IWvsZobqEiALEiIQFo61hv7ujZuz83nX+P75gPv72fvvazt+8xi/XYnB7bU9Pd0tIZKefqsal269QYyXiRdzFGjYZG7j5I0fkcdTQJQ35zspy3yhH35vwW/2/HHXp9PaTRwkW/cTGEv5JtfYqDb8w7x73sYhe+xnDdOs0CKkCMhtZ7ztK97Fd3Ng/++2rqZb+Z8x8PPrB7OTlRW/okUydl0oYaJ2rJmxO/tQ+pO+VZZkcLPs5ibXtq4qfDH+WaDPmwwb1MG7vQSGNd6lszZVva3S7KGUpm8baFk6fqCmIWS8ZgU9epAIYC9A4FJlQA1WGJa91k7+cvfv6YaTv6mXp65030ZmbKMDWxMteNxGVtaV7qXvJZ7+S67YUkTp4k7HetZdNWbsreXkvYGHLSzxrrN4ZlZCbHld4v53FvW5tsKfFx++XBfsPqqPSOfInopQp7XO/U9+bMYhdLtqGtsAPEWAEkqP5I8+nDi807F1v/SXf5yJfanUg8IBEZy7Bm+97xrswZ6fTQ3PD17She8CNvtJIdf7HIFzQfJZHX7fvjn29758nZ/tsw3usncSmxdn7aVSYsKOXDrjKjo9RhK9LTrnO+bQpiF77OsEQ5YBIgxihxLHrn62crWb1Nvtr3q+NHrj1Ne2f3cWL9YnX6d/3iTZiI4n40WDnevgOwYfeez5AzvBrNd5qdFoRZBJ38QU1Lrt5riKXP3vIcstuF+c1mJoJ/cr/5Gj2wzE/BIRrD/RA6YldcjmHztnx1tHggKUCsAKO8lhPtxSF/a+FPJ+3GZJpPb336PE8zaTNI8vnO6aZ+iwXZjUuFhO73umTZORve1dL1nNT43vvwtztCsmpyT06CEKqiwiQmDuLIe9J8Li7vDGspmEUL9fhsw07mcXoNXhY+ZLD+4awCKkAFiMiaHzm9dzCZYjNhuzUN59YH927/SbPfgq354HTrG0on9beZ6KpUOxkvRD9YevOlUerO7qxofS7hoz02Oz5Hr8IH2vr4pPGwnW6cZVvcwy+PS8CM6izRh+cyY0kLNqrSYVYOBGIXvu5hbvgBJYkK4PvhYNiZeH6nn6Y8e/O1sD9OPnmf/ti1tYem3tmqeXz1cHdtfrKEYdPlbDnJKqCNeDk/556LdC2JlMZkUbhVxRgJfu997W0m/jV9qq7DQ59vbwL7jNdwOefGvRFEM32Uh2IYS2SwwcigARWgAkStlHETnfvmvS+eP09//O3Zpx8/np7OO4fW1icT3YnNvXmP3h46e7PqLFom6q+supJ3bixDyy1a3K2DDn9pGQiRx/LOeud0UB6E0yuIUiN2gzoT4oJ7ThXRZDJVGgmu/HmUIGJXXR7j5ybirgADAFBHbePG119nu8mpfvbtv2drv358GHfChkW3XTLq6dBN1gS1Zp+0KFva+sSza93Obkpn7rLMdWT4ruO0LpJnvk/mqPW3kEmzoHM0i20v5DozA3UYBCa0NNdpeMN4wTrzPTETYha+zjB0dgs2nsaIMS7CodvbvtA/B8vslL/3HtgbX723CjYpvyxu5u606XtenF07brw0gO9FPt4Hn6/pekDz+tNtB3kYiQeJ22fSvFzJypmsh440EzQOBvmetndwGEQO7t7EgsZxPKdG6uo7p3IFXlfQYxhAneygAsRY2W9fmZ1+693L9x+PbSYff776T3fZND69P1vrPNizt5tedV6el+nuU6Mt6x0NJal321viyoP3FMQ6RAF2bgCv/OzOLXCBrn3Yx0Ec2qM+izybHXiN3VpF1pHQw1jKc4dhkKxiF0tkMGIhTQUkgAoQhPPclXXjof9P7thcWb98JW/bYjyxrP+dp4rNybIzWs9mSufNkhzinMO74yFcNfO67/3ItRuf1YrA5mVwq7uOTWggDznr06sYztzny6xnuX+dXipCMrHY85XiqXj3WXScVM6xsb1iF77OcJtUBpEgxhjEmJA/Fz0px3Y+nLz+dHqe8t1JpNmJ81dGy+nj7nxKqf65/N+vwoI7tPKZf+56yEHHBawDZsD68iMHmvydBiF8tx1UNjmsQdqZIvzUqqvJfefGK1l6FJsYddLpJIjsGF4XPmT42vLEkYgxmjzj5ubn6Mvfrz7WwbRh+D+nfecVZrXdbV5PBqqRnph8D/0chzBlxQ4xiHdov+NJoOF9bB6tQ6gULEc5eJdZM/W9mJrecxp6aio3oTKlYg+8L1z35IFn4nUZgoEJYhhLzmCRZtEBhYZYoSFK6c2278lN+9+fd9fma92N7Rcfe2ZdDPcn+w1pk327vWUmUp5a9d2pWCuG1WSjG/MVEP72UnCvg7CAwz6b05aRtt/lv75M5PeA+J42l3oZilfVU49yG7K9nS6ks/bWes5IVQFPZ2dTAAAAvQAAAAAAAHBE8UUGAAAAFvE3iiZucGptcGpqbHBtc290bHJudHZvbmZrbnBrbXJocWxyb3Nxbm52Z2IXS+7RVZPDKqjAiVETaj3pf42rz4JZn9pO+u/urF2/87Pzr632PJ1oQyKei/Vg7pc3hR/Nw+O+xAeVKSInOAEPFz/QSrpfWZe16f4QZ2cI8X6rdK3hcZrH3bycT7q6/RmkQ+yBXSUOwyZq6EsBYha+ZNy/WQNIADGqbDVuXm75dJH856floc8fbA6mXztiy03nFOOiPeXaWjd0uuO2Wron4Twl4ZFNn3/Orv62+MtE28GreSLIgusdNS7382zvtZMCkfjzj1Y10bnidXAzy7kk8BczfQuIrSnTB2++AWIWvuZh8YAWTFsgxpjYr+SpPHv5rPthJ72dHNx6uSVdXXv/7m+zTcpOp468r+R6HnDRMDsOUmMUBU6TtgluGVGn+lRZTjd4xfQQWdTKnsWZNwntpcm9pVtA1Wvl5aetp4vcDtXqJvjOuQFiFr7u8ebmLAAVwI/zlQ/rb7dSbGut+hn/Lg8d3r75derUs2dX404+1n+key2L7S4zUh4OJ4M5ylFQPb2PBmXfi4Qer8cefLEdBTqsFPwVvtn3OqNm8n8Jk8C0oQb2z6VPspCQuxNlhHMdNl8KYhdLxqCnpUYBYoyE+HF9Yu/qs+1fPDi18+Wfx+S/Np9vjSzW54tt4rTX7rt151zt+e9iGXdiuOa8c2n3y+CTFyJ1r4duLrAtyUXbJE5HA08XMpFHtcM5Xbq31vWP6uQFTfYlUY5dMp4LwpKHwZ+bAmIXvsZw41cGH4gxlu6c7v5IPPs+lmZ3lS8nf199u9cxjvrsD+u71tSE+aYWO4XoH09UK61/XfZ1IO921jos81CUQ8uYV5I7Pkto0H5Mez+FoqF0Wd6dibU1enIYCiESC6mkuyyIPpYbEFNiF77GsGXL0IMaDzFGkjJOv/nx3Rdfv+NXetm9efZ0P+3o0MdVgjYrtLQ2buJpxXgUSkI9eME8Hk6ZtzW+mzxO7fUyqeE4Pxm0hwO7stiBDhRbBd8XSH0zICi4J1Lm8wwSdeX4iV0zlqICYha+5nGi9QH+QIyxtb1987tn/v/tbGN/ar99P+XSx74vD+p03LcrE7/7Ras4fPKWts8y3tkqXT2QMqzNiZveO1/wgi6+j0tJ4F38tCHnwiwgYF/jUzQTPT04IYOP5etoh2fjVIjfCUVcei4ZYhe+zrDIVkPtNnICYoxiHHR8dPDPK4ePXm+3/90Z/tzPaV9PvmqunWydmryklPOXNZ7j8ppCGOphuhBenOQCHKxd2IcjipzonWYr+XG718XjGZ9D74LwYusCHUkflmiI8XSzujNmf2sfbh2dSQQOE2IXvmQw0IA5O5AAYgyb4pNfbeorMeVhc/bZrNM+rxxvV6z7lkspre89QzRJ69Rub5fvEM46kGfDJnOjf03D+FCOELHN+YJ4kuqGL69dnfDIpUdkMj2P9lUyVcMeQ5YuPq8sSXkUdAcg0CaHDQZiF0v0mBbZ4lwdVIAEoAHIUTbbi4O06Z98+sJ+meztvZU4/0o7exefUvNi3bL/4MRyMxIfLaP8+FkNx7u/nlqG3Ta5po4Vem8k7gypbae+827vPCL2lPc4izQ8pdo5P23Dbh62I6I3/4TMZMtrPavcP/FAYhdL7UFl6z7qrtRBAoixSdRD7+v7avLDzWjrFjs/bLslTaV/cfjSyb1byb43ehJc8jtLn7XcK1FWAz6WNr/qViOw3siwG4lo7PHkJIpmvlsjMSZZaUyFE2tKfe4Dzrlco7HZVW74A1eOKtoWRvYBYhdLzpC9Lek0oAIkeEQjW/qd2fxnfPJjt/e37P6y63Nz3KYbVy019Zfng2dW67leO5VO3dqxLvfDQaoYmuyM++YvujVx4B4bWCbk9+UkAh9vfA53j0NfWO0RCk/PHj1bSRgfk5AjCmsHp3XFQcdax7mDPQFiF77GMK3ODrNTAMRosJF4f3D5A76td8c29p5/nc6S9kzrZ7/46hZyjKaR9i30dPyMvaRbFyPi/d6vfHt4L3MF5h/CRWzSXOlpgYt0wsC+NP7GCTV5gomq1eqtXyI/ythsZ4L5gmJ7CbOaQgViFr7GsHRdLd9BFxNAlJEc2tt+7HF946zn5K1vsrf3zvqtHhni6My8fP1E5paes515kQf7lNVt92jZbxJ5+PYpWNOBavFIRbWNkQm55I+nMLcJ0yOX4T+jMFR0FB+tUBViB3PO20zWpIEsmdswQ8TsNhFiFr5kyEq2CkAFqABRUvXdjN21208T/+x+Ml9azeXW8d7Rl4meahYZrWzO0hkTqScnGyxnQ2hWA4x5uB+yvl5DBX+c64NoeOJYeI1LugjUr2ntOWTm400QZ8JGYYs8qGc1ZBwikNKqkJZQR6uLL2IXS8boBuYitgMMACBWgK6QrLQ76a7NntX++vuJxxlHJ7q7x8527Lie+8qxTu/oh5wcTjOXoU2QJ2ym87p/r2buiei8I3k9m009UTn93hgr5ztLwk1yWDZ2uc5IIqdwJhcPs6X88ObaL1TaMqWhP0tvJ3wDYhdL5sEo933XgHUAQANEldD3jnHlbJV4er75dXL7vQfv3Lryd3LjV/LGepEPbcj2mBj7pK4bqzOmTmLlet+g5cLaU/Oe3mycL+9vx4mTvdPk9Hhjw32rJxHzRG4oykcXk3lo50Wh7MEJm4/RBD/OZquIh+whBmIXvsZw2drKAQkgxlrbuZt+7/2L/vsPjT8vKT/1eOJpnHzQOuPtYgnDk4m/iWUJq7xFUpblPIyeCeNLwv69wzGN0UY/T7hlMPch5W/mlC5cWjtBB8393hfVQolQEKWQbOsX57jdYJvTA09j5tSPBmKXRo7Bco8vFBJABYhZU/v0fljdmZwfv9ck3jma6Hz6Y+0+tGO8GK2eBB/VGhstZeMlPl/27FYdktns6TFPX5XY0/qd9nwUafVcOQ0jXyZGYrEmHqpKkGq47ag1HNixVOyrkU2C1MODoHia1bMAYha+pKL8qosxVtd63Vie7qU/dOzq9odTj7yjz4s+fQ1b0LtwOaooIAwpHNa8jErePJ7o0zfUyWe69fFUGQ8fa3tixaYJp2AMmJoFMUZn6hV+MrZCLdEP+Z4vY2EYdwQzk/PMKmpuYldchsEP3m5ATBBjxBwn9uyO+IOp29++eprYS7/936d1rVMHO+df7siduzKG4/DvkMF1EqrO07goTvxZ8z3c3BP1LhErbFeH1eIWqOGKlNQooP6aGTphdxRTYCwmXrvML3F+qYJL0flcPABiF77OEIsOHGUxoMRYAdz6zFM2Zv56dtrv6XQ+7TM66T1lK7Ok/8fTxN8fTc/cHFX+WB2N2qQV/4LJhetS8NmF5f2623/LHfkpX7ySL0iHCk9S5PSkL3FKY06uss0irdsxO5QRPiKVzJl6neUBc2IXvsZgkV9UB8QYjXHqek57ljq6snHstT+b1ktbdzcvXZmYudF7aj7QLkX/FPZ8nMbiw7+yg9u7Qw6y/D2cwuDFqHm8jQlhCjp+uXY4hJGxsB21R1Evaaxo3ffGvTfMs7KiPRW6GmEMREdRRedDCQliF77G8LSvdQpijD4/O2w5GD2c7uqX2/Zvvpz98NHjvVcG1v9pQ5qd57upJW2ZfR94MO8pusFlnDOtDO/XZRiU2mXEgqpjLmH1tuhtuJ9L1QNEnvYyYvCsxl75rVx5LA4QtgM5b4ooZWLnB14XPsbw29o0ARUgRoLFGL3b/Ur2t4anj6MtX6TZfLJ3yVqGne/Z6MGq6xNT3SjxSX6/G0/X6+jSLB7DpUeSxLquOJ6eOCgHfP7NJ74KJJTvFvbIF3NnkQoSTwV/Xw/+LmDdlm6cdzpytA/CIwJiF77GoC3hxlM+iDEBxLnOh7S3Lo72/3maPhzq101vZ701nG/+27196cw8O5Q0c+dTDaYlmKmryCLl1OE+CjFrCZ7+8vWvRAbdCNfz43y7IspDYOI9sE45F6PIVqJVwlfsPQpp/cpVaCd1vCMXolOkOAJiFr7mYTc3vlpAI8Y4kpszm9H550T48tOfl9PnT9+1FLkyOfb87nFjYj8pH4fIvlOBXVL0AkIXzmrUE2KOggbPriF3TtbUzlWbUmkOZ7FETt4Ovew8ZKG5RftqHGozkz0ONNXbXn5qEV4XvmRM96sEUgWIkdVJ3Ptv+uBnn5f2D9t/mO9fXZ+Is5M5GbbMWOtTof84dA5Pn7anIbm2tOSYBKoow5BjfdSvQV3FRai9y8c78bdTvAbMCcLgvb6ndCKn85v2rG3J4hFPYxQnmtcwWx5NgsgsdSsBYhe+ZOTZhMxQTBUgRj21Cf/tvP93o7fe75+kTXx10u+vmdLd/D6Zm4l+0ermznjkdilBdIga9Jreva9bHj7BPnMq/1KEB7RAN9JS0WtKr3YIktlETjQKZASXB6fuOghxdKqQ8kHCy9G0NKAAYhe+xugjB+aAKIAKEGPibrKZ/ac2nm2fetx6vO/42t3+g+XprfPRPDkx7sh4at+6nTyeT+y8m0+OhmpIj2XHGViVi9Ylf3lgXK9v98nqMnQseBmMFXH1wV9dL7v1OtGwzJ+01T6UhrXl9pyHK47F8z0BXhfJGfRx+AcGABCjBNqu5d7VS8f/OdtqbE3//e7a20PW023mrU4lQ7F9XsZl63o2tRNJ+vfI4thb7xiTbWfU9vx5bGIf9PxmpOsYPGS03Mh3rHVyNXwZKSL2P1v56xCvi0iYSzqPUOdP47ZtWpgDYhdLxtB/04zsDZgJAMQ4dm0nNsnvyze3vr67/+zS/pf3erZehp0t3enl53xy7fBiNzTrExK9q8OjhdX5chBXWGR0tUVPfufqVM9yN7ROn546j3A+ih5BfChLBLa6dy4ovV9Gd1gaCqUQyJM5r1IVU9exGmIXS844lcKmRA0kgBgT2jl9+ix5fUn7s+8ZR58t73pPjqaeLpd+rPaeGc+V450zYTlssc6HVLf4Ti56vS3/TrKe/k7hoOtFeXBfrkfu5fQcnm/yOnt6HovOk6Y/ZqBmH7HyHF2urMQrAeJkcZXOG20EYhe+xiDOUMEYYgWIUfbyMfnvlev/pn3t8Zbt7PQ7s3Wn9/G/v7fWkiMxO6HqZ9a15FLaPdszOP788hbs3aKl/7kATy7gvMnjZbWDH8h1jHiauSMM/j46GOTGodi2ugfSTGVktNpWoxPJG1VviAheFz5ktN2m/ktABYixwnLwTr8fTnvnwfj+y8tXjEs91yX1Vu3M0L311XK62RM6RqITV/gn8yzsQfxFLWq5k48pmnt4Jv4fzYSN9Ms4fPL2EgeEMZ2MgwY9wKvZzeOUEr4v3gGJaLZ3R8spyU+bfGIXvsYwaKnWlh0JKkAFqABteGvDy9ftU28fsussX/lOz///f7XtfE1kcn/vnlji+nRyIu8kxy21e2fnp5hiy5oZOxM+NsyD6j+f7Qwd6yQTHLjZsny4oaPj3XyebTlfOJdw4spz30uNqlaZuUTHrptDzBGZSQ1iF77GePV1ooEYo89HOWXi082n786VnrujLNtP85drbmvUzd1O9c0OgjAeLrX25QTfzXChvj3XXwKp926L4QBKC2GBkCJz3OUlZOV5mfuD6RJIKiYaDDcx4ZBRxg+p7B48+hxRuHrGT2dnUwAEFMgAAAAAAABwRPFFBwAAAOp7PcwMZmlkdnJtcWtwcWwhXhceGd1o9YWSQIlR7VqJx8+XuskHjkzYzHo9bYqovFo945OTtM+u6q/JpC8lMvdo+aBYQOznGNpML7w2HGF3HrlhyO7rmcmJYMSPIBfRxuZxPEoa9kspv8KKSmrJ1E1cFtA5wi0BYlbcZoNmiVMISYxWWckwNX9xfLPPRbj9r9utvdxy9/avrU+fzrg2c/aYk2hwtwiEfc1hi4mkQ9IUT3qOa6fXOrqCIyYnb58YY22pE/iBcf9KthrMQ6rWGbOoRxeniBzdmjsuRM8vIpMqYhi+xnBrLTE5frQuOVxs253x7M+l6xfHx3Z7dkdn/kpZ9MiefhgNP9+3pR62XRahQeR1k/NhsCfZ3mpnJTkp0kDgrkmn8npgcmtOaSnftqatd8wKw0FO55TnqyiaX2nOM6UDYmIXS84wZ/kYSVUjASTQiF0fnu4eTM3q/9+PBz7N6jveO3T7lXRT/9Fr+bjxfLK3c6kt1tEoDj6yGhdvcSKXBD+zPp4k345astarnU1Xd/COpk3d7qZjuRGGhcV2s/CS9al8T6Rw8J5tKATbDUWSiZMcd+8d2AFiF77GeFYlxiaoABUghrPVKvjl5Pnb8Zknhx6++vRa2H3yleX7wdUqr/UOZvckTe72n9RxT7aYfr0Sa3u9p36qb+sTyzBRmSOaRX6pK/fHWgPzyYvXcupTYnfDQlcPPIxH9DAhS/GYFx7x4baOoZDrjABiF77O0FN10w0AxBiDeFjrhLRbrl0Yy4frH3WmPPhFuq3WPoPFmEjzckaUO9fj1BfDHONud/zZ6SzfHirTFkfO16d0XahaGeGbuc3Niu3RWa42IeSZVkiR7zGy3ydp8JIZulhT2C1qPWOq3iMEYha+zjDLD37rdMQBACQAzBPL+sNfHtv2OXlk++z3X3yxZfbT5ev9trb1U8U+/jStBtMvgom+JZmbhlwzxY0yW2g67eMQEhJqfBoWd8Po2JuYQfi9QP4097lMQtuC45tphVquxoag8xGIOY+xcLTn7gNiF77GULRWAKoGxNh22tqPe78+/Hv0eEi/nKyV/phMbPdaje7tmYwsd+vL7szU5XILaXuSY6n2eFB3nnI8QxSGabYWGwb5USiwRquYrTdwihSDwtxGTyx9gwnTpeDyHSRzC4fkSj6+ErYwAV4X6Rn332LjRQADAEgAcWge+E675Z/4/j/bVy976mNvsPzwg9zy6Xw87z7t2/1jOdk7SCYv6WLMPdp01k5Dp93YjXKr5SYbfzwzis3VprVghmdNysqlQi5djuSZYJrDiTAW3dMsGBVJnHWRhqH1GlNiFr7GmOU2uYw9MAAAdYwd1remnLbDT9e+Pl0sTy7bfJx18tRsYbxlKKvpKV1NCZN5SO7Mk4ndft22c7KjhpHySSVRDN+XnrDzx+6nplxD+NTygEqVvfAsrlLPDdtbIY9x6g9R0qP+3kyeNa1sPgRJAWYWy8tgqI/LdQMxRnI2pn+luXzw+jDD/kmfvrIt23zcv3/8fC2ROidP/hmbtnEhp+1mLW9x2EE3T30KfG9PYZ1FkrmzhdBf6iANcV3wi0P9JqpLytqodB2bchTLoqP0/CpSvdmPyDnn1iDTCmYCjwYwuQGcMAh8wzJQOQy/NKqLAWDr4ocvJ4XBdZy4Aw==',
            audioPlayer = new Audio(audiofile);
        _w.top.backNow = 0;
        audioPlayer.loop = true;
        _w.audioPlayer = audioPlayer;
        setInterval(function () {
            try {
                _w.jQuery.fn.viewer.Constructor.prototype.show = () => { };
            } catch (e) {
            }
        }, 1000);
        try {
            _w.unrivalScriptList.push('Fuck me please');
        } catch (e) {
            _w.unrivalScriptList = ['Fuck me please'];
        }
         function include_js(file, target) {
            var js;
            if (target == undefined) {
                target = self;
            }
            var html_doc = target.document.getElementsByTagName('head')[0];
            js = target.document.createElement('script');
            js.setAttribute('type', 'text/javascript');
            js.setAttribute('src', file);
            html_doc.appendChild(js);
        }
        //v1.1 已移除早期版本注入的第三方浏览器挖矿脚本（该版本会加载外部挖矿脚本并以多线程挖矿，与"不占资源"相悖且存在安全风险）
        function checkOffline() {
            let dleft = _d.getElementsByClassName('left');
            if (dleft.length == 1) {
                let img = dleft[0].getElementsByTagName('img');
                if (img.length == 1) {
                    if (img[0].src.indexOf('loading.gif') != -1) {
                        return true;
                    }
                }
            }
            return false;
        }
        setInterval(function () {
            if (checkOffline()) {
                setTimeout(function () {
                    if (checkOffline()) {
                        _l.reload();
                    }
                }, 10000)
            }
        }, 3000);
        _d.addEventListener('visibilitychange', function () {
            var c = 0;
            if (_w.top.backNow == 0) {
                _d.title = '⚠️请先激活挂机';
                return
            } else {
                _d.title = '学生学习页面';
            }
            if (_d.hidden) {
                audioPlayer.play();
                var timer = setInterval(function () {
                    if (c) {
                        _d.title = '🙈挂机中';
                        c = 0;
                    } else {
                        _d.title = '🙉挂机中';
                        c = 1;
                    }
                    if (!_d.hidden) {
                        clearInterval(timer);
                        _d.title = '学生学习页面';
                    }
                }, 1300);
            } else {
                audioPlayer.pause();
            }
        });
        _w.unrivalgetTeacherAjax = _w.getTeacherAjax;
        _w.getTeacherAjax = (courseid, classid, cid) => {
            if (cid == getQueryVariable('chapterId')) {
                return;
            }
            _w.top.unrivalPageRd = '';
            _w.unrivalgetTeacherAjax(courseid, classid, cid);
        }
        if (disableMonitor == 1) {
            _w.appendChild = _w.Element.prototype.appendChild;
            _w.Element.prototype.appendChild = function () {
                try {
                    if (arguments[0].src.indexOf('detect.chaoxing.com') > 0) {
                        return;
                    }
                } catch (e) { }
                _w.appendChild.apply(this, arguments);
            };
        }

        _w.jump = false;
        setInterval(function () {
            if (getQueryVariable('mooc2') == '1') {
                let tabs = _d.getElementsByClassName('posCatalog_select');
                for (let i = 0, l = tabs.length; i < l; i++) {
                    let tabId = tabs[i].getAttribute('id');
                    if (tabId.indexOf('cur') >= 0 && tabs[i].getAttribute('class') == 'posCatalog_select') {
                        tabs[i].setAttribute('onclick', "getTeacherAjax('" + courseId + "','" + classId +
                            "','" + tabId.replace('cur', '') + "');");
                    }
                }
            } else {
                let h4s = _d.getElementsByTagName('h4'),
                    h5s = _d.getElementsByTagName('h5');
                for (let i = 0, l = h4s.length; i < l; i++) {
                    if (h4s[i].getAttribute('id').indexOf('cur') >= 0) {
                        h4s[i].setAttribute('onclick', "getTeacherAjax('" + courseId + "','" + classId +
                            "','" + h4s[i].getAttribute('id').replace('cur', '') + "');");
                    }
                }
                for (let i = 0, l = h5s.length; i < l; i++) {
                    if (h5s[i].getAttribute('id').indexOf('cur') >= 0) {
                        h5s[i].setAttribute('onclick', "getTeacherAjax('" + courseId + "','" + classId +
                            "','" + h5s[i].getAttribute('id').replace('cur', '') + "');");
                    }
                }
            }
        }, 1000);
        setInterval(function () {
            let but = null;
            if (_w.jump) {
                _w.jump = false;
                _w.top.unrivalDoneWorkId = '';
                _w.jjump = (rd) => {
                    if (rd != _w.top.unrivalPageRd) {
                        return;
                    }
                    try {
                        setTimeout(function () {
                            if (jumpType == 1) {
                                if (getQueryVariable('mooc2') == '1') {
                                    but = _d.getElementsByClassName(
                                        'jb_btn jb_btn_92 fs14 prev_next next');
                                } else {
                                    but = _d.getElementsByClassName('orientationright');
                                }
                                try {
                                    setTimeout(function () {
                                        if (rd != _w.top.unrivalPageRd) {
                                            return;
                                        }
                                        but[0].click();
                                    }, 2000);
                                } catch (e) { }
                                return;
                            }
                            if (getQueryVariable('mooc2') == '1') {
                                let ul = _d.getElementsByClassName('prev_ul')[0],
                                    lis = ul.getElementsByTagName('li');
                                for (let i = 0, l = lis.length; i < l; i++) {
                                    if (lis[i].getAttribute('class') == 'active') {
                                        if (i + 1 >= l) {
                                            break;
                                        } else {
                                            try {
                                                lis[i + 1].click();
                                            } catch (e) { }
                                            return;
                                        }
                                    }
                                }
                                let tabs = _d.getElementsByClassName('posCatalog_select');
                                for (let i = 0, l = tabs.length; i < l; i++) {
                                    if (tabs[i].getAttribute('class') ==
                                        'posCatalog_select posCatalog_active') {
                                        while (i + 1 < tabs.length) {
                                            let nextTab = tabs[i + 1];
                                            if ((nextTab.innerHTML.includes(
                                                'icon_Completed prevTips') && _w.top
                                                    .unrivalReviewMode == '0') || nextTab
                                                        .innerHTML.includes(
                                                            'catalog_points_er prevTips')) {
                                                i++;
                                                continue;
                                            }
                                            if (nextTab.id.indexOf('cur') < 0) {
                                                i++;
                                                continue;
                                            }
                                            let clickF = setInterval(function () {
                                                if (rd != _w.top.unrivalPageRd) {
                                                    clearInterval(clickF);
                                                    return;
                                                }
                                                nextTab.click();
                                            }, 2000);
                                            break;
                                        }
                                        break;
                                    }
                                }
                            } else {
                                let div = _d.getElementsByClassName('tabtags')[0],
                                    spans = div.getElementsByTagName('span');
                                for (let i = 0, l = spans.length; i < l; i++) {
                                    if (spans[i].getAttribute('class').indexOf('currents') >=
                                        0) {
                                        if (i + 1 == l) {
                                            break;
                                        } else {
                                            try {
                                                spans[i + 1].click();
                                            } catch (e) { }
                                            return;
                                        }
                                    }
                                }
                                let tabs = _d.getElementsByTagName('span'),
                                    newTabs = [];
                                for (let i = 0, l = tabs.length; i < l; i++) {
                                    if (tabs[i].getAttribute('style') != null && tabs[i]
                                        .getAttribute('style').indexOf(
                                            'cursor:pointer;height:18px;') >= 0) {
                                        newTabs.push(tabs[i]);
                                    }
                                }
                                tabs = newTabs;
                                for (let i = 0, l = tabs.length; i < l; i++) {
                                    if (tabs[i].parentNode.getAttribute('class') ==
                                        'currents') {
                                        while (i + 1 < tabs.length) {
                                            let nextTab = tabs[i + 1].parentNode;
                                            if ((nextTab.innerHTML.includes(
                                                'roundpoint  blue') && _w.top
                                                    .unrivalReviewMode == '0') || nextTab
                                                        .innerHTML.includes('roundpointStudent  lock')
                                            ) {
                                                i++;
                                                continue;
                                            }
                                            if (nextTab.id.indexOf('cur') < 0) {
                                                i++;
                                                continue;
                                            }
                                            let clickF = setInterval(function () {
                                                if (rd != _w.top.unrivalPageRd) {
                                                    clearInterval(clickF);
                                                    return;
                                                }
                                                nextTab.click();
                                            }, 2000);
                                            break;
                                        }
                                        break;
                                    }
                                }
                            }
                        }, 2000);
                    } catch (e) { }
                }
                _w.onReadComplete1();
                setTimeout('jjump("' + _w.top.unrivalPageRd + '")', 2856);
            }
        }, 200);
    } else if (_l.href.indexOf("work/phone/doHomeWork") > 0) {
        var wIdE = _d.getElementById('workLibraryId') || _d.getElementById('oldWorkId'),
            wid = wIdE.value;
        _w.top.unrivalWorkDone = false;
        _w.aalert = _w.alert;
        _w.alert = (msg) => {
            if (msg == '保存成功') {
                _w.top.unrivalDoneWorkId = getQueryVariable('workId');
                return;
            }
            aalert(msg);
        }
        if (_w.top.unrivalDoneWorkId == getQueryVariable('workId')) {
            _w.top.unrivalWorkDone = true;
            return;
        }
        _w.confirm = (msg) => {
            return true;
        }
        //v1.2：先还原超星加密字体，否则题干是乱码，题库与AI都答不了
        try {
            cxDecrypt.decrypt(0);
        } catch (e) {
            console.log(e);
        }
        var questionList = [],
            questionsElement = _d.getElementsByClassName('Py-mian1'),
            questionNum = questionsElement.length,
            totalQuestionNum = questionNum;
        for (let i = 0; i < questionNum; i++) {
            let questionElement = questionsElement[i],
                idElements = questionElement.getElementsByTagName('input'),
                questionId = '0',
                question = questionElement.getElementsByClassName('Py-m1-title fs16')[0].innerHTML;
                question = cxDecrypt.applyMapToText(question, cxDecrypt.getCharMap());
            question = handleImgs(question).replace(/(<([^>]+)>)/ig, '').replace(/[0-9]{1,3}.\[(.*?)\]/ig, '').replaceAll('\n',
                '').replace(/^\s+/ig, '').replace(/\s+$/ig, '');
            for (let z = 0, k = idElements.length; z < k; z++) {
                try {
                    if (idElements[z].getAttribute('name').indexOf('answer') >= 0) {
                        questionId = idElements[z].getAttribute('name').replace('type', '');
                        break;
                    }
                } catch (e) {
                    console.log(e);
                    continue;
                }
            }
            if (questionId == '0' || question == '') {
                continue;
            }
            typeE = questionElement.getElementsByTagName('input');
            if (typeE == null || typeE == []) {
                continue;
            }
            let typeN = 'fuckme';
            for (let g = 0, h = typeE.length; g < h; g++) {
                if (typeE[g].id == 'answertype' + questionId.replace('answer', '').replace('check', '')) {
                    typeN = typeE[g].value;
                    break;
                }
            }
            if (['0', '1', '3'].indexOf(typeN) < 0) {
                continue;
            }
            type = {
                '0': '单选题',
                '1': '多选题',
                '3': '判断题'
            }[typeN];
            let optionList = {
                length: 0
            };
            if (['单选题', '多选题'].indexOf(type) >= 0) {
                let answersElements = questionElement.getElementsByClassName('answerList')[0].getElementsByTagName(
                    'li');
                for (let x = 0, j = answersElements.length; x < j; x++) {
                    let optionE = answersElements[x],
                        optionTextE = trim(cxDecrypt.applyMapToText(optionE.innerHTML, cxDecrypt.getCharMap()).replace(/(^\s*)|(\s*$)/g, "")),
                        optionText = optionTextE.slice(1).replace(/(^\s*)|(\s*$)/g, ""),
                        optionValue = optionTextE.slice(0, 1),
                        optionId = optionE.getAttribute('id-param');
                    if (optionText == '') {
                        break;
                    }
                    optionList[optionText] = {
                        'id': optionId,
                        'value': optionValue
                    }
                    optionList.length++;
                }
                if (answersElements.length != optionList.length) {
                    continue;
                }
            }
            questionList.push({
                'question': question,
                'type': type,
                'questionid': questionId,
                'options': optionList
            });
        }
        var qu = null,
            nowTime = -2000,
            busyThread = questionList.length,
            autoQuestionNum = questionList.length, //v1.1：可自动作答(单选/多选/判断)的题目数，作为正确率分母，避免填空题等撑大分母导致永远达不到门槛
            ctOnload = function (res, quu) {
                busyThread -= 1;
                var ctResult = {
                    'code': -1,
                    'finalUrl': '',
                    'data': '未找到答案'
                };
                if (res) {
                    try {
                        var responseText = res.responseText,
                            ctResult = JSON.parse(responseText);
                    } catch (e) {
                        console.log(e);

                    }
                }
                try {
                    let choiceEs = _d.getElementsByTagName('li');
var ctCode = parseInt(ctResult['code'], 10);
                    if (isNaN(ctCode) || ctCode < 0) {
                        try {
                            if (ctResult['msg'] !== undefined) {
                                _w.top.unrivalWorkInfo = ctResult['msg'];
                            }
                        } catch (e) { }
                        //v1.1：负数码一律视为题库失败(-1=未收录，-2=接口流控)。原代码只判断-1，导致-2时把"触发流控限制"这句提示当成答案文本去匹配选项
                        //v1.11.3：失败分类 —— 只有「网络错误/超时」才计入熔断；
                        //   「未收录」是题库的正常结果（题库里就是没有这道题），不计失败；
                        //   「流控」由题库客户端内部退避重试，这里不再判失败。
                        var _v113msg = String(ctResult['msg'] || '');
                        if (_v113msg == '网络错误' || _v113msg == '请求超时') {
                            ctFail(_v113msg);
                        } else if (ctCode == -2) {
                            aiLog('[题库] 触发流控，已自动退避重试，仍未拿到答案', 'orange');
                        } else if (isNaN(ctCode)) {
                            ctFail('返回格式异常');
                        } else {
                            aiLog('[题库] 未收录该题（不计失败），转交 AI', 'orange');
                        }
                        //v1.9.0：删掉不可达的「备用题库」分支（开关硬编码为 0、面板无入口、服务器早已下线）。
                        //查题失败时直接降级到 AI。
                        aiDoWork(quu, true); //busyThread 已在 ctOnload 开头扣减过
                        return;
                    }
                    ctSuccess();
                    try {
                        var result = ctResult['data'];
                    } catch (e) {
                        _w.top.unrivalWorkInfo = '答案解析失败';
                        return;
                    }
                    _w.top.unrivalWorkInfo = '题目：' + quu['question'] + '：' + result;
                    //v1.11.3：题库答案 → 选项改成「打分制」（ctBank 统一处理）
                    //   · 单选题只取最高分那一个（修掉「一句话勾多个」）；
                    //   · 多选题按 '#' 分隔的多条答案陈述分别映射；
                    //   · 判断题走同义表（正确/对/√ ↔ 错误/错/×）；
                    //   · 匹配不上就走原来的随机兜底（【B】/【错】/全选）。
                    var _v113 = (typeof ctBank !== 'undefined' && ctBank) ?
                        ctBank.applyLearning(quu, result, { d: _d, log: aiLog }) : null;
                    if (_v113 && _v113.ok) {
                        questionNum -= 1;
                    } else if (quu['type'] === '判断题') {
                        if (randomDo == 1 && accuracy < 100) {
                            _w.top.unrivalWorkInfo = quu['question'] + '：未找到正确答案，自动选【错】';
                            for (let u = 0, k = choiceEs.length; u < k; u++) {
                                if (choiceEs[u].getElementsByTagName('em').length < 1) {
                                    continue;
                                }
                                if (choiceEs[u].getAttribute('val-param') ==
                                    'false' && choiceEs[u].getAttribute(
                                        'id-param') == quu['questionid'].replace(
                                            'answer', '')) {
                                    choiceEs[u].click();
                                    break;
                                }
                            }
                        }
                    } else if (quu['type'] === '多选题') {
                        if (randomDo == 1 && accuracy < 100) {
                            _w.top.unrivalWorkInfo = quu['question'] +
                                '：未找到正确答案，自动全选';
                            for (let y = 0, j = choiceEs.length; y <
                                j; y++) {
                                if (choiceEs[y].getAttribute('id-param') ==
                                    quu['questionid'].replace('answer',
                                        '')) {
                                    if (!choiceEs[y].getAttribute('class')
                                        .includes('cur')) {
                                        choiceEs[y].click();
                                    }
                                }
                            }
                        }
                    } else {
                        if (randomDo == 1 && accuracy < 100) {
                            _w.top.unrivalWorkInfo = quu['question'] +
                                '：未找到正确答案，自动选【B】';
                            for (let y = 0, j = choiceEs.length; y <
                                j; y++) {
                                if (choiceEs[y].getElementsByTagName(
                                    'em').length < 1) {
                                    continue;
                                }
                                if (choiceEs[y].getElementsByTagName(
                                    'em')[0].getAttribute('id-param') ==
                                    'B' && choiceEs[y]
                                        .getAttribute('id-param') == quu[
                                            'questionid'].replace('answer',
                                                '')) {
                                    if (!choiceEs[y].getAttribute('class')
                                        .includes('cur')) {
                                        choiceEs[y].click();
                                    }
                                    break;
                                }
                            }
                        }
                    }
                } catch (e) {
                    console.log(e);
                }
            }
        for (let i = 0, l = questionList.length; i < l; i++) {
            nowTime += parseInt(Math.random() * 2000 + 2500, 10);
            //v1.13.4：可选的节奏控制（默认关 → 追加 0，行为与上一版逐字等价）
            nowTime += (typeof window !== 'undefined' && window.unrivalGuardHooks) ? window.unrivalGuardHooks.extraDelay() : 0;
            setTimeout(function () {
                //v1.1：用块级变量保存当前题，避免异步回调读到被后续题目覆盖的共享 qu
                let quItem = questionList[i];
                qu = quItem;
                //v1.1：题库熔断中，直接交给AI，不再请求题库
                if (ctDisabled()) {
                    aiDoWork(quItem, false);
                    return;
                }
                //v1.11.3：改走多源免费题库客户端（icodef 主源 + 百度不挂科 + icodef 备用源）
                //   · 未收录不再算「失败」，只有网络错误/超时才计入熔断；
                //   · 流控由客户端内部退避重试，不再直接降级 AI；
                //   · 命中过的题目走缓存，同一题不再重复请求。
                try {
                    ctBank.ask(quItem['question'], quItem['type'], function (r) {
                        if (r && r.ok) {
                            ctOnload({ responseText: JSON.stringify({ code: 1, data: String(r.data) }) }, quItem);
                            return;
                        }
                        var _v113r = r || {};
                        var _v113msg = (_v113r.reason == 'error' || _v113r.reason == 'timeout') ? '网络错误' : '题库未收录';
                        ctOnload({ responseText: JSON.stringify({ code: -1, msg: _v113msg, data: '' }) }, quItem);
                    }, { id: (typeof wid !== 'undefined' ? wid : 1) });
                } catch (e) {
                    ctFail('题库客户端异常');
                    aiDoWork(quItem, false);
                }            }, nowTime);
        }
        //===== v1.8.1：章节测试「提交/保存」判定修正 =====
        // 【为什么要改】
        //   上游用「先取整再乘 100」的假正确率决定提交还是保存：
        //     Math.floor((totalQuestionNum - questionNum) / autoQuestionNum) * 100 >= accuracy
        //   · 它衡量的是「自动题答完了没有」，不是「答对了多少」（v1.1 改分母时留下的坑）；
        //   · Math.floor 把任何未完成状态压成 0 —— 只要还有自动题没答上，必然判成「不达标」；
        //   · 而「不达标」分支无条件 _w.top.jump = true 直接跳走，
        //     保存答案（_w.noSubmit()）又被同一个假判定的 > 0 挡掉
        //     ⇒ 既没保存也没提交，章节被直接丢过去，任务点永远不亮（3.2 实测）。
        //   触发时机是 busyThread 归零那一刻，而 busyThread 的记账与 questionNum 口径不一致，
        //   归零可能早于「最后一题点完」（3.2：第 2 题的 AI 答案 0.8 秒后才到，
        //   脚本却在这一秒判定结束并跳走了）。
        // 【怎么改】
        //   · 判定以 DOM 实况为准：选项 li 的 class 含 'cur' 才算这题答上了；
        //   · 还有题没答上 → 继续等（最多 60 秒，每 10 秒报一次进度），绝不提前跳走；
        //   · 等满 60 秒仍未答上的题，用兜底选项补齐，保证提交时没有空题；
        //   · 提交条件由假正确率换成「DOM 完成率 ≥ 正确率门槛」。
        var _workWaitTicks = 0;
        var _workAnswerStat = function () {
            var total = 0, done = 0, missing = [];
            try {
                var lis = _d.getElementsByTagName('li');
                for (var i = 0; i < questionList.length; i++) {
                    var qid = String(questionList[i]['questionid'] || '').replace('answer', '');
                    total++;
                    var hit = false;
                    for (var j = 0; j < lis.length; j++) {
                        if (String(lis[j].getAttribute('id-param') || '') == qid &&
                            String(lis[j].getAttribute('class') || '').indexOf('cur') >= 0) {
                            hit = true;
                            break;
                        }
                    }
                    if (hit) done++; else missing.push(questionList[i]);
                }
            } catch (e) { }
            return { total: total, done: done, missing: missing };
        };
        var _workFillFallback = function (missing) {
            try {
                var lis = _d.getElementsByTagName('li');
                for (var i = 0; i < missing.length; i++) {
                    var qid = String(missing[i]['questionid'] || '').replace('answer', '');
                    for (var j = 0; j < lis.length; j++) {
                        if (String(lis[j].getAttribute('id-param') || '') == qid &&
                            String(lis[j].getAttribute('class') || '').indexOf('cur') < 0) {
                            try { lis[j].click(); } catch (e1) { }
                            break;
                        }
                    }
                }
            } catch (e) { }
        };
        var workInterval = setInterval(function () {
            //v1.13.4：可选的「每日时长上限」——超过上限就停下并提示（默认关 → 不影响）
            if ((typeof window !== 'undefined' && window.unrivalGuardHooks) && window.unrivalGuardHooks.dailyHit()) {
                clearInterval(workInterval);
                try {
                    _w.top.unrivalWorkInfo = '已达成今日运行时长上限，自动停止本章节测验（设置里可调整）';
                    logs.addLog('[系统] 已达成今日运行时长上限，自动停止', 'red');
                } catch (e) { }
                return;
            }
            //v1.8.1：放宽成 > 0 —— 万一 busyThread 被重复扣成负数，不会永久卡住
            if (busyThread > 0) {
                return;
            }
            var _st = _workAnswerStat();
            if (_st.total > 0 && _st.done < _st.total) {
                _workWaitTicks++;
                if (_workWaitTicks <= 60) {
                    if (_workWaitTicks == 1 || _workWaitTicks % 10 == 0) {
                        _w.top.unrivalWorkInfo = '章节测试：还有 ' + (_st.total - _st.done) + ' 道题没作答（已答 ' + _st.done + '/' + _st.total + '），等答完再提交';
                    }
                    return;   //继续等，不清定时器、不跳走
                }
                //等太久了：兜底补齐空题，保证提交时没有空题
                _workFillFallback(_st.missing);
                _st = _workAnswerStat();
                _w.top.unrivalWorkInfo = '章节测试：有 ' + _st.missing.length + ' 道题迟迟没作答，已用兜底选项补齐后提交';
            }
            clearInterval(workInterval);
            //v1.8.1：完成率以 DOM 实况为准，不再用上游那套「先取整再乘100」的假正确率
            var _rate = (_st.total > 0) ? Math.floor(_st.done * 100 / _st.total) : 100;
            if (autoQuestionNum > 0 && _rate >= accuracy && _w.top
                .unrivalAutoSubmit == '1') {
                _w.top.unrivalDoneWorkId = getQueryVariable('workId');
                _w.top.unrivalWorkInfo = '正确率符合标准，已提交答案（完成度 ' + _rate + '%）';
                  setTimeout(function() {
                    submitCheckTimes();
                    escapeBlank()
                    submitAction()
                    //	setTimeout(function() {
                    //          document.querySelector(".cx_alert-blue").click()
                    //	}, parseInt(1000));
                }, parseInt(Math.random() * 2000 + 3000, 10));

} else if (_w.top.unrivalAutoSave == 1) {
    //v1.8.1：文案说清楚是「已答完但没到门槛 / 没开自动提交」；
    //  并把「跳走」挪到保存之后 —— 上游是「先 jump=true、2 秒后才保存」，
    //  两者抢跑，翻页常常把保存动作打断（章节就算答了也不会亮）。
    _w.top.unrivalWorkInfo = '章节测试已答完（完成度 ' + _rate + '%），未设置自动提交，已自动保存答案';
    if (autoQuestionNum > 0) {
        setTimeout(function () {
            _w.top.unrivalDoneWorkId = getQueryVariable('workId');
            _w.noSubmit();
            setTimeout(function () { try { _w.top.jump = true; } catch (e) { } }, 1500);
        }, 2000);
    } else {
        _w.top.jump = true;
    }
} else {
    _w.top.unrivalWorkInfo = '用户设置为不自动保存答案，请手动提交或保存作业';
}
		}, 1000);
	} else if (_l.href.includes('work/phone/selectWorkQuestionYiPiYue')) {
    _w.top.unrivalWorkDone = true;
    _w.top.unrivalDoneWorkId = getQueryVariable('workId');
} else if (_l.href.includes('stat2-ans.chaoxing.com/task/s/index')) {
    if (_w.top == _w) {
        return;
    }
    _d.getElementsByClassName('page-container studentStatistic')[0].setAttribute('class', 'studentStatistic');
    _d.getElementsByClassName('page-item item-task-list minHeight390')[0].remove();
    _d.getElementsByClassName('subNav clearfix')[0].remove();
    setInterval(function () {
        _l.reload();
    }, 90000);
} else if (_l.href.includes('passport2.') && _l.href.includes('login?refer=http') && autoLogin == 1) {
    if (!(/^1[3456789]\d{9}$/.test(phoneNumber))) {
        alert('自动登录的手机号填写错误，无法登陆')
        return;
    }
    if (password == '') {
        alert('未填写登录密码，无法登陆')
        return;
    }
    GM_xmlhttpRequest({
        method: "get",
        url: 'https://passport2-api.chaoxing.com/v11/loginregister?cx_xxt_passport=json&uname=' +
            phoneNumber + '&code=' + encodeURIComponent(password),
        onload: function (res) {
            try {
                let ispass = JSON.parse(res.responseText);
                if (ispass['status']) {
                    _l.href = decodeURIComponent(getQueryVariable('refer'));
                } else {
                    alert(ispass['mes']);
                }
            } catch (err) {
                console.log(res.responseText);
                alert('登陆失败');
            }
        },
        onerror: function (err) {
            alert('登陆错误');
        }
    });
} else if (_l.href.includes('unrivalxxtbackground')) {
    _d.getElementsByTagName("html")[0].innerHTML = UNRIVAL_PANEL_HTML;
    var logs = {
        "logArry": [],
        "addLog": function (str, color = "black") {
            if (this.logArry.length >= 50) {
                this.logArry.splice(0, 1);
            }
            var nowTime = new Date(),
                nowHour = (Array(2).join(0) + nowTime.getHours()).slice(-2),
                nowMin = (Array(2).join(0) + nowTime.getMinutes()).slice(-2),
                nowSec = (Array(2).join(0) + nowTime.getSeconds()).slice(-2),
                logElement = _d.getElementById('log'),
                logStr = "";
            this.logArry.push("<span style='color: " + color + "'>[" + nowHour + ":" + nowMin + ":" +
                nowSec + "] " + str + "</span>");
            for (let logI = 0, logLen = this.logArry.length; logI < logLen; logI++) {
                logStr += this.logArry[logI] + "<br>";
            }
            _d.getElementById('log').innerHTML = logStr;
            logElement.scrollTop = logElement.scrollHeight;
        }
    };
    logs.addLog('[系统] 本页面不必保持在最前端，后台会自动进行任务', 'green');
    setInterval(function () {
        //v1.11.2：原来每 2 分钟重复一次「此页面不必保持在最前端」→ 只保留开头那一条
        logs.addLog('[系统] 如想禁用后台刷视频功能，请关闭脚本并重启浏览器', 'blue');
    }, 120000)
    GM_addValueChangeListener('unrivalxxtbackgroundinfo', function (name, old_value, new_value, remote) {
        if (old_value != new_value) {
            logs.addLog(logSpec.tag(new_value, '系统'));
        }
    });
    setInterval(function () {
        if (Math.round(new Date() / 1000) - parseInt(GM_getValue('unrivalBackgroundVideoEnable', '6')) >
            15) {
            logs.addLog('[系统] 脚本可能运行异常：如页面无反应，请尝试重启脚本猫或重启浏览器');
        }
    }, 10000);
    var loopShow = () => {
        let jobList = GM_getValue('unrivalBackgroundList', '1');
        if (jobList == '1') {
            _d.getElementById('joblist').innerHTML = '请将“超星挂机小助手”升级到最新版并重启浏览器';
        } else {
            try {
                let jobHtml = '';
                for (let i = 0, l = jobList.length; i < l; i++) {
                    let status = '';
                    if (jobList[i]['done']) {
                        status = '已完成';
                    } else if (parseInt(jobList[i]['playTime']) > 0) {
                        status = '进行中';
                    } else {
                        status = '等待中';
                    }
                    if (jobList[i]['review']) {
                        status += '：复习模式';
                    }
                    jobHtml += `
                            <div class="panel panel-default">
                                <div class="panel-body">
                                    ` + '[' + status + ']' + jobList[i]['name'] + `
                                </div>
                            </div>`
                }
                _d.getElementById('joblist').innerHTML = jobHtml;
            } catch (e) {
                _d.getElementById('joblist').innerHTML = '请将“超星挂机小助手”升级到最新版并重启浏览器！';
            }
        }
    }
    loopShow();
    setInterval(loopShow, 10000);
}
}) ();