$ErrorActionPreference = 'Stop'
# =============================================================================
# 【临时探测脚本 / test】分辨「播放器自停」与「后台节流」
#
# 为什么要分辨：
#   02:02~02:05 那轮「最小化段 0 增长」不能直接归因为 Chrome 节流 ——
#   截图显示播放器当时已停在 ▶/Play（自己停了），剩余时间只走了 57:50→57:00。
#   播放器一停，心跳自然不发，账本自然不涨，与节流无关。
#
# 本脚本的判据（只用服务端账本，不碰浏览器、不发按键）：
#   读数连续 3 次，每次间隔 20 秒。
#   · 账本持续 +30000 ms/次 → 播放器**在播且在计分**（此时若窗口最小化，说明最小化不影响）；
#   · 账本 0 增长 → 播放器**没在播**（暂停/自停），此时不能用来判断节流。
#
# 用法：先确认播放器在播放（画面在动），再跑本脚本；
#       然后**保持播放**、把 Chrome 最小化，再跑一次同样的脚本。
# =============================================================================
$liS = 'https://mooc1.chaoxing.com/ananas/live/liveinfo?liveid=8000292482101802&userid=293791822&clazzid=158789611&knowledgeid=1266095424&courseid=268157391&jobid=live-8000292482101802&ut=s&u=7CA963F7E4C6E65151F9A67E3CCFC24F'

function Get-Ledger {
    $r = (Invoke-WebRequest -Uri $liS -UseBasicParsing -TimeoutSec 25).Content | ConvertFrom-Json
    return [int64]$r.temp.data.playbackTimelong
}

$tag = $args[0]
if (-not $tag) { $tag = '未命名' }

$b = Get-Ledger
Write-Output ("[{0}] 起点 {1} ms  @{2}" -f $tag, $b, (Get-Date -Format 'HH:mm:ss'))
$prev = $b
for ($i = 1; $i -le 3; $i++) {
    Start-Sleep -Seconds 20
    $a = Get-Ledger
    Write-Output ("[{0}] 读数{1}/3 @{2}  账本={3} ms  本次增量={4} ms" -f $tag, $i, (Get-Date -Format 'HH:mm:ss'), $a, ($a - $prev))
    $prev = $a
}
$a = Get-Ledger
Write-Output ("[{0}] 本段总增量={1} ms（墙钟 60 秒）" -f $tag, ($a - $b))
if ($a - $b -ge 60000) {
    Write-Output "判定：播放器**在播且在计分**，且未超过墙钟 → 正常。"
} elseif ($a - $b -eq 0) {
    Write-Output "判定：账本**0 增长** → 播放器没在播（或心跳没发出去）—— 不能据此判断节流。"
} else {
    Write-Output "判定：账本涨了但不足 60 秒 —— 需结合播放器状态再判。"
}
