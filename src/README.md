# src/ —— 构建链说明

## 目录

| 路径 | 作用 |
|---|---|
| `baseline/chaoxing-helper.base.js` | **本仓库的基线**，补丁链的起点（脱敏后的 v1.8.2 发布件） |
| `patches/patch-vX.Y.Z.ps1` | 增量补丁脚本，每个负责一次版本跃迁 |
| `modules/*.vX.Y.js` | 整块注入脚本的**独立模块源码**（调试命令、日志、暂停、字体解密……）。注意：**只有被补丁读进去的那几个是活源码**，其余是历史快照，见下方 §「模块文件：活源码 vs 历史快照」 |
| `assets/` | 被内联进脚本的第三方资产（Typr/md5、字形映射表） |
| `tools/` | 构建期工具 + 本机调试通道 |
| `build.ps1` | 一键重建 |
| `../build/` | 中间产物 + 调试变体（gitignore，可随时删） |
| `../dist/` | 发布件：脚本 + 它的元数据块，两个固定名文件 |

## 链条

```
src/baseline/chaoxing-helper.base.js
   │
   ├─ patch-v1.9.0.ps1  -Mode official ─→ build/chaoxing-helper.v1.9.0.js
   │   └─ patch-v1.10.0.ps1 -Mode official ─→ build/chaoxing-helper.v1.10.0.js
   │       └─ patch-v1.11.0.ps1 -Mode official ─→ build/chaoxing-helper.v1.11.0.js
   │           └─ patch-v1.11.1.ps1 -Mode official ─→ build/chaoxing-helper.v1.11.1.js
   │               └─ patch-v1.11.2.ps1 -Mode official ─→ build/chaoxing-helper.v1.11.2.js
   │                   └─ patch-v1.11.3.ps1 -Mode official ─→ build/chaoxing-helper.v1.11.3.js
   │                       └─ patch-v1.11.4.ps1 -Mode official ─→ build/chaoxing-helper.v1.11.4.js
   │                           └─ patch-v1.11.5.ps1 -Mode official ─→ build/chaoxing-helper.v1.11.5.js
   │                               └─ patch-v1.11.6.ps1 -Mode official ─→ build/chaoxing-helper.v1.11.6.js
│                                   └─ patch-v1.11.7.ps1 -Mode official ─→ build/chaoxing-helper.user.js
   │                                       └─ patch-v1.11.8.ps1 -Mode official ─→ build/chaoxing-helper.v1.11.8.js
   │                                                                 ├─ patch-v1.12.0 ─→ build/chaoxing-helper.v1.12.0.js
   │                                                                 ├─ patch-v1.12.1 ─→ build/chaoxing-helper.v1.12.1.js
   │                                                                 ├─ patch-v1.12.2 ─→ build/chaoxing-helper.v1.12.2.js
   │                                                                 ├─ patch-v1.12.3 ─→ build/chaoxing-helper.v1.12.3.js
   │                                                                 └─ patch-v1.12.4 ─→ build/chaoxing-helper.v1.12.4.js
   │                                                                                      └─ patch-v1.12.5 ─→ build/chaoxing-helper.v1.12.5.js
   │                                                                                         └─ patch-v1.12.6 ─→ build/chaoxing-helper.v1.12.6.js
   │                                                                                           └─ patch-v1.12.7 ─→ build/chaoxing-helper.v1.12.7.js
   │                                                                                             └─ patch-v1.12.8 ─→ build/chaoxing-helper.v1.12.8.js
   │                                                                                               └─ patch-v1.12.9 ─→ build/chaoxing-helper.v1.12.9.js
   │                                                                                                             ├─ patch-v1.13.0 ─→ build/chaoxing-helper.v1.13.0.js
   │                                                                                                             │                    └─ → build/chaoxing-helper.user.js
   │                                                                                                             │                    └─ → dist/chaoxing-helper.user.js
   │                                                                                                             │                    └─ → build/chaoxing-helper.meta.js  ─→ dist/chaoxing-helper.meta.js
   │                                                                                                             │                    └─ → patch-v1.13.1 ─→ build/chaoxing-helper.v1.13.1.js
   │                                                                                                             │                                          └─ patch-v1.13.2 ─→ build/chaoxing-helper.v1.13.2.js
   │                                                                                                             │                                                        └─ patch-v1.13.3 ─→ build/chaoxing-helper.v1.13.3.js
   │                                                                                                             │                                                           └─ patch-v1.13.4 ─→ build/chaoxing-helper.v1.13.4.js
   │                                                                                                             │                                                              └─ patch-v1.13.5 ─→ build/chaoxing-helper.v1.13.5.js
   │                                                                                                             │                                                                 └─ patch-v1.13.6 ─→ build/chaoxing-helper.v1.13.6.js
   │                                                                                                             │                                                                   └─ patch-v1.13.7 ─→ build/chaoxing-helper.v1.13.7.js
   │                                                                                                             │                                                                        └─ → build/chaoxing-helper.user.js
   │                                                                                                             │                                                        └─ → dist/chaoxing-helper.user.js
   │                                                                                                             │                                                        └─ → dist/chaoxing-helper.meta.js
   │                                                                                                             └─ patch-v1.13.0 (debug) ─→ build/chaoxing-helper.debug.user.js
   │                                                                                                                          build/chaoxing-helper.debug.meta.js
   └─ patch-v1.9.0.ps1  -Mode debug   ─→ …（同一条链，每步再跑一次）─→ build/chaoxing-helper.debug.user.js
                                                                        build/chaoxing-helper.debug.meta.js
```

