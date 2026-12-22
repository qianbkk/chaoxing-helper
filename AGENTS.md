# chaoxing-helper —— 工作约定（速查卡）

> **每轮都要进上下文，所以只留「必须记住」的。** 细则与取证见
> [docs/开发约定详解.md](docs/开发约定详解.md)，结论索引见 [docs/INDEX.md](docs/INDEX.md)。
>
> **项目**：超星学习通 ScriptCat 用户脚本（AI 版）的开发与发布工程。发布件 `dist/chaoxing-helper.user.js`；
> 基线 `src/baseline/chaoxing-helper.base.js`（脱敏 v1.8.2）；补丁链 `src/patches/patch-vX.Y.Z.ps1`（改产出前先改它）。

## 铁律

1. **改产出前先改生成脚本**（`src/patches/*.ps1` / `src/modules/*` / `src/build.ps1`）；
   手改 `dist/` = 白改。锚点替换必须断言**恰好命中 1 次**。
2. **改完必跑**：`pwsh -File src\build.ps1` → `npm test` → `node --check dist\chaoxing-helper.user.js`。
   **界面改动还要** `npm run panel:harness` + `npm run panel:shoot`（要图要数字，不靠读代码）。
3. **`.ps1` 必须是 LF**：锚点逐字比对行尾，CRLF 会让构建挂在「锚点命中 0 次」（build 里有闸门）。
4. **密钥不落盘**：API Key / 题库 Token 只存 ScriptCat 存储，不进源码、不进文档。
5. **公开仓库红线**：发布件里不得有挖矿载荷、他人邮箱、硬编码密钥、第三方服务器地址、上游赞赏码；
   正式版更新地址不得指向 `127.0.0.1`。（`tests/release-meta.test.js` 自动复查）
6. **GM 键与控件 id 一个都不许改**：32 个键由 `tests/v130-module.test.js` 钉死；
   面板就绪闸门靠 13 个 id —— 改 id ⇒ 面板初始化**静默不执行**（不报错，只是没反应）。
7. **文档纪律**：结论带依据；未验证就写「未验证」；旧结论错了用「⚠️ 更正」标注，不静默抹掉；
   新增文档先更新 `docs/INDEX.md`。
8. **提交不用问**：做完就 `git add` + `git commit` + `git push origin main`（中文提交信息，写清改了什么 + 为什么）。
   **只有打 tag / 发 Release 才需要用户明确说要发** —— 这条边界只管发版，不管提交。
9. **不打断用户正在跑的东西**：常驻服务 8123 / 8124、客户端开关、端口映射 —— 动之前先确认。
10. **默认关闭的开关不许擅自打开**：调试 / 直播 / 阅读 / 全程托管 / 考试端。
11. **考试真机红线**：只允许在 `examId=11739453` 那一场上做；严禁碰其他任何考试；探针只读。
12. **更新通道的硬规则**（v1.13.7 起）—— ① 两个地址是**同一个地址**；② ref 必须 **`@latest`**（`@main` 只许用在静态的 `@icon` 上）；③ 节点必须是 **`cdn.jsdelivr.net`**（两轮逐节点实测都跟得上当时的最新，且 Cloudflare 前置 ⇒ 官方 purge 刷得到）；④ **禁止**用 `gcore.jsdelivr.net` 与 `jsd.onmicrosoft.cn` 做更新通道（实测 `@latest` 分别停在 1.13.2-AI / 1.11.7-AI）；⑤ **安装地址与更新通道是两个角色** —— 安装 = `gcore` + 不可变 tag `@vX.Y.Z`（内容确定），更新 = `cdn` + `@latest`（会前进），**别写成同一个** → 详解 §21；
13. **tag 快照必须自洽**（v1.14.1 起）—— **先改 README 措辞与安装地址，再打 tag**；tag 指向的 commit 里 README 的安装地址必须钉在**同一个 tag**（否则打开 tag 页面照抄 ⇒ 装到旧版）。打 tag 前跑 `node src/tools/check-release-consistency.cjs --tag vX.Y.Z`（退出码 1 = 先修再发）→ 详解 §21；
    考试 DOM 纪律 → §23；直播边界 → §22；面板写法 → §24；配置契约 → §26；界面契约 → §30。

## 指针

| 要做的事 | 看哪 |
|---|---|
| 构建链 / 新增一个版本 / 改哪个文件才生效（45 个模块里只有 18 个是活的） | [src/README.md](src/README.md) |
| 界面能做什么、不能丢什么 | [docs/设置界面能力清单.md](docs/设置界面能力清单.md) |
| 设置项 / 存储键 / 落盘链路 | [docs/设置中心与统一配置.md](docs/设置中心与统一配置.md) |
| 更新通道与 CDN 实测 | [docs/安装与自动更新.md](docs/安装与自动更新.md) |
| 全部约定细则与取证 | [docs/开发约定详解.md](docs/开发约定详解.md) |

## 命令

```powershell
pwsh -File src\build.ps1   # 重建（official + debug 双变体 + node --check）
npm test                    # 36 套 / 2587 项断言；npm run test:json 出机器可读统计
npm run links               # 文档相对链接自检
npm run panel:harness       # 本地静态预览页（离线，不碰超星）
npm run panel:shoot         # 真实浏览器截图 + 实测数字 → build/shots/
npm run cdn:verify          # CDN 字节校验
npm run release:check       # 发版一致性闸门（产物/README/tag 快照三者对齐）-- --tag vX.Y.Z
```
