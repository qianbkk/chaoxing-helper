$ErrorActionPreference = 'Stop'
# =============================================================================
# 【临时探测脚本 / test】真实 Chrome 播放器实测 —— 只读账本，不发任何心跳
#
# 为什么要改做这个实验：
#   PowerShell 探测**不带 Cookie**，而官方播放器带登录态 →
#   用无 Cookie 探测推「节奏阈值」方向可能是错的。
#   真实事实（15:47 实测）：官方播放器每 30 秒记 30 秒。
#
# 本脚本只做两件事：读账本、发一条「窗口状态」提示给用户。
#   阶段 1（可见）：用户在直播页点播放，窗口保持可见，90 秒，读 3 次账本
#   阶段 2（最小化）：用户最小化 Chrome，再 90 秒，读 3 次账本
#
# 判读：
#   阶段 1 涨 ≈ 90 秒  → 官方 30 秒节奏在可见窗口确实记分（Cookie/会话是关键，不是节奏）
#   阶段 2 涨 ≈ 0      → 最小化后停摆（Chrome 后台节流）→ 需要 Worker 或启动参数
#   阶段 2 仍涨 ≈ 90 秒 → 最小化不影响（Chrome 对音频豁免等）→ 什么都不用改
# =============================================================================
$liS = 'https://mooc1.chaoxing.com/ananas/live/liveinfo?liveid=8000292482101802&userid=293791822&clazzid=158789611&knowledgeid=1266095424&courseid=268157391&jobid=live-8000292482101802&ut=s&u=7CA963F7E4C6E65151F9A67E3CCFC24F'

function Get-Ledger {
    $r = (Invoke-WebRequest -Uri $liS -UseBasicParsing -TimeoutSec 25).Content | ConvertFrom-Json
    return [int64]$r.temp.data.playbackTimelong
}

Write-Output '=== 阶段 1：窗口可见（请在直播页点播放，保持窗口可见）==='
$b = Get-Ledger
Write-Output ("起点 {0} ms  @{1}" -f $b, (Get-Date -Format 'HH:mm:ss'))
for ($i = 1; $i -le 3; $i++) {
    Start-Sleep -Seconds 30
    $a = Get-Ledger
    Write-Output ("读数{0}/3 @{1}  账本={2} ms  本段增量={3} ms" -f $i, (Get-Date -Format 'HH:mm:ss'), $a, ($a - $b))
}

Write-Output ''
Write-Output '=== 阶段 2：窗口最小化（现在把 Chrome 最小化，播放继续）==='
$b2 = Get-Ledger
Write-Output ("起点 {0} ms  @{1}" -f $b2, (Get-Date -Format 'HH:mm:ss'))
for ($i = 1; $i -le 3; $i++) {
    Start-Sleep -Seconds 30
    $a2 = Get-Ledger
    Write-Output ("读数{0}/3 @{1}  账本={2} ms  本段增量={3} ms" -f $i, (Get-Date -Format 'HH:mm:ss'), $a2, ($a2 - $b2))
}

$a3 = Get-Ledger
Write-Output ''
Write-Output ("总计：可见段增量={0} ms，最小化段增量={1} ms" -f ($b - $b), ($a3 - $b2))
Write-Output '判读：可见段应 ≈90000 ms；最小化段若 ≈0 → 停摆，若 ≈90000 → 不影响。'
