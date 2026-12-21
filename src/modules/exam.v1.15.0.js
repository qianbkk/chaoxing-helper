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