补丁链是**逐版递进**的：每一步都作用在上一步的产物上，中间产物落在 `build/`（gitignore）。
新增一版 = 新增一个 `patch-vX.Y.Z.ps1`，并在 `src/build.ps1` 里挂进链条。

**两种变体只差两行元数据**（`@updateURL` / `@downloadURL`）：

- **正式版** → `@updateURL` 与 `@downloadURL` **是同一个地址**：jsDelivr 的 **`cdn`** 节点
  `cdn.jsdelivr.net` 的 **`@latest`** 完整脚本（版本号会前进、内容确定，且检查与下载
  复用同一份字节 —— 结构上不可能下到旧版）；别人装的就是它。
  ⚠️ v1.13.2 起从 `jsd.onmicrosoft.cn` 换到 `gcore`；v1.13.5 把 ref 从 `@latest`
  换成 `@main`；v1.13.6 把节点换成 `fastly`；
  ⚠️ **v1.13.7 最终定型为 `cdn.jsdelivr.net` + `@latest`** —— 2026-12-21 **两轮**逐节点实测
  （16:30 与 17:45）：

  | 节点 | `@latest` 实际返回 | `@main` 实际返回 | 直连延迟 |
  |---|---|---|---|
  | **`cdn.jsdelivr.net`** | **1.13.6-AI ✅（两轮都跟上了当时的最新）** | 1.13.5-AI | 1,362 ms |
  | `fastly.jsdelivr.net` | 1.13.4-AI | 1.13.4 / 1.13.5-AI | 7,558 ms |
  | `testingcf.jsdelivr.net` | 1.13.4-AI | 1.13.4-AI | 1,989 ms |
  | `gcore.jsdelivr.net` | **1.13.2-AI ❌ 停两版** | 1.13.4-AI | 3,741 ms |
  | `jsd.onmicrosoft.cn` | **1.11.7-AI ❌ 毒化缓存，停三版** | 1.13.4-AI | 163 ms |

  不可变的 `@v1.13.6` 在五个节点都精确正确 ⇒ 问题出在「**可变引用 → 具体 commit**」这层
  **边缘缓存**（**按 POP 分配**，同一节点不同机房能差一两个版本），不是内容问题。
  ⇒ 三条结论：① **节点必须选 `cdn`**（两轮都跟得上，且 Cloudflare 前置 ⇒ 官方 purge 刷得到；
  实测 purge 后 `cdn@latest` 立刻 = 1.13.7 且与本地逐字节一致）；
  ② **`gcore` 与 `jsd.onmicrosoft.cn` 永远不要做更新通道**；
  ③ **不要用 `@main` 做更新通道**（分支→commit 映射同样滞后），`@main` 只用于静态的 `@icon`。
  **安装地址不走这里** —— 用 `gcore` 的**不可变 tag 路径**
  （`https://gcore.jsdelivr.net/gh/qianbkk/chaoxing-helper@v1.13.7/dist/chaoxing-helper.user.js`）——
  **安装地址与更新通道是两个角色**（安装要「内容确定」，更新要「会前进」）；
