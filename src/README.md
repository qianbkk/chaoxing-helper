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
   │                                                                                                             ─→ build/chaoxing-helper.user.js
   │                                                                                                          ─→ dist/chaoxing-helper.user.js
   │                                                                                                          ─→ build/chaoxing-helper.meta.js  ─→ dist/chaoxing-helper.meta.js
   └─ patch-v1.9.0.ps1  -Mode debug   ─→ …（同一条链，每步再跑一次）─→ build/chaoxing-helper.debug.user.js
                                                                        build/chaoxing-helper.debug.meta.js
```

补丁链是**逐版递进**的：每一步都作用在上一步的产物上，中间产物落在 `build/`（gitignore）。
新增一版 = 新增一个 `patch-vX.Y.Z.ps1`，并在 `src/build.ps1` 里挂进链条。

**两种变体只差两行元数据**（`@updateURL` / `@downloadURL`）：

- **正式版** → `@updateURL` 与 `@downloadURL` **是同一个地址**：jsDelivr 国内接入镜像
  `jsd.onmicrosoft.cn` 的 `@latest` 完整脚本（版本号会前进、内容确定，且检查与下载
  复用同一份字节 —— 结构上不可能下到旧版）；别人装的就是它；
- **调试变体** → 本机接收端 `127.0.0.1:8124`，维护者自用，
  能被 AI agent 通过命令通道远程操控（`pause` / `resume` / `status` / `reload` / `goto` / `set` / `dump`）。

## 模块文件：活源码 vs 历史快照

`src/modules/` 里放着 33 个模块文件，但**只有 18 个会进到发布件里**。
判据只有一条：**补丁脚本有没有用 `Join-Path $root 'src\modules\…'` 把它读进去**。

### 活源码（构建输入，18 个）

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
| `live.v1.12.0.js` | `patch-v1.12.0.ps1` | 直播任务点助手：参数解析 + 回放页 + 账本轮询 + 达标判定 + 心跳（**已被 v1.12.3 整段替换，保留作审计痕迹，别删**） |
| `liveplayer.v1.12.1.js` | `patch-v1.12.1.ps1` | 直播播放页接管 v1.12.1（**已被 v1.12.2 整段替换，保留作审计痕迹，别删**） |
| `liveplayer.v1.12.2.js` | `patch-v1.12.2.ps1` | 直播播放页接管 v1.12.2：重试 + 诊断字段 + 静音续播 + GM 键去重（**已被 v1.12.3 整段替换**） |
| `live.v1.12.3.js` | `patch-v1.12.3.ps1` | 直播任务点助手 v1.12.3：计分源回到脚本心跳 + 心跳诊断 + 探针字段 |
| `liveplayer.v1.12.3.js` | `patch-v1.12.3.ps1` | 直播播放页接管 v1.12.3：结构性抑制官方计分请求 + 还原 + 诊断 |
| `exam.v1.12.5.js` | `patch-v1.12.5.ps1` | 考试端（`var examDom = {...}`）：**多策略识别**（S1 详情页式 → S2 新版学生端式 → S3 结构启发式，按题干去重）+ 置信度校验 + 点击后回读 + **只读 DOM 探针**（**已被 v1.12.7 整段替换，保留作审计痕迹，别删**） |
| `exam.v1.12.7.js` | `patch-v1.12.7.ps1` | 考试端（`var examDom = {...}`）v1.12.7：按**实测的真实答题页**重做 —— 新增 answerPage 策略（题块 `.questionLi[data=qid]`、选项行 `.stem_answer .answerBg` + 字母 `span[data]` + 正文 `.answer_p`）、填空/简答走页面 UEditor、翻页只点「下一题」（「下一步」停手）、判「已选」只看字母 span 的 class（**页面的 `aria-checked` 是服务端旧值**）、点完回读 `#answer<qid>`（**已被 v1.12.8 整段替换，保留作审计痕迹，别删**） |
| `exam.v1.12.8.js` | `patch-v1.12.8.ps1` | 考试端（`var examDom = {...}`）v1.12.8：**按实际情况处理** —— 面板「强制重答」开关（GM 键 `unrivalExExamForce`，默认关；重考时服务端会带回上次答案，默认会整卷跳过）、**交卷限制读页面实际值**（`#submitLimitTime` → `#groupMinLimitTime`，不再写死 10 分钟）、**整卷预览页（`/mooc2/exam/preview`）单独识别并停手**（不识别题、不探针、不作答）（**已被 v1.12.9 整段替换，保留作审计痕迹，别删**） |
| `panel.v1.12.6.html` | `patch-v1.12.6.ps1` | **章节列表页的面板 HTML 整块**（不是 JS，是 HTML）：开关化 + 按钮分组 + 说明分层（`.unrival-switch` / `.unrival-actions` / `.unrival-lead` / `.unrival-subhead` / `.unrival-status` / `.btn.unrival-primary`） |
| `exam.v1.12.9.js` | `patch-v1.12.9.ps1` | 考试端（`var examDom = {...}`）v1.12.9：**AI 不通时看得见 + 兜底可配** —— 失败原因（HTTP 状态码 + 服务端文案，如 MiniMax 的 429/2056）一路透传到日志；**兜底策略可配**（GM 键 `unrivalAiFallback`，默认 `keep` = 保留原答案、不作答；`first` = 旧行为「只选第一项」）。`aiErrorText()` 放在**模块级**（不在 `examDom` 里）：面板「测试连通性」在同一条链、同一个作用域里共用它 |

