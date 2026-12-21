# dist/ —— 发布件

这里放**当前发布版**，也是 GitHub Release 的资产源。整个目录只有两个固定名文件：

| 文件 | 作用 | 对应元数据 |
|---|---|---|
| `chaoxing-helper.user.js` | 完整脚本，别人装的就是它 | `@downloadURL` |
| `chaoxing-helper.meta.js` | 只有 `==UserScript==` 元数据块 | 人工查看用（更新通道**不指向它**） |

（外加本说明文件 `README.md`。）

## 为什么不带版本号

ScriptCat 会把「安装时的来源地址」记成脚本的来源，之后点「检查更新」时
把地址里的 `user.js` 换成 `meta.js` 去拉元数据（`deriveMetaUrl = url.replace("user.js","meta.js")`）。
如果文件名带版本号（`…-v1.8.2.user.js`），升级后那个旧地址就失效了 ⇒ 检查更新报失败。

所以这里用**固定文件名**，发布新版时原地覆盖。

> 📌 **v1.13.7 起的实际地址**（与本文件旧描述不同，以这里为准）：
>
> | 用途 | 地址 |
> |---|---|
> | **更新通道**（`@updateURL` = `@downloadURL`，同一个地址） | `https://cdn.jsdelivr.net/gh/qianbkk/chaoxing-helper@latest/dist/chaoxing-helper.user.js` |
> | **安装地址**（不可变 tag 路径，内容确定） | `https://gcore.jsdelivr.net/gh/qianbkk/chaoxing-helper@v1.13.7/dist/chaoxing-helper.user.js` |
> | **备用安装地址**（GitHub，慢） | `https://github.com/qianbkk/chaoxing-helper/releases/latest/download/chaoxing-helper.user.js` |
>
> ⚠️ **两个地址角色不同，别混为一谈**：**安装地址**要「内容确定」（不可变 tag），
> **更新通道**要「会前进」（可变引用 `@latest`）—— 所以安装用 `gcore` + `@v1.13.7`，
> 更新用 `cdn` + `@latest`。
>
> 为什么更新通道不走 GitHub Releases：v1.11.6 起更新走 CDN（**不需要能连 GitHub**）；
> v1.13.2 把 CDN 节点从 `jsd.onmicrosoft.cn` 换成 `gcore.jsdelivr.net`；
> v1.13.5 把 ref 从 `@latest` 换成 `@main`；v1.13.6 把节点从 `gcore` 换成 `fastly`；
> ⚠️ **v1.13.7 最终定型为 `cdn.jsdelivr.net` + `@latest`** —— 2026-12-21 两轮逐节点实测
> （16:30 与 17:45）：
>
> | 节点 | `@latest` 实际返回 | `@main` 实际返回 | 直连延迟 |
> |---|---|---|---|
> | **`cdn.jsdelivr.net`** | **1.13.6-AI ✅（两轮都跟上了当时的最新）** | 1.13.5-AI | 1,362 ms |
> | `fastly.jsdelivr.net` | 1.13.4-AI | 1.13.4 / 1.13.5-AI | 7,558 ms |
> | `testingcf.jsdelivr.net` | 1.13.4-AI | 1.13.4-AI | 1,989 ms |
> | `gcore.jsdelivr.net` | **1.13.2-AI ❌ 停两版** | 1.13.4-AI | 3,741 ms |
> | `jsd.onmicrosoft.cn` | **1.11.7-AI ❌ 毒化缓存，停三版** | 1.13.4-AI | 163 ms |
>
> 不可变的 `@v1.13.6` 在五个节点都精确正确 ⇒ 问题出在「**可变引用 → 具体 commit**」这层
> **边缘缓存**（**按 POP 分配**，同一节点不同机房能差一两个版本），不是内容问题。
> 三条结论：① **节点必须选 `cdn`**（两轮都跟得上，且 Cloudflare 前置 ⇒ 官方 purge 接口刷得到；
> 实测 purge 后 `cdn@latest` 立刻 = 1.13.7 且与本地逐字节一致）；
> ② **`gcore` 与 `jsd.onmicrosoft.cn` 永远不要做更新通道**；
> ③ **不要用 `@main` 做更新通道**（分支→commit 映射同样滞后），`@main` 只用于静态的 `@icon`。
> 完整数据见 [../docs/安装与自动更新.md](../docs/安装与自动更新.md) §4。
>
> ⚠️ **`@icon` 用的是 `cdn` + `@main`**：`https://cdn.jsdelivr.net/gh/qianbkk/chaoxing-helper@main/src/assets/icon.png`
> （`src/assets/icon.png` 从 v1.13.3 起才有，用 `@latest` 可能 404）。
>
> 📌 **发版后记得清缓存**：`node src/tools/purge-cdn.cjs --ref latest`
> （默认 ref 是 `main`，更新通道走的是 `latest` ⇒ 要显式传 `--ref latest`），
> 否则边缘可能还指着上一个 tag。

## 发版步骤

```powershell
pwsh -File src\build.ps1            # 重建 dist/（含元数据块）
node tests\release-meta.test.js     # 发布卫生闸门：地址、版本、脱敏逐项复查
gh release create v1.9.0 --title "v1.9.0" --notes "……" `
    dist\chaoxing-helper.user.js dist\chaoxing-helper.meta.js
```

发完之后，别人点「检查更新」就会拿到新版本 —— 因为 `releases/latest` 指向最新 Release，
而元数据块里的 `@version` 更高。

发新版时把**同名资产**挂到新的 Release 上即可，脚本里的更新地址一个字都不用改。

## 本机调试变体不在这里

调试变体（`build/chaoxing-helper.debug.user.js`）的更新地址指向本机接收端
`127.0.0.1:8124`，只在维护者自己机器上用，**不进版本库、也不发 Release**。

本机安装 / 更新地址：

- 安装与更新（调试变体）：`http://127.0.0.1:8124/latest.user.js`
- 本机调试通道（命令与日志）：`http://127.0.0.1:8124/`