- **调试变体** → 本机接收端 `127.0.0.1:8124`，维护者自用，
  能被 AI agent 通过命令通道远程操控（`pause` / `resume` / `status` / `reload` / `goto` / `set` / `dump`）。

## 模块文件：活源码 vs 历史快照

`src/modules/` 里放着 **45 个**模块文件（v1.13.5 核实），但**真正决定发布件内容的只有 18 个**。
判据有两条，按顺序问：

1. **补丁脚本有没有用 `Join-Path $root 'src\modules\…'` 把它读进去？**
   —— 没有 ⇒ **历史快照**，改它等于没改；
2. 读进去了，它注入的那段内容**后来有没有被整段替换掉？**
   —— 被替换 ⇒ **过渡版本**，同样改不进发布件。

据此分成四类（数字都能用下面那段脚本复现）：

### ① 活源码（18 个）—— 改了就会进发布件

| 文件 | 被谁读入 | 内容 |
|---|---|---|
| `loghist.v1.10.js` | `patch-v1.10.0.ps1` | 运行日志按标签页会话化 |
| `autorun.v1.11.js` | `patch-v1.11.0.ps1` | 全程托管模式 |
| `reading.v1.11.1.js` | `patch-v1.11.1.ps1` | 阅读助手 v1.11.1 |
| `logging.v1.11.2.js` | `patch-v1.11.2.ps1` | 日志规范（标签集、句式、兜底规范化） |
| `loghist.v1.11.2.js` | `patch-v1.11.2.ps1` | 会话日志 + 规范化 + 重复合并计数 |
| `autorun.v1.11.2.js` | `patch-v1.11.2.ps1` | 全程托管模式（只改日志文案） |
| `reading.v1.11.2.js` | `patch-v1.11.2.ps1` | 阅读助手：默认 10 秒 + 懒加载续读 |
| `ctbank.v1.11.3.js` | `patch-v1.11.3.ps1` | 多源免费题库：多源并发 + 打分匹配 + 缓存 + 节流 + 失败分类 |
| `live.v1.12.3.js` | `patch-v1.12.3.ps1` | 直播任务点助手 v1.12.3：计分源回到脚本心跳 + 心跳诊断 + 探针字段 |
| `liveplayer.v1.12.3.js` | `patch-v1.12.3.ps1` | 直播播放页接管 v1.12.3：结构性抑制官方计分请求 + 还原 + 诊断 |
| `exam.v1.12.5.js` | `patch-v1.12.5.ps1` | 考试端（`var examDom = {...}`）：**多策略识别**（S1 详情页式 → S2 新版学生端式 → S3 结构启发式，按题干去重）+ 置信度校验 + 点击后回读 + **只读 DOM 探针** |
| `exam.v1.12.7.js` | `patch-v1.12.7.ps1` | 考试端 v1.12.7：按**实测的真实答题页**重做 —— answerPage 策略（题块 `.questionLi[data=qid]`、选项行 `.stem_answer .answerBg` + 字母 `span[data]` + 正文 `.answer_p`）、填空/简答走页面 UEditor、翻页只点「下一题」（「下一步」停手）、判「已选」只看字母 span 的 class（**页面的 `aria-checked` 是服务端旧值**）、点完回读 `#answer<qid>` |
| `exam.v1.12.9.js` | `patch-v1.12.9.ps1` | 考试端 v1.12.9：**AI 不通时看得见 + 兜底可配** —— 失败原因（HTTP 状态码 + 服务端文案，如 MiniMax 的 429/2056）一路透传到日志；**兜底策略可配**（GM 键 `unrivalAiFallback`，默认 `keep` = 保留原答案、不作答）。`aiErrorText()` 放在**模块级**（不在 `examDom` 里），面板「测试连通性」与考试端共用 |
| `cfg.v1.13.4.js` | `patch-v1.13.4.ps1` | **统一配置存储**（v1.13.4 起现役）：= `cfg.v1.13.1.js` 的 27 项**原样不动** + 末尾追加 5 项「风控与节奏」（默认全关）⇒ **32 项**；schema + 取值门面 + 导出 / 导入 / 恢复默认 + `watchRemoteChanges()` 跨标签页同步 |
| `guard.v1.13.4.js` | `patch-v1.13.4.ps1` | 风控与节奏的**纯逻辑**（延迟区间、退避、每日计数、错答概率），不碰 DOM、不发请求 |
| `guardhooks.v1.13.4.js` | `patch-v1.13.4.ps1` | 风控的**挂钩层**（接线处的兜底与调用） |
| `settings.v1.13.2.js` | `patch-v1.13.2.ps1` | **设置中心**：即时保存、8 个分组、**只有本页浮层**（v1.13.1 那套独立设置页 API 已删）+ AI 供应商适配（`aiBind()` 在 `init()` 里接线） |
| `panel.v1.13.4.html` | `patch-v1.13.4.ps1` | **面板 HTML 整块**（不是 JS，是 HTML）：**当前现役**的面板（v1.13.4 换版）；改面板要改它 |

