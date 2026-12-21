# =============================================================================
# patch-v1.13.4.ps1 —— v1.13.3-AI → v1.13.4-AI 增量补丁
#
# 【v1.13.4 内容：防检测与稳健性 —— A 档常备 + B 档可选开关】
#
#   规格见 docs/防检测与稳健性设计.md（那一节记着「接线范围」表：
#   这一版接了哪些、没接哪些、为什么没接）。
#
#   【这一版的核心保证：默认配置下影响为零】
#     B 档五项默认**全是关 / 0**，接线处的追加量都是 0 ⇒ 行为与 v1.13.3 逐字等价。
#     A 档只把「进度上报的风控识别」从「只认验证码」扩到「验证码 / 操作异常 / 9010」
#     —— 原来会漏判的现在判得出来，**只多不少**，不会把正常响应误判成风控。
#
#   【改了哪些模块】
#     · 统一配置存储 → src/modules/cfg.v1.13.4.js
#       （= v1.13.1 的 schema **原样不动** + 末尾追加 5 项；旧 27 项逐字未变）
#     · 面板 HTML   → src/modules/panel.v1.13.4.html
#       （= v1.13.2 的面板 + 5 行控件；13 个闸门 id 一个没动）
#     · 新增两个模块：guard.v1.13.4.js（纯逻辑）+ guardhooks.v1.13.4.js（挂钩层）
#
#   【接线点（每处都断言锚点恰好命中 1 次）】
#     ① 倍速读取处      → B5：1:1 开启时倍速强制为 1
#     ② 每题调度处      → B1/B2：随机延迟 + 每题间隔（追加到 nowTime）
#     ③ applyByIndex    → B4：故意答错（仅单选题）
#     ④ 进度上报响应    → A1：风控识别扩到三个信号
#     ⑤ 章节测验循环    → B3：每日时长上限
#
#   【不接的（规格里已写明原因）】
#     A2 统一退避 / A3 提交前回读 / A4 播放推进校验 / A5 并发上限
#     —— 都因为「还没在真实超星页验证过」而暂缓，宁可不接也不冒险。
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

