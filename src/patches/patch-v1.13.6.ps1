# =============================================================================
# patch-v1.13.6.ps1 —— v1.13.5-AI → v1.13.6-AI 增量补丁
#
# 【v1.13.6 内容：把更新通道的「节点」也换掉 —— gcore → fastly】
#
#   【为什么 v1.13.5 之后还要再出一版】
#     v1.13.5 把 ref 从 @latest 换成 @main（治好了「别名解析缓存滞后」的病根），
#     但**节点选错了**：gcore.jsdelivr.net 这层的 @main 映射同样不跟着 push 走。
#     2026-12-21 17:00~17:20 实测（发 v1.13.5 之后连续三轮）：
#
#       节点                        @main 实际返回的 @version      @v1.13.5（不可变 tag）
#       fastly.jsdelivr.net         **1.13.5-AI ✅（purge 后最先跟上）**  1.13.5-AI ✅
#       cdn.jsdelivr.net            1.13.4-AI ❌（purge 后 age 归零，解析仍给旧 commit）
#       testingcf.jsdelivr.net      1.13.4-AI ❌
#       gcore.jsdelivr.net          1.13.4-AI ❌（连发 6 轮 × 25 s，age 一直涨 → 边缘不刷新）
#       jsd.onmicrosoft.cn          1.13.4-AI ❌（它的 @latest 实测是**毒化缓存**）
#
#     关键观察：**五个节点都已经能取到不可变的 @v1.13.5**（说明各区域都同步到了新 tag），
#     差的只是「可变引用（@main / @latest）→ 具体 commit」这一步在各边缘缓存里滞后，
#     而且官方 purge 接口**只能刷 CF 与 FY 两层**（见 src/tools/purge-cdn.cjs 顶部注释）：
#       · purge 之后 **fastly（FY）最先跟上** ⇒ 它既被 purge 覆盖、解析缓存也肯刷新；
#       · cdn（CF）purge 后 age 归零（确实被刷了），但解析仍指向旧 commit ⇒ 刷不到「引用→commit」那层。
#     ⇒ 唯一被实测证明「发版 + purge ⇒ 最先跟上」的节点是 **fastly.jsdelivr.net**。
#
#   【节点选择依据（2026-12-21 直连实测，各 5 轮）】
#     节点                        成功率      平均延迟
#     jsd.onmicrosoft.cn          5/5         163 ms   ← 最快，但 @latest 毒化、@main 不前进，不做更新通道
#     cdn.jsdelivr.net            5/5       1,362 ms
#     testingcf.jsdelivr.net      5/5       1,989 ms
#     gcore.jsdelivr.net          5/5       3,741 ms
#     fastly.jsdelivr.net         5/5       7,558 ms（含一次 20.5 s 离群值）
#     fastly 延迟最高，但它是**实测最先跟上**的节点；
#     更新是后台动作，几秒延迟可接受，而「更新停滞」是不可接受的。
#
#   【⚠️ 补充实测（2026-12-21 17:00~17:30）：「最先跟上」≠「秒级到达」】
#     边缘缓存是**按 POP 分**的 —— 发完 v1.13.6 后连续 15 分钟观测 fastly@main，
#     某个 POP 仍返回上一版（Age 一路涨到 1,600 s 以上）。
#     ⇒ 实测的更新滞后是**「几十分钟」量级，不是秒级**；
#     想立刻拿到最新版，用安装地址的不可变 tag 路径重装一次。
#
#   【这一版只动元数据的三个 URL】
#     gcore.jsdelivr.net → fastly.jsdelivr.net（ref 仍是 @main，路径不变）
#     · @updateURL / @downloadURL 仍是**同一个地址**（单地址设计：检查与下载复用同一份字节，
#       结构上不可能「版本号说是新版、下到的却是旧版」）；
#     · @icon 同样换节点；
#     · @storageName / @namespace / @name / @author / @license / @match / 溯源三件套一个不动。
#
#   【调试变体不动】更新地址仍指向本机接收端 127.0.0.1:8124。
#   【运行时代码：零改动】只动元数据块。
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

