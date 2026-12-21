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
