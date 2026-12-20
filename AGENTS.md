# chaoxing-helper —— 工作约定

这个文件是**改文件前必读**的约定。跟仓库相关的自动化工具、AI 助手都按它行事。

## 1. 项目定位

超星学习通 ScriptCat 用户脚本（AI 版）的开发与发布工程。

- 发布件：`dist/chaoxing-helper.user.js`（+ `dist/chaoxing-helper.meta.js`）
- 起点基线：`src/baseline/chaoxing-helper.base.js`（脱敏后的 v1.8.2 发布件）
- 补丁链：`src/patches/patch-vX.Y.Z.ps1`，每个负责一次版本跃迁
- 早期版本（v1.1~v1.8.2）那条「来源脚本原件 → 逐版打补丁」的链在**私有存档仓库**
  `qianbkk/scriptcat-chaoxing-helper` 里，本仓库从 v1.9.0 起独立演进。

## 2. 目录结构

```
chaoxing-helper/
├── README.md              ← 仓库总入口（唯一入口）
├── AGENTS.md              ← 本文件
├── CHANGELOG.md           ← 版本演进记录（改了什么/为什么/怎么验证的）
├── NOTICE.md              ← 来源、许可与致谢
├── LICENSE                ← GPL-3.0
├── package.json           ← npm scripts（build / test / links / panel:harness / panel:shoot / cdn:verify / verify）
├── .editorconfig          ← 行尾与缩进口径（与 .gitattributes 同口径：js/md/json = LF，ps1 = CRLF）
├── scripts/
│   └── run-tests.cjs      ← 统一测试 runner（`--json` 出机器可读统计）
├── src/
│   ├── README.md          ← 构建链说明 + 如何新增一个版本
│   ├── build.ps1          ← 一键重建
│   ├── baseline/          ← 本仓库基线（补丁链起点）
│   ├── patches/           ← 增量补丁脚本
│   ├── modules/           ← 整块注入脚本的独立模块源码
│   ├── assets/            ← 被内联进脚本的第三方资产
│   └── tools/             ← 构建期工具 + 本机调试通道
├── dist/                  ← 发布件（提交进版本库，也是 Release 资产源）
│   ├── chaoxing-helper.user.js   ← 完整脚本，别人装的就是它
│   ├── chaoxing-helper.meta.js   ← 只有 ==UserScript== 元数据块
│   └── README.md
├── build/                 ← 中间产物 + 调试变体（gitignore，可随时删）
├── archive/               ← 历史 temp / tmp / logs 的归档（gitignore；log-sink 仍按原路径写 logs/）
├── tests/                 ← 二十七套测试，改完必跑（共 1993 项断言）
├── logs/                  ← 本机调试日志（gitignore）
└── docs/                  ← 结论与取证，入口是 docs/INDEX.md
    ├── INDEX.md                    ← 文档索引（按角色给出阅读顺序）
    ├── 安装与自动更新.md            ← 装脚本、配 AI 接口、自动更新与排错
    ├── 开发与构建.md                ← 构建链、发布件、测试、调试通道
    ├── 设置中心与统一配置.md          ← v1.13.0 起：设置中心形态、27 项设置全表、兼容性契约、实测数据、未验证清单
    ├── 设置界面能力清单.md            ← v1.13.2：界面能力清单（控件 / 存储键 / 硬约束）—— 改界面前先对这份清单
    ├── 来源与安全说明.md            ← 来源溯源、许可与安全自查（NOTICE 的详细版）
    ├── AI答题改造方案.md            ← 答题链路的设计与取舍
    ├── v1.3附加模块说明.md           ← 实验性功能与未验证清单
    ├── v1.4章节测验与字体解密说明.md  ← 字体解密、章节测验与提交判定
    └── 直播任务点支持说明.md          ← 直播任务点：机制、实测数据、合规边界
```

目录约定要点：

- **公开仓库没有 `reference/` 目录**。来源信息（脚本坐标、作者、许可）统一放在 `NOTICE.md`
  与 `docs/来源与安全说明.md` 里，不单独建目录放链接。
  （本机仓库目录里有一份被 `.git/info/exclude` 屏蔽的 `reference/` 上游快照档案，不进版本库。）
- `src/baseline/` 存在，是补丁链的起点；不要绕过它直接改 `dist/`。
- `dist/` 里**只有两个固定名文件**（脚本 + 它的元数据块），文件名不带版本号，理由见
  [dist/README.md](dist/README.md)。

## 3. 硬性约定

1. **所有产出写入本目录**，不要写到父目录、桌面或其他磁盘位置。
2. **改产出文件前必须先改生成脚本**：`src/patches/*.ps1`、`src/modules/*.js`、`src/build.ps1`。
   直接手改 `dist/` 里的发布件 = 脚本与产出会失同步，下次重建就白改。
   - 字符串锚点替换：每处替换前**断言锚点恰好命中指定次数**（`Replace-Once`）；
   - 整段替换：按「起始标记 / 结束标记」区间定位（模块内部被改过时不能全文匹配）。
3. **改完必须跑全部测试 + 语法校验**：
   ```powershell
   pwsh -File src\build.ps1
   npm test                                                          # 二十七套，共 1993 项断言
   npm run test:json                                                 # 机器可读统计：文档里的数字引用它
   node --check dist\chaoxing-helper.user.js
   ```
   > 改动前的基线是 **26 套 / 1846 项**（v1.13.1），
   > v1.13.2 改动后是 **27 套 / 1993 项**（新增 `tests/v132-module.test.js` 171 项）。
   > ⚠️ 测基线时**必须把调试变体放进 `build/chaoxing-helper.debug.user.js`**：
   > `tests/release-meta.test.js` 里有一组 5 条断言是**条件执行**的（文件不存在就 SKIP），
   > 少了它会得到一个**偏小的假数**。
4. **API Key / 题库 Token 绝不写进源码**，也不进任何文档示例。由使用者自己在面板里填，
   存在 ScriptCat 存储（`unrivalAiKey` / `tikutoken`）。
