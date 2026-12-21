# archive/ —— 本机归档（**不进公开仓库**，整个目录被 `.gitignore` 排除）

> 这里是「**不可再生、但有取证或复用价值**」的本地产物收容处。
> 判断标准只有一条：**能不能从别处重建？** 能 ⇒ 不该躺在这儿；
> 不能（真机日志、第三方源码快照、分发说明）⇒ 留下并写清楚来历。

## 现在的留存规则

| 目录 | 留什么 | 为什么留 |
|---|---|---|
| `logs/` | 真机调试日志（面板落盘的 `debug-*.log`、远程指令 `commands-*.log`、服务 stdout/stderr） | **不可再生**：只在真机运行时才有；是「某结论当时到底发生了什么」的唯一一手证据 |
| `temp/probe/` | ScriptCat 源码快照（`.ts`） | **不可再生 + 不可再生其结论**：v1.11.8 那次「版本号与下载字节必须同源」的取证对象就是这些文件 |
| `temp/share/pkg/` | 旧版分发包里的**说明类**文件（安装说明、网络自测脚本、校验和清单） | 复用价值：以后再发安装包可以直接复用，不用重写 |

## 已经清掉的（留个记录，免得以为丢过东西）

| 清掉的东西 | 为什么是垃圾 |
|---|---|
| `tmp/` 整个目录 | 直播探针脚本与输出的**完整副本**（与 `src/tools/live-probe/` 逐字节相同，只是行尾不同）——`src/tools/live-probe/` 已经是它的正式归档位置 |
| `tmp/final-tabs.png` | 与 `src/tools/live-probe/final-tabs.png` **sha256 完全相同** |
| `tmp/commit-msg-*.txt`、`tmp/doc-sync.ps1`、`tmp/handoff-*.md` | 一次性提交信息草稿与临时脚本，任务完成即无意义 |
| `temp/probe/{cx_test,latest_probe,rel_user}.js` | 三份**旧版发布件的重复副本**（v1.11.7 / v1.11.8 各一份），git 历史与 `reference/` 里都有 |
| `temp/share/*.zip` | 两个 256 KB 的旧版 mac 安装包（v1.11.7 / v1.11.8），已发布过、不可再生价值为零 |
| `temp/share/pkg/chaoxing-helper.user.js` | 与上面 `rel_user.js` 同一份字节的副本 |
| `temp/{dbg-v127.cjs, migrate-archive.ps1, release-notes-v1.11.8.md}` | 一次性调试脚本、归档迁移脚本、旧发版草稿 |

> 迁移到回收站（可恢复），不是永久删除。

## 什么**不**该往这儿放

- **能重建的中间产物** → 归 `build/`（补丁链串联产物、预览页、截图），一条
  `pwsh -File src\build.ps1` 全部重建，删了没任何损失；
- **发布件与源码** → 归 `dist/` 与 `src/`；
- **第三方脚本快照** → 归 `reference/`（溯源用，见该目录 README）；
- **任何人机可读文档** → 归 `docs/`（进版本库）。

## 相关

- 调试通道（落盘到 `logs/`）：[../src/README.md](../src/README.md) §工具
- 直播任务点取证（已正式归档到 `src/tools/live-probe/`）：[../docs/直播任务点支持说明.md](../docs/直播任务点支持说明.md)
