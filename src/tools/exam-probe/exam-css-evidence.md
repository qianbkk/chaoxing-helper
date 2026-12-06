# 考试系统样式包取证摘要（2026-12-06）

> 目的：回答一个关键问题 —— **「答题页的题面 DOM 到底长什么样？」**
> 手段：**只读公开 CDN 上的样式表**。不用账号、不进任何页面、不点任何东西、
> **零消耗、零风险**（不涉及任何考试机会）。
>
> 取证对象：超星新版考试系统（mooc2 模板）的样式包，
> 域名 `mooc1.chaoxing.com/exam-ans/…`（静态资源，不需要登录）。
>
> 原始 CSS 合计约 **130 KB**，**不入库**（第三方资产，体积大且会过期）；
> 本文件保留**可复跑的地址 + 关键规则摘录 + 结论**，原始文件留在 `build/exam-css/`。

## 1. 取证入口

样式表是从**已抓到的试卷详情页源码**里提取的 `<link href=…>` 清单
（`exam-paper-detail.html` 共 13 个 css 链接，扣掉 MathJax/编辑器等无关项后取 10 个）：

```
https://mooc1.chaoxing.com/exam-ans/css/newEditor.css?v=2023-0609-1900
https://mooc1.chaoxing.com/exam-ans/css/questionBank/questionBankUsual.css?v=2019-1120-1400
https://mooc1.chaoxing.com/exam-ans/mooc2/css/commonStuExam.css?v=2026-0512-1038
https://mooc1.chaoxing.com/exam-ans/mooc2/css/exam-paper-view-student.css?v=2026-0821-1200
https://mooc1.chaoxing.com/exam-ans/mooc2/css/newBuiltStudent.css?v=2026-1103-1700
https://mooc1.chaoxing.com/exam-ans/mooc2/css/q_marking_icon.css?v2023-0927-2058
https://mooc1.chaoxing.com/exam-ans/mooc2/css/style.css?v=2025-0424-1038
https://mooc1.chaoxing.com/exam-ans/mooc2/css/notAllowCopy.css
https://mooc1.chaoxing.com/exam-ans/mooc2/css/examStudent_pop.css?v=2026-0129-1516
https://mooc1.chaoxing.com/exam-ans/mooc2/css/taskStudent_pop.css?v=2023-0908-1736
```

| 文件 | 字节 | 角色（**推断**） |
|---|---|---|
| `exam-paper-view-student.css` | 29,609 | **试卷详情页**样式（文件名直译：exam-paper-view-student） |
| `newBuiltStudent.css` | 34,927 | **新版学生端**样式（题干/选项/答题卡/限时） |
| `commonStuExam.css` | 20,835 | 学生端通用（弹窗、按钮、提示） |
| `examStudent_pop.css` | 20,557 | 考试相关弹窗（人脸识别、多终端、错题练习、自测卷） |
| `taskStudent_pop.css` | 2,304 | 任务相关弹窗 |
| `style.css` | 3,329 | 图标字体与通用样式 |
| `q_marking_icon.css` | 1,468 | 标记图标（对/错/半对） |
| `newEditor.css` | 531 | 题干编辑器 |
| `questionBankUsual.css` | 205 | 题库样式（只有 `.sqp-emphasize-dot`） |
| `notAllowCopy.css` | 240 | 禁复制/禁选择 |

**可复跑**（PowerShell，落到 `build/exam-css/`）：

```powershell
$out = 'build\exam-css'; New-Item -ItemType Directory -Force -Path $out | Out-Null
$list = @(
 'https://mooc1.chaoxing.com/exam-ans/mooc2/css/newBuiltStudent.css?v=2026-1103-1700',
 'https://mooc1.chaoxing.com/exam-ans/mooc2/css/exam-paper-view-student.css?v=2026-0821-1200'
 # …其余 8 个见上文清单
)
foreach ($u in $list) {
  $name = [IO.Path]::GetFileName(($u -split '\?')[0])
  (Invoke-WebRequest -Uri $u -UseBasicParsing).Content |
    Set-Content -Path "$out\$name" -Encoding utf8
}
```

## 2. 关键结论一：**选项不是原生 input**

在全部 10 个样式包里搜「含 `input` 标签的选择器」，只有 4 条命中：

```css
.eidt_stem input.inpCt { … }        /* 题干编辑器 */
.examplesBox .eidt_stem input { … } /* 题干编辑器 */
input::-webkit-inner-spin-button { … }
input[type="number"] { … }
```

**没有任何 `input[type=radio]` / `input[type=checkbox]` 的样式。**
⇒ 选项**不是** `<input type=radio>`，而是**字母块 + 点击事件**。

## 3. 关键结论二：答题页的题面结构（**推断**，见 §5）

来自 `newBuiltStudent.css` 的关键规则（原文摘录）：

