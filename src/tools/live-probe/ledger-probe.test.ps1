$ErrorActionPreference = 'Stop'
# =============================================================================
# 【临时探测脚本 / test】用 userId=0 的独立账本做 saveTimePc 记账口径实验
#
# 为什么用 userId=0：liveinfo 对 userid=0 返回的是**独立账本**，
#   与学生账号 293791822 完全隔离 → 可自由做高密度实验，不污染学生账号。
#
# 判读口径：
#   · 每条心跳记的量 ≈ 心跳间隔本身（总增量 ≈ 墙钟）→ 服务端按墙钟差记账 → 密度安全；
#   · 每条心跳记一个固定量（加密时总增量 ≫ 墙钟）→ 按条数记账 → 存在"刷快"空间 = 红线，
#     实现必须只用官方 30 秒节奏，绝不加密。
#
# 写法约定（避免踩过的坑）：
#   · -f 先算进变量，再 Write-Output；不把 -f 塞进方法调用里（会被当成多参数）。
#   · 函数不 return 数值，结果塞进脚本级数组 $script:rows。
#   · 调用处不加 | Out-Null（会把函数内输出一起吞掉）。
# =============================================================================
$liveinfo = 'https://mooc1.chaoxing.com/ananas/live/liveinfo?liveid=8000292482101802&userid=0&clazzid=158789611&knowledgeid=1266095424&courseid=268157391&jobid=live-8000292482101802&ut=s&u=7CA963F7E4C6E65151F9A67E3CCFC24F'
$hb = 'https://zhibo.chaoxing.com/saveTimePc?streamName=LIVENEWr3QcIS5qvdoid26366881q49814&vdoid=vdoid26366881q49814&userId=0&courseId=268157391'
$referer = 'https://mooc1.chaoxing.com/ananas/modules/live/index.html?v=2022-1214-1139'
$script:rows = @()

function Get-Ledger {
    $r = (Invoke-WebRequest -Uri $liveinfo -UseBasicParsing -TimeoutSec 25).Content | ConvertFrom-Json
    return [int64]$r.temp.data.playbackTimelong
}

function Send-HB {
    $t = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    try {
        $j = ((Invoke-WebRequest -Uri "$hb&isStart=1&t=$t" -UseBasicParsing -TimeoutSec 20 -Headers @{ 'Referer' = $referer }).Content | ConvertFrom-Json)
        $line = "result={0} accepted={1}" -f $j.result, $j.data.accepted
    } catch {
        $line = "ERROR: {0}" -f $_.Exception.Message
    }
    return $line
}

function Invoke-Phase {
    param([string]$Name, [int]$Seconds, [int]$IntervalSec)
    $before = Get-Ledger
    $beats = 0
    if ($IntervalSec -gt 0) {
        $beats = [math]::Floor($Seconds / $IntervalSec)
        for ($i = 1; $i -le $beats; $i++) {
            Start-Sleep -Seconds $IntervalSec
            $r = Send-HB
            $line = "   {0} 心跳{1}/{2} @{3}: {4}" -f $Name, $i, $beats, (Get-Date -Format 'HH:mm:ss'), $r
            Write-Output $line
        }
    } else {
        Start-Sleep -Seconds $Seconds
    }
    $after = Get-Ledger
    $delta = $after - $before
    $per = 0
    if ($beats -gt 0) { $per = [math]::Round($delta / $beats, 0) }
    $ratio = 0
    if ($Seconds -gt 0) { $ratio = [math]::Round($delta / 1000 / $Seconds, 3) }
    $line = "[{0}] {1} | 账本 {2} -> {3} ms | 增量={4} ms ({5}s) | 墙钟={6}s | 心跳={7} | 每心跳={8} ms | 倍率={9}" -f `
        $Name, (Get-Date -Format 'HH:mm:ss'), $before, $after, $delta, [math]::Round($delta / 1000, 1), $Seconds, $beats, $per, $ratio
    Write-Output $line
    $script:rows += [pscustomobject]@{ Phase = $Name; WallSec = $Seconds; Beats = $beats; DeltaMs = $delta; PerBeatMs = $per; Ratio = $ratio }
}

$line = "起始账本 = {0} ms  @{1}" -f (Get-Ledger), (Get-Date -Format 'HH:mm:ss')
Write-Output $line

Invoke-Phase -Name 'A静默60s' -Seconds 60 -IntervalSec 0
Invoke-Phase -Name 'B官方30s' -Seconds 120 -IntervalSec 30
Invoke-Phase -Name 'C加密10s' -Seconds 60 -IntervalSec 10
Invoke-Phase -Name 'D加密5s' -Seconds 60 -IntervalSec 5
Invoke-Phase -Name 'E再静默60s' -Seconds 60 -IntervalSec 0

$line = "结束账本 = {0} ms  @{1}" -f (Get-Ledger), (Get-Date -Format 'HH:mm:ss')
Write-Output $line
Write-Output '---- 汇总 ----'
foreach ($r in $script:rows) {
    $line = "{0,-14} 墙钟={1,4}s 心跳={2,3} 增量={3,7} ms 每心跳={4,6} ms 倍率={5}" -f `
        $r.Phase, $r.WallSec, $r.Beats, $r.DeltaMs, $r.PerBeatMs, $r.Ratio
    Write-Output $line
}