5. **公开仓库红线**（发布件部分由 `tests/release-meta.test.js` 自动复查，人也别破）：
   - **发布件**（`dist/`）里不得出现：挖矿载荷（域名 / 账号 / 启动调用）、
     他人的邮箱等个人信息、硬编码密钥、第三方服务器地址（早期版本里取签名令牌与
     兜底查答案那两处地址）、**上游作者的赞赏码**（v1.11.5 起已删，别加回去）；
   - 正式版的 `@updateURL` / `@downloadURL` 不得指向 `127.0.0.1`；
   - **基线（`src/baseline/`）与历史文档**里可以保留取证原文（早期版本里的第三方地址、
     挖矿痕迹、赞赏码等）——那是「改动过程可审计」的证据，不是发布件；
     但**不要把它们抄进发布件**。
6. **文档纪律**：结论必须带依据（行号 / 实测命令与输出）；未验证就写「未验证」；
   改代码要同步改文档；发现旧结论错了用「⚠️ 更正」标注，不静默抹掉。
   引用文件时只引当前存在的文件名，已废弃的文档不留链接。
7. **新增目录 / 文档前先问**：动既有目录结构（新增子目录、改索引）之前先确认。
8. **Git 约定**：默认分支 `main`，提交信息用中文写清「改了什么 + 为什么」；
   提交前先跑测试。`build/`、`logs/`、`tmp/`、`temp/` 已在 `.gitignore` 里排除。
   - **提交（`git add` + `git commit` + `git push origin main`）不需要额外授权** ——
     任务做完就该提交，**别拿「要不要提交」去问用户**。
     ⚠️ 只有 **打 tag** 与 **发 GitHub Release** 才属于「发版」，需要用户明确说要发；
     这条边界**只管发版，不管提交**（v1.13.2 那次把两者混在一起问，是本规则的反例）。
   - 提交粒度：一个版本一件事；`feat` / `fix` / `docs` 分开提交。
   - 提交前把 `git status` 看一遍，确认没有误加 `build/`、`logs/`、临时脚本。
9. **不要打断用户正在运行的东西**：本机有两个常驻服务
   （8123 发布件服务、8124 调试接收端），动它们之前先确认；
   端口映射、客户端开关之类属于破坏性操作，必须先拿到明确授权。
10. **脚本管理器是 ScriptCat**：在 Tampermonkey 下会持续打橙色告警，且
    `@storageName`、跨标签页同步等能力不保证。报告问题前先确认用户用的是哪个管理器。
11. **提交门槛有个历史坑**：早期版本沿用的
    `Math.floor((total - questionNum) / total) * 100 >= accuracy`
    是**先除后取整**，比例 < 1 一律算 0%，会把「没答完」压成 0% 达标。
    改这块之前先想清楚，见
    [docs/v1.4章节测验与字体解密说明.md](docs/v1.4章节测验与字体解密说明.md)。
12. **推理型模型（MiniMax 等）思考 token 计入 `max_tokens`**：思考一长就把额度吃光，
    返回 `finish_reason=length` + 空 `content`。脚本里 `max_tokens` 已放宽到 8000，
    且对 `minimax` 端点额外下发 `reasoning_effort: 'low'`。
    以后再加 provider，**不要**把 `reasoning_effort` 无条件发给不认这个字段的服务。
13. **调试功能默认关闭**：`unrivalDbgEnabled` 默认 `'0'`。公开版保留调试代码，
    但装了脚本不会往任何地址发请求。改这个默认值前先想清楚是不是想给所有人开。
14. **版面：运行视图与设置中心分开（v1.13.0 重排，区块顺序是约定，不要随手调）**：
    - **运行视图**（页面默认显示的那部分）只有四样：
      左栏（`.unrival-maincol`）= 运行日志 → 任务列表；
      右栏（`.unrival-sidecol`）= 运行控制（`#runCtlPanel`，蓝色标题栏）
      → 当前配置摘要（`#cfgSummaryPanel`，10 个小标签，点一下跳到设置中心对应分组）；
    - **设置中心**（`#unrivalSettingsView`，整屏浮层，`#/settings` 路由，默认隐藏）：
      左侧 8 个分组导航 + 右侧分组内容，顺序固定为
      播放与刷课 → 题库 │ AI 接口（左右并排）→ 章节测验与作业
      → 直播任务点 → 阅读助手 → 考试端 → 高级与调试；
    - **运行控制仍然只放「开始/继续」（绿色 **大号**主按钮 `btn-lg btn-block`）
      与「暂停」（红色 **小号** `btn-sm btn-block`）**；
    - **v1.11.4 起：桌面端两栏不许换行**（`.unrival-mainrow { flex-wrap:nowrap; }`）。
      v1.11.2 用的是 `wrap`，两栏基准宽合计 902px，视口窄于约 1082px 时右栏会整块
      换行掉到页面最下面（用户反馈「开始按钮跑到最下面了」）——
      **改面板栅格时不要再引入换行**，否则右栏位置又跑掉；
    - 调试相关的东西永远在设置中心的最下面；运行日志和任务列表是主要部分，不塞到末尾；
    - 题库与 AI 的设置必须**分成两块、各存各的**（`saveCtButton` / `saveAiButton`），
      别再合并成一个「保存AI设置」；
    - 小块用 `.unrival-grid` 左右并排（v1.13.0 起 `align-items:flex-start`，两块不等高时不拉伸），
      主容器是 `col-md-10`；
    - 改面板 HTML 时，**整块替换**（起始标记 → 结束标记），
      旧的「任务列表 / 运行日志」面板必须一并被换掉，否则会留下重复 id。
    - ⚠️ 面板 HTML 在产物里是**模板串**：新 HTML 里**不能出现反引号和 `${`**；
      并且**这一行的缩进在历次补丁里变过**（12 → 0 → 4）——
      **做整块替换时锚点只写标签本身，不要带前导空格**（`'<div class="col-md-10 col-md-offset-1">'`
      而不是带 8 个空格的版本），否则某次补丁后会突然匹配不上。
    - ⚠️ 面板 HTML 里**多一个 `</div>` 是对的**：外层 `<div class="row">` 是基线里的，
      在面板文件范围之外打开、在末尾才关上。
