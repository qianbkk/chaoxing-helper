$ErrorActionPreference = 'Stop'
# =============================================================================
# 【临时探测脚本 / test】在**学生真实账号**上跑官方 30 秒节奏，对照 userId=0 的结果
#
# 为什么必须在学生账号上重测：
#   之前「官方 30 秒节奏 → 0 增长」是在 userId=0 的账本上测到的，
#   而 userId=0 可能是**根本不计分的匿名账号** → 那个 0 增长什么都不能证明。
#   反过来，早前「10 秒 × 6 → +40.2 秒」是在学生账本上测到的。
#   两者不是同一个账本，不能互相推断。
#
# 安全性：这里**严格用官方 30 秒节奏**，不可能超过真实流逝时间，不会刷快。
#   （若探测显示加密节奏会超真实时间，那条路本项目直接放弃。）
#
# 对照组：同一时间窗内并行观察 userId=0 账本，看两个账本是否同步变化。
# =============================================================================
$student = '293791822'
$liS = 'https://mooc1.chaoxing.com/ananas/live/liveinfo?liveid=8000292482101802&userid=' + $student + '&clazzid=158789611&knowledgeid=1266095424&courseid=268157391&jobid=live-8000292482101802&ut=s&u=7CA963F7E4C6E65151F9A67E3CCFC24F'
$liZ = 'https://mooc1.chaoxing.com/ananas/live/liveinfo?liveid=8000292482101802&userid=0&clazzid=158789611&knowledgeid=1266095424&courseid=268157391&jobid=live-8000292482101802&ut=s&u=7CA963F7E4C6E65151F9A67E3CCFC24F'
$hbS = 'https://zhibo.chaoxing.com/saveTimePc?streamName=LIVENEWr3QcIS5qvdoid26366881q49814&vdoid=vdoid26366881q49814&userId=' + $student + '&courseId=268157391'
$hbZ = 'https://zhibo.chaoxing.com/saveTimePc?streamName=LIVENEWr3QcIS5qvdoid26366881q49814&vdoid=vdoid26366881q49814&userId=0&courseId=268157391'
$referer = 'https://mooc1.chaoxing.com/ananas/modules/live/index.html?v=2022-1214-1139'

function Get-Ledger([string]$u) {
    $r = (Invoke-WebRequest -Uri $u -UseBasicParsing -TimeoutSec 25).Content | ConvertFrom-Json
    return [int64]$r.temp.data.playbackTimelong
}
function Send-HB([string]$hb, [int]$isStart) {
    $t = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    try {
        $j = ((Invoke-WebRequest -Uri "$hb&isStart=$isStart&t=$t" -UseBasicParsing -TimeoutSec 20 -Headers @{ 'Referer' = $referer }).Content | ConvertFrom-Json)
        $line = "result={0} accepted={1} msg='{2}'" -f $j.result, $j.data.accepted, $j.msg
    } catch { $line = "ERROR: {0}" -f $_.Exception.Message }
    return $line
}

Write-Output ("起点  学生账本={0} ms   uid0账本={1} ms   @{2}" -f (Get-Ledger $liS), (Get-Ledger $liZ), (Get-Date -Format 'HH:mm:ss'))

# 第 1 次：带 isStart=0（官方语义=开始）
$r = Send-HB $hbS 0
Write-Output ("学生心跳 #1 isStart=0 @{0}: {1}" -f (Get-Date -Format 'HH:mm:ss'), $r)
$rz = Send-HB $hbZ 0
Write-Output ("uid0 心跳 #1 isStart=0 @{0}: {1}" -f (Get-Date -Format 'HH:mm:ss'), $rz)

# 之后 3 次：官方 30 秒节奏，isStart=1
for ($i = 2; $i -le 4; $i++) {
    Start-Sleep -Seconds 30
    $r = Send-HB $hbS 1
    $rz = Send-HB $hbZ 1
    $s = Get-Ledger $liS
    $z = Get-Ledger $liZ
    Write-Output ("心跳 #{0} @{1}  学生: {2} | 学生账本={3} ms  uid0账本={4} ms" -f `
            $i, (Get-Date -Format 'HH:mm:ss'), $r, $s, $z)
}

$s1 = Get-Ledger $liS
$z1 = Get-Ledger $liZ
Write-Output ("结束  学生账本={0} ms   uid0账本={1} ms   @{2}" -f $s1, $z1, (Get-Date -Format 'HH:mm:ss'))
Write-Output '注：本轮 120 秒墙钟、4 次官方节奏心跳 —— 若学生账本增量 < 120000 ms 则未超真实时间。'
