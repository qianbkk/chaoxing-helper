# live-probe —— 直播任务点取证的探测脚本与输出（归档）

> 这些是 **2026-12-03 ~ 12-04** 两轮实测用的探测脚本与它们的输出，
> 结论与解读见 [../../../docs/直播任务点支持说明.md](../../../docs/直播任务点支持说明.md)。
> 归档到仓库里是为了让「结论有依据」这件事**可复核** —— `tmp/` 目录随时会被清掉。

## 怎么用

每个 `*.test.ps1` 都是**独立**的一次性探针（用 PowerShell 7 跑），
它们只读地访问超星的公开接口，**不会改动任何账户数据**：

```powershell
pwsh -File quiet-baseline.test.ps1     # 零干扰基线：120 秒不发心跳，看账本涨不涨
pwsh -File player-observation.test.ps1  # 可见 vs 最小化两段观测
```

脚本里写死了当次实测用的课程/直播参数（本人学号 uid、课程 id 等）；
换课程要改脚本顶部的变量。**这些是本人自己的数据**；主播 uid 未写入任何文件。

## 文件对照

| 脚本 | 输出 | 这一轮证明了什么 |
|---|---|---|
| `quiet-baseline.test.ps1` | `quiet-baseline.out.txt` | 零干扰基线：两个账本都 **0 增长** → 服务端只在收到心跳时计分 |
| `player-observation.test.ps1` | `player-observation.out.txt` | 可见 +30000 ms/30 秒；最小化 **0**（成因当时未定，见文档 §3.2） |
| `player-check.test.ps1` | `player-check-visible.out.txt` | 反例：窗口**可见**但播放器 Pause 时账本同样 **0** |
| `heartbeat-probe.test.ps1` | `heartbeat-probe.out.txt` | `/saveTimePc` 的契约与响应（参数齐全即 `accepted:true`，带 `serverTime`） |
| `ledger-probe.test.ps1` | `ledger-probe.out.txt` | `userid=0` 独立账本实验：确认记账口径与身份绑定 |
| `student-cadence-probe.test.ps1` | `student-cadence-probe.out.txt` | 学生账本 + `uid0` 账本双账本节奏扫描 |
| `cadence-scan.test.ps1` | `cadence-scan.out.txt` | 不同心跳节奏的对比扫描 |
| `beat-granular.test.ps1` | `beat-granular.out.txt` | 更细粒度的节拍观测 |
| `isstart-probe.test.ps1` | `isstart-probe.out.txt` | `isStart=0`（开始）/ `isStart=1`（进行中）的语义 |
| `make-throttle-probe.test.ps1` | `throttle-probe.test.html` | 生成一个本地页面，用来对比「页面定时器 vs Worker 定时器」在后台的表现 |

## 引用这些数据时的纪律

- 结论写「实测」时，**指明哪个脚本的哪个输出**；
- 观察窗只有几十秒的，要写清窗口长度（§3.2 的 91 秒窗口就是反例）；
- 被推翻的结论按 AGENTS 规则用「⚠️ 更正」标注，**不要静默删掉旧数字**。