15. **运行日志按标签页会话保存**（v1.10.0 起）：日志存 `sessionStorage`，
    语义是「关掉标签页再打开 = 新日志；翻章 = 日志保留」。
    `sessionStorage` 不可用时才退回 GM 存储。改这块别把会话语义改回永久保存。
16. **全程托管模式默认关闭**：`unrivalAutoRun` 默认 `'0'`。
    开启后遇到直播/阅读等做不了的任务会**跳过并继续**，而不是停下等人工 ——
    这是用户明确要的取舍，但**跳过 ≠ 完成**（那一节的任务点不会亮），
    相关说明与边界要在文档里写清楚。
17. **阅读助手默认关闭**：`unrivalReadAssist` 默认 `'0'`。
    它**只滚动、不发任何请求** —— 超星按真实浏览时长判定阅读任务完成，
    脚本不能加速、不能秒过。`tests/v111-module.test.js` 与 `tests/v112-module.test.js`
    各有一条断言专门守着「阅读模块里不得出现 `GM_xmlhttpRequest`」，改这块时别把这条线弄丢。
18. **运行日志有格式规范**（v1.11.2 起）：
    - 行格式固定 `[时间] [标签] 句子`；标签集固定 12 个（`logSpec.TAGS`）：
      视频 / 文档 / 测验 / 答题 / 题库 / AI / 阅读 / 托管 / 翻章 / 运行 / 设置 / 系统；
    - 句式是「动作 + 对象 + 结果（+ 原因）」，标点用中文全角；
    - **改日志文案要在 `src/patches/patch-vX.Y.Z.ps1` 里逐条改写**（带命中次数断言），
      不要靠运行时的关键词自动分类 —— 那类规则既不可测也不可审；
    - 开发自检类信息（页面就绪、面板整理、调试命令回显）只走调试通道，不进用户日志；
    - 同一句话在源码里只留一份；紧挨着重复的运行时消息由 `loghist` 合并成 `（×N）`；
    - `tests/v112-module.test.js` 会逐条扫描发布件，断言每条日志消息都带合法标签前缀。
19. **`src/modules/` 里 41 个文件里只有 16 个真正决定发布件内容**（v1.13.0 用脚本核实，v1.13.2 复算）：
    判据两条，按顺序问：① 补丁有没有用 `Join-Path $root 'src\modules\…'` 把它读进去？
    ② 读进去的那段内容**后来有没有被整段替换掉**？据此分四类（完整清单见
    [src/README.md](src/README.md) §「模块文件：活源码 vs 历史快照」）：
    - **① 活源码 16 个**（改了会进发布件）：
      `loghist.v1.10.js`、`autorun.v1.11.js`、`reading.v1.11.1.js`、
      `logging.v1.11.2.js`、`loghist.v1.11.2.js`、`autorun.v1.11.2.js`、`reading.v1.11.2.js`、
      `ctbank.v1.11.3.js`、
      `live.v1.12.3.js`（直播任务点助手，当前版本）、
      `liveplayer.v1.12.3.js`（直播播放页接管，当前版本）、
      `exam.v1.12.9.js`（考试端，当前版本：**AI 失败原因入日志**（HTTP 状态码 + 服务端文案）、
      **兜底策略可配**（GM 键 `unrivalAiFallback`，默认 `keep` = 保留原答案、不作答））、
      `cfg.v1.13.1.js`（**统一配置存储**：27 项设置的 schema + 取值门面 + 导出/导入
      + `watchRemoteChanges()` 跨标签页同步）、
      `settings.v1.13.2.js`（**设置中心**：即时保存、8 个分组、**只有本页浮层**
      —— v1.13.1 那套独立设置页 API 已删）、
      `panel.v1.13.2.html`（**面板 HTML 整块**，v1.13.2 整段替换 v1.13.1 那块面板；
      它是 HTML 不是 JS，但同样是构建输入，**改面板要改它**）；
    - **② 过渡版本 11 个**（被补丁读入，但输出已被后续版本整段替换 ⇒ 改它们不进发布件）：
      `live.v1.12.0.js`、`liveplayer.v1.12.1.js`、`liveplayer.v1.12.2.js`、
      `exam.v1.12.4.js`、`exam.v1.12.8.js`、`panel.v1.12.6.html`、
      `cfg.v1.13.0.js`、`settings.v1.13.0.js`、`panel.v1.13.0.html`、
      `settings.v1.13.1.js`、`panel.v1.13.1.html` ——
      **别删**（是审计痕迹），但**别以为改了它会生效**；
    - **③ 早期链模块 6 个**（v1.4~v1.7 的补丁读入，内容早已在基线里）：
      `cxdecrypt.v1.4.js`、`workauto.v1.4.js`、`debuglog.v1.5.js`、`pause.v1.5.js`、
      `layout.v1.6.js`、`debugcmd.v1.7.js`；
    - **④ 历史快照 8 个**（没有任何补丁读它们）：`debugcmd.v1.8.2.js`、`jumptype.v1.8.js`、
      `layout.v1.8.js`、`loghist.v1.8.js`、`loghist.v1.8.1.js`、`panelver.v1.8.js`、
      `workresult.v1.8.js`、`workresult.v1.8.1.js`；
    - 改它们**不会影响发布件**，改了等于没改；要改现在的行为，去改 ① 里的文件
      或对应补丁脚本里那段替换文本；
    - 旧版本模块文件**都不要删**：它们是「改动过程可审计」的证据；
    - ⚠️ 更正：本条此前写的是「21 个是构建输入 / 历史快照 16 个」——
      那是把「被补丁读入」当成「构建输入」的宽口径（21 + 16 = 37 > 目录里的 36，
      本身就对不上）。收紧成「真正决定发布件内容」后是 **39 = 16 + 9 + 6 + 8**（v1.13.1 口径）；
      v1.13.2 加了 `settings.v1.13.2.js` / `panel.v1.13.2.html`、同时把
      `settings.v1.13.1.js` / `panel.v1.13.1.html` 整段替换掉 ⇒ **41 = 16 + 11 + 6 + 8**。
    - 改动前先确认改哪个文件：跑
      ```powershell
      $all = Get-ChildItem src\modules -File | ForEach-Object { $_.Name }
      $refs = Select-String -Path src\patches\*.ps1 -Pattern "src\\modules\\([^']+)" -AllMatches |
              ForEach-Object { $_.Matches } | ForEach-Object { $_.Groups[1].Value } | Sort-Object -Unique
      "目录里 " + $all.Count + " 个；被补丁读入 " + $refs.Count + " 个"
      ```
      （v1.13.2 实测：目录 41 个、被读入 33 个 = 16 活源码 + 11 过渡版本 + 6 早期链）。