if (-not $InPath) { throw "必须显式指定 -InPath（v1.13.4 接在 v1.13.3 之后）" }
if (-not $OutPath) {
    $OutPath = if ($Mode -eq 'debug') {
        Join-Path $root 'build\chaoxing-helper.debug.v1.13.4.js'
    } else {
        Join-Path $root 'build\chaoxing-helper.v1.13.4.js'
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

# 整段替换：把 [startMark, endMark] 区间（含两个标记）换成 $new
function Replace-Block([string]$t, [string]$startMark, [string]$endMark, [string]$new, [string]$label) {
    $sc = ([regex]::Matches($t, [regex]::Escape($startMark))).Count
    $ec = ([regex]::Matches($t, [regex]::Escape($endMark))).Count
    if ($sc -ne 1) { throw "起始锚点[$label] 命中 $sc 次（应为 1 次）" }
    if ($ec -ne 1) { throw "结束锚点[$label] 命中 $ec 次（应为 1 次）" }
    $s = $t.IndexOf($startMark)
    $e = $t.IndexOf($endMark)
    if ($e -lt $s) { throw "结束锚点[$label] 出现在起始标记之前" }
    return $t.Substring(0, $s) + (NL $new).TrimEnd("`n") + "`n" + $t.Substring($e + $endMark.Length)
}

$nl = "`n"
$BT = [string][char]96          # 反引号（模板串的定界符）

# ---------- 1) 版本号 ----------
if ($text.Contains('// @version      1.13.3-AI')) {
    $text = Replace-Once $text '// @version      1.13.3-AI' '// @version      1.13.4-AI' 'version'
} elseif (-not $text.Contains('// @version      1.13.4-AI')) {
    throw '版本号既不是 1.13.3-AI 也不是 1.13.4-AI'
}

# ---------- 2) 统一配置存储：v1.13.1 → v1.13.4（+5 项设置） ----------
$cfgPath = Join-Path $root 'src\modules\cfg.v1.13.4.js'
if (-not (Test-Path -LiteralPath $cfgPath)) { throw "找不到模块源码: $cfgPath" }
$cfgMod = ([System.IO.File]::ReadAllText($cfgPath)) -replace "`r`n", "`n"
if ($cfgMod.Contains($BT) -or $cfgMod.Contains('${')) {
    throw '统一配置存储模块源码里出现了模板串危险字符（反引号或美元号加大括号）'
}
$oldCfgStart = '//==================== v1.13.1 统一配置存储开始 ===================='
$oldCfgEnd = '//==================== v1.13.1 统一配置存储结束 ===================='
$text = Replace-Block $text $oldCfgStart $oldCfgEnd $cfgMod.TrimEnd("`n") '替换统一配置存储模块'

# ---------- 3) 面板 HTML：v1.13.2 → v1.13.4（+5 行控件） ----------
$panelPath = Join-Path $root 'src\modules\panel.v1.13.4.html'
if (-not (Test-Path -LiteralPath $panelPath)) { throw "找不到面板源码: $panelPath" }
$panelHtml = ([System.IO.File]::ReadAllText($panelPath)) -replace "`r`n", "`n"
if ($panelHtml.Contains($BT) -or $panelHtml.Contains('${')) {
    throw '面板源码里出现了反引号或 ${ —— 会破坏产物里的模板串'
}
$divOpen = ([regex]::Matches($panelHtml, '<div\b')).Count
$divClose = ([regex]::Matches($panelHtml, '</div>')).Count
# 面板源文件里 **多一个 </div>** 是对的：外层那个 <div class="row"> 在本文件的范围之外打开
if ($divClose -ne ($divOpen + 1)) { throw "面板源码里 div 标签不平衡：开 $divOpen 个 / 闭 $divClose 个（应多闭 1 个：row 容器）" }

$tplVarMark = 'var UNRIVAL_PANEL_HTML = ' + $BT
$tv = $text.IndexOf($tplVarMark)
if ($tv -lt 0) { throw '找不到 var UNRIVAL_PANEL_HTML（面板模板变量）' }
$bodyStart = $tv + $tplVarMark.Length
$bodyEnd = $text.IndexOf($BT + ';', $bodyStart)
if ($bodyEnd -lt 0) { throw '找不到面板模板串的结束位置' }
$body = $text.Substring($bodyStart, $bodyEnd - $bodyStart)
# ⚠️ **主容器之前的那一段必须原样保留**（v1.13.2 踩过一次）：
#   · 基线的 head 里有 `<title>`（页面标题）与**外层 row 的开标签**
#     —— 外层 row 的闭标签在面板文件末尾，开标签在基线里，
#        整段替换时把开标签弄丢 ⇒ 模板体 div 不配平 + 页面结构错位；
#   · v1.13.2 起，那一段里已经没有旧的样式块了（它在第 7a 步被删掉了），
#     所以这里**不需要**再摘样式 —— 新面板文件自带那一块（在主容器之后）。
$panelStartMark = '<div class="col-md-10 col-md-offset-1">'
$ps = $body.IndexOf($panelStartMark)
if ($ps -lt 0) { throw '面板模板里找不到主容器 <div class="col-md-10 col-md-offset-1">' }
if ($body.IndexOf($panelStartMark, $ps + 1) -ge 0) { throw '面板模板里主容器出现了多次' }
$headPart = $body.Substring(0, $ps)
if ($headPart.IndexOf('<title>') -lt 0) { throw '面板主容器之前没有 <title>（head 段落不对）' }
if ($headPart.IndexOf('class="row"') -lt 0) { throw '面板主容器之前没有外层 row 的开标签（head 段落不对）' }
$newBody = $headPart + $panelHtml.TrimEnd("`n")
$text = $text.Substring(0, $bodyStart) + $newBody + $text.Substring($bodyEnd)

# ---------- 4) 插入两个新模块（guard 纯逻辑 + guardhooks 挂钩层） ----------
#   插入点：脚本体 IIFE 的开头（`(() => {` 之后）——
#   必须在用它们的 var 声明（倍速读取那行）**之前**。
$guardPath = Join-Path $root 'src\modules\guard.v1.13.4.js'
$hooksPath = Join-Path $root 'src\modules\guardhooks.v1.13.4.js'
foreach ($gp in @($guardPath, $hooksPath)) {
    if (-not (Test-Path -LiteralPath $gp)) { throw "找不到模块源码: $gp" }
    $gm = ([System.IO.File]::ReadAllText($gp)) -replace "`r`n", "`n"
    if ($gm.Contains($BT) -or $gm.Contains('${')) {
        throw ("模块源码里出现了模板串危险字符: " + $gp)
    }
}
$guardMod = ([System.IO.File]::ReadAllText($guardPath)) -replace "`r`n", "`n"
$hooksMod = ([System.IO.File]::ReadAllText($hooksPath)) -replace "`r`n", "`n"

$bodyOpenMark = '(() => {'
$bo = $text.IndexOf($bodyOpenMark)
if ($bo -lt 0) { throw '找不到脚本体 IIFE 的开头 (() => {' }
if ($text.IndexOf($bodyOpenMark, $bo + 1) -ge 0) { throw '脚本体 IIFE 开头出现了多次，无法确定插入点' }
$insertAt = $bo + $bodyOpenMark.Length
$text = $text.Substring(0, $insertAt) + "`n" + $guardMod.TrimEnd("`n") + "`n" + $hooksMod.TrimEnd("`n") + "`n" + $text.Substring($insertAt)

# ---------- 5) 接线点 ①：倍速读取 → B5（1:1 强制 1 倍） ----------
#   ⚠️ 产物里这一行是 `    var rate = ...`（补丁链把它从基线的多变量声明里拆出来了），
#      锚点按**产物形态**写，不要照抄基线。
#   ⚠️ 每个接线点都**自带兜底**：挂钩模块没加载（局部沙箱、异常环境）时，
#      退回「原值 / 0 / 原样返回」⇒ 行为与上一版逐字等价，绝不因为缺模块而崩。
$oldRate = "    var rate = GM_getValue('unrivalrate', '1'),"
$newRate = "    var rate = (typeof window !== 'undefined' && window.unrivalGuardHooks) ? window.unrivalGuardHooks.forceRealTime(GM_getValue('unrivalrate', '1')) : GM_getValue('unrivalrate', '1'),"
$text = Replace-Once $text $oldRate $newRate '接线①：倍速读取处接 1:1'

# ---------- 6) 接线点 ②：每题调度 → B1/B2（随机延迟 + 每题间隔） ----------
$oldSched = "            nowTime += parseInt(Math.random() * 2000 + 2500, 10);"
$newSched = @'
            nowTime += parseInt(Math.random() * 2000 + 2500, 10);
            //v1.13.4：可选的节奏控制（默认关 → 追加 0，行为与上一版逐字等价）
            nowTime += (typeof window !== 'undefined' && window.unrivalGuardHooks) ? window.unrivalGuardHooks.extraDelay() : 0;
'@
$text = Replace-Once $text $oldSched $newSched.TrimEnd("`n") '接线②：每题调度处接随机延迟与每题间隔'

# ---------- 7) 接线点 ③：applyByIndex → B4（故意答错，仅单选题） ----------
$oldApply = @'
    var applyByIndex = function (qu, idxs) {
        var opts = collectOptions(qu);
        if (opts.length == 0) return false;
        var clicked = 0;
'@
$newApply = @'
    var applyByIndex = function (qu, idxs) {
        var opts = collectOptions(qu);
        if (opts.length == 0) return false;
        //v1.13.4：可选的「故意答错」（仅单选题；默认关 → 原样返回，行为不变）
        if (typeof window !== 'undefined' && window.unrivalGuardHooks) {
            idxs = window.unrivalGuardHooks.maybeWrong(qu, idxs, opts);
        }
        var clicked = 0;
'@
$text = Replace-Once $text $oldApply $newApply.TrimEnd("`n") '接线③：applyByIndex 接故意答错'

# ---------- 8) 接线点 ④：进度上报响应 → A1（风控识别扩到三个信号） ----------
#   ⚠️ 这一处的缩进在补丁链里被改过（基线是 28 空格，产物里是 44 空格），
#      所以用**正则 + \s+** 匹配，仍然断言恰好命中 1 次。
$riskPattern = "if \(res\.responseText\.indexOf\('验证码'\) >=\s*\n\s*0\) \{"
$riskCount = ([regex]::Matches($text, $riskPattern)).Count
if ($riskCount -ne 1) { throw "锚点[接线④：进度上报的风控识别] 命中 $riskCount 次（应为 1 次）" }
$newRisk = "if ((typeof window !== 'undefined' && window.unrivalGuardHooks) ? window.unrivalGuardHooks.isRisk(res.responseText) : (res.responseText.indexOf('验证码') >= 0)) {"
$text = [regex]::Replace($text, $riskPattern, [System.Text.RegularExpressions.MatchEvaluator]{ param($m) $newRisk }, 1)

# ---------- 9) 接线点 ⑤：章节测验循环 → B3（每日时长上限） ----------
$oldLoop = @'
        var workInterval = setInterval(function () {
            //v1.8.1：放宽成 > 0 —— 万一 busyThread 被重复扣成负数，不会永久卡住
            if (busyThread > 0) {
                return;
            }
'@
$newLoop = @'
        var workInterval = setInterval(function () {
            //v1.13.4：可选的「每日时长上限」——超过上限就停下并提示（默认关 → 不影响）
            if ((typeof window !== 'undefined' && window.unrivalGuardHooks) && window.unrivalGuardHooks.dailyHit()) {
                clearInterval(workInterval);
                try {
                    _w.top.unrivalWorkInfo = '已达成今日运行时长上限，自动停止本章节测验（设置里可调整）';
                    logs.addLog('[系统] 已达成今日运行时长上限，自动停止', 'red');
                } catch (e) { }
                return;
            }
            //v1.8.1：放宽成 > 0 —— 万一 busyThread 被重复扣成负数，不会永久卡住
            if (busyThread > 0) {
                return;
            }
'@
$text = Replace-Once $text $oldLoop $newLoop.TrimEnd("`n") '接线⑤：章节测验循环接每日上限'

# ---------- 10) 安全网 ----------
#   ① 旧 27 项设置与 13 个闸门 id 一个都不能少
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
#   ② 新增的 5 项控件必须在 DOM 里
foreach ($nid in @('unrivalGuardRandomDelaySel', 'unrivalGuardPerQDelay', 'unrivalGuardDailyLimit', 'unrivalGuardWrongRate', 'unrivalGuardRealTime')) {
    if (-not $text.Contains('id="' + $nid + '"')) { throw "新控件不在 DOM 里: $nid" }
}
#   ③ 两个新模块各出现一次
if (([regex]::Matches($text, 'window\.unrivalGuard\s*=')).Count -ne 1) { throw '风控模块的挂载点不唯一' }
if (([regex]::Matches($text, 'window\.unrivalGuardHooks\s*=')).Count -ne 1) { throw '挂钩层的挂载点不唯一' }
#   ④ 接线点各出现一次（防止重复插）
if (([regex]::Matches($text, 'unrivalGuardHooks\.extraDelay\(\)')).Count -ne 1) { throw '接线②没有恰好一次' }
if (([regex]::Matches($text, 'unrivalGuardHooks\.maybeWrong\(')).Count -ne 1) { throw '接线③没有恰好一次' }
if (([regex]::Matches($text, 'unrivalGuardHooks\.isRisk\(')).Count -ne 1) { throw '接线④没有恰好一次' }
if (([regex]::Matches($text, 'unrivalGuardHooks\.dailyHit\(\)')).Count -ne 1) { throw '接线⑤没有恰好一次' }
if (([regex]::Matches($text, 'unrivalGuardHooks\.forceRealTime\(')).Count -ne 1) { throw '接线①没有恰好一次' }
#   ⑤ 页面文档仍只有一份、样式块仍只有一块
$htmlCount = ([regex]::Matches($text, [regex]::Escape('</html>'))).Count
if ($htmlCount -ne 1) { throw "产物里 </html> 数量是 $htmlCount（应为 1）" }
$styleCount = ([regex]::Matches($text, [regex]::Escape('<style id="unrivalPanelStyle">'))).Count
if ($styleCount -ne 1) { throw "产物里样式块数量是 $styleCount（应为 1）" }
#   ⑥ 旧 @storageName 不许动（动了老用户配置全丢）
if (-not $text.Contains('// @storageName  unrivalxxt')) { throw '@storageName 被改了（老用户配置会丢）' }

# ---------- 11) 写出 ----------
[System.IO.File]::WriteAllText($OutPath, $text)
Write-Output ("patch-v1.13.4 完成: {0} -> {1}" -f $InPath, $OutPath)
