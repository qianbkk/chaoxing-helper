# exam-probe —— 考试页面取证归档（2026-12-06）

> 目的：为「考试能不能用脚本自动作答」这个审计提供**真实页面证据**。
> 取证对象：用户 Edge 里**另一个账号**已交卷的考试（「研究生 重点实验室 / 实验室安全准入学习与考试」）。
> **全程没有进入过任何答题页，没有作答、没有交卷、没有消耗任何考试机会。**

## 取证方式

1. 用 `aardio` 把 Edge 窗口置前（只调窗口 API，**不点页面任何元素**）；
2. `Ctrl+U` 打开 `view-source:`，再 `Ctrl+A` / `Ctrl+C` 复制源码；
3. 用 PowerShell `Get-Clipboard -Raw` 落盘到本目录。

`view-source` 是**重新 GET 一次**页面拿服务端返回的 HTML，不触发任何写操作。
两页都是**只读页**（交卷成功页 / 试卷详情页），访问不涉及领取、作答、交卷。

## 文件说明

| 文件 | 大小 | 是什么 |
|---|---|---|
| `exam-look-page.html` | 34,202 B | **交卷成功页** `/exam-ans/exam/test/look?courseId=256520883&classId=131542242&examId=8034707&examAnswerId=167068014&cpi=477047770` 的服务端源码。含**考试系统的全部机制弹窗**（切屏强制收卷、多终端强制收卷、人脸识别、单题限时、分卷限时、交卷确认……）。 |
| `exam-paper-detail.html` | 182,325 B | **试卷详情页** `/exam-ans/exam/test/reVersionPaperMarkContentNew?...&newMooc=true` 的服务端源码。含**全部 50 道题的题面 DOM**（题型标注、选项、我的答案、正确答案、得分）。 |
| `exam-css-evidence.md` | — | **样式包取证摘要**（2026-12-06 第二轮）：只读公开 CDN 上的 10 个样式表，推出「答题页用的是另一套题面 DOM」，附原始 URL 与关键规则摘录（原始 CSS 约 130 KB，不入库）。 |
| `check-exam-match.cjs` | — | 可复跑的判定脚本：`node src/tools/exam-probe/check-exam-match.cjs` —— 直接从发布件里抽出 `extras.matchExamPage` 的原逻辑，对真实考试 URL 集合跑一遍，输出判定表（见下文第 5 节）。 |

## 关键发现（实测）

### 1. URL 体系（新版考试系统 = mooc2）

| 用途 | 路径 | 来源 |
|---|---|---|
| 交卷成功页 | `/exam-ans/exam/test/look` | 用户给的 URL |
| 试卷详情页 | `/exam-ans/exam/test/reVersionPaperMarkContentNew?...&newMooc=true` | look 页「查看试卷详情」链接 |
| **考试说明页（进入考试的入口）** | `/exam-ans/exam/test/examcode/examnotes?examId=...&courseId=...&classId=...&cpi=...` | look 页 `examNotesUrl()`、详情页 2244 行 |
| 交卷确认弹窗 | `#submitConfirmPop` → `a.jb_btn.jb_btn_92.fr.fs14.confirm` | look 页 |
| 错题练习 | `/exam/test/examcode/examnotes` 同入口 | look 页 |

`look` 页与详情页都带 `newMooc=true`。

### 2. 题面 DOM（详情页实测）

```html
<div class="marBom60 questionLi scroll_884939966" id="question884939966" data="884939966">
  <div class="aiArea"><div class="aiAreaContent">
    <h3 class="mark_name colorDeep">1. <span class="colorShallow">(单选题, 2.0 分)</span>
        <span class="qtContent">如果实验出现火情，要立即（）。</span></h3>
    <ul class="mark_letter colorDeep qtDetail">
      <li>A. 停止加热,移开可燃物,切断电源,用灭火器灭火</li>
      <li>B. 以上都对</li> ...
    </ul>
    <div class="mark_answer"><div class="mark_key clearfix">
      <span><i>我的答案:</i><span class="stuAnswerContent">A</span></span>
      <span><i>正确答案:</i><span class="rightAnswerContent">A</span></span>
    </div> ... </div>
  </div></div>
</div>
```

- 题目容器 class = **`.questionLi`**；题型分组标题 = `h2.type_tit`（`一. 单选题（共 30 题，60.0 分）`）；
- **题型是服务端渲染在题干里的**：`(单选题, 2.0 分)` / `(多选题, ...)` / `(判断题, ...)`；
- 详情页里**没有** `input[type=radio]` / `input[type=checkbox]`（纯展示）；
- 详情页里**没有** `font-cxsecret`（**这套考试系统不用超星加密字体**，只有 `number_font.css` 数字字体）；
- 详情页 CSS 里带 **`notAllowCopy.css`**（禁复制/禁选择）；
- 外层还有一个 `div.fanyaMarking.TiMu`（包住全部题目）。

### 3. 考试系统的机制弹窗（全部来自 `exam-look-page.html`，**实测存在**）