20. **题库一律走 `ctBank` 多源客户端，不要在别处再写一条查题链路**（v1.11.3 起）：
    - 三个免费源：icodef 主源、百度不挂科（零密钥）、icodef 备用源（**只在主源全败后才试**，
      它与主源共享 IP 额度，并行查会白白吃掉主源额度）；
    - **答案 → 选项必须走打分制**（`ctBank.matchText`），**不要**再写「首个包含即命中」：
      单选题只取最高分那一个；多选题按 `#` 分隔的多条答案陈述取并集；
      判断题走同义表；否定词（「不正确」）不能命中「正确」；
    - **失败要分类**：未收录（`-1`）**不算失败**、不熔断；流控（`-2`）退避重试；
      只有网络错误 / 超时才计入熔断；
    - 题库 Token 保持**选填**（实测匿名可用），任何 Key / Token 都不进源码与文档示例。
21. **正式版的更新通道：两个地址合并成同一个**（v1.11.8 起，v1.13.2 换节点）：
    - `@updateURL` 与 `@downloadURL` **都** →
      `https://gcore.jsdelivr.net/gh/qianbkk/chaoxing-helper@latest/dist/chaoxing-helper.user.js`
      （同一个地址：既是版本号源，也是下载源）；
    - 调试变体仍然指向本机 `127.0.0.1:8124`（本机自用必须走本机）；
    - **🚨 铁律一：两个地址必须是同一个地址**。
      依据是 ScriptCat 源码 `src/app/service/service_worker/script.ts` 第 1393-1399 行：
      下载地址与检查地址相同时，更新动作**直接复用「检查更新时已经取回的那份字节」**
      （`url === script.checkUpdateUrl ? entry.result.code : await fetchScriptBody(url)`），
      因此**结构上不可能**出现「版本号说是新版、下到的却是旧版」。
      拆成两个地址（`meta.js` + `user.js`）会重现 v1.11.6 的错配 ——
      CDN 的「文件树」与「文件内容」是两套缓存、刷新不同步
      （实测 `ms-cn` 上 `meta.js` 已是 1.11.6、`user.js` 还是 1.11.5），
      用户会**永远卡在更新循环里**。`tests/release-meta.test.js` 有断言专门守这条。
    - **🚨 铁律二：地址必须会前进** —— 用 `@latest`（解析到**不可变 tag**），
      **不钉死版本号 / SHA**，也**不用 `@main` 分支**。
      钉死 → 用户永远看不到下一版；
      `@main` 是可变引用，实测四个节点新鲜度差两代（`ms-cn` 的 `user.js` 还停在 1.11.5）。
    - **🚨 铁律三：更新通道以 CDN 为唯一出口**，不把「必须能连 GitHub」当前提
      （国内直连是一等约束）；GitHub Releases 降级为**备用安装地址**。
    - **🚨 铁律四（v1.13.2 新增）：更新通道的节点必须「会前进」且「国内直连」**。
      起因是实测发现 `jsd.onmicrosoft.cn` 的 `@latest` 存在**缓存毒化**：
      同一小时内先后返回过 **1.11.7** 与 **1.12.6**（**版本号会倒退**），
      响应头 `Age=0` 恒定、`EO-Cache-Status: HIT`、`Server: TencentEdgeOne`。
      逐节点实测（2026-12-21）：

      | 节点 | `@latest` 实测版本 | 国内直连 |
      |---|---|---|
      | `jsd.onmicrosoft.cn`（原通道） | **1.11.7**（同一小时内还返回过 1.12.6，**会倒退**） | ✅ 200 ms |
      | `cdn.jsdelivr.net` | 1.13.0 | ❌ SSL 握手失败 |
      | **`gcore.jsdelivr.net`** | **1.13.1 ✅（`Age=12s`，会前进）** | ✅ 1.3 s |
      | `testingcf.jsdelivr.net` | 1.13.1 ✅ | ✅ 1.1 s |
      | `fastly.jsdelivr.net` | — | ❌ 超时 |

      ⇒ **`gcore` 是唯一同时满足两条的节点**，`gcore` 不在 purge 覆盖范围内，
      所以「推 tag 后 12 小时内 `gcore` 仍停在上一版」是**预期行为**，不是故障。
    - ⚠️ **安装地址不走更新通道**：仍用 `jsd.onmicrosoft.cn` 的**不可变 tag 路径**
      （`@v1.13.1`，实测 795,688 B 与本地发布件**逐字节一致**、直连 200 ms 最快）——
      不可变路径不受别名缓存毒化影响。**别把安装地址也改成 `@latest`**。
    - **为什么 `@latest` 成立**：它解析到仓库的**不可变 tag** → 内容确定；
      同时跟随最高 semver tag → 版本号会前进（发新 tag 就自动前进，地址一个字都不用改）。
      实测五个节点 `@latest` 的 `user.js` 与本地发布件**逐字节一致**
      （v1.11.8 发布件实测 sha256 `ae9fed37855c84f2…`，545,907 B）。
      ⚠️ 更正：此处原写 `854f5650af08f5ef…` / 545,908 B —— 那是 **v1.11.7** 的字节值。
    - **已知代价（写清楚，别藏着）**：CDN 边缘 `s-maxage=43200`（12 小时），
      `purge.jsdelivr.net` 只覆盖 Cloudflare + Fastly → `ms-cn` / `gcore` / `testingcf`
      最多可能**滞后 12 小时**才知道有新版本。这只是「晚点知道」，**无害**
      （错配已从结构上消除）。检查更新改拉完整脚本（546 KB），
      总流量与原来「2 KB meta + 546 KB 下载」相同，且少一次请求。
    - ⚠️ **2026-12-20 实测（推 v1.13.0 tag 后立刻测）**：镜像 `jsd.onmicrosoft.cn` 的
      `@latest` **仍返回 1.12.6-AI**（响应头 `X-JSD-Version: 1.12.6`、`Age: 0`、
      `EO-Cache-Status: HIT`、`Server: TencentEdgeOne`、`s-maxage=43200`），
      而 `cdn.jsdelivr.net` 的 `@latest` **已经是 1.13.0-AI**（776,131 B，与本地 dist
      sha256 逐字节一致）。`node src/tools/purge-cdn.cjs` 只刷 CF + FY，**刷不到这个镜像**。
      ⇒ **推 tag 后想让本机/用户立刻拿到新版，装 `cdn.jsdelivr.net` 的 `@vX.Y.Z` 固定路径**
      （`https://cdn.jsdelivr.net/gh/qianbkk/chaoxing-helper@v1.13.0/dist/chaoxing-helper.user.js`），
      别用镜像的 `@latest` 验「发上去没有」—— 那会得到「已同步」的假结论。
    - ⚠️ **2026-12-20 实测（推 v1.13.1 tag 后立刻测）**：`cdn.jsdelivr.net` 的固定 tag 路径
      `https://cdn.jsdelivr.net/gh/qianbkk/chaoxing-helper@v1.13.1/dist/chaoxing-helper.user.js`
      → HTTP 200、**795,688 B**、`@version 1.13.1-AI` ✅；
      `.../v1.13.1/settings.html` → HTTP 200、**2,982 B** ✅。
      ⚠️ **jsDelivr 把 `.html` 一律按 `Content-Type: text/plain` 发**
      （外加 `X-Content-Type-Options: nosniff`）—— 它的安全策略，不是我们的问题。
      ⇒ 装了脚本不受影响（脚本按**网址**匹配，与内容类型无关；脚本会把整页接管成设置中心）；
      没装脚本时那一页会显示成「HTML 源码文本」而不是排版好的提示页。
    - **别再用单次测速下结论**：单次采样方差能到 5 倍，要 10 轮交错测。
      也别把 `jsd.onmicrosoft.cn` 当成「国内节点」—— 响应头显示它的边缘节点和
      `cdn.jsdelivr.net` **完全一样**（FRA + NRT），只是接入层在国内，
      **快在命中、不在线路**，而且刷新更顽固（边缘 Age 1610s vs 146s）、purge 刷不到。
      ⚠️ **v1.13.2 补充**：正因为它刷新顽固、且实测 `@latest` 会被缓存毒化，
      它现在**只做安装地址（不可变 tag 路径）**，**不再做更新通道**。
    - **安装地址要钉版本号路径**（`@v1.13.1`），别用 `@main`（否则新用户装到上一版），
      也别用 `@latest`（实测会拿到被毒化的旧版本）。
    - **发版必须校验字节，不能只看版本号**：`node src/tools/verify-cdn.cjs`
      （只看 `meta.js` 的 `@version` 会得到「已同步」的假结论）；
    - **推送顺序**：先推 `main`（含 `dist/`）→ 再打并推 **tag** → 最后发 Release。
      CDN 的 `@latest` 跟着 **tag** 走，tag 不存在它就不会前进。
