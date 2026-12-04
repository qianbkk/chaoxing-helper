# =============================================================================
# patch-v1.12.3.ps1 —— v1.12.2-AI → v1.12.3-AI 增量补丁
#
# 【v1.12.3 内容：把「第二场直播 72 分钟只记 61 秒」这件事查清楚并修掉】
#
#   实测现场（2026-12-04，同一台机器、同一套代码，**只因为脚本版本不同**）：
#
#     · 第一场（跑的是 v1.12.1，**没有**「接管优先」的互斥）：
#         13:51:54  日志「[视频] 已开始上报直播观看时长（每 30 秒一次）」
#         13:53:54 → 14:37:54  账本每 5 分钟 +300 秒，共 14 个台阶
#         ⇒ 44 分钟墙钟 = 44 分钟计分（1× 真实时间）
#         ⇒ 同期官方播放器 watchTime 一直是 0、**一条官方心跳都没发**
#            ⇒ 那 44 分钟全部来自**脚本自己**的 GM_xmlhttpRequest 心跳
#
#     · 第二场（跑的是 v1.12.2，**有**那条互斥）：
#         16:48:49  播放页接管**成功**（日志「直播回放页已接管官方心跳计时」）
#         16:48–18:03 共 72 分钟：
#             「[视频] 已开始上报直播观看时长」  —— 一次都没有
#             「[视频] 心跳上报未成功」          —— 一次都没有
#             ⇒ 因为 v1.12.2 的互斥是**静默 return、不打任何日志**，
#               从日志上看就是「心跳凭空消失」
#         同期服务端账本：0 → 60998 ms（**61 秒**）/ 总时长 2503 s = 2.44%
#
#   ⇒ 根因：**v1.12.2 的「接管优先」把计分源换掉了。**
#      被换掉的那条（脚本自己的 GM_xmlhttpRequest 心跳）是**唯一被实测验证会计分**的路径；
#      被换上来的那条（接管驱动的官方 setFunction → /saveTimePc）**从未被单独验证过计分**。
#
#   ⇒ 本补丁做三件事：
#     ① 直播助手模块（live.v1.12.3.js）：
#        · 去掉那条**静默**的互斥压制 → 计分源回到脚本心跳（已验证的路径）；
#        · 心跳每次的 HTTP 状态 / result / accepted / msg 都留一份（探针 + 调试通道可见）；
#        · 探针新增「心跳 触发/已发/成功/失败/最后结果」与「接管在位标记」。
#     ② 播放页接管模块（liveplayer.v1.12.3.js）：
#        · 接管时把官方 setFunction 换成「只加计数、不发请求」的替身
#          → 官方那条 /saveTimePc 心跳流**结构性消失**，
#            「不能两条流同时发」由结构保证，不再靠一个会静默失效的键；
#        · 解除接管时把官方 setFunction **还原**（不能把用户的页面改坏）。
#     ③ 探针/日志里把「官方心跳计不计分」明确标成**推断**，不写成定论。
#
#   【为什么不能直接删掉接管】
#     接管的价值是「让回放页真的播起来」（真实观看的合规面）+ 摘掉官方那个 1 秒定时器
#     （避免页面自己的定时器在后台被掐表后又冒出来）。
#     删掉它，官方页面自己的 saveTimePc 会重新成为第二条心跳流 → 可能被按两倍计分。
#
#   【⚠️ 措辞纪律】
#     「官方心跳根本不计分」目前**只是推断**：
#     第二场那一轮，脚本心跳被压住了、官方心跳也没单独跑过，**变量没分开**。
#     要坐实还需要一场对照实验 —— v1.12.3 起两边都有诊断日志，下一场直播就能把变量分开。
#     在坐实之前，别把任何一边写成定论（tests/v123-module.test.js 有断言守着）。
#
# 【改产出文件前必须先改本脚本 —— dist/ 是构建出来的，不手改】
# =============================================================================
param(
    [ValidateSet('official', 'debug')]
    [string]$Mode = 'official',
    [string]$InPath,
    [string]$OutPath
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)   # src/patches → src → 仓库根

