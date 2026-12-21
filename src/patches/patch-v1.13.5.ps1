# =============================================================================
# patch-v1.13.5.ps1 —— v1.13.4-AI → v1.13.5-AI 增量补丁
#
# 【v1.13.5 内容：修好「更新通道」——把失效的 @latest 换成会前进的 @main】
#
#   【为什么必须出这一版】
#     v1.13.2 起，正式版的 @updateURL / @downloadURL 都指向
#         https://gcore.jsdelivr.net/gh/qianbkk/chaoxing-helper@latest/dist/chaoxing-helper.user.js
#     当时的判断是「@latest 跟随最高 semver tag ⇒ 版本号会前进」。
#     **2026-12-21 16:30 实测把这个判断证伪了**：
#       节点                        @latest 实际返回的 @version
#       cdn.jsdelivr.net            1.13.4-AI   ✅
#       fastly.jsdelivr.net         1.13.4-AI   ✅
#       testingcf.jsdelivr.net      1.13.4-AI   ✅
#       gcore.jsdelivr.net          1.13.2-AI   ❌ 停了两版
#       jsd.onmicrosoft.cn          1.12.6-AI   ❌ 停了三版
#     机制：jsDelivr 对 **分支（@main）** 的文件内容有 GitHub webhook 失效机制
#     （push 之后该文件缓存被清掉），对 **标签别名（@latest）** 的解析结果
#     走的是另一套边缘缓存，TTL 最长 12 小时，且官方 purge 接口
#     **刷不到 gcore / 大陆镜像这两层接入**（见 src/tools/purge-cdn.cjs 顶部注释）。
#     ⇒ 后果：装上 v1.13.3 / v1.13.4 的用户点「检查更新」，拿回来的是 1.13.2，
#       版本号不前进 ⇒ **永远停在旧版**；从 README 里的 @latest 地址新装的用户
#       直接装到 1.13.2（连 @namespace 都还是旧的）。
#
#   【这一版怎么修】
#     @updateURL / @downloadURL / @icon 的 ref：@latest → **@main**
#       · @main 指向仓库默认分支的 HEAD —— 每次发版都会把新构建的 dist/ 提交进 main，
#         jsDelivr 的 webhook 会把变更文件从边缘缓存里清掉 ⇒ **几分钟内前进**；
#       · @main 永远指向「最新一次提交的构建」，不会解析到某个旧 tag；
#       · @main 的 dist/ 只在发版时提交（构建产物与 tag 同一 commit），
#         所以「读到的版本号」与「下载到的字节」必然同源 ——
#         结构上不可能出现「版本号说是新版、下到的却是旧版」。
#     单地址仍然保留：@updateURL 与 @downloadURL 指向**同一个**完整脚本。
#
#   【调试变体不动】
#     调试版的 @updateURL/@downloadURL 仍然指向本机接收端 127.0.0.1:8124
#     （本机自用的「发现新版本 → 自动弹出安装页」链路），本补丁只把它的
#     @icon 从 @latest 换成 @main，并断言更新地址没被误改。
#
#   【运行时代码：零改动】
#     本补丁只动元数据块（版本号 + 三个 URL），脚本正文一个字都不改。
#     tests/v135-module.test.js 里有「去掉元数据块后与 v1.13.4 产物逐字相同」
#     这条最硬的零运行时改动证据。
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

