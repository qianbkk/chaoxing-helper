# =============================================================================
# patch-v1.13.8.ps1 —— v1.13.7-AI → v1.13.8-AI 增量补丁
#
# 【v1.13.8 内容：设置中心显式保存 + 三个 bug 修复 + 考试端交互改造】
#
#   ① 设置中心：即时保存 → **显式保存**
#      · 顶栏加「保存设置」按钮；改动只标记「有未保存的改动」，点保存才落盘；
#      · 落盘改成**按 schema 逐项写各自的 GM 键**（cfgStore.set）
#        ⇒ 修掉「改了没生效」：风控五项的 saver（saveAiButton）根本不写它们；
#      · 旧面板那 6 个保存处理器仍然被触发（负责运行时全局 + 日志文案），
#        触发时机从「每改一项」变成「点保存时按改动到的项触发（去重）」；
#      · 旧面板绑在 5 个开关上的 onchange 在初始化时**摘下来**、保存时原样调回去
#        ⇒ 那 5 个开关也不再「一点就落盘」。
#
#   ② 修「设置页往下滑会莫名其妙自动向上」
#      · scrollToGroup 不再向上找 className 带 'panel' 的祖先（会一路退到 document），
#        改成**只滚设置浮层自己**（按 rect 差值算 scrollTop）；
#      · 浮层加 overscroll-behavior:contain；保存 / 跨标签页同步前后记住并还原滚动位置；
#      · 关闭再打开设置页还原上次的滚动位置。
#
#   ③ 修「有些开关点了没反应」
#      · 面板 CSS：透明的 input 抬到轨道之上（z-index）——
#        之前 track 画在 input 之上，鼠标点滑块时命中的不是 checkbox。
#
#   ④ 考试端：
#      · 日志面板**可拖动**（标题条按住即可移动，位置存 GM 键 unrivalExamPanelPos）；
#      · 加「开始 / 暂停」按钮，**进入考试页不自动开始**（要点「开始」才作答）；
#      · 暂停状态存 sessionStorage（考试页每题整页刷新，内存变量会丢）；
#      · 考试页面可点开「考试设置」**临时更改**（只对本次考试页面生效，不写全局）；
#      · 考试页一律挂上面板（哪怕自动作答没开）⇒ 用户能在考场里临时开开关。
#
#   ⑤ 设置页的「考试」组**默认收起**（可点「展开 / 收起」打开）。
#
# 【改了哪些模块】
#     · 设置中心 → src/modules/settings.v1.13.8.js
#     · 面板 HTML → src/modules/panel.v1.13.8.html
#     · 考试端   → src/modules/exam.v1.13.8.js
#     · 附加模块的入口（extras.init）→ 本补丁里就地改一段
#
# 【更新通道：不变】仍是 cdn.jsdelivr.net + @latest（单地址，v1.13.7 定型）。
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

