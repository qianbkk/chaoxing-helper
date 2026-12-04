$ErrorActionPreference = 'Stop'
# =============================================================================
# 【临时探测脚本 / test】逐心跳高粒度实验 —— 定位「为什么官方 30 秒节奏能记分、我的不能」
#
# 矛盾（实测）：
#   · 15:47 官方播放器真在播时，账本**确实增长**（4.99 分 → 5.99 分，每 30 秒涨 30 秒）；
#   · 但我用 PowerShell 直接发 30 秒节奏心跳，学生账本 120 秒墙钟 **0 增长**；
#   · 10 秒间隔则增长（早前 6 次涨 40.2 秒）。
# ⇒ 差异不可能只在节奏上。候选原因：
#   V-a 缺 Cookie（官方播放器带登录态会话，我的请求没有）
#   V-b Referer 不同（官方是 zhibo 播放器页 / 卡片页，我用 mooc1 的 ananas 页）
#   V-c 需要「会话起点」：官方第一条 isStart=0 建立会话后才计分
#   V-d 服务端按墙钟差记账（有 isStart=0 的起点 + 后续心跳才推进）
#
# 本实验：每次只改一个变量，逐心跳读账本（高粒度 → 能看出「哪一次心跳开始记账」）。
# 全部用 userId=0 独立账本，不碰学生账号。
# =============================================================================
$liZ = 'https://mooc1.chaoxing.com/ananas/live/liveinfo?liveid=8000292482101802&userid=0&clazzid=158789611&knowledgeid=1266095424&courseid=268157391&jobid=live-8000292482101802&ut=s&u=7CA963F7E4C6E65151F9A67E3CCFC24F'
$hbZ = 'https://zhibo.chaoxing.com/saveTimePc?streamName=LIVENEWr3QcIS5qvdoid26366881q49814&vdoid=vdoid26366881q49814&userId=0&courseId=268157391'
$refAnanas = 'https://mooc1.chaoxing.com/ananas/modules/live/index.html?v=2022-1214-1139'
$refZhibo  = 'https://zhibo.chaoxing.com/8000292482101802?courseId=268157391&classId=158789611'

function Get-Ledger {
    $r = (Invoke-WebRequest -Uri $liZ -UseBasicParsing -TimeoutSec 25).Content | ConvertFrom-Json
    return [int64]$r.temp.data.playbackTimelong
}
function Send-HB {
    param([int]$IsStart = 1, [string]$Referer = $refAnanas, [hashtable]$Extra = @{})
    $t = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    $url = "$hbZ&isStart=$IsStart&t=$t"
    foreach ($k in $Extra.Keys) { $url += "&" + $k + "=" + [uri]::EscapeDataString([string]$Extra[$k]) }
    try {
        $j = ((Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 20 -Headers @{ 'Referer' = $Referer }).Content | ConvertFrom-Json)
        $line = "ok={0} accepted={1} msg='{2}'" -f $j.result, $j.data.accepted, $j.msg
    } catch { $line = "ERR {0}" -f $_.Exception.Message }
    return $line
}
# 逐心跳实验：$beats 次心跳，每次心跳后立刻读账本
function Beat-Run {
    param([string]$Tag, [int]$Interval, [int]$Beats, [int]$FirstIsStart = 1, [string]$Referer = $refAnanas, [hashtable]$Extra = @{})
    $before = Get-Ledger
    $line = "[{0}] 起始账本={1} ms  @{2}" -f $Tag, $before, (Get-Date -Format 'HH:mm:ss')
    Write-Output $line
    $prev = $before
    for ($i = 1; $i -le $Beats; $i++) {
        Start-Sleep -Seconds $Interval
        $isS = if ($i -eq 1) { $FirstIsStart } else { 1 }
        $r = Send-HB -IsStart $isS -Referer $Referer -Extra $Extra
        $now = Get-Ledger
        $line = "   心跳{0}/{1} isStart={2} @{3} | {4} | 账本={5} ms | 本次增量={6} ms" -f `
            $i, $Beats, $isS, (Get-Date -Format 'HH:mm:ss'), $r, $now, ($now - $prev)
        Write-Output $line
        $prev = $now
    }
    $line = "[{0}] 结束 账本={1} ms  本段总增量={2} ms  墙钟≈{3}s" -f `
        $Tag, $prev, ($prev - $before), ($Beats * $Interval)
    Write-Output $line
}

Write-Output ("起点 uid0账本 = {0} ms  @{1}" -f (Get-Ledger), (Get-Date -Format 'HH:mm:ss'))

# V-1：30 秒节奏，逐心跳读（看是否「从第 2 次开始计分」）
Beat-Run -Tag 'V1 30s普通' -Interval 30 -Beats 4 -FirstIsStart 1

# V-2：先 isStart=0 建立会话，再 30 秒节奏逐心跳读
Beat-Run -Tag 'V2 isStart0起步+30s' -Interval 30 -Beats 4 -FirstIsStart 0

# V-3：10 秒节奏，逐心跳读（对照：早前 10 秒是涨的，看逐次增量是不是 ≈10000）
Beat-Run -Tag 'V3 10s对照' -Interval 10 -Beats 4 -FirstIsStart 0

# V-4：15 秒节奏（扫描里 15s 是 0 增长，逐心跳确认）
Beat-Run -Tag 'V4 15s对照' -Interval 15 -Beats 4 -FirstIsStart 0

Write-Output ("结束 uid0账本 = {0} ms  @{1}" -f (Get-Ledger), (Get-Date -Format 'HH:mm:ss'))
Write-Output '判读：看每次心跳的「本次增量」。若 V1/V2 全 0 而 V3 有增量 → 节奏阈值在 10~15s 之间。'
Write-Output '     若 V2（isStart=0 起步）开始增长 → 说明必须先建立会话。'
