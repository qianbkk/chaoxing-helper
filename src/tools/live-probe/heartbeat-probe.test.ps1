$ErrorActionPreference = 'Stop'
# 【临时探测脚本 / test】目的：查清 saveTimePc 的服务端记账口径
#   段A：90 秒不发任何心跳 → 观察后台自然漂移（基线斜率）
#   段B：60 秒内发 6 次心跳（10 秒一次）
#   段C：60 秒内发 12 次心跳（5 秒一次）
# 若 B、C 的斜率与 A 相同 → 按墙钟差记账（密度无关，可安全用 Worker 驱动）
# 若 B、C 斜率随心跳条数线性上升 → 按心跳条数记账（增密 = 刷快，红线）
$liveinfo = 'https://mooc1.chaoxing.com/ananas/live/liveinfo?liveid=8000292482101802&userid=293791822&clazzid=158789611&knowledgeid=1266095424&courseid=268157391&jobid=live-8000292482101802&ut=s&u=7CA963F7E4C6E65151F9A67E3CCFC24F'
$hb = 'https://zhibo.chaoxing.com/saveTimePc?streamName=LIVENEWr3QcIS5qvdoid26366881q49814&vdoid=vdoid26366881q49814&userId=293791822&courseId=268157391'
$referer = 'https://mooc1.chaoxing.com/ananas/modules/live/index.html?v=2022-1214-1139'

function Get-Progress {
    $r = (Invoke-WebRequest -Uri $liveinfo -UseBasicParsing -TimeoutSec 25).Content | ConvertFrom-Json
    $d = $r.temp.data
    return [int64]$d.playbackTimelong
}

function Send-Heartbeat {
    $t = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    try {
        $resp = (Invoke-WebRequest -Uri "$hb&isStart=1&t=$t" -UseBasicParsing -TimeoutSec 20 -Headers @{ 'Referer' = $referer }).Content
        $j = $resp | ConvertFrom-Json
        return "result=$($j.result) accepted=$($j.data.accepted) code='$($j.code)'"
    } catch {
        return "ERROR: $($_.Exception.Message)"
    }
}

function Show([string]$tag, [int64]$ms, [int64]$delta, [int]$seconds) {
    Write-Output ("[{0}] {1}  playbackTimelong={2} ms ({3} min)  段内增量={4} ms  墙钟={5}s  斜率={6} ms/s" -f `
            $tag, (Get-Date -Format 'HH:mm:ss'), $ms, [math]::Round($ms / 60000, 3), $delta, $seconds, [math]::Round($delta / [math]::Max($seconds, 1), 1))
}

# ---- 段 A：静默 90 秒 ----
$a0 = Get-Progress
Write-Output ("[A 起] {0}  baseline={1} ms" -f (Get-Date -Format 'HH:mm:ss'), $a0)
Start-Sleep -Seconds 90
$a1 = Get-Progress
Show 'A 静默90s' $a1 ($a1 - $a0) 90

# ---- 段 B：60 秒 / 6 次心跳 ----
$b0 = Get-Progress
$last = ''
for ($i = 1; $i -le 6; $i++) {
    Start-Sleep -Seconds 10
    $last = Send-Heartbeat
    Write-Output ("   B 心跳{0}/6 @{1}: {2}" -f $i, (Get-Date -Format 'HH:mm:ss'), $last)
}
$b1 = Get-Progress
Show 'B 10s/次x6' $b1 ($b1 - $b0) 60

# ---- 段 C：60 秒 / 12 次心跳 ----
$c0 = Get-Progress
for ($i = 1; $i -le 12; $i++) {
    Start-Sleep -Seconds 5
    $last = Send-Heartbeat
    Write-Output ("   C 心跳{0}/12 @{1}: {2}" -f $i, (Get-Date -Format 'HH:mm:ss'), $last)
}
$c1 = Get-Progress
Show 'C 5s/次x12' $c1 ($c1 - $c0) 60

Write-Output ('---- 结论读法 ----')
Write-Output ("A斜率={0} ms/s   B斜率={1} ms/s   C斜率={2} ms/s" -f `
        [math]::Round(($a1 - $a0) / 90, 1), [math]::Round(($b1 - $b0) / 60, 1), [math]::Round(($c1 - $c0) / 60, 1))
