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
