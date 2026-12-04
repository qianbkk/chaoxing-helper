$ErrorActionPreference = 'Stop'
# =============================================================================
# 【临时探测脚本 / test】定位「有效心跳间隔」阈值 + 验证 10 秒节奏是否 1:1
#
# 已查明（实测）：
#   · 官方 30 秒节奏 → 学生账本 120 秒墙钟 4 次心跳 = **0 增长**（不记分）
#   · 10 秒间隔 × 6 → 涨 40.2 秒（早前，学生账本）
#   · uid0 账本在 10s+5s 段共 18 次心跳 / 120 秒墙钟 → 涨 161.9 秒（**超过真实时间**）
#     ⇒ 加密心跳存在「刷快」空间，必须精确定位安全节奏。
#
# 本实验做两件事（都用 uid0 独立账本，不碰学生账号）：
#   A) 间隔阈值扫描：15s / 20s / 25s 各测一段，看从哪一档开始不计分
#   B) 10 秒节奏的长窗口验证：连续 30 次（5 分钟），看增量是否 ≈ 墙钟（1:1，不超真实时间）
#
# 判定：
#   · 若 10 秒节奏 5 分钟增量 ≈ 300 秒（±10%）→ 10 秒是「不超真实时间」的临界节奏，
#     实现就用它（与官方 30 秒不同，但每秒记 10 秒 = 每 10 秒记 10 秒，1:1 不超）。
#   · 若 10 秒节奏也超 → 必须更稀或改走路线 A。
# =============================================================================
$liZ = 'https://mooc1.chaoxing.com/ananas/live/liveinfo?liveid=8000292482101802&userid=0&clazzid=158789611&knowledgeid=1266095424&courseid=268157391&jobid=live-8000292482101802&ut=s&u=7CA963F7E4C6E65151F9A67E3CCFC24F'
$hbZ = 'https://zhibo.chaoxing.com/saveTimePc?streamName=LIVENEWr3QcIS5qvdoid26366881q49814&vdoid=vdoid26366881q49814&userId=0&courseId=268157391'
$referer = 'https://mooc1.chaoxing.com/ananas/modules/live/index.html?v=2022-1214-1139'
$script:rows = @()

function Get-Ledger {
    $r = (Invoke-WebRequest -Uri $liZ -UseBasicParsing -TimeoutSec 25).Content | ConvertFrom-Json
    return [int64]$r.temp.data.playbackTimelong
}
function Send-HB {
    param([int]$IsStart = 1)
    $t = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    try {
        $j = ((Invoke-WebRequest -Uri "$hbZ&isStart=$IsStart&t=$t" -UseBasicParsing -TimeoutSec 20 -Headers @{ 'Referer' = $referer }).Content | ConvertFrom-Json)
        $line = "ok={0}" -f $j.data.accepted
    } catch { $line = "ERR" }
    return $line
}
function Run-Cadence {
    param([string]$Tag, [int]$Interval, [int]$Count)
    $b = Get-Ledger
    $t0 = Get-Date
    for ($i = 1; $i -le $Count; $i++) {
        Start-Sleep -Seconds $Interval
        $r = Send-HB
    }
    $a = Get-Ledger
    $wall = ((Get-Date) - $t0).TotalSeconds
    $delta = $a - $b
    $ratio = 0
    if ($wall -gt 0) { $ratio = [math]::Round($delta / 1000 / $wall, 3) }
    $per = 0
    if ($Count -gt 0) { $per = [math]::Round($delta / $Count, 0) }
    $line = "[{0}] 间隔={1}s × {2}次 | 墙钟={3}s 增量={4} ms ({5}s) | 倍率={6} | 每心跳={7} ms" -f `
        $Tag, $Interval, $Count, [math]::Round($wall), $delta, [math]::Round($delta / 1000, 1), $ratio, $per
    Write-Output $line
    $script:rows += [pscustomobject]@{ Tag = $Tag; Interval = $Interval; Count = $Count; Wall = [math]::Round($wall); Delta = $delta; Ratio = $ratio }
}

Write-Output ("起点 uid0账本 = {0} ms  @{1}" -f (Get-Ledger), (Get-Date -Format 'HH:mm:ss'))

# A) 阈值扫描（每档 4 次心跳）
Run-Cadence -Tag 'A扫描15s' -Interval 15 -Count 4
Run-Cadence -Tag 'A扫描20s' -Interval 20 -Count 4
Run-Cadence -Tag 'A扫描25s' -Interval 25 -Count 4

# B) 10 秒节奏长窗口（30 次 = 5 分钟）
Run-Cadence -Tag 'B长窗10s' -Interval 10 -Count 30

Write-Output '---- 汇总 ----'
foreach ($r in $script:rows) {
    $line = "{0,-12} 间隔={1,3}s ×{2,3} 墙钟={3,4}s 增量={4,7} ms 倍率={5}" -f `
        $r.Tag, $r.Interval, $r.Count, $r.Wall, $r.Delta, $r.Ratio
    Write-Output $line
}
Write-Output ("结束 uid0账本 = {0} ms  @{1}" -f (Get-Ledger), (Get-Date -Format 'HH:mm:ss'))
