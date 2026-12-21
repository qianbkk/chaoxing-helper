//==================== v1.14.0 考场临时设置（schema 驱动）开始 ====================
/* 【这个文件是什么】
 *   考场上那个「设置」抽屉里的**全部内容**，也是它的**唯一定义处**。
 *   面板按 SCHEMA 自动渲染（不再在 HTML 字符串里手写 checkbox），
 *   于是「界面上有什么」「逻辑里认什么」永远是同一份，不会对不上。
 *
 * 【设计原则：一套开关，两个入口】（v1.14.0 定型）
 *   · **设置中心** = 全局默认（刷课、章节测验/作业、考试都吃这一份）；
 *   · **考场面板** = 本次考试的**临时覆盖**（只对这一场生效，不写回全局）。
 *   ⇒ 不是「两边各有一份独立开关」（那样必然对不上、也容易互相打架），
 *     而是**同一个键的两个视图**：上面定默认，考场上临时改。
 *
 * 【为什么要有这些 —— v1.14.0 逐个查过代码里真实生效的调用点】
 *   ✅ 自动作答（unrivalExExam）
 *        → examEnabled()：决定脚本动不动题目。
 *   ✅ 强制重答（unrivalExExamForce）
 *        → forceReAnswerEnabled()：决定这场已经答过的题要不要覆盖重答。
 *   ✅ AI 答不上时怎么办（unrivalAiFallback）
 *        → fallbackMode()：题库与 AI 都没结果时，**最后写进答题框的是什么**，
 *          直接决定这一题的分。
 *   ✅ **先查什么（unrivalExExamSource）** —— v1.14.0 新增
 *        → 决定这一题**先问题库还是先问 AI**（用户可切换）。
 *   ✅ **连着失败几次就跳过（unrivalExExamSourceFail）** —— v1.14.0 新增
 *        → 某个来源连着失败 N 次 ⇒ 本次考试（或指定时间内）不再用它。
 *   ✅ **跳过多长时间（unrivalExExamSourceBreak）** —— v1.14.0 新增
 *        → 0 = 本次考试内一直跳过；>0 = N 分钟内跳过（到点自动恢复）。
 *   ✅ **随机抖动（unrivalGuardRandomDelay）** —— v1.14.0 **新增接线点**
 *        → 之前它只接在刷课与章节测验/作业上，**考试端一个接线点都没有**；
 *          现在考试答题每题之前也会按档位随机等一会儿。
 *   ✅ **每题间隔（unrivalGuardPerQDelay）** —— v1.14.0 **新增接线点**
 *        → 同上：考试答题每答一题之间至少等这么久。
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
            desc: '这一题先问谁；另一个查不到就换它',
            options: [
                { v: 'bank', t: '先题库，查不到再问 AI（默认）' },
                { v: 'ai', t: '先问 AI，答不上再查题库' }
            ]
        },
        {
            key: 'examSourceFail',
            gm: 'unrivalExExamSourceFail',
            type: 'number',
            def: 0, min: 0, max: 20,
            label: '连着失败几次就跳过',
            desc: '同一个来源连着失败这么多次，就暂时不用它（0 = 不跳过）',
            unit: ' 次'
        },
        {
            key: 'examSourceBreak',
            gm: 'unrivalExExamSourceBreak',
            type: 'number',
            def: 0, min: 0, max: 1440,
            label: '跳过多长时间',
            desc: '0 = 本次考试内一直跳过；填分钟数就是只跳过这么久',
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
//==================== v1.14.0 考场临时设置（schema 驱动）结束 ====================