if (-not $InPath) { throw "必须显式指定 -InPath（v1.13.6 接在 v1.13.5 之后）" }
if (-not $OutPath) {
    $OutPath = if ($Mode -eq 'debug') {
        Join-Path $root 'build\chaoxing-helper.debug.v1.13.6.js'
    } else {
        Join-Path $root 'build\chaoxing-helper.v1.13.6.js'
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
if ($text.Contains('// @version      1.13.5-AI')) {
    $text = Replace-Once $text '// @version      1.13.5-AI' '// @version      1.13.6-AI' 'version'
} elseif (-not $text.Contains('// @version      1.13.6-AI')) {
    throw '版本号既不是 1.13.5-AI 也不是 1.13.6-AI'
}

# ---------- 2) 节点：gcore.jsdelivr.net → fastly.jsdelivr.net ----------
#   三个 URL 一起换（@updateURL / @downloadURL / @icon），ref 仍是 @main。
$oldUp = '// @updateURL    https://gcore.jsdelivr.net/gh/qianbkk/chaoxing-helper@main/dist/chaoxing-helper.user.js'
$oldDl = '// @downloadURL  https://gcore.jsdelivr.net/gh/qianbkk/chaoxing-helper@main/dist/chaoxing-helper.user.js'
$oldIcon = '// @icon         https://gcore.jsdelivr.net/gh/qianbkk/chaoxing-helper@main/src/assets/icon.png'
$newUp = '// @updateURL    https://fastly.jsdelivr.net/gh/qianbkk/chaoxing-helper@main/dist/chaoxing-helper.user.js'
$newDl = '// @downloadURL  https://fastly.jsdelivr.net/gh/qianbkk/chaoxing-helper@main/dist/chaoxing-helper.user.js'
$newIcon = '// @icon         https://fastly.jsdelivr.net/gh/qianbkk/chaoxing-helper@main/src/assets/icon.png'

$text = Replace-Once $text $oldIcon $newIcon '@icon 的节点：gcore → fastly'

if ($Mode -eq 'official') {
    $text = Replace-Once $text $oldUp $newUp '@updateURL 的节点：gcore → fastly'
    $text = Replace-Once $text $oldDl $newDl '@downloadURL 的节点：gcore → fastly'
} else {
    # 调试版：更新地址必须仍然是本机接收端，一行都不许动
    if (-not $text.Contains('// @updateURL    http://127.0.0.1:8124/latest.meta.js')) {
        throw '调试变体的 @updateURL 不再指向本机接收端'
    }
    if (-not $text.Contains('// @downloadURL  http://127.0.0.1:8124/latest.user.js')) {
        throw '调试变体的 @downloadURL 不再指向本机接收端'
    }
}

# ---------- 3) 安全网 ----------
$metaStart = $text.IndexOf('// ==UserScript==')
$metaEnd = $text.IndexOf('// ==/UserScript==')
if ($metaStart -lt 0 -or $metaEnd -lt 0 -or $metaEnd -lt $metaStart) { throw '找不到元数据块' }
$meta = $text.Substring($metaStart, $metaEnd - $metaStart)

#   ① 元数据块里不许再出现 @latest（别名解析会滞后）
if ($meta.Contains('@latest')) { throw '元数据块里还有 @latest（更新通道的病根没除干净）' }
#   ② 不许再指向 gcore（实测它的 @main 映射不跟着 push 走）
if ($meta.Contains('gcore.jsdelivr.net')) { throw '元数据块里还在用 gcore（实测 @main 不前进）' }
#   ③ 不许再指向 jsd.onmicrosoft.cn（@latest 毒化缓存，@main 实测也不前进）
if ($meta.Contains('jsd.onmicrosoft.cn')) { throw '元数据块里还在用 jsd.onmicrosoft.cn（实测不前进）' }
#   ④ 不许用 cdn / testingcf（purge 后仍解析到旧 commit）
if ($meta.Contains('cdn.jsdelivr.net')) { throw '元数据块里还在用 cdn/testingcf 节点（purge 后解析仍滞后）' }
#   ⑤ 不许指回 GitHub Releases（国内直连实测超时）
if ($meta.Contains('github.com/qianbkk/chaoxing-helper/releases/latest')) {
    throw '@downloadURL 又指回 GitHub Releases（国内直连实测超时）'
}
#   ⑥ @updateURL 与 @downloadURL 必须是同一个地址（单地址设计）——**只对正式版**
#      （调试版的两个地址本来就不同：一个取 meta.js，一个取 user.js）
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
    if ($upUrl -notlike '*@main*') { throw '@updateURL 没有指向 @main（版本号不会前进）' }
    if ($upUrl -notlike 'https://fastly.jsdelivr.net/*') { throw '@updateURL 的节点不是 fastly.jsdelivr.net' }
}
#   ⑦ @storageName 不许动（动了老用户配置全丢）
if (-not $meta.Contains('// @storageName  unrivalxxt')) { throw '@storageName 被改了（老用户配置会丢）' }
#   ⑧ v1.13.4 引入的东西一个都不能少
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
Write-Output ("patch-v1.13.6 完成: {0} -> {1}" -f $InPath, $OutPath)
