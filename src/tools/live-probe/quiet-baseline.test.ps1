$ErrorActionPreference = 'Stop'
# =============================================================================
# 【临时探测脚本 / test】零干扰基线 —— 判定账本是否被「官方播放器的心跳」污染
#
# 为什么必须先做这个：
#   17:33 的 dump 显示「直播」标签页里 **播放器页是加载着的**
#   （URL= zhibo.chaoxing.com/8000292482101802?...，带 iframeLoginSSO 子帧），
#   它自己每 30 秒发一次心跳。
#   ⇒ 我之前观察到的「两次探测之间账本自己涨了」，很可能来自官方播放器，
#     而不是我的探测节奏。**在排除污染之前，所有节奏结论都不可信。**
#
# 本实验：90 秒内**一个心跳都不发**，只读两个账本各 4 次。
#   判读：
#     · 两账本都 0 增长 → 无污染，之前的节奏结论可以采信；
#     · 学生账本自涨 → 污染源是官方播放器（它在播/在计分），
#       那么「30 秒节奏 0 增长」就必须重新解释（可能是我的请求缺 Cookie/会话）。
# =============================================================================
$liS = 'https://mooc1.chaoxing.com/ananas/live/liveinfo?liveid=8000292482101802&userid=293791822&clazzid=158789611&knowledgeid=1266095424&courseid=268157391&jobid=live-8000292482101802&ut=s&u=7CA963F7E4C6E65151F9A67E3CCFC24F'
$liZ = 'https://mooc1.chaoxing.com/ananas/live/liveinfo?liveid=8000292482101802&userid=0&clazzid=158789611&knowledgeid=1266095424&courseid=268157391&jobid=live-8000292482101802&ut=s&u=7CA963F7E4C6E65151F9A67E3CCFC24F'

function Get-Ledger([string]$u) {
    $r = (Invoke-WebRequest -Uri $u -UseBasicParsing -TimeoutSec 25).Content | ConvertFrom-Json
    return [int64]$r.temp.data.playbackTimelong
}

$s0 = Get-Ledger $liS
$z0 = Get-Ledger $liZ
Write-Output ("基线 @{0}  学生账本={1} ms  uid0账本={2} ms" -f (Get-Date -Format 'HH:mm:ss'), $s0, $z0)

for ($i = 1; $i -le 4; $i++) {
    Start-Sleep -Seconds 30
    $s = Get-Ledger $liS
    $z = Get-Ledger $liZ
    Write-Output ("读数{0}/4 @{1}  学生账本={2} ms（自基线 {3} ms）  uid0账本={4} ms（自基线 {5} ms）" -f `
            $i, (Get-Date -Format 'HH:mm:ss'), $s, ($s - $s0), $z, ($z - $z0))
}

$s9 = Get-Ledger $liS
$z9 = Get-Ledger $liZ
Write-Output ("结束 @{0}  学生账本增量={1} ms  uid0账本增量={2} ms  （墙钟 120 秒）" -f `
        (Get-Date -Format 'HH:mm:ss'), ($s9 - $s0), ($z9 - $z0))
Write-Output '判读：两个增量都应为 0。若学生账本 > 0，说明官方播放器仍在计分（我的探测节奏结论不可直接采信）。'
