# =============================================================================
# patch-v1.13.7.ps1 —— v1.13.6-AI → v1.13.7-AI 增量补丁
#
# 【v1.13.7 内容：更新通道最终定型 —— cdn.jsdelivr.net + @latest】
#
#   【为什么还要再出一版：可变引用是「按 POP 缓存」的】
#     v1.13.5（ref 改 @main）、v1.13.6（节点改 fastly）之后，
#     2026-12-21 17:00~17:50 又做了一轮**逐节点 + 连续观测**：
#       节点                        @latest 实际返回        @main 实际返回       直连延迟
#       cdn.jsdelivr.net            **1.13.6-AI ✅ 最新**  1.13.5-AI           1,362 ms
#       fastly.jsdelivr.net         1.13.4-AI              1.13.4/1.13.5-AI   7,558 ms
#       testingcf.jsdelivr.net      1.13.4-AI              1.13.4-AI           1,989 ms
#       gcore.jsdelivr.net          1.13.2-AI ❌            1.13.4-AI           3,741 ms
#       jsd.onmicrosoft.cn          **1.11.7-AI ❌ 毒化**  1.13.4-AI             163 ms
#       （不可变 @v1.13.6 在五个节点都精确正确 —— 所以问题出在「可变引用的解析缓存」，
#         不是内容本身。）
#
#     结论：
#       · **@latest 在 cdn 上是实测最准的**：16:30 那轮它 = 1.13.4（当时的最新），
#         17:45 那轮它 = 1.13.6（当时的最新）—— 两次都跟上了；
#       · **cdn 是 Cloudflare 前置** ⇒ 官方 purge 接口刷得到（FY/CF 两层之一），
#         发版后可以主动强制刷新；
#       · cdn 直连 1,362 ms（fastly 是 7,558 ms，jsd 163 ms 但它的 @latest 是毒化缓存）；
#       · **gcore 与 jsd.onmicrosoft.cn 是重灾区**：@latest 分别停在 1.13.2 与 1.11.7，
#         差了两到三个版本 ⇒ 这两个节点**永远不要**做更新通道。
#       · @main 也别用：分支→commit 的映射同样滞后（实测 cdn@main 停在 1.13.5）。
#
#   【这一版改什么】
#     @updateURL / @downloadURL：fastly.jsdelivr.net + @main
#                              → cdn.jsdelivr.net   + @latest
#     @icon：fastly.jsdelivr.net + @main/src/...
#           → cdn.jsdelivr.net   + @main/src/...
#         （图标是静态文件，用 @main 避免「@latest 解析到旧 tag 时图标 404」——
#          src/assets/icon.png 从 v1.13.3 起才有。）
#     两个更新地址**仍然是同一个地址**（单地址设计：检查与下载复用同一份字节，
#     结构上不可能「版本号说是新版、下到的却是旧版」）。
#
#   【运行时代码：零改动】只动元数据块。
#   【调试变体不动】更新地址仍指向本机接收端 127.0.0.1:8124。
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