### ② 过渡版本（13 个）—— 被读入，但输出已被整段替换

| 文件 | 被谁读入 | 被谁替换掉 |
|---|---|---|
| `live.v1.12.0.js` | `patch-v1.12.0.ps1` | `patch-v1.12.3.ps1` |
| `liveplayer.v1.12.1.js` | `patch-v1.12.1.ps1` | `patch-v1.12.2.ps1` |
| `liveplayer.v1.12.2.js` | `patch-v1.12.2.ps1` | `patch-v1.12.3.ps1` |
| `exam.v1.12.4.js` | `patch-v1.12.4.ps1` | `patch-v1.12.5.ps1` |
| `exam.v1.12.8.js` | `patch-v1.12.8.ps1` | `patch-v1.12.9.ps1` |
| `panel.v1.12.6.html` | `patch-v1.12.6.ps1` | `patch-v1.13.0.ps1` |
| `cfg.v1.13.0.js` | `patch-v1.13.0.ps1` | `patch-v1.13.1.ps1` |
| `settings.v1.13.0.js` | `patch-v1.13.0.ps1` | `patch-v1.13.1.ps1` |
| `panel.v1.13.0.html` | `patch-v1.13.0.ps1` | `patch-v1.13.1.ps1` |
| `settings.v1.13.1.js` | `patch-v1.13.1.ps1` | `patch-v1.13.2.ps1` |
| `panel.v1.13.1.html` | `patch-v1.13.1.ps1` | `patch-v1.13.2.ps1` |
| `cfg.v1.13.1.js` | `patch-v1.13.1.ps1` | `patch-v1.13.4.ps1` |
| `panel.v1.13.2.html` | `patch-v1.13.2.ps1` | `patch-v1.13.4.ps1` |

> ⚠️ **别删** —— 它们是「改动过程可审计」的证据。
> ⚠️ **改它们不会进发布件** —— 要改现在的行为，去改上面 ① 里的对应文件。

### ③ 早期链模块（6 个）—— 内容早已在基线里