if (-not $InPath) { throw "必须显式指定 -InPath（v1.12.3 接在 v1.12.2 之后）" }
if (-not $OutPath) {
    $OutPath = if ($Mode -eq 'debug') {
        Join-Path $root 'build\chaoxing-helper.debug.v1.12.3.js'
    } else {
        Join-Path $root 'build\chaoxing-helper.v1.12.3.js'
    }
}
if (-not (Test-Path -LiteralPath $InPath)) { throw "找不到输入文件: $InPath" }
New-Item -ItemType Directory -Force -Path (Split-Path -Parent $OutPath) | Out-Null

$text = ([System.IO.File]::ReadAllText($InPath)) -replace "`r`n", "`n"

function NL([string]$s) { return ($s -replace "`r`n", "`n") }

# 命中次数必须恰好等于 $n
function Replace-N([string]$t, [string]$old, [string]$new, [int]$n, [string]$label) {
    $count = ([regex]::Matches($t, [regex]::Escape($old))).Count
    if ($count -ne $n) { throw "锚点[$label] 命中 $count 次（应为 $n 次）" }
    return $t.Replace($old, $new)
}

# 命中次数必须恰好是 1
function Replace-Once([string]$t, [string]$old, [string]$new, [string]$label) {
    return Replace-N $t $old $new 1 $label
}

# 整段替换（含结束标记本身）
function Replace-Block([string]$t, [string]$startMark, [string]$endMark, [string]$new, [string]$label) {
    $sc = ([regex]::Matches($t, [regex]::Escape($startMark))).Count
    $ec = ([regex]::Matches($t, [regex]::Escape($endMark))).Count
    if ($sc -ne 1) { throw "起始锚点[$label] 命中 $sc 次（应为 1 次）" }
    if ($ec -ne 1) { throw "结束锚点[$label] 命中 $ec 次（应为 1 次）" }
    $s = $t.IndexOf($startMark)
    $e = $t.IndexOf($endMark)
    if ($e -lt $s) { throw "结束锚点[$label] 出现在起始标记之前" }
    return $t.Substring(0, $s) + (NL $new) + $t.Substring($e + $endMark.Length)
}

# ---------- 1) 版本号 ----------
if ($text.Contains('// @version      1.12.2-AI')) {
    $text = Replace-Once $text '// @version      1.12.2-AI' '// @version      1.12.3-AI' 'version'
} elseif (-not $text.Contains('// @version      1.12.3-AI')) {
    throw '版本号既不是 1.12.2-AI 也不是 1.12.3-AI'
}

# ---------- 2) 用 v1.12.3 的直播助手模块替换 v1.12.0 的 ----------
#   （v1.12.2 是在 v1.12.0 模块上原地打补丁的；v1.12.3 改动面变大 —— 心跳逻辑 +
#     发送诊断 + 探针字段 —— 改成整块替换，模块源码留在 src/modules/live.v1.12.3.js）
$livePath = Join-Path $root 'src\modules\live.v1.12.3.js'
if (-not (Test-Path -LiteralPath $livePath)) { throw "找不到直播助手模块源码: $livePath" }
$liveMod = ([System.IO.File]::ReadAllText($livePath)) -replace "`r`n", "`n"
$text = Replace-Block $text `
    '//==================== v1.12.0 直播任务点助手开始 ====================' `
    '//==================== v1.12.0 直播任务点助手结束 ====================' `
    ($liveMod.TrimEnd("`n")) '替换直播助手模块'

# ---------- 3) 用 v1.12.3 的接管模块替换 v1.12.2 的 ----------
$lpPath = Join-Path $root 'src\modules\liveplayer.v1.12.3.js'
if (-not (Test-Path -LiteralPath $lpPath)) { throw "找不到直播接管模块源码: $lpPath" }
$lpMod = ([System.IO.File]::ReadAllText($lpPath)) -replace "`r`n", "`n"
$text = Replace-Block $text `
    '//==================== v1.12.2 直播播放页接管开始 ====================' `
    '//==================== v1.12.2 直播播放页接管结束 ====================' `
    ($lpMod.TrimEnd("`n")) '替换直播接管模块'

# ---------- 4) 写出 ----------
[System.IO.File]::WriteAllText($OutPath, $text)
Write-Output ("patch-v1.12.3 完成: {0} -> {1}" -f $InPath, $OutPath)
