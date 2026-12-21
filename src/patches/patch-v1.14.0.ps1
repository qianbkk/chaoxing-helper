# =============================================================================
# patch-v1.14.0.ps1 —— v1.13.9-AI → v1.14.0-AI 增量补丁
#
# 【v1.14.0 内容：考试端「速览 + 瘦身」+ 设置页滚动守卫】
#
#   ① **本场考试速览**（新的一层：examinfo，纯逻辑）
#      用户原话：「页面上有的就不重复了，页面上没有的比如说本场考试没有那个
#      摄像头、没有人脸；比如说考试要十分钟提前交卷好像是可以提前探寻出来的；
#      如果能探出来那就要提示出来，简短信息、简洁提示出来。」
#      · 考试说明页 / 入口页有 42 个 input[type=hidden]（见 exam-research/），
#        里面写着这场考试的全部规矩：人脸 / 抓屏 / 交卷时间限制 / 验证码 /
#        多终端 / 口令 / 到点自动交卷 / 重考 …
#      · 这一层把它们**翻译成几句人话**，显示在面板的「本场考试速览」里；
#      · 两条铁律：**没有依据就不下结论**（字段不在页面上就不说）、
#        **页面上已经看得见的不重复**（名称 / 时长 / 时间窗口 / 考试说明）。
#
#   ② **考试端面板瘦身**（用户原话：「日志显示依旧非常非常大，
#      那个日志里面显出来内容完全看不到有用的信息」）
#      · 日志默认只留最近 **3 条**（原来 5 条）、日志区更矮（170px → 110px）；
#      · **原始探针结果不再直接铺在面板里** —— 挪到独立的、默认收起的块里，
#        要看再点开、复制走（原来是一大坨 class 名 + outerHTML 直接压在日志上）。
#
#   ③ **DOM 探针等页面渲染完再跑**
#      以前是脚本注入那一刻立刻跑 —— 那时超星题目 DOM 还没渲染出来，
#      探针看到的往往是空页面（用户看到的现象是「探针没起作用」）。
#      现在改成：等题目出现（最多 15 秒）再跑。
#
#   ④ **修「在课程页点设置，往下滑会自动往上滑」**
#      · 不再改地址栏、也**不再因为宿主页改 hash 就关掉设置页**
#        （超星课程页自己就用 hash 路由 ⇒ 宿主页动一下 hash，设置页就被关掉）；
#      · 浮层开着时锁住背后的页面（html/body overflow:hidden）；
#      · 滚动守卫：用户没操作却自己往上跳 ⇒ 立刻还原；
#      · 浮层 CSS：overscroll-behavior contain → none + scroll-behavior:auto。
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