`cxdecrypt.v1.4.js`、`workauto.v1.4.js`、`debuglog.v1.5.js`、`pause.v1.5.js`、
`layout.v1.6.js`、`debugcmd.v1.7.js`

它们仍被 v1.4~v1.7 的早期补丁读入，但那些模块的内容**早已在基线里**（基线 = 脱敏后的 v1.8.2 发布件）
⇒ 改它们不会进发布件。

### ④ 历史快照（8 个）—— 没有任何补丁读它们

`debugcmd.v1.8.2.js`、`jumptype.v1.8.js`、`layout.v1.8.js`、`loghist.v1.8.1.js`、
`loghist.v1.8.js`、`panelver.v1.8.js`、`workresult.v1.8.1.js`、`workresult.v1.8.js`

> ⚠️ **改历史快照不会影响发布件** —— 改了等于没改。
> 要改现在的行为：改上表的活源码，或改对应补丁脚本里那段替换文本。
>
> 留着的理由：改动过程可审计 —— 想知道某个模块是哪一版引入的、上一版长什么样，
> 直接看这些快照 + `git log`，比翻聊天记录可靠。
>
> 核对方法（结论随时可复现，v1.13.5 用这段脚本重新数过一遍）：
> ```powershell
> $all = Get-ChildItem src\modules -File | ForEach-Object { $_.Name }
> $refs = Select-String -Path src\patches\*.ps1 -Pattern "src\\modules\\([^']+)" -AllMatches |
>         ForEach-Object { $_.Matches } | ForEach-Object { $_.Groups[1].Value } | Sort-Object -Unique
> "目录里 " + $all.Count + " 个；被补丁读入 " + $refs.Count + " 个"
> # ⇒ 45 = 活源码 18 + 过渡版本 13 + 早期链 6 + 历史快照 8
> ```
> ⚠️ 更正：本节此前写的是「33 个文件 / 18 个活源码 / 16 个历史快照」——
> 那是 v1.12.9 的数（当时目录里 33 个文件），v1.13.0 加了
> `cfg.v1.13.0.js` / `settings.v1.13.0.js` / `panel.v1.13.0.html` 三个文件，于是变成 36 个，
> v1.13.1 又加了 `cfg.v1.13.1.js` / `settings.v1.13.1.js` / `panel.v1.13.1.html` 三个 ⇒ 39 个；
> 「活源码」的口径也一并收紧成「真正决定发布件内容」= 16 个
> （`live.v1.12.0` / `liveplayer.v1.12.1` / `liveplayer.v1.12.2` / `exam.v1.12.4` /
> `exam.v1.12.8` / `panel.v1.12.6` / `cfg.v1.13.0` / `settings.v1.13.0` / `panel.v1.13.0`
> 这 9 个读得进去，但输出被整段替换，归入 ② 过渡版本）。
> v1.13.2 加了 `settings.v1.13.2.js` / `panel.v1.13.2.html` 两个文件 ⇒ 41 个；
> 与此同时 `settings.v1.13.1.js` / `panel.v1.13.1.html` 被 `patch-v1.13.2.ps1` 整段替换
> （转入 ② 过渡版本，9 → 11），**活源码仍是 16 个**。
> ⚠️ **更正（v1.13.5）**：上面那段是 **v1.13.2 的口径**。v1.13.4 又加了 4 个文件
> （`cfg.v1.13.4.js` / `panel.v1.13.4.html` / `guard.v1.13.4.js` / `guardhooks.v1.13.4.js`，
> 全是【活】），同时把 `cfg.v1.13.1.js` / `panel.v1.13.2.html` 整段替换掉（转入 ②）⇒
> 于是变成 **45 = 18 + 13 + 6 + 8**，「活源码」从 16 变成 **18**。

## 基线是什么

基线 = **脱敏后的 v1.8.2 发布件**，也就是「本项目改造到 v1.8.2 时的样子」的真实快照，
是本仓库补丁链的起点。