```css
/* 选项字母块：圆形 = 单选，方形 = 多选，30×30，带 hover 态（说明可点） */
.num_option{display:inline-block;width:30px;height:30px;border:1px solid #E1EAF4;border-radius:50%;
            text-align:center;line-height:30px;font-size:14px;color:#646873;margin-top:2px;}
.num_option:hover{border:1px solid #94c1ff;background:#e6f0ff;color:#6BA9FF}
.num_option_dx{display:inline-block;width:30px;height:30px;border:1px solid #E1EAF4;border-radius:5px; …}
.num_option_dx:hover{…}

/* 选项字母（行内）与选项正文 */
.line_option{display:inline-block;width:30px;line-height:26px;color:#181E33;font-size:14px;}
.line_option_answer{display:inline-block;padding-left:10px;line-height:26px;color:#181E33;}

/* 判断题 / 排序题 / 填空题 */
.judgment_option{font-size:14px;color:#181E33;line-height:36px}
.order_answer{padding-left:30px;color:#181E33;font-size:14px;padding-bottom:20px;}

/* 题干 */
.stem_con{width:792px;color:#181E33}
.stem_con p{display:inline}
.stemText.selectable-text .comment_border{…}     /* 题干文本（带批注） */
.tit_number{margin-right:10px;position:relative}  /* 题号 */
.qnoRow .qnoText{min-width:0}

/* 答题卡：左 280px 答题卡 + 右侧题区 */
.marking_content{width:calc(100% - 560px);min-width:700px;box-sizing:border-box; margin-left:280px;}
.marking_content .mark_table .whiteDiv .eye_over .eye_answer .status0{color:#F33131;font-weight:600}  /* 未答 */
.marking_content .mark_table .whiteDiv .eye_over .eye_answer .status1{color:#00B368;font-weight:600}  /* 已答 */
```

⇒ 推断出的答题页题面骨架：

```
.stem_con（题块，792px）
  ├─ .tit_number > .qnoText            题号
  ├─ .stemText                          题干文本
  ├─ <span class="num_option">A</span>  单选字母块（圆形）
  │   + .line_option_answer             选项正文
  ├─ <span class="num_option_dx">A</span>  多选字母块（方形）
  ├─ .judgment_option                   判断题选项
  └─ .order_answer                      排序题
答题卡：.marking_content > .mark_table > … .status0（未答）/ .status1（已答）
```

## 4. 关键结论三：详情页与答题页**不是同一套 DOM**

在**实测抓到的详情页源码**（`exam-paper-detail.html`，182,325 B）里逐个 class 计数：

| class | 详情页命中 | 答题页样式包里有没有 |
|---|---|---|
| `questionLi` | **50** | ❌ 没有 |
| `mark_letter` | **50** | ❌ 没有 |
| `qtContent` | **50** | ❌ 没有 |
| `mark_name` | **50** | ❌ 没有 |
| `mark_answer` | **50** | ❌ 没有 |
| `TiMu` | 1 | ❌ 没有 |
| `type_tit` | 3 | ❌ 没有 |
| `topicNumber_list` | 7 | ❌ 没有 |
| `stem_con` | **0** | ✅ 有 |
| `stemText` | **0** | ✅ 有 |
| `num_option` | **0** | ✅ 有 |
| `num_option_dx` | **0** | ✅ 有 |
| `line_option` | **0** | ✅ 有 |
| `line_option_answer` | **0** | ✅ 有 |
| `judgment_option` | **0** | ✅ 有 |
| `marking_content` | **0** | ✅ 有 |

⇒ 详情页用 `.questionLi`/`span.qtContent`/`ul.mark_letter`；
答题页用 `.stem_con`/`.stemText`/`.num_option`/`.line_option_answer`。
**两套几乎不重叠。**

## 5. 边界（必须说清）

- ⚠️ **`newBuiltStudent.css` 是「样式包」，不是「某一张页面的样式表」** ——
  它同时含**题目编辑器**的类名（`.eidt_*`、`.add_option`、`.teacherBrowseMode`、`.examplesBox`）
  和**学生端**的类名。所以「答题页用这套样式」是**推断**，不是实测。
  佐证只是间接的：文件名 `newBuiltStudent`（new built **student**）、
  以及里面有 `.marking_content`/`.status0|1`（答题卡状态）这种明显的学生端答题结构。
- ⚠️ **`exam-paper-view-student.css` 才是详情页那一套**（文件名直译 + 它的 `.mark_letter`/`.questionLi`
  与详情页源码完全对得上）。
- ⚠️ **答题页的真实 DOM 仍然从未看到**。上面全是「从样式表反推结构」，
  属于**推断**。坐实它只有一个办法：v1.12.5 的**只读 DOM 探针**，
  在用户自己本来就要考的那场考试里取证（零额外消耗）。
- 本目录只归档**只读**抓取物，没有任何自动作答行为被执行过，
  也没有消耗过任何考试机会。

## 6. 相关文件

| 文件 | 说明 |
|---|---|
| `exam-paper-detail.html` | 试卷详情页源码（50 道题的题面 DOM 全在里面） |
| `exam-look-page.html` | 交卷成功页源码（考试系统的全部机制弹窗） |
| `check-exam-match.cjs` | 页面识别判定表（可复跑） |
| `exam-css-evidence.md` | 本文件（样式包取证摘要） |