### 历史快照（不参与构建，16 个）

`cxdecrypt.v1.4.js`、`workauto.v1.4.js`、`debuglog.v1.5.js`、`pause.v1.5.js`、
`layout.v1.6.js`、`layout.v1.8.js`、`debugcmd.v1.7.js`、`debugcmd.v1.8.2.js`、
`jumptype.v1.8.js`、`panelver.v1.8.js`、`loghist.v1.8.js`、`loghist.v1.8.1.js`、
`workresult.v1.8.js`、`workresult.v1.8.1.js`、`exam.v1.12.4.js`、`exam.v1.12.8.js`

> `exam.v1.12.4.js` 仍被 `patch-v1.12.4.ps1` 读入、`exam.v1.12.8.js` 仍被 `patch-v1.12.8.ps1` 读入（所以
`Select-String -Path src\patches\*.ps1 -Pattern 'src\modules\'` 有 **18 处引用**），
> 但它们的输出分别已被 `patch-v1.12.5.ps1` / `patch-v1.12.9.ps1` 整段替换 ⇒ **改它们不会进发布件**。

这些文件的内容**早已在基线里**（基线 = 脱敏后的 v1.8.2 发布件），
或者在补丁链里被后续版本**整段替换**掉了。

> ⚠️ **改历史快照不会影响发布件** —— 改了等于没改。
> 要改现在的行为：改上表的活源码，或改对应补丁脚本里那段替换文本。
>
> 留着的理由：改动过程可审计 —— 想知道某个模块是哪一版引入的、上一版长什么样，
> 直接看这些快照 + `git log`，比翻聊天记录可靠。
>
> 核对方法（结论随时可复现）：
> ```powershell
> Select-String -Path src\patches\*.ps1 -Pattern 'src\\modules\\'
> # 输出 25 处引用：其中 18 处对应上表的活源码，
> # 另外 6 处来自 v1.4~v1.7 的早期补丁链（那些模块的内容早已进基线，属历史快照）
> ```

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
3. **更新构建脚本** `src/build.ps1`：把新补丁挂进链条。
4. **更新测试**：`tests/` 里的断言跟着改（版本号、产物路径、新增行为）。
5. **重建 + 全测**：
   ```powershell
   pwsh -File src\build.ps1
   node tests\release-meta.test.js
   ```
6. **更新文档**：`CHANGELOG.md`（改了什么/为什么/怎么验证的）、`README.md`（版本历史表）、
   必要时 `docs/`（结论与依据）。**未验证的必须写未验证。**
7. **发版**（顺序不能反：先推 `main` → 再打并推 **tag** → 最后发 Release）：
   ```powershell
   git push origin main
   git tag vX.Y.Z ; git push origin vX.Y.Z
   gh release create vX.Y.Z --title "vX.Y.Z" --notes "……" `
       dist\chaoxing-helper.user.js dist\chaoxing-helper.meta.js
   # 发版必须校验字节（只看 @version 会得到假结论）
   node src\tools\verify-cdn.cjs --ref vX.Y.Z
   ```
   更新通道是**同一个 CDN 地址**（`jsd.onmicrosoft.cn` 的 `@latest` 完整脚本，同时作
   `@updateURL` 与 `@downloadURL`），`@latest` 跟随**不可变 tag** 前进 —— tag 没推上去别名就不会动。
   安装地址钉版本号（`@vX.Y.Z`）。CDN 边缘最长滞后 12 小时才看见新 tag，属已知无害代价
   （版本号与字节同源，不会下错版本）。发布件用**固定文件名**，发新版只是往新 tag 的 Release
   挂同名资产，不改任何地址。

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
| `tools/purge-cdn.cjs` | 清 jsDelivr 缓存（默认刷 `@latest`；实测只覆盖 Cloudflare + Fastly，刷不到大陆镜像；接口必须用 GET） |
| `tools/probe-baidu.cjs` | 探针：实测「百度不挂科」题库接口 + XOR 解密 + 相似度（调研留档，发布件不依赖） |