if (-not $InPath) { throw "必须显式指定 -InPath（v1.13.5 接在 v1.13.4 之后）" }
if (-not $OutPath) {
    $OutPath = if ($Mode -eq 'debug') {
        Join-Path $root 'build\chaoxing-helper.debug.v1.13.5.js'
    } else {
        Join-Path $root 'build\chaoxing-helper.v1.13.5.js'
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
if ($text.Contains('// @version      1.13.4-AI')) {
    $text = Replace-Once $text '// @version      1.13.4-AI' '// @version      1.13.5-AI' 'version'
} elseif (-not $text.Contains('// @version      1.13.5-AI')) {
    throw '版本号既不是 1.13.4-AI 也不是 1.13.5-AI'
}

# ---------- 2) @icon：@latest → @main ----------
#   图标文件从 v1.13.3 起就在仓库里（src/assets/icon.png），@main 与 @latest 都能取到；
#   换 @main 的理由与更新地址一致：别名解析会滞后，标签别名尤其容易停在旧版本，
#   而旧版本（v1.13.2 及更早）**根本没有 src/assets/icon.png** ⇒ 图标会 404。
$oldIcon = '// @icon         https://gcore.jsdelivr.net/gh/qianbkk/chaoxing-helper@latest/src/assets/icon.png'
$newIcon = '// @icon         https://gcore.jsdelivr.net/gh/qianbkk/chaoxing-helper@main/src/assets/icon.png'
$text = Replace-Once $text $oldIcon $newIcon '@icon 的 ref：@latest → @main'

# ---------- 3) 正式版：@updateURL / @downloadURL 的 ref：@latest → @main ----------
$oldUp = '// @updateURL    https://gcore.jsdelivr.net/gh/qianbkk/chaoxing-helper@latest/dist/chaoxing-helper.user.js'
$oldDl = '// @downloadURL  https://gcore.jsdelivr.net/gh/qianbkk/chaoxing-helper@latest/dist/chaoxing-helper.user.js'
$newUp = '// @updateURL    https://gcore.jsdelivr.net/gh/qianbkk/chaoxing-helper@main/dist/chaoxing-helper.user.js'
$newDl = '// @downloadURL  https://gcore.jsdelivr.net/gh/qianbkk/chaoxing-helper@main/dist/chaoxing-helper.user.js'

if ($Mode -eq 'official') {
    $text = Replace-Once $text $oldUp $newUp '@updateURL 的 ref：@latest → @main'
    $text = Replace-Once $text $oldDl $newDl '@downloadURL 的 ref：@latest → @main'
} else {
    # 调试版：更新地址必须仍然是本机接收端，一行都不许动
    if (-not $text.Contains('// @updateURL    http://127.0.0.1:8124/latest.meta.js')) {
        throw '调试变体的 @updateURL 不再指向本机接收端'
    }
    if (-not $text.Contains('// @downloadURL  http://127.0.0.1:8124/latest.user.js')) {
        throw '调试变体的 @downloadURL 不再指向本机接收端'
    }
}

# ---------- 4) 安全网 ----------
#   ① 元数据块里不许再出现 @latest（别名解析会滞后，是这次要修的病根）
$metaStart = $text.IndexOf('// ==UserScript==')
$metaEnd = $text.IndexOf('// ==/UserScript==')
if ($metaStart -lt 0 -or $metaEnd -lt 0 -or $metaEnd -lt $metaStart) { throw '找不到元数据块' }
$meta = $text.Substring($metaStart, $metaEnd - $metaStart)
if ($meta.Contains('@latest')) { throw '元数据块里还有 @latest（更新通道的病根没除干净）' }
if ($meta.Contains('cdn.jsdelivr.net/gh/')) { throw '元数据块里还在用 cdn.jsdelivr.net（国内直连不稳）' }
if ($meta.Contains('jsd.onmicrosoft.cn')) { throw '元数据块里还在用 jsd.onmicrosoft.cn（@latest 实测会倒退）' }
if ($meta.Contains('github.com/qianbkk/chaoxing-helper/releases/latest')) {
    throw '@downloadURL 又指回 GitHub Releases（国内直连实测超时）'
}

#   ② 正式版：两个更新地址必须是 gcore @main，且必须是同一个地址（单地址设计）
if ($Mode -eq 'official') {
    if (-not $meta.Contains($newUp)) { throw '@updateURL 不是 gcore @main' }
    if (-not $meta.Contains($newDl)) { throw '@downloadURL 不是 gcore @main' }
    $upLine = ($meta -split "`n" | Where-Object { $_ -like '*@updateURL*' } | Select-Object -First 1)
    $dlLine = ($meta -split "`n" | Where-Object { $_ -like '*@downloadURL*' } | Select-Object -First 1)
    if (-not $upLine -or -not $dlLine) { throw '元数据块里缺 @updateURL 或 @downloadURL' }
    # 只比 URL 部分（行首的「// @键名」与对齐空格本来就不一样）
    $upUrl = ([regex]::Match($upLine, 'https?://\S+')).Value
    $dlUrl = ([regex]::Match($dlLine, 'https?://\S+')).Value
    if (-not $upUrl -or -not $dlUrl) { throw '元数据块里 @updateURL / @downloadURL 没解析出 URL' }
    if ($upUrl -ne $dlUrl) {
        throw "@updateURL 与 @downloadURL 不是同一个地址（会出现「版本号说是新版、下到的却是旧版」）：$upUrl vs $dlUrl"
    }
    if ($upUrl -notlike '*@main*') { throw '@updateURL 没有指向 @main（版本号不会前进）' }
}

#   ③ @storageName 不许动（动了老用户配置全丢）
if (-not $meta.Contains('// @storageName  unrivalxxt')) { throw '@storageName 被改了（老用户配置会丢）' }

#   ④ v1.13.4 引入的东西一个都不能少（防检测接线 + 5 项开关 + 闸门 id）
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

# ---------- 5) 写出 ----------
[System.IO.File]::WriteAllText($OutPath, $text)
Write-Output ("patch-v1.13.5 完成: {0} -> {1}" -f $InPath, $OutPath)
