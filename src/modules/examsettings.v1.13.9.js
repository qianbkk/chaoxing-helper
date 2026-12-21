//==================== v1.13.9 考场临时设置（schema 驱动）开始 ====================
/* 【这个文件是什么】
 *   考场上那个「设置」抽屉里的**全部内容**，也是它的**唯一定义处**。
 *   面板按 SCHEMA 自动渲染（不再在 HTML 字符串里手写 checkbox），
 *   于是「界面上有什么」「逻辑里认什么」永远是同一份，不会对不上。
 *
 * 【为什么只有这三项 —— v1.13.9 逐个查过代码里真实生效的调用点】
 *   ✅ 自动作答（unrivalExExam）
 *        → examEnabled()：决定脚本动不动题目。
 *   ✅ 强制重答（unrivalExExamForce）
 *        → forceReAnswerEnabled()：决定这场已经答过的题要不要覆盖重答。
 *   ✅ AI 答不上时怎么办（unrivalAiFallback）
 *        → fallbackMode()：题库与 AI 都没结果时，**最后写进答题框的是什么**，
 *          直接决定这一题的分。
 *   ❌ DOM 探针（unrivalExExamProbe）
 *        → 只读探测，不碰任何答案，对结果零影响；
 *          改由网址后面加 &unrivalprobe=1 触发（开发期摸页面结构用）。
 *   ❌ 复制粘贴（unrivalExPaste）
 *        → 脚本是**直接写答案域 / 点选项**，不走粘贴通道；
 *          这个开关只影响「你自己手动复制题干去搜题」，不影响自动作答
 *          ⇒ 留在设置中心（那里才是它该在的地方），不占考场面板。
 *   ❌ 防检测五项（随机延迟 / 每题间隔 / 每日上限 / 故意答错 / 1:1）
 *        → 它们的接线点**全在刷课与章节测验/作业**那条链路上，
 *          考试答题这条链路一个接线点都没有 ⇒ 在考试里开着也不起作用
 *          （设置中心那边会写清楚，免得以为考试也吃这套）。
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
        }
    ];

    /* ---------- 临时设置（override） ---------- */
    var overrides = {};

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
        },
        resetOverrides: function () {
            overrides = {};
        },
        isOverridden: function (key) {
            return has(key);
        },

        /* 生效值：临时设置优先，其次全局 */
        effective: function (key) {
            var item = this.item(key);
            if (!item) return null;
            if (has(key)) {
                return (item.type === 'bool') ? !!overrides[key] : String(overrides[key]);
            }
            return (item.type === 'bool') ? globalBool(item) : globalEnum(item);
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
        /* 布尔项显示 开/关，枚举项显示选项文案 */
        displayValue: function (key) {
            var item = this.item(key);
            if (!item) return '';
            if (item.type === 'bool') return this.effective(key) ? '开' : '关';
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
//==================== v1.13.9 考场临时设置（schema 驱动）结束 ====================