22. **直播任务点的边界（v1.12.0 ~ v1.12.3 核实）**：
    - **默认关闭**：`unrivalLiveAssist` 默认 `'0'`。模式 B（无人值守，**完全不播放视频**
      也能计分）技术障碍已消除（实测脚本心跳会被计分），但**默认仍然关闭** ——
      这是「挂机」灰区里最明显的一档，属于使用者自己的取舍，别擅自改成默认开。
    - **服务端只认心跳、不校验视频是否真在播**：2026-12-04 那次任务点是在官方回放页
      **全程 `paused=true`、一条官方心跳都没发**的情况下记满的。这条事实必须写进文档与面板，
      不要用「真实播放」「真人观看」这类措辞把这件事盖过去。
    - **心跳节奏照抄官方的 30 秒**，不加密、不加密度、不伪造时间戳；
      完成判据以**服务端账本**（`liveinfo` 的 `playbackTimelong`）为准，本地计时只报「仅参考」。
    - **两条心跳流要互斥 —— 但实现方式在 v1.12.3 换了**（这条是踩过坑的）：
      - **v1.12.2 的做法（已废弃，害得第二场直播 72 分钟只记 61 秒）**：
        播放页接管成功时写 GM 键 `unrivalLiveBeatAt`，学习页看到键是新的就**不重复发**心跳。
        ⚠️ 这条压制是**静默**的（`return` 掉、**一条日志都不打**），
        从日志上看就是「心跳凭空消失」，排查成本极高。
      - **v1.12.3 的做法（当前）**：**学习页脚本心跳恒发**；
        互斥改由播放页侧**结构性抑制官方计分请求**来保证 ——
        接管时把官方 `setFunction` 换成「只加计数、不发请求」的替身，
        官方那条 `saveTimePc` 流**结构性消失**；解除接管时把官方函数**还原**。
      - **为什么必须换**：被 v1.12.2 压掉的那条（脚本自己的 `GM_xmlhttpRequest` 心跳）
        是**唯一被实测验证会计分**的路径；被换上来的那条（官方 `setFunction` 心跳）
        **从未被单独验证过计分**。
    - **⚠️ 2026-12-05 更正（第二场直播已定性）**：换到**第二场**直播
      （`jobid=live-7000292481111719`）后，72 分钟只被服务端记 61 秒 ——
      **原因不是服务端不认这场次，也不是 Worker 被节流，而是 v1.12.2 的「接管优先」
      静默压掉了脚本心跳**（详见 `docs/直播任务点支持说明.md` §3.5 与 §4 更正 5/6/7/8）。
      同时更正三条旧结论：① 18:03 那组「页面函数全无 / 121 次扑空」的探针读的是
      **学习页**不是回放页；② 「68 分钟没有进度回报」**不是**节流（账本没变就不打日志）；
      ③ 两场直播的差别是**脚本版本**（v1.12.1 vs v1.12.2），不是直播本身。
    - **文档纪律（这条是踩过坑的）**：直播相关的「成因」在 v1.12.0~v1.12.1 期间被写过三次
      定论（被节流 / 脚本初始化晚 / 官方页面脚本没跑），都被后来的实测推翻；
      v1.12.2 的「接管优先」也被当成定论用了三轮。
      现在**只写实测到的现象与数据**，推断要显式标注「推断」，
      `tests/v122-module.test.js` / `tests/v123-module.test.js` 有断言守着不许再写成定论。
    - **✅ 2026-12-05 复测结果**：v1.12.3 装上后重开课程，**心跳全部被服务端接受**
      （本轮 **85 条心跳，全部 `result=1 / accepted=true`，0 失败**；
      首拍 18:36:01Z、末拍 19:18:01Z，跨 **2,519.9 秒**），
      账本从 60,998 ms 涨到判定时读到的 **2,550,000 ms（42 分 30 秒 / 101.9%）**、
      事后结算 **2,580,870 ms / 103.11%**，
      **账本结算增量 2,519.9 秒 ≈ 心跳覆盖的墙钟 2,519.9 秒 ⇒ 速率 ≈1.00× 真实时间**；
      **03:18:01 脚本判定「直播观看时长已达 90% 门槛，任务点完成」**；
      回放页**接管 1 次就成功**、视频真播（`paused=false muted=true currentTime=31`）、
      `官方计分请求已抑制=是`。
      ⚠️ **还没验证到的**：最小化状态下是否继续涨、以及「官方心跳根本不计分」仍**只是推断**。
      ⇒ 方法论一条：**中途量速率会低估**（服务端按 5 分钟批次落账会滞后），
      速率结论要等终点结算。
      结论与实测数据见 [docs/直播任务点支持说明.md](docs/直播任务点支持说明.md) §3.6，
      取证脚本归档在 [src/tools/live-probe/](src/tools/live-probe/)。