if (-not $InPath) { throw "必须显式指定 -InPath（v1.13.8 接在 v1.13.7 之后）" }
if (-not $OutPath) {
    $OutPath = if ($Mode -eq 'debug') {
        Join-Path $root 'build\chaoxing-helper.debug.v1.13.8.js'
    } else {
        Join-Path $root 'build\chaoxing-helper.v1.13.8.js'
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
if ($text.Contains('// @version      1.13.7-AI')) {
    $text = Replace-Once $text '// @version      1.13.7-AI' '// @version      1.13.8-AI' 'version'
} elseif (-not $text.Contains('// @version      1.13.8-AI')) {
    throw '版本号既不是 1.13.7-AI 也不是 1.13.8-AI'
}

# ---------- 2) 设置中心：v1.13.2 → v1.13.8（显式保存 + 滚动修复） ----------
$setPath = Join-Path $root 'src\modules\settings.v1.13.8.js'
if (-not (Test-Path -LiteralPath $setPath)) { throw "找不到模块源码: $setPath" }
$setMod = ([System.IO.File]::ReadAllText($setPath)) -replace "`r`n", "`n"
if ($setMod.Contains($BT) -or $setMod.Contains('${')) {
    throw '设置中心模块源码里出现了模板串危险字符（反引号或美元号加大括号）'
}
$oldSetStart = '//==================== v1.13.2 设置中心开始 ===================='
$oldSetEnd = '//==================== v1.13.2 设置中心结束 ===================='
$text = Replace-Block $text $oldSetStart $oldSetEnd $setMod.TrimEnd("`n") '替换设置中心模块'

# ---------- 3) 面板 HTML：v1.13.4 → v1.13.8（开关修复 + 保存按钮 + 考试组收起） ----------
$panelPath = Join-Path $root 'src\modules\panel.v1.13.8.html'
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
#   基线的 head 里有 <title> 与**外层 row 的开标签** —— 整段替换时把开标签弄丢
#   ⇒ 模板体 div 不配平 + 页面结构错位。
$panelStartMark = '<div class="col-md-10 col-md-offset-1">'
$ps = $body.IndexOf($panelStartMark)
if ($ps -lt 0) { throw '面板模板里找不到主容器 <div class="col-md-10 col-md-offset-1">' }
if ($body.IndexOf($panelStartMark, $ps + 1) -ge 0) { throw '面板模板里主容器出现了多次' }
$headPart = $body.Substring(0, $ps)
if ($headPart.IndexOf('<title>') -lt 0) { throw '面板主容器之前没有 <title>（head 段落不对）' }
if ($headPart.IndexOf('class="row"') -lt 0) { throw '面板主容器之前没有外层 row 的开标签（head 段落不对）' }
$newBody = $headPart + $panelHtml.TrimEnd("`n")
$text = $text.Substring(0, $bodyStart) + $newBody + $text.Substring($bodyEnd)

# ---------- 4) 考试端：v1.12.9 → v1.13.8（可拖动 + 开始/暂停 + 临时设置） ----------
$examPath = Join-Path $root 'src\modules\exam.v1.13.8.js'
if (-not (Test-Path -LiteralPath $examPath)) { throw "找不到模块源码: $examPath" }
$examMod = ([System.IO.File]::ReadAllText($examPath)) -replace "`r`n", "`n"
# ⚠️ 考试端模块是**普通 JS 代码**（不在模板串里）⇒ 反引号是合法的
#   （它自己的正则里就有 ``` 代码块的写法）。所以这里**不能**查反引号。
#   真正要查的是「它会不会被插进模板串」—— 不会：插入点在 IIFE 体内。
# 考试端模块的起始标记在文件里出现两次（文件头 + 正文前），所以这里不用 Replace-Block，
# 而是「第一次出现 → 结束标记」整段替换（结束标记唯一）。
$examStartMark = '//==================== v1.12.9 考试端（失败原因可见 + 兜底可配）开始 ===================='
$examEndMark = '//==================== v1.12.9 考试端（失败原因可见 + 兜底可配）结束 ===================='
$examEndCount = ([regex]::Matches($text, [regex]::Escape($examEndMark))).Count
if ($examEndCount -ne 1) { throw "考试端结束锚点命中 $examEndCount 次（应为 1 次）" }
$examS = $text.IndexOf($examStartMark)
$examE = $text.IndexOf($examEndMark)
if ($examS -lt 0) { throw '找不到考试端起始标记' }
if ($examE -lt $examS) { throw '考试端结束标记出现在起始标记之前' }
$text = $text.Substring(0, $examS) + $examMod.TrimEnd("`n") + $text.Substring($examE + $examEndMark.Length)

# ---------- 5) 附加模块入口：考试页一律挂上面板（可在考场里临时改开关） ----------
$oldExamInit = @'
                if (this.cfg.exam || this.cfg.examProbe) {
                    //v1.12.5：考试端实现已搬到 examDom（多策略识别 + 只读 DOM 探针）
                    //  模式：probe=只读探针（绝不点）/ answer=自动作答 / both=先探针再作答
                    var kind = examDom.matchExamPage(_l.pathname, _l.href);
                    if (kind) {
                        var examMode = this.cfg.examProbe ? (this.cfg.exam ? 'both' : 'probe') : 'answer';
                        examDom.start(kind, examMode);
                    }
                }
'@
$newExamInit = @'
                //v1.13.8：考试页**一律**接管（哪怕自动作答与探针都没开）——
                //   用户在考场里就能点开「考试设置」临时改开关，
                //   不用为了改一个开关先回设置中心、刷新、再回来。
                //   「要不要真的作答」仍由考试面板上的「开始」按钮 + 自动作答开关决定。
                var kind = examDom.matchExamPage(_l.pathname, _l.href);
                if (kind) {
                    var examMode = this.cfg.examProbe ? (this.cfg.exam ? 'both' : 'probe') : 'answer';
                    examDom.start(kind, examMode);
                }
'@
$text = Replace-Once $text $oldExamInit.TrimEnd("`n") $newExamInit.TrimEnd("`n") '附加模块入口：考试页接管'

# ---------- 6) 安全网 ----------
#   ① 13 个面板就绪闸门 id 一个都不能少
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
#   ② 风控 5 项的控件 id
foreach ($nid in @('unrivalGuardRandomDelaySel', 'unrivalGuardPerQDelay', 'unrivalGuardDailyLimit', 'unrivalGuardWrongRate', 'unrivalGuardRealTime')) {
    if (-not $text.Contains('id="' + $nid + '"')) { throw "风控控件不在 DOM 里: $nid" }
}
#   ③ v1.13.8 新增的东西
foreach ($nid in @('unrivalCfgSave', 'unrivalExamGroupToggle')) {
    if (-not $text.Contains('id="' + $nid + '"')) { throw "v1.13.8 新控件不在 DOM 里: $nid" }
}
foreach ($nid in @('unrivalExamStart', 'unrivalExamPause', 'unrivalExamCfgBtn', 'unrivalExamCfgBox')) {
    if (-not $text.Contains("'" + $nid + "'")) { throw "考试端新控件缺失: $nid" }
}
#   ④ 开关必须能被点到：透明的 input 抬到轨道之上
if (-not $text.Contains('.unrival-switch input{position:absolute;left:0;top:0;width:40px;height:22px;opacity:0;margin:0;cursor:pointer;z-index:3;}')) {
    throw '开关的 input 没有抬到轨道之上（点了没反应的 bug 没修）'
}
#   ⑤ 设置中心不再用 scrollIntoView（那会把背后的页面一起滚到顶部）
$setStart = $text.IndexOf('//==================== v1.13.8 设置中心开始 ====================')
$setEnd = $text.IndexOf('//==================== v1.13.8 设置中心结束 ====================')
if ($setStart -lt 0 -or $setEnd -lt $setStart) { throw '找不到 v1.13.8 设置中心模块' }
$setCode = $text.Substring($setStart, $setEnd - $setStart)
if ($setCode.Contains('.scrollIntoView(')) { throw '设置中心还在调用 scrollIntoView（会连带滚动背后的页面）' }
if (-not $setCode.Contains("'unrivalCfgSave'")) { throw '设置中心没有接「保存设置」按钮' }
if (-not $setCode.Contains('unrival-group-collapsed')) { throw '设置中心没有接考试组的收起/展开' }
#   ⑥ 考试端：不自动开始 + 可拖动 + 暂停
if (-not $text.Contains("examDom.begin")) { throw '考试端没有接「开始」按钮' }
if (-not $text.Contains('unrivalExamPanelPos')) { throw '考试端面板位置没有记忆' }
if (-not $text.Contains('unrivalExamPaused')) { throw '考试端暂停状态没有记忆' }
#   ⑦ 页面文档仍只有一份、样式块仍只有一块
$htmlCount = ([regex]::Matches($text, [regex]::Escape('</html>'))).Count
if ($htmlCount -ne 1) { throw "产物里 </html> 数量是 $htmlCount（应为 1）" }
$styleCount = ([regex]::Matches($text, [regex]::Escape('<style id="unrivalPanelStyle">'))).Count
if ($styleCount -ne 1) { throw "产物里样式块数量是 $styleCount（应为 1）" }
#   ⑧ 元数据：更新通道不变（cdn + @latest，单地址），@storageName 不许动
$metaStart = $text.IndexOf('// ==UserScript==')
$metaEnd = $text.IndexOf('// ==/UserScript==')
if ($metaStart -lt 0 -or $metaEnd -lt 0 -or $metaEnd -lt $metaStart) { throw '找不到元数据块' }
$meta = $text.Substring($metaStart, $metaEnd - $metaStart)
if ($meta.Contains('gcore.jsdelivr.net')) { throw '元数据块里还在用 gcore' }
if ($meta.Contains('jsd.onmicrosoft.cn')) { throw '元数据块里还在用 jsd.onmicrosoft.cn' }
if ($meta.Contains('fastly.jsdelivr.net')) { throw '元数据块里还在用 fastly' }
if (-not $meta.Contains('// @storageName  unrivalxxt')) { throw '@storageName 被改了（老用户配置会丢）' }
if ($Mode -eq 'official') {
    $upLine = ($meta -split "`n" | Where-Object { $_ -like '*@updateURL*' } | Select-Object -First 1)
    $dlLine = ($meta -split "`n" | Where-Object { $_ -like '*@downloadURL*' } | Select-Object -First 1)
    $upUrl = ([regex]::Match($upLine, 'https?://\S+')).Value
    $dlUrl = ([regex]::Match($dlLine, 'https?://\S+')).Value
    if (-not $upUrl -or -not $dlUrl) { throw '元数据块里 @updateURL / @downloadURL 没解析出 URL' }
    if ($upUrl -ne $dlUrl) { throw "@updateURL 与 @downloadURL 不是同一个地址：$upUrl vs $dlUrl" }
    if ($upUrl -notlike '*@latest*') { throw '@updateURL 的 ref 不是 @latest' }
    if ($upUrl -notlike 'https://cdn.jsdelivr.net/*') { throw '@updateURL 的节点不是 cdn.jsdelivr.net' }
}
#   ⑨ 密钥不许出现在产物里
foreach ($secret in @('sk-', 'Bearer sk-', 'mavis_key')) {
    if ($meta.Contains($secret)) { throw "元数据块里出现了疑似密钥: $secret" }
}

# ---------- 7) 写出 ----------
[System.IO.File]::WriteAllText($OutPath, $text)
Write-Output ("patch-v1.13.8 完成: {0} -> {1}" -f $InPath, $OutPath)