公开仓库没有以最早的来源脚本原件作为起点（那个原件不适合随包分发，来源与安全结论见
[docs/来源与安全说明.md](../docs/来源与安全说明.md)），而是用自己的产物做基线：
从 v1.9.0 起，补丁链只作用在「自己的产物」上。基线的来历与它保留了什么，见
[baseline/README.md](baseline/README.md)。

早期版本（v1.1~v1.8.2）那条逐版打补丁的完整演进链保存在私有存档仓库
`qianbkk/scriptcat-chaoxing-helper` 里，结论部分整理在 `docs/`。

## 怎么新增一个版本

1. **写补丁脚本** `src/patches/patch-vX.Y.Z.ps1`：
   - 用**字符串锚点**替换，每处替换前断言锚点恰好命中 1 次；
   - 整块替换用「起始标记 / 结束标记」区间定位（模块内部被改过时不能全文匹配）；
   - 元数据里的 `@version` 一并改掉。
2. **如果是新模块**：把代码写到 `src/modules/xxx.vX.Y.js`，
   在补丁里用区间替换把它整段注入脚本；模块里不要带版本号字样以外的状态。
   新建的文件就是**活源码**（补丁会读它）；**同一模块的旧版本文件不要删** ——
   留作历史快照，方便审计「这个模块是哪一版改的」。
3. **如果改的是面板**：改 `src/modules/panel.vX.Y.html`（HTML 不是 JS，但同样是构建输入），
   并在补丁里整段替换；**面板 HTML 在产物里是模板串，不能出现反引号和 `${`**
   （**注释里也不能有** —— 补丁的守卫会抛错）。
   v1.13.0 起的面板还有一条：`panel.vX.Y.html` 里比 `<div>` 多一个 `</div>` 是对的
   （外层 `<div class="row">` 在基线里）。
   ⚠️ **v1.13.2 起重做面板时另有两类契约**：
   - **运行时写死的类名不许改**：`.unrival-chip(.on/.off)`、`.unrival-saved(.ok)`、
     `.unrival-status(.ok/.warn)`、`.unrival-switch-label/.unrival-switch-desc`、
     `.unrival-cfg-title/.unrival-cfg-desc/.unrival-cfg-unit`、
     `.unrival-clickable/.unrival-arrow/.unrival-collapsed`；
   - **「开始/继续」「暂停」两个按钮必须用 Bootstrap 类名**
     （`btn btn-success btn-lg btn-block` / `btn btn-danger btn-sm btn-block`）——
     运行时 `_syncPauseUI()` 会**整体改写**它们的 class，自定义类名会被冲掉。
4. **更新构建脚本** `src/build.ps1`：把新补丁挂进链条。
5. **更新测试**：`tests/` 里的断言跟着改（版本号、产物路径、新增行为）。
6. **重建 + 全测**：
   ```powershell
   pwsh -File src\build.ps1
   npm test              # = node scripts/run-tests.cjs（32 套 / 2240 项断言）
   npm run test:json     # 机器可读统计：文档里的数字引用它，别手数
   ```
   （`tests/` 里 32 个测试文件、共 2240 项断言，全部指向 `dist/chaoxing-helper.user.js`。
   v1.13.7 起的实测：**32 个文件 / 2240 项**（v1.13.6 是 31 / 2201，v1.13.5 是 30 / 2168，v1.13.4 是 29 / 2133，v1.13.3 是 28 / 2039，v1.13.2 是 27 / 1997）
   （v1.13.5 新增 `tests/v135-module.test.js` 33 项、v1.13.6 新增 `tests/v136-module.test.js` 34 项、v1.13.7 新增 `tests/v137-module.test.js` 35 项）。
   ⚠️ 测基线时要把调试变体放进 `build/chaoxing-helper.debug.user.js` ——
   `release-meta.test.js` 里有 5 条断言是条件执行的，缺文件会得到偏小的假数。）