23. **考试端的 DOM 纪律（v1.12.5 起，写代码前先看）**：
    - **详情页 ≠ 答题页**。实测详情页题面是 `.questionLi` / `span.qtContent` /
      `ul.mark_letter`；答题页样式包（`newBuiltStudent.css`）里那套是 `.stem_con` /
      `.stemText` / `.num_option` 字母块 / `.line_option_answer`，且**没有任何
      `input[type=radio|checkbox]` 样式**。两套几乎不重叠 ⇒ **别拿详情页的选择器
      去赌答题页**。依据见 [src/tools/exam-probe/exam-css-evidence.md](src/tools/exam-probe/exam-css-evidence.md)。
    - **多策略 + 去重**：考试端按 S1 详情页式 → S2 新版学生端式 → S3 结构启发式
      依次尝试，同一道题按**题干**去重（**题数不能翻倍**）。
    - **认不准就不做**：选项正文读不到（只剩 "A/B/C"）、选项数不在 2~12、题型不认识
      ⇒ **跳过这道题**，绝不乱点（超星多选错选直接 0 分）。
    - **点完要回读**：勾选后重新读一次 DOM 状态；页面不给选中信号时用内部标记防重复点。
    - **探针必须只读**：只 `querySelectorAll` + 读文本 + 读 `outerHTML`；
      **绝不 click、绝不改 DOM、绝不发网络请求**。探针是「不消耗考试机会」前提下
      取证的唯一现实办法（取证发生在用户本来就要考的那场考试里）。
      探针开关 `unrivalExExamProbe` **默认关闭**。
    - **仍然不自动交卷**（`#submitConfirmPop` + 切屏/离开/多终端强制收卷），
      `tests/v125-module.test.js` 有断言守着「代码里没有交卷逻辑」。
    - 措辞纪律：S2 是**依样式包推断**、S3 是**结构启发式**，
      文档里必须写「推断」，不能写成实测。
24. **面板的写法（v1.12.6 起，v1.13.2 重做后仍适用，写面板前先看）**：
    - **面板源码是独立文件**：现在是 `src/modules/panel.v1.13.2.html`（整块面板 HTML），
      由 `src/patches/patch-v1.13.2.ps1` 整段替换进产物。
      **改面板 = 改这个文件**，不是改 `dist/`。
    - **两个页面各有一块面板**：章节列表页（`col-md-10 col-md-offset-1`）与
      挂机小助手页（`col-md-6 col-md-offset-3`）。产物里面板 HTML 是**模板串**，
      替换锚点必须落在**第一块**面板上（`patch-v1.13.2.ps1` 的起止标记），
      **别跨到第二页去**（第二页在文件更靠后，模板串更晚才闭合）。
    - **模板串里不能出现反引号和 `${`**（会破坏产物语法）；
      **注释里也不能有** —— `patch-v1.13.2.ps1` 的守卫会抛错。
      `<div>` 与 `</div>` 必须配平（`tests/v110-module.test.js` 在断言）。
      ⚠️ **两处配平口径不同，别混**：**文件内**闭标签 = 开标签 + 1（外层 row 的开标签在基线里）、
      **模板体内**闭标签 = 开标签。
    - **控件一律用统一的类**，别再各写各的：
      - 布尔项 → `.unrival-switch`（`<label>` 包 `<input type="checkbox">` +
        `.unrival-switch-box`），说明写 `.unrival-switch-desc`；
      - 按钮组 → `.unrival-actions`（**不要用 `&nbsp;|&nbsp;` 文本分隔符**）；
      - 面板引导句 → `.unrival-lead`；面板内分组 → `.unrival-subhead`；
      - 状态文字 → `.unrival-status`；主按钮 → `.btn.unrival-primary`（每个面板最多一个）；
      - **带输入框的开关，输入框要放在 `<label>` 外面**，否则点输入框会连带勾选开关。
    - **内联 `<style>` 在 bootstrap 的 `<link>` 之前**：同优先级时 bootstrap 赢 ⇒
      自定义样式要**多写一个类**（`.btn.unrival-primary`）才压得住 `.btn-default`。
    - ⚠️ **v1.13.2 起这套「统一类名」换成了新设计系统**：新面板的样式**内嵌在面板文件里**
      （`<style id="unrivalPanelStyle">`，作用域限定在 `.unrival-ui`），
      开关轨道是 `.unrival-switch-track` / `.unrival-switch-knob`（不再是 `.unrival-switch-box`），
      按钮组是 `.unrival-runbtns` / `.unrival-acts`，分组是 `.unrival-group` + `.unrival-group-hd`。
      **但运行时写死的那几个类名一个都没变**（见规则 30）—— 那是**契约**，不是样式偏好。
    - **一级区块顺序与标题原文不许动**（规则 14），右栏只放运行控制，
      题库与 AI 分开存（规则 14）——`tests/v110-module.test.js`、
      `tests/v112-module.test.js`、`tests/v126-module.test.js` 都在盯着。