| 弹窗 id | 文案要点 |
|---|---|
| `exitTimesSubmitPop` | 「系统检测到你已离开考试{1}次，将**强制收卷**」 |
| `exitDurationSubmitPop` | 「系统检测到你的**切屏时长**已超过{1}秒，将**强制收卷**」 |
| `forbidMultiterminalForceSubmitTip` | 「系统检测到学生考试**多终端**，将**强制收卷**」 |
| `multiTerminalWin` | 多终端弹窗：继续考试 / 退出考试 |
| `switchScreenPop` | 切屏提示 |
| `faceRecognitionComparePop` | **人脸识别比对**（`currentFaceId` / `collectedFaceId` / 重新识别） |
| `singleQuesLimitTimePop` | 「本题作答时间已用完，将进入下一题」 |
| `groupPaperLimitTimePop` / `...OverPop` / `...SubmitPop` | **分卷限时**、按分卷顺序作答、进入下一分卷后无法回看 |
| `submitConfirmPop` | 「确认交卷？确定 / 取消」 |
| `timeOverSubmitConfirmPop` | 「作答时间耗尽，试卷已提交」 |
| `confirmRetestWin` | 「开始重考后，请重新提交考试…教师已设置**取最高成绩**为最终成绩」 |
| `examAddTimeRemindTip` | 延时提醒 |
| `lockExamWin` / `deviceLockPopMask` | 设备锁定 + 申诉 |
| `examWrongQuesPop` | 错题练习（继续作答 / 重刷） |
| `stopExamAnswerTip` | 「当前考试已被教师取消」 |

另外：页面带**溯源水印**（`watermark({watermark_txt:"be0ef82a", ...})`，账号标识）。

### 4. 这场考试本身的事实

- 课程「研究生 重点实验室」，**题量 50 / 满分 100**，最终成绩 95.0；
- 构成：单选题 30 题 60 分 + 多选题 10 题 20 分 + 判断题 10 题 20 分；
- **考试窗口期 2026-05-01 ~ 2026-11-30**（长期开放，不是当场限时）；
- 领取 2026-04-15 16:57 → 提交 2026-04-15 17:32，**考试用时 34 分钟**；
- **提交方式：学生交卷**。

### 5. 页面识别判定表（`check-exam-match.cjs` 的实测输出）

```
页面                      路径                                                            判定
交卷成功页                 /exam-ans/exam/test/look                                      （不识别，什么都不做）
试卷详情页                 /exam-ans/exam/test/reVersionPaperMarkContentNew              （不识别，什么都不做）
考试说明页                 /exam-ans/exam/test/examcode/examnotes                        （不识别，什么都不做）
答题页(带newMooc)           /exam-ans/exam/test/reVersionTestStartNew                     examNew
答题页(不带newMooc)         /exam-ans/exam/test/reVersionTestStartNew                     examOld
答题页(旧路径带newMooc)      /exam/test/reVersionTestStartNew                              examNew
新版作业                    /mooc2/work/dowork                                            workNew
旧版作业                    /work/doHomeWorkNew                                           workOld
```

⇒ 三个**只读页都不识别**（脚本不会在交卷页/详情页/说明页乱动）；
**答题页的判定全押在 `newMooc=true` 在不在**。

## 边界（明确没验证的）

- **答题页（`reVersionTestStartNew`）的 DOM 从未看到** —— 不进考试就拿不到；
  详情页与答题页是同一套 mooc2 模板，但**不能断定题面结构完全一致**；
- ⚠️ **2026-12-06 补充（v1.12.5）**：第二轮**样式包取证**给出了**反向证据** ——
  详情页（`.questionLi` / `span.qtContent` / `ul.mark_letter`）与答题页样式包里那套
  （`.stem_con` / `.stemText` / `.num_option` 字母块 / `.line_option_answer`）
  **几乎不重叠**，且样式包里**没有任何 `input[type=radio|checkbox]` 样式**。
  ⇒ v1.12.4 只按详情页写的选择器，在答题页上大概率认不到题。
  详见 `exam-css-evidence.md`；
- 答题页的 URL 是否带 `newMooc=true` **未验证**（详情页带，答题页未确认）；
- 「答题页用的是 `newBuiltStudent.css` 那套类名」是**推断**（样式包同时含题目编辑器类名），
  不是实测；
- 本目录只归档**页面源码与只读抓取物**，没有任何自动作答行为被执行过，
  **没有消耗任何考试机会**。

## 后续：怎么在不消耗考试机会的前提下拿到答题页 DOM

结论（2026-12-06，与维护者确认）：**进不去** —— 考试入口是通知 → 说明页 →
点「进入考试」才进，进一次就是一次考试机会；作业那条路也没有可用的未完成作业。

⇒ 改为 **v1.12.5 的只读 DOM 探针**：进考试页后**只读**页面结构
（关键选择器命中数、class 清单、题型标记元素及其祖先链、疑似题块 `outerHTML`、选项样本），
输出到考试页面板并存 GM 存储。取证发生在用户**本来就要考**的那场考试里 → **零额外消耗**。
探针**不点任何元素、不改 DOM、不发任何网络请求**。