if (-not $InPath) { throw "必须显式指定 -InPath（v1.13.7 接在 v1.13.6 之后）" }
if (-not $OutPath) {
    $OutPath = if ($Mode -eq 'debug') {
        Join-Path $root 'build\chaoxing-helper.debug.v1.13.7.js'
    } else {
        Join-Path $root 'build\chaoxing-helper.v1.13.7.js'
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

# 命中次数必须恰好等于 1
function Replace-Once([string]$t, [string]$old, [string]$new, [string]$label) {
    return Replace-N $t $old $new 1 $label
}

# ---------- 1) 版本号 ----------
if ($text.Contains('// @version      1.13.6-AI')) {
    $text = Replace-Once $text '// @version      1.13.6-AI' '// @version      1.13.7-AI' 'version'
} elseif (-not $text.Contains('// @version      1.13.7-AI')) {
    throw '版本号既不是 1.13.6-AI 也不是 1.13.7-AI'
}

# ---------- 2) 更新地址：fastly + @main → cdn + @latest ----------
$oldUp = '// @updateURL    https://fastly.jsdelivr.net/gh/qianbkk/chaoxing-helper@main/dist/chaoxing-helper.user.js'
$oldDl = '// @downloadURL  https://fastly.jsdelivr.net/gh/qianbkk/chaoxing-helper@main/dist/chaoxing-helper.user.js'
$newUp = '// @updateURL    https://cdn.jsdelivr.net/gh/qianbkk/chaoxing-helper@latest/dist/chaoxing-helper.user.js'
$newDl = '// @downloadURL  https://cdn.jsdelivr.net/gh/qianbkk/chaoxing-helper@latest/dist/chaoxing-helper.user.js'

$oldIcon = '// @icon         https://fastly.jsdelivr.net/gh/qianbkk/chaoxing-helper@main/src/assets/icon.png'
$newIcon = '// @icon         https://cdn.jsdelivr.net/gh/qianbkk/chaoxing-helper@main/src/assets/icon.png'

if ($Mode -eq 'official') {
    $text = Replace-Once $text $oldUp $newUp '@updateURL：fastly+@main → cdn+@latest'
    $text = Replace-Once $text $oldDl $newDl '@downloadURL：fastly+@main → cdn+@latest'
} else {
    # 调试版：更新地址必须仍然是本机接收端，一行都不许动
    if (-not $text.Contains('// @updateURL    http://127.0.0.1:8124/latest.meta.js')) {
        throw '调试变体的 @updateURL 不再指向本机接收端'
    }
    if (-not $text.Contains('// @downloadURL  http://127.0.0.1:8124/latest.user.js')) {
        throw '调试变体的 @downloadURL 不再指向本机接收端'
    }
}
$text = Replace-Once $text $oldIcon $newIcon '@icon 的节点：fastly → cdn'

# ---------- 3) 安全网 ----------
$metaStart = $text.IndexOf('// ==UserScript==')
$metaEnd = $text.IndexOf('// ==/UserScript==')
if ($metaStart -lt 0 -or $metaEnd -lt 0 -or $metaEnd -lt $metaStart) { throw '找不到元数据块' }
$meta = $text.Substring($metaStart, $metaEnd - $metaStart)

#   ① 两个重灾节点永远不许出现在更新通道里
if ($meta.Contains('gcore.jsdelivr.net')) { throw '元数据块里还在用 gcore（@latest 实测停在 1.13.2）' }
if ($meta.Contains('jsd.onmicrosoft.cn')) { throw '元数据块里还在用 jsd.onmicrosoft.cn（@latest 实测是毒化缓存，停在 1.11.7）' }
if ($meta.Contains('fastly.jsdelivr.net')) { throw '元数据块里还在用 fastly（@latest 实测停在 1.13.4）' }
#   ② 不许用 @main 做更新通道（分支→commit 映射同样滞后：cdn@main 实测停在 1.13.5）
$upLine0 = ($meta -split "`n" | Where-Object { $_ -like '*@updateURL*' } | Select-Object -First 1)
if ($upLine0 -like '*@main*') { throw '@updateURL 指向了 @main（分支映射会滞后，应改用 @latest + 不可变 tag）' }
#   ③ 不许指回 GitHub Releases（国内直连实测超时）
if ($meta.Contains('github.com/qianbkk/chaoxing-helper/releases/latest')) {
    throw '@downloadURL 又指回 GitHub Releases（国内直连实测超时）'
}
#   ④ @updateURL 与 @downloadURL 必须是同一个地址（单地址设计）—— 只对正式版
if ($Mode -eq 'official') {
    $upLine = ($meta -split "`n" | Where-Object { $_ -like '*@updateURL*' } | Select-Object -First 1)
    $dlLine = ($meta -split "`n" | Where-Object { $_ -like '*@downloadURL*' } | Select-Object -First 1)
    if (-not $upLine -or -not $dlLine) { throw '元数据块里缺 @updateURL 或 @downloadURL' }
    $upUrl = ([regex]::Match($upLine, 'https?://\S+')).Value
    $dlUrl = ([regex]::Match($dlLine, 'https?://\S+')).Value
    if (-not $upUrl -or -not $dlUrl) { throw '元数据块里 @updateURL / @downloadURL 没解析出 URL' }
    if ($upUrl -ne $dlUrl) {
        throw "@updateURL 与 @downloadURL 不是同一个地址（会出现「版本号说是新版、下到的却是旧版」）：$upUrl vs $dlUrl"
    }
    if ($upUrl -notlike '*@latest*') { throw '@updateURL 的 ref 不是 @latest' }
    if ($upUrl -notlike 'https://cdn.jsdelivr.net/*') { throw '@updateURL 的节点不是 cdn.jsdelivr.net' }
}
#   ⑤ @storageName 不许动（动了老用户配置全丢）
if (-not $meta.Contains('// @storageName  unrivalxxt')) { throw '@storageName 被改了（老用户配置会丢）' }
#   ⑥ v1.13.4 引入的东西一个都不能少
$mustIds = @(
    'unrivalLiveAssist', 'unrivalRate', 'updateRateButton', 'reviewModeButton',
    'autoDoWorkButton', 'autoSubmitButton', 'autoSaveButton', 'saveCtButton', 'saveAiButton',
    'pauseStartButton', 'unrivalAutoRun', 'unrivalReadAssist', 'testAiButton'
)
foreach ($mid in $mustIds) {
    if (-not $text.Contains("getElementById('" + $mid + "')")) {
        throw "面板就绪闸门缺 id: $mid"
    }
}
foreach ($nid in @('unrivalGuardRandomDelaySel', 'unrivalGuardPerQDelay', 'unrivalGuardDailyLimit', 'unrivalGuardWrongRate', 'unrivalGuardRealTime')) {
    if (-not $text.Contains('id="' + $nid + '"')) { throw "新控件不在 DOM 里: $nid" }
}
foreach ($hook in @('unrivalGuardHooks.extraDelay()', 'unrivalGuardHooks.maybeWrong(', 'unrivalGuardHooks.isRisk(', 'unrivalGuardHooks.dailyHit()', 'unrivalGuardHooks.forceRealTime(')) {
    if (([regex]::Matches($text, [regex]::Escape($hook))).Count -ne 1) { throw "接线点没有恰好一次: $hook" }
}
if (([regex]::Matches($text, [regex]::Escape('</html>'))).Count -ne 1) { throw '产物里 </html> 数量不是 1' }
if (([regex]::Matches($text, [regex]::Escape('<style id="unrivalPanelStyle">'))).Count -ne 1) { throw '产物里样式块数量不是 1' }

# ---------- 4) 写出 ----------
[System.IO.File]::WriteAllText($OutPath, $text)
Write-Output ("patch-v1.13.7 完成: {0} -> {1}" -f $InPath, $OutPath)