25. **AI 接口与兜底策略（v1.12.9 起）**：
    - **多供应商**：面板可保存多套（名称 + Base URL + 模型 + Key），
      GM 键 `unrivalAiProviders`（JSON 数组）/ `unrivalAiProviderActive`（当前生效的 id）；
      `aiState` / `aiReload` **优先取当前生效的供应商**，没有供应商才退回老键。
    - **老键必须继续写、继续读**（`unrivalAiBaseUrl` / `unrivalAiModel` / `unrivalAiKey`）——
      保存时同步写入当前供应商的值，老用户升级后行为不变，旧版本脚本也读得到。
    - **兜底策略默认 `keep`**（GM 键 `unrivalAiFallback`）：AI 不可用时**不写任何答案**、
      保留服务端已有的作答。`'first'`（只选第一项）是旧行为，
      它**会覆盖已答对的题**，多选还会多勾一个错项（超星多选错选直接 0 分）——
      想保留旧行为的人才手动切过去。
    - **AI 失败原因必须进日志**（`aiErrorText()`）：状态码 + 服务端文案。
      这个函数放在**模块级**（`src/modules/exam.v1.12.9.js` 顶层，不在 `examDom` 里）：
      面板的「测试连通性」与考试端的 AI 作答**共用同一个函数**（同一条链、同一个作用域；
      面板那段代码在模块之前，但只在点按钮时才调用，那时函数已定义好）。
      （MiniMax 的 `error.message`、OpenAI 的 `error.message`、`base_resp.status_msg`）。
      起因：2026-12-20 实测「AI 答不上」是 MiniMax HTTP 429 / 2056「Token Plan 用量上限」，
      而日志只有「未能作答」四个字，排查绕了一圈。
    - 密钥纪律不变：Key 只写进 ScriptCat 存储，**不进源码、不进文档**。
26. **统一配置与设置中心的契约（v1.13.0 起，写设置相关代码前先看）**：
    - **一个 GM 键都不许改、不许新增**：schema（`src/modules/cfg.v1.13.1.js`）里的
      `gm` 字段指的就是改动前那批键，写盘的还是那批键；
      运行时各处（直播助手 / 阅读助手 / 考试 / 题库 / 翻章…）照旧读那批键
      ⇒ **功能行为与 v1.12.9 逐字等价**。
      `tests/v130-module.test.js` 把那 27 个键逐字列出来断言「不多不少」，
      **改键名 = 改测试 = 破坏老用户配置**，别这么干。
    - **schema 是设置项的唯一真相源**：一个设置项的「存哪、默认多少、怎么校验、
      谁负责落盘、界面上叫什么、开了会发生什么」全写在 schema 一行里。
      面板 HTML 只负责结构与控件（`data-cfg-key` + 控件 id），
      **文案不要在 HTML 里再抄一份** —— 那正是 v1.12.9 之前「一份设置说三遍」的病根。
    - **设置中心是唯一的写入口**：改一个开关 → 触发对应的旧保存处理器
      （`updateRateButton` / `saveCtButton` / `saveAiButton` / `saveWorkAutoButton` /
      `saveExButton` / `saveDbgButton`）→ 旧处理器负责写盘、更新运行时全局变量、写日志。
      这 6 个按钮作为「兼容层」留在 DOM 里但**不显示**（`display:none`）——
      **别删**：删了就得把运行时全局更新、日志文案、暂停态下的翻章模式处理重写一遍。
    - **兜底写盘分支还在，但只在旧处理器还没绑上时才走**（v1.13.2）：
      独立页下线后本页浮层是**唯一入口**，正常路径永远是「触发旧处理器」。
      `scope: 'provider'` 的四个 AI 字段例外：它们必须**先**走
      `aiSaveCurrent()`（供应商列表 + 三个兼容老键一起写），
      只写老键会被 `aiProv.current()` 覆盖掉（运行时优先读供应商列表）。
      ⚠️ `aiList()` 每次都是重新解析 JSON，**改供应商必须在同一个数组对象里改**，
      改「另一个对象」再存回去等于没改（v1.13.1 真踩过）。
      ⚠️ **v1.13.2 补上的真 bug**：本页浮层走的是旧处理器分支（`saveAiButton`
      只写三个兼容老键、**不更新供应商列表**）⇒ 以前在本页改供应商等于没改；
      现在 `applyItem()` 里 `aiSaveCurrent()` 排在旧处理器**之前**。
    - **控件 id 一个都不许改**：htmlHook 的「面板已就绪」闸门硬编码了 13 个 id，
      改 id ⇒ 整个面板初始化**静默不执行**（不报错，只是没反应）。
    - **AI 供应商那 4 个字段（名称 / Base URL / 模型 / Key）值以运行时状态为准**
      （schema 里标了 `scope: 'provider'`）：设置中心**不回填**它们，
      免得用旧镜像键覆盖掉当前供应商的值；由 htmlHook 从 `aiState` 回填。
    - 快照键 `unrivalCfg.v2` 只用于导出 / 导入 / 对照，**不参与运行时取值**。
