//==================== v1.14.1 统一配置存储开始 ====================
/* v1.14.1：把「答题来源顺序 + 失败熔断」补到设置中心（全局默认）。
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
            desc: '问一家 AI 等多久算超时（超时就换下一家）。**v1.14.1 起**：供应商可以配多套，按顺序当「链」用，一家不行自动换下一家；这一项是链上每一家的默认等待上限。'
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
        /* ===== v1.14.1：答题来源顺序 + 失败熔断的**全局默认** =====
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
//==================== v1.14.1 统一配置存储结束 ====================