7. **界面改动要有实证**（v1.13.0 起的硬要求）：
   ```powershell
   node src\tools\make-panel-harness.cjs   # 从发布件抽出面板+设置中心 → 本地静态预览页
   node src\tools\shoot-panel.cjs          # 真实浏览器截图 + 统计（落在 build/shots/）
   ```
   两个工具都**离线**，不碰超星；改完只看代码不算数，要看图 + 看实测数字。
8. **更新文档**：`CHANGELOG.md`（改了什么/为什么/怎么验证的）、`README.md`（版本历史表）、
   必要时 `docs/`（结论与依据）。**未验证的必须写未验证。**
9. **发版**（顺序不能反：先推 `main` → 再打并推 **tag** → 最后发 Release）：
   ```powershell
   git push origin main
   git tag vX.Y.Z ; git push origin vX.Y.Z
   # ⚠️ tag 推上去之后要 purge 更新通道那条 ref（v1.13.7 起是 @latest；
   #    工具默认 ref 是 main，要显式传 --ref latest），否则边缘还指着上一个 tag
   node src\tools\purge-cdn.cjs --ref latest
   gh release create vX.Y.Z --title "vX.Y.Z" --notes "……" `
       dist\chaoxing-helper.user.js dist\chaoxing-helper.meta.js
   # 发版必须校验字节（只看 @version 会得到假结论）
   node src\tools\verify-cdn.cjs --ref vX.Y.Z
   ```
   更新通道是**同一个 CDN 地址**（**`cdn.jsdelivr.net`** 的 **`@latest`** 完整脚本，同时作
   `@updateURL` 与 `@downloadURL`）—— `@latest` 解析到**最新 tag**，**每次发完 tag 就前进**。
   ⚠️ **节点必须是 `cdn`**（v1.13.7 起）：2026-12-21 **两轮**逐节点实测（16:30 / 17:45）——
   `cdn@latest` **两轮都跟上了当时的最新**（1.13.4 → 1.13.6），而且它 **Cloudflare 前置 ⇒
   官方 purge 刷得到**（实测 purge 后 `cdn@latest` 立刻 = 1.13.7 且与本地逐字节一致）。
   ⚠️ **绝不要用 `gcore` / `jsd.onmicrosoft.cn`**：实测它们的 `@latest` 停在 **1.13.2** /
   **1.11.7**（毒化缓存）。
   ⚠️ **不要用 `@main` 做更新通道**：分支→commit 映射同样滞后（实测 `cdn@main` 停在 1.13.5），
   `@main` 只用于**静态的 `@icon`**。
   详见 README §3 与 `docs/安装与自动更新.md` §4。
   **安装地址**走 `gcore` 的不可变 tag 路径（`@vX.Y.Z`，内容确定，不会装到上一版）——
   ⚠️ **安装地址与更新通道是两个角色**，别写成同一个。
   发布件用**固定文件名**，发新版只是往新 tag 的 Release 挂同名资产，不改任何地址。

## 构建期闸门

`src/build.ps1` 第一步就跑 `tools/verify-baseline-font-table.cjs`：
把**基线里真正内联的那张字形映射表**与 `src/assets/font-table-2.0.json` 逐条比对。
两者一旦失配，脚本里的查表会**静默失配** —— 表现为「字体解密不命中」，
题干和选项全是乱码，AI 自然看不懂题，而构建过程一声不吭。

构建最后还会对两个产物做 `node --check` 语法校验。

## 工具

| 工具 | 作用 |
|---|---|
| `tools/verify-baseline-font-table.cjs` | 构建期闸门：基线内联表 vs 源表逐条一致 |
| `tools/make-meta.cjs` | 从发布件里抽出 `==UserScript== 元数据块`（Release 资产之一，供人工查看） |
| `tools/serve-dist.cjs` | 本机发布件服务：安装/更新用，动态提供任意历史版本名的别名 |
| `tools/serve-dist.ps1` | 启动上面的服务（包装脚本） |
| `tools/log-sink.cjs` | 本机调试通道：日志落盘 + 远程操控 + 版本自检 + 提供 `/latest.*` |
| `tools/check-links.cjs` | 自检：扫描全部 `.md` 的相对链接，报告失效链接（退出码 1 = 有缺失） |
| `tools/purge-cdn.cjs` | 清 jsDelivr 缓存（⚠️ **默认 ref 是 `main`**，更新通道 v1.13.7 起走 `@latest` ⇒ 要显式 `--ref latest`；实测只覆盖 Cloudflare + Fastly，刷不到 gcore / 大陆镜像；接口必须用 GET）。cdn 是 Cloudflare 前置 ⇒ purge 刷得到，发版后可主动强制刷新 |
| `tools/probe-baidu.cjs` | 探针：实测「百度不挂科」题库接口 + XOR 解密 + 相似度（调研留档，发布件不依赖） |
| `tools/make-panel-harness.cjs` | **界面实证（v1.13.0 起）**：从发布件里抽出「面板 + 设置中心 + 两个新模块」，拼成一个**本地静态预览页** `build/panel-harness.html`（配一套内存版 GM 存储，跑的是发布件里的真代码）。**离线，不碰超星** |
| `tools/shoot-panel.cjs` | **界面实证（v1.13.0 起）**：用系统 Edge/Chrome 打开上面那个本地页，截图 5 张（运行面板 / 设置中心全屏 / 窄屏 / 运行面板窄屏 / 设置中心下半屏）并统计实测数字（可见面板数、设置项行数、开关数、导航项数、摘要标签数、页面高度、JS 报错数），结果写 `build/shots/report.json` |
| `tools/shoot-baseline-panel.cjs` | **前后对照（v1.13.0 起）**：把**改动前的发布件**（默认 `build/chaoxing-helper.v1.12.9.js`，可用 `--dist` 换别的历史版本）用**与上面完全相同的量法**渲染并截图，产出 `build/shots/00-改动前-运行面板.png` 与 `report-baseline.json` —— 两组数字直接可比 |
| `tools/verify-cdn.cjs` | **发布件字节校验**：把 CDN 上某个 ref（`--ref vX.Y.Z`）的 `user.js` 与本地 `dist/` 逐字节比对（只看 `@version` 会得到假结论）。⚠️ **默认主机仍是 `gcore.jsdelivr.net`**（v1.13.2 起的默认值，工具本身没改）；但 **v1.13.7 起更新通道节点是 `cdn`** ⇒ 校验更新通道时要显式加 `--host cdn.jsdelivr.net` |
| `tools/check-release-consistency.cjs` | **发版一致性闸门（v1.14.1 新增）**：查三件事 —— ① 产物 `@version` == 要发的 tag；② README「安装地址」== 要发的 tag；③ **tag 快照里的 README 也钉在同一个 tag**（防「先打 tag 后改 README」⇒ 打开 tag 页面照抄安装地址会装到旧版）。用法 `node src/tools/check-release-consistency.cjs --tag vX.Y.Z`，退出码 1 = 有问题，先修再发 |
| `../scripts/run-tests.cjs` | **统一测试 runner**（v1.13.2 起）：跑 `tests/*.test.js` 全部测试，兼容 3 种汇总行语序，输出总套数 / 断言数；`--json` 出机器可读统计。**文档里的测试数字一律引用它，别手数** |
| `tools/page-probe/page-probe.js` | **真机只读取证（v1.13.2 起）**：在真实超星章节测验页的控制台整段粘入运行，一次采齐 ① 面板实测数字（可见面板 / 按钮 / 设置项 / 开关 / 导航 / 摘要）② 本页题型分布 ③ **填空题 DOM 结构**（input 的 name/id/class/路径、表单 action、附近按钮）。**只读**：不点击、不填写、不提交、不发请求；不用于考试页 |
