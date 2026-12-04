$ErrorActionPreference = 'Stop'
# =============================================================================
# 【临时探测脚本 / test】单变量实验：isStart 是不是计分的开关？
#
# 背景（新发现）：官方 30 秒节奏 × 4 次心跳、120 秒墙钟 → 账本 0 增长；
#   而早前 10 秒节奏 × 6 次 → 账本涨了 40.2 秒。密度不可能是唯一解释，
#   两者差别是 **isStart**：早前那批全部发 isStart=1，本批也发的是 isStart=1……
#   → 说明真正变量可能不是密度，而是「账本起点」或「t 参数」。
#   本实验逐个变量拆开，一次只改一个。
#
# 变量表（都用 userId=0 的独立账本，不碰学生账号）：
#   V1  isStart=1 连续 4 次 @30s（官方节奏）      → 看是否计分
#   V2  先 isStart=0 一次，再 isStart=1 ×3 @30s    → 看 isStart=0 是否是起点开关
#   V3  isStart=1 ×3 @30s，但 t 用**上一次心跳的 t**（模拟时钟不前进）
#   V4  isStart=1 ×3 @30s，但 t 用 Date.now()-3600*1000（伪造过去时间）
#
# 写法：-f 先算进变量再 Write-Output；函数不 return 数值；调用处不加 Out-Null。
# =============================================================================
$liveinfo = 'https://mooc1.chaoxing.com/ananas/live/liveinfo?liveid=8000292482101802&userid=0&clazzid=158789611&knowledgeid=1266095424&courseid=268157391&jobid=live-8000292482101802&ut=s&u=7CA963F7E4C6E65151F9A67E3CCFC24F'
$hb = 'https://zhibo.chaoxing.com/saveTimePc?streamName=LIVENEWr3QcIS5qvdoid26366881q49814&vdoid=vdoid26366881q49814&userId=0&courseId=268157391'
$referer = 'https://mooc1.chaoxing.com/ananas/modules/live/index.html?v=2022-1214-1139'

function Get-Ledger {
    $r = (Invoke-WebRequest -Uri $liveinfo -UseBasicParsing -TimeoutSec 25).Content | ConvertFrom-Json
    return [int64]$r.temp.data.playbackTimelong
}
function Send-HB {
    param([int]$IsStart, [int64]$T, [string]$UserId = '0')
    $url = "$hb&isStart=$IsStart&t=$T&userId=$UserId"
    try {
        $j = ((Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 20 -Headers @{ 'Referer' = $referer }).Content | ConvertFrom-Json)
        $line = "result={0} accepted={1} msg='{2}'" -f $j.result, $j.data.accepted, $j.msg
    } catch { $line = "ERROR: {0}" -f $_.Exception.Message }
    return $line
}
function Show-Ledger {
    param([string]$Tag, [int64]$Before, [int64]$After, [int]$Wall, [int]$Beats)
    $per = 0; if ($Beats -gt 0) { $per = [math]::Round(($After - $Before) / $Beats, 0) }
    $ratio = 0; if ($Wall -gt 0) { $ratio = [math]::Round(($After - $Before) / 1000 / $Wall, 3) }
    $line = "[{0}] {1} | {2} -> {3} ms | 增量={4} ms | 墙钟={5}s | 心跳={6} | 每心跳={7} ms | 倍率={8}" -f `
        $Tag, (Get-Date -Format 'HH:mm:ss'), $Before, $After, ($After - $Before), $Wall, $Beats, $per, $ratio
    Write-Output $line
}

Write-Output ("起始账本 = {0} ms  @{1}" -f (Get-Ledger), (Get-Date -Format 'HH:mm:ss'))

# ---- V1：纯 isStart=1，官方 30 秒节奏 × 4 ----
$b = Get-Ledger
for ($i = 1; $i -le 4; $i++) {
    Start-Sleep -Seconds 30
    $r = Send-HB -IsStart 1 -T ([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())
    Write-Output ("   V1 心跳{0}/4 @{1}: {2}" -f $i, (Get-Date -Format 'HH:mm:ss'), $r)
}
Show-Ledger 'V1 全isStart=1' $b (Get-Ledger) 120 4

# ---- V2：先 isStart=0 建立起点，再 isStart=1 × 3 ----
$b = Get-Ledger
$r = Send-HB -IsStart 0 -T ([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())
Write-Output ("   V2 起点(isStart=0) @{0}: {1}" -f (Get-Date -Format 'HH:mm:ss'), $r)
for ($i = 1; $i -le 3; $i++) {
    Start-Sleep -Seconds 30
    $r = Send-HB -IsStart 1 -T ([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())
    Write-Output ("   V2 心跳{0}/3 @{1}: {2}" -f $i, (Get-Date -Format 'HH:mm:ss'), $r)
}
Show-Ledger 'V2 isStart=0起步' $b (Get-Ledger) 90 4

# ---- V3：先 isStart=0 起步，然后 isStart=1 × 3，间隔 30 秒（把 V2 的 30s 间隔拉长到 60s 一次心跳，看是否按墙钟记）----
$b = Get-Ledger
$r = Send-HB -IsStart 0 -T ([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())
Write-Output ("   V3 起点(isStart=0) @{0}: {1}" -f (Get-Date -Format 'HH:mm:ss'), $r)
for ($i = 1; $i -le 2; $i++) {
    Start-Sleep -Seconds 60
    $r = Send-HB -IsStart 1 -T ([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())
    Write-Output ("   V3 心跳{0}/2 @{1}: {2}" -f $i, (Get-Date -Format 'HH:mm:ss'), $r)
}
Show-Ledger 'V3 60s间隔' $b (Get-Ledger) 120 3

Write-Output ("结束账本 = {0} ms  @{1}" -f (Get-Ledger), (Get-Date -Format 'HH:mm:ss'))