if (-not $InPath) { throw "必须显式指定 -InPath（v1.14.0 接在 v1.13.9 之后）" }
if (-not $OutPath) {
    $OutPath = if ($Mode -eq 'debug') {
        Join-Path $root 'build\chaoxing-helper.debug.v1.14.0.js'
    } else {
        Join-Path $root 'build\chaoxing-helper.v1.14.0.js'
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

$nl = "`n"
$BT = [string][char]96          # 反引号（模板串的定界符）

# ---------- 1) 版本号 ----------
if ($text.Contains('// @version      1.13.9-AI')) {
    $text = Replace-Once $text '// @version      1.13.9-AI' '// @version      1.14.0-AI' 'version'
} elseif (-not $text.Contains('// @version      1.14.0-AI')) {
    throw '版本号既不是 1.13.9-AI 也不是 1.14.0-AI'
}

# ---------- 2) 设置中心：v1.13.8 → v1.14.0（滚动守卫 + 不再动地址栏） ----------
$setPath = Join-Path $root 'src\modules\settings.v1.14.0.js'
if (-not (Test-Path -LiteralPath $setPath)) { throw "找不到模块源码: $setPath" }
$setMod = ([System.IO.File]::ReadAllText($setPath)) -replace "`r`n", "`n"
if ($setMod.Contains($BT) -or $setMod.Contains('${')) {
    throw '设置中心模块源码里出现了模板串危险字符（反引号或美元号加大括号）'
}
$oldSetStart = '//==================== v1.13.8 设置中心开始 ===================='
$oldSetEnd = '//==================== v1.13.8 设置中心结束 ===================='
$oldSetStartCount = ([regex]::Matches($text, [regex]::Escape($oldSetStart))).Count
$oldSetEndCount = ([regex]::Matches($text, [regex]::Escape($oldSetEnd))).Count
if ($oldSetStartCount -ne 1) { throw "设置中心起始锚点命中 $oldSetStartCount 次（应为 1 次）" }
if ($oldSetEndCount -ne 1) { throw "设置中心结束锚点命中 $oldSetEndCount 次（应为 1 次）" }
$ss = $text.IndexOf($oldSetStart)
$se = $text.IndexOf($oldSetEnd)
if ($se -lt $ss) { throw '设置中心结束标记出现在起始标记之前' }
$text = $text.Substring(0, $ss) + $setMod.TrimEnd("`n") + $text.Substring($se + $oldSetEnd.Length)

# ---------- 3) 统一配置存储：v1.13.9 → v1.14.0（只改说明文字） ----------
#   v1.14.0 给考试链路接上了「随机延迟 / 每题间隔」⇒ 设置中心那两项的文案必须改，
#   否则会继续告诉用户「考试里开不生效」（不实话）。
$cfgPath = Join-Path $root 'src\modules\cfg.v1.14.0.js'
if (-not (Test-Path -LiteralPath $cfgPath)) { throw "找不到模块源码: $cfgPath" }
$cfgMod = ([System.IO.File]::ReadAllText($cfgPath)) -replace "`r`n", "`n"
if ($cfgMod.Contains($BT) -or $cfgMod.Contains('${')) {
    throw '统一配置模块源码里出现了模板串危险字符（反引号或美元号加大括号）'
}
$cfgStartMark = '//==================== v1.13.9 统一配置存储开始 ===================='
$cfgEndMark = '//==================== v1.13.9 统一配置存储结束 ===================='
$cfgStartCount = ([regex]::Matches($text, [regex]::Escape($cfgStartMark))).Count
$cfgEndCount = ([regex]::Matches($text, [regex]::Escape($cfgEndMark))).Count
if ($cfgStartCount -ne 1) { throw "配置存储起始锚点命中 $cfgStartCount 次（应为 1 次）" }
if ($cfgEndCount -ne 1) { throw "配置存储结束锚点命中 $cfgEndCount 次（应为 1 次）" }
$cs = $text.IndexOf($cfgStartMark)
$ce = $text.IndexOf($cfgEndMark)
if ($ce -lt $cs) { throw '配置存储结束标记出现在起始标记之前' }
$text = $text.Substring(0, $cs) + $cfgMod.TrimEnd("`n") + $text.Substring($ce + $cfgEndMark.Length)

# ---------- 4) 面板 HTML：v1.13.8 → v1.14.0（设置浮层滚动更严格） ----------
$panelPath = Join-Path $root 'src\modules\panel.v1.14.0.html'
if (-not (Test-Path -LiteralPath $panelPath)) { throw "找不到面板源码: $panelPath" }
$panelHtml = ([System.IO.File]::ReadAllText($panelPath)) -replace "`r`n", "`n"
if ($panelHtml.Contains($BT) -or $panelHtml.Contains('${')) {
    throw '面板源码里出现了反引号或 ${ —— 会破坏产物里的模板串'
}
$divOpen = ([regex]::Matches($panelHtml, '<div\b')).Count
$divClose = ([regex]::Matches($panelHtml, '</div>')).Count
if ($divClose -ne ($divOpen + 1)) { throw "面板源码里 div 标签不平衡：开 $divOpen 个 / 闭 $divClose 个（应多闭 1 个：row 容器）" }

$tplVarMark = 'var UNRIVAL_PANEL_HTML = ' + $BT
$tv = $text.IndexOf($tplVarMark)
if ($tv -lt 0) { throw '找不到 var UNRIVAL_PANEL_HTML（面板模板变量）' }
$bodyStart = $tv + $tplVarMark.Length
$bodyEnd = $text.IndexOf($BT + ';', $bodyStart)
if ($bodyEnd -lt 0) { throw '找不到面板模板串的结束位置' }
$body = $text.Substring($bodyStart, $bodyEnd - $bodyStart)
# ⚠️ 主容器之前的那一段必须原样保留（v1.13.2 踩过一次）
$panelStartMark = '<div class="col-md-10 col-md-offset-1">'
$ps = $body.IndexOf($panelStartMark)
if ($ps -lt 0) { throw '面板模板里找不到主容器 <div class="col-md-10 col-md-offset-1">' }
if ($body.IndexOf($panelStartMark, $ps + 1) -ge 0) { throw '面板模板里主容器出现了多次' }
$headPart = $body.Substring(0, $ps)
if ($headPart.IndexOf('<title>') -lt 0) { throw '面板主容器之前没有 <title>（head 段落不对）' }
if ($headPart.IndexOf('class="row"') -lt 0) { throw '面板主容器之前没有外层 row 的开标签（head 段落不对）' }
$newBody = $headPart + $panelHtml.TrimEnd("`n")
$text = $text.Substring(0, $bodyStart) + $newBody + $text.Substring($bodyEnd)

# ---------- 5) 考试端：v1.13.9 四层 → v1.14.0 六层（加「速览层」「来源策略层」） ----------
#   状态层 → 设置层 → **速览层（新）** → 面板层 → 业务层
# ⚠️ 这几个都是**普通 JS 代码**（不在模板串里）⇒ 反引号是合法的，不查反引号。
$examMods = @(
    @{ path = 'src\modules\examstate.v1.13.9.js';    label = '考试端状态层' },
    @{ path = 'src\modules\examsettings.v1.14.0.js'; label = '考场临时设置层' },
    @{ path = 'src\modules\examinfo.v1.14.0.js';    label = '考试速览层' },
    @{ path = 'src\modules\sources.v1.14.0.js';      label = '答题来源策略层' },
    @{ path = 'src\modules\exampanel.v1.14.0.js';    label = '考场面板层' },
    @{ path = 'src\modules\exam.v1.14.0.js';         label = '考试端业务层' }
)
$parts = @()
foreach ($m in $examMods) {
    $p = Join-Path $root $m.path
    if (-not (Test-Path -LiteralPath $p)) { throw "找不到模块源码: $p" }
    $code = ([System.IO.File]::ReadAllText($p)) -replace "`r`n", "`n"
    $parts += $code.TrimEnd("`n")
}
$examNew = ($parts -join ($nl + $nl))

$examStartMark = '//==================== v1.13.9 考试状态（纯逻辑）开始 ===================='
$examEndMark = '//==================== v1.13.9 考试端（续跑 + 人话日志 + 简洁面板）结束 ===================='
$examEndCount = ([regex]::Matches($text, [regex]::Escape($examEndMark))).Count
if ($examEndCount -ne 1) { throw "考试端结束锚点命中 $examEndCount 次（应为 1 次）" }
$examS = $text.IndexOf($examStartMark)
$examE = $text.IndexOf($examEndMark)
if ($examS -lt 0) { throw '找不到考试端起始标记' }
if ($examE -lt $examS) { throw '考试端结束标记出现在起始标记之前' }
$text = $text.Substring(0, $examS) + $examNew + $text.Substring($examE + $examEndMark.Length)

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
#   ③ v1.13.8 / v1.13.9 新增的东西
foreach ($nid in @('unrivalCfgSave', 'unrivalExamGroupToggle')) {
    if (-not $text.Contains('id="' + $nid + '"')) { throw "新控件不在 DOM 里: $nid" }
}
#   ④ 开关必须能被点到：透明的 input 抬到轨道之上
if (-not $text.Contains('.unrival-switch input{position:absolute;left:0;top:0;width:40px;height:22px;opacity:0;margin:0;cursor:pointer;z-index:3;}')) {
    throw '开关的 input 没有抬到轨道之上（点了没反应的 bug 没修）'
}
#   ⑤ 设置中心不再用 scrollIntoView（那会把背后的页面一起滚到顶部）
$setStart = $text.IndexOf('//==================== v1.14.0 设置中心开始 ====================')
$setEnd = $text.IndexOf('//==================== v1.14.0 设置中心结束 ====================')
if ($setStart -lt 0 -or $setEnd -lt $setStart) { throw '找不到 v1.14.0 设置中心模块' }
$setCode = $text.Substring($setStart, $setEnd - $setStart)
if ($setCode.Contains('.scrollIntoView(')) { throw '设置中心还在调用 scrollIntoView（会连带滚动背后的页面）' }
if (-not $setCode.Contains("'unrivalCfgSave'")) { throw '设置中心没有接「保存设置」按钮' }
#   ⑤-2 v1.14.0：设置中心**不许再改地址栏**，也不许因为宿主页改 hash 就关掉设置页
if ($setCode.Contains("history.replaceState")) { throw '设置中心还在改地址栏（会跟超星课程页的 hash 路由打架）' }
if ($setCode.Contains("else close();")) { throw '设置中心还会因为宿主页改 hash 就把自己关掉' }
if (-not $setCode.Contains('lockPageScroll')) { throw '设置中心没有锁住背后的页面' }
if (-not $setCode.Contains('onViewScroll')) { throw '设置中心没有滚动守卫' }
#   ⑥ 考试端：分层六件套都在
foreach ($mod in @('window.unrivalExamState = api', 'window.unrivalExamSettings = api', 'window.unrivalExamInfo = api', 'window.unrivalSources = api', 'window.unrivalExamPanel = panel')) {
    $c = ([regex]::Matches($text, [regex]::Escape($mod))).Count
    if ($c -ne 1) { throw "考试端分层模块挂载点不对（$mod 命中 $c 次）" }
}
foreach ($nid in @('unrivalExamStart', 'unrivalExamPause', 'unrivalExamCfgBtn', 'unrivalExamCfgBox')) {
    if (-not $text.Contains("'" + $nid + "'")) { throw "考试端控件缺失: $nid" }
}
#   ⑦ 状态层：暂停 / 已授权开始 / 计数 三个存储键
foreach ($k in @('unrivalExamPaused', 'unrivalExamStarted', 'unrivalExamDone')) {
    if (-not $text.Contains("'" + $k + "'")) { throw "考试端状态键缺失: $k" }
}
if (-not $text.Contains('unrivalExamPanelPos')) { throw '考试端面板位置没有记忆' }
if (-not $text.Contains('examDom.begin')) { throw '考试端没有接「开始」按钮' }
#   ⑧ 考试端设置区：**只留真影响答题结果的项**（v1.14.0 从 3 项扩到 8 项）
$setStart2 = $text.IndexOf('//==================== v1.14.0 考场临时设置（schema 驱动）开始 ====================')
$setEnd2 = $text.IndexOf('//==================== v1.14.0 考场临时设置（schema 驱动）结束 ====================')
if ($setStart2 -lt 0 -or $setEnd2 -lt $setStart2) { throw '找不到考场临时设置层' }
$setLayer = $text.Substring($setStart2, $setEnd2 - $setStart2)
$schemaCount = ([regex]::Matches($setLayer, "key: '")).Count
if ($schemaCount -ne 8) { throw "考场临时设置项不是 8 条（实际 $schemaCount 条）" }
if ($setLayer.Contains('examPaste') -or $setLayer.Contains('examProbe')) {
    throw '考场临时设置里混进了对答题结果无影响的项（复制粘贴 / DOM 探针）'
}
#   ⑧-2 v1.14.0：来源顺序 / 熔断 / 节奏三项必须都在
foreach ($k in @('examSource', 'examSourceFail', 'examSourceBreak', 'guardRandomDelay', 'guardPerQDelay')) {
    if (-not $setLayer.Contains("key: '" + $k + "'")) { throw "考场临时设置缺少: $k" }
}
#   ⑨ 人话日志：考试端不该再出现「考试端：」这种内部前缀
$examStart2 = $text.IndexOf('//==================== v1.14.0 考试端（速览 + 瘦身 + 续跑）开始 ====================')
$examEnd2 = $text.IndexOf('//==================== v1.14.0 考试端（速览 + 瘦身 + 续跑）结束 ====================')
if ($examStart2 -lt 0 -or $examEnd2 -lt $examStart2) { throw '找不到 v1.14.0 考试端模块' }
$examCode = $text.Substring($examStart2, $examEnd2 - $examStart2)
if ($examCode.Contains("[答题] 考试端：")) { throw '考试端日志还有人话改不掉的前缀「考试端：」' }
if ($examCode.Contains("'策略：")) { throw '考试端日志还在输出内部策略名' }
#   ⑩ 进考试之前的两个页面要能挂上面板
if (-not $text.Contains("return 'examEntry'")) { throw '考试入口页没被识别（用户会看到什么都不出来）' }
if (-not $text.Contains("return 'examNotes'")) { throw '考试说明页没被识别' }
#   ⑪ v1.14.0：速览层必须在（用户要的就是「进考试前把规矩探出来」）
$infoStart = $text.IndexOf('//==================== v1.14.0 考试速览（纯逻辑）开始 ====================')
$infoEnd = $text.IndexOf('//==================== v1.14.0 考试速览（纯逻辑）结束 ====================')
if ($infoStart -lt 0 -or $infoEnd -lt $infoStart) { throw '找不到考试速览层' }
$infoLayer = $text.Substring($infoStart, $infoEnd - $infoStart)
foreach ($fld in @('needFaceRecognition', 'snapshotMonitor', 'submitLimitTime', 'captchaCheck', 'forbidMultiterminal', 'needCode', 'expiredAutoSubmit')) {
    if (-not $infoLayer.Contains($fld)) { throw "速览层漏了字段: $fld" }
}
if (-not $infoLayer.Contains('function brief')) { throw '速览层没有 brief()（翻译成人话的那一步）' }
#   ⑫ v1.14.0：面板要瘦身 —— 原始探针结果不许再直接铺在日志区里
$panelStart = $text.IndexOf('//==================== v1.14.0 考场面板（UI 层）开始 ====================')
$panelEnd = $text.IndexOf('//==================== v1.14.0 考场面板（UI 层）结束 ====================')
if ($panelStart -lt 0 -or $panelEnd -lt $panelStart) { throw '找不到 v1.14.0 考场面板层' }
$panelLayer = $text.Substring($panelStart, $panelEnd - $panelStart)
if (-not $panelLayer.Contains('unrivalExamBrief')) { throw '面板没有速览区（unrivalExamBrief）' }
if (-not $panelLayer.Contains('unrivalExamProbeBox')) { throw '面板没有独立的原始探针结果块（unrivalExamProbeBox）' }
if (-not $panelLayer.Contains('var LOG_KEEP = 3;')) { throw '日志默认条数不是 3 条（面板还是太大）' }
#   ⑫-1b 数值项分支必须用**面板层自己的循环变量**（it）
#     （v1.14.0 首版这里写成 item.type ⇒ 运行时 ReferenceError 被 try/catch 吞掉
#      ⇒ 整个设置区空白，只能靠浏览器实测才发现）
if ($panelLayer.Contains("item.type === 'number'")) { throw '面板数值项分支引用了不存在的变量 item（设置区会整块空白）' }
if (-not $panelLayer.Contains("it.type === 'number'")) { throw '面板数值项分支没写（连着失败几次 / 每题间隔 没法输入）' }
#   ⑫-2 v1.14.0：来源策略层必须在（顺序 + 熔断）
$srcStart = $text.IndexOf('//==================== v1.14.0 答题来源策略（纯逻辑）开始 ====================')
$srcEnd = $text.IndexOf('//==================== v1.14.0 答题来源策略（纯逻辑）结束 ====================')
if ($srcStart -lt 0 -or $srcEnd -lt $srcStart) { throw '找不到答题来源策略层' }
$srcLayer = $text.Substring($srcStart, $srcEnd - $srcStart)
foreach ($fn in @('function plan(', 'function isTripped(', 'function recordFail(', 'function recordOk(')) {
    if (-not $srcLayer.Contains($fn)) { throw "来源策略层缺少函数: $fn" }
}
#   ⑫-3 v1.14.0：考试链路必须真的接上「顺序 / 熔断 / 节奏」
foreach ($fn in @('examExtraDelay', 'sourcePlan', 'sourceTripped', 'sourceFail', 'sourceScope')) {
    if (-not $examCode.Contains($fn)) { throw "考试业务层没有接: $fn" }
}
if (-not $examCode.Contains('examExtraDelay()')) { throw '考试端的随机抖动/每题间隔没有接线' }
#   ⑫-4 v1.14.0：设置中心的文案必须**说实话** ——
#     「随机延迟 / 每题间隔」现在考试端也生效了 ⇒ 文案不许再写「考试里开不生效」
$cfgStart2 = $text.IndexOf('//==================== v1.14.0 统一配置存储开始 ====================')
$cfgEnd2 = $text.IndexOf('//==================== v1.14.0 统一配置存储结束 ====================')
if ($cfgStart2 -lt 0 -or $cfgEnd2 -lt $cfgStart2) { throw '找不到 v1.14.0 统一配置存储模块' }
$cfgLayer = $text.Substring($cfgStart2, $cfgEnd2 - $cfgStart2)
foreach ($k in @("key: 'guardRandomDelay'", "key: 'guardPerQDelay'")) {
    $i = $cfgLayer.IndexOf($k)
    if ($i -lt 0) { throw "统一配置里找不到: $k" }
    # 只取**该项自己的块**（到下一项为止）—— 否则会把下一项的文案误算进来
    $nextItem = $cfgLayer.IndexOf("key: '", $i + $k.Length)
    if ($nextItem -lt 0) { $nextItem = $cfgLayer.Length }
    $seg = $cfgLayer.Substring($i, $nextItem - $i)
    if ($seg -match '在考试里开不生效') { throw "设置中心的文案不实话（考试端已接上，却还写着「考试里开不生效」）: $k" }
}
if (-not $cfgLayer.Contains('v1.14.0 起网页考试作答也接上了')) { throw '设置中心没写明「考试端也生效了」' }
#   ⑬ 页面文档仍只有一份、样式块仍只有一块
$htmlCount = ([regex]::Matches($text, [regex]::Escape('</html>'))).Count
if ($htmlCount -ne 1) { throw "产物里 </html> 数量是 $htmlCount（应为 1 次）" }
$styleCount = ([regex]::Matches($text, [regex]::Escape('<style id="unrivalPanelStyle">'))).Count
if ($styleCount -ne 1) { throw "产物里样式块数量是 $styleCount（应为 1 次）" }
#   ⑭ 元数据：更新通道不变（cdn + @latest，单地址），@storageName 不许动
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
#   ⑮ 密钥不许出现在产物里
foreach ($secret in @('sk-', 'Bearer sk-', 'mavis_key')) {
    if ($meta.Contains($secret)) { throw "元数据块里出现了疑似密钥: $secret" }
}

# ---------- 7) 写出 ----------
[System.IO.File]::WriteAllText($OutPath, $text)
Write-Output ("patch-v1.14.0 完成: {0} -> {1}" -f $InPath, $OutPath)