27. **考试相关的真机测试红线（用户 2026-12-20 明确要求）**：
    - **只允许在这一场考试上做真机测试**：
      `examId=11739453`（`mooc1-api.chaoxing.com/exam-ans/exam/test/examcode/examnotes?examId=11739453&courseId=254998557&classId=126827613&cpi=339890336`）；
      **严禁碰其他任何考试**（别人的考试、别的课程、别的场次都不行）。
    - 考试端默认关闭（`unrivalExExam`）**且只作答、不自动交卷**；
      DOM 探针（`unrivalExExamProbe`）是只读的，不点任何选项、不消耗考试机会。
    - 任何自动化验证（单测 / 静态预览 / 截图）都**不许访问超星考试页**：
      单测用夹具，预览页是本地静态页（`src/tools/make-panel-harness.cjs` 生成），
      两者都不发任何外部请求。
28. **界面改动要有实证（v1.13.0 起）**：改完面板别只靠「读代码觉得对」——
    跑 `node src/tools/make-panel-harness.cjs` 生成本地静态预览页，
    再跑 `node src/tools/shoot-panel.cjs` 用真实浏览器截图 + 统计实测数字
    （可见面板数 / 设置项行数 / 开关数 / 页面高度 / JS 报错数）。
    两个工具都**离线**，不碰超星；截图落在 `build/shots/`（gitignore）。
29. **独立设置页已整条下线（v1.13.1 起有，v1.13.2 移除）**：
    - ⚠️ **v1.13.2 起不存在独立设置页**：用户实际使用中那个页面**始终加载不出来
      （只显示纯文本）、打开它还得挂代理** ⇒ 整条下线。
      删掉的东西：`settingsCenter.isStandalonePage` / `initStandalone` / `openStandalone` /
      `standaloneUrl` / `STANDALONE_*` 五个 API、产物里的独立页分支、
      `@match *://cdn.jsdelivr.net/gh/qianbkk/chaoxing-helper*`、仓库根的 `settings.html` 静态壳。
      **功能一项没少**：全部保留在本页浮层（顶栏「设置」按钮 → toggle）。
    - **别把独立页那套加回来**：它在新设计里没有任何价值，且实测是「打不开 + 要代理」的负资产。
    - 面板 HTML 在产物里是**一份**模板串（顶层变量 `UNRIVAL_PANEL_HTML`）。
      改面板要改 `src/modules/panel.v1.13.2.html`（构建输入），别手改产物。
    - 跨标签页同步用 `GM_addValueChangeListener`，**只看 `remote === true`**：
      本页自己写的变更 `remote` 是 false，动了会自己触发自己（越改越乱）。
    - ⚠️ **更新通道的 `@latest` 别用 `jsd.onmicrosoft.cn`**（实测会被缓存毒化、版本号会倒退），
      用 `gcore.jsdelivr.net`；**安装地址**才用 `jsd.onmicrosoft.cn` 的固定 tag 路径。
30. **界面重做要守能力清单 + 运行时契约（v1.13.2 起）**：
    - **改界面前先对 [docs/设置界面能力清单.md](docs/设置界面能力清单.md)** ——
      那份清单列全了「能用的功能、可展示的东西」（运行视图控件 / 8 组 27 项设置 /
      AI 供应商 5 控件 / 导入导出 7 控件 / 可展示信息 / 硬约束），
      **只列能力，不含布局**。重做界面时**能力一个都不许丢**。
    - **运行时写死的类名不许改**（改了就静默失效）：
      `.unrival-chip(.on/.off)`、`.unrival-saved(.ok)`、`.unrival-status(.ok/.warn)`、
      `.unrival-switch-label/.unrival-switch-desc`、
      `.unrival-cfg-title/.unrival-cfg-desc/.unrival-cfg-unit`、
      `.unrival-clickable/.unrival-arrow/.unrival-collapsed`。
    - **「开始/继续」「暂停」必须用 Bootstrap 类名**
      （`btn btn-success btn-lg btn-block` / `btn btn-danger btn-sm btn-block`）：
      运行时 `_syncPauseUI()` 会**整体改写**这两个按钮的 class，
      写成自定义类名会被冲回 Bootstrap 外观（主按钮绿色大号、次按钮红色小号是约定）。
    - **面板就绪闸门 13 个 id 一个都不许改**：`unrivalLiveAssist` `unrivalRate`
      `updateRateButton` `reviewModeButton` `autoDoWorkButton` `autoSubmitButton`
      `autoSaveButton` `saveCtButton` `saveAiButton` `pauseStartButton`
      `unrivalAutoRun` `unrivalReadAssist` `testAiButton`。
    - **折叠功能是 v1.4 的用户反馈需求**，不许悄悄删掉；
      v1.13.2 重做面板后运行时**同时认新旧标记**（`.panel` / `.unrival-card`、
      `.panel-heading` / `.unrival-card-hd`、`.panel-body` / `.unrival-card-bd`）——
      改这块时要两边都顾上。
    - **兼容层 6 个按钮必须在 DOM 里且所在容器 `display:none`**：
      `updateRateButton` `saveCtButton` `saveAiButton` `saveWorkAutoButton`
      `saveExButton` `saveDbgButton`。

## 4. 本机调试通道（维护者自用）

```powershell
# 调试接收端（日志落盘 + 远程操控 + 版本自检），端口 8124
node src\tools\log-sink.cjs

# 发布件服务（安装/更新用），端口 8123
pwsh -File src\tools\serve-dist.ps1

# 投递命令 / 看日志
curl -X POST http://127.0.0.1:8124/__cmd -H 'Content-Type: application/json' -d '{"cmd":"status"}'
curl 'http://127.0.0.1:8124/__log?tail=100'
```

调试变体（`build/chaoxing-helper.debug.user.js`）的更新地址指向本机接收端，
正式版（`dist/chaoxing-helper.user.js`）的更新地址指向 GitHub Releases。
接收端优先返回调试变体，所以本机自用时「接收端发现新版本 → 脚本自动弹安装页」这条闭环成立。
