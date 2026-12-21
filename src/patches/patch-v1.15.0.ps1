# =============================================================================
# patch-v1.15.0.ps1 —— v1.14.0-AI → v1.15.0-AI 增量补丁
#
# 【v1.15.0 内容：AI 链 + 考场设置真生效 + 速览只进考前 + 面板说人话 + 锁住宿主页滚动】
#
#   ① **AI 链**（新的一层：aichain，纯逻辑）
#      用户原话：「我第一个 AI 失败之后，他不会用第二个 AI 直接就跳过了」
#      · 根因：v1.14.0 的来源只有「题库 / AI」，AI 内部**只有一套**
#        （aiState = 当前生效那家）⇒ 第一家超时 ⇒ 没有第二家可试 ⇒ 整题没答上；
#      · 修法：AI 这一路展开成**链**（供应商列表的顺序 = 链的顺序），
#        一家失败自动换下一家；每家**独立**记失败次数、独立熔断
#        （连着失败 N 次 ⇒ 本场考试内跳过这一家）。
#      · 熔断粒度 = 本次考试（sessionStorage，按考试身份分桶），换场清零。
#
#   ② **考场临时设置真生效**（用户原话：「进考试之后，这个设置改了之后好像没效果，
#      改完没效果，后面立马就跳回原来」）
#      · 根因：临时设置只存**内存**，而考试答题页**每翻一题就整页刷新**
#        ⇒ 脚本重新注入 ⇒ 临时设置没了 ⇒ 控件回到默认值（看着像「跳回原来」）；
#      · 修法：临时设置改存 sessionStorage（按考试身份分桶）；
#      · 顺带修：面板控件**初值 = 当前生效值**（原来渲染完一个值都不填）。
#
#   ③ **速览只在进考试之前显示**（用户原话：「进考试里面就可以收起来了，不用一直显示」）
#
#   ④ **面板说人话**：日志只留「发生了什么」，不再塞题干原文；
#      新增「当前状态」一行（第几题 / 正在问哪一家）。
#
#   ⑤ **设置中心补齐全局项**：先查什么 / 单个 AI 连着失败几次 / 跳过多长时间
#      （v1.14.0 只做了考场临时设置，上面没有默认值可改 ⇒「两个入口」只做了一半）
#      + 新增「单次请求超时」（unrivalAiTimeout，默认 30 秒）。
#
#   ⑥ **AI 供应商链界面**（参考 CC Switch / CPA / magpie 这类网关工具的共同做法）：
#      预设（选服务商自动填地址）、拉取模型列表（一键拿 model 名，不用手抄）、
#      上移/下移（调整谁先试）、启用/停用（额度用完了手动关掉一家）。
#
#   ⑦ **真锁住宿主页滚动**（用户原话：「我滑到靠下部分的地方，还是会往上动」）
#      · v1.14.0 只锁了本页的 html/body ⇒ 锁不住 **iframe 里的宿主页**
#        与 **transform 祖先下的 fixed 浮层**；
#      · v1.15.0：锁**最上层文档**的滚动 + body 标准滚动锁（position:fixed + 负 top）
#        + 关闭时原样还原；滚动守卫的手势窗口 260ms → 700ms。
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

if (-not $InPath) { throw "必须显式指定 -InPath（v1.15.0 接在 v1.14.0 之后）" }
if (-not $OutPath) {
    $OutPath = if ($Mode -eq 'debug') {
        Join-Path $root 'build\chaoxing-helper.debug.v1.15.0.js'
    } else {
        Join-Path $root 'build\chaoxing-helper.v1.15.0.js'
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

# 整块替换：把 [起始标记 .. 结束标记] 这一段换成新内容（两个标记都必须是全文唯一）
function Replace-Block([string]$t, [string]$startMark, [string]$endMark, [string]$newBody, [string]$label) {
    $sc = ([regex]::Matches($t, [regex]::Escape($startMark))).Count
    $ec = ([regex]::Matches($t, [regex]::Escape($endMark))).Count
    if ($sc -ne 1) { throw "$label 起始锚点命中 $sc 次（应为 1 次）" }
    if ($ec -ne 1) { throw "$label 结束锚点命中 $ec 次（应为 1 次）" }
    $s = $t.IndexOf($startMark)
    $e = $t.IndexOf($endMark)
    if ($e -lt $s) { throw "$label 结束标记出现在起始标记之前" }
    return $t.Substring(0, $s) + $newBody.TrimEnd("`n") + $t.Substring($e + $endMark.Length)
}

$nl = "`n"
$BT = [string][char]96          # 反引号（模板串的定界符）

# ---------- 1) 版本号 ----------
if ($text.Contains('// @version      1.14.0-AI')) {
    $text = Replace-Once $text '// @version      1.14.0-AI' '// @version      1.15.0-AI' 'version'
} elseif (-not $text.Contains('// @version      1.15.0-AI')) {
    throw '版本号既不是 1.14.0-AI 也不是 1.15.0-AI'
}

# ---------- 2) 设置中心：v1.14.0 → v1.15.0（真锁滚动 + AI 链界面） ----------
$setPath = Join-Path $root 'src\modules\settings.v1.15.0.js'
if (-not (Test-Path -LiteralPath $setPath)) { throw "找不到模块源码: $setPath" }
$setMod = ([System.IO.File]::ReadAllText($setPath)) -replace "`r`n", "`n"
if ($setMod.Contains($BT) -or $setMod.Contains('${')) {
    throw '设置中心模块源码里出现了模板串危险字符（反引号或美元号加大括号）'
}
$text = Replace-Block $text `
    '//==================== v1.14.0 设置中心开始 ====================' `
    '//==================== v1.14.0 设置中心结束 ====================' `
    $setMod '设置中心模块'

# ---------- 3) 统一配置存储：v1.14.0 → v1.15.0（补齐全局项） ----------
$cfgPath = Join-Path $root 'src\modules\cfg.v1.15.0.js'
if (-not (Test-Path -LiteralPath $cfgPath)) { throw "找不到模块源码: $cfgPath" }
$cfgMod = ([System.IO.File]::ReadAllText($cfgPath)) -replace "`r`n", "`n"
if ($cfgMod.Contains($BT) -or $cfgMod.Contains('${')) {
    throw '统一配置模块源码里出现了模板串危险字符（反引号或美元号加大括号）'
}
$text = Replace-Block $text `
    '//==================== v1.14.0 统一配置存储开始 ====================' `
    '//==================== v1.14.0 统一配置存储结束 ====================' `
    $cfgMod '统一配置存储模块'

# ---------- 4) 面板 HTML：v1.14.0 → v1.15.0（AI 链界面 + 考试组补三行） ----------
$panelPath = Join-Path $root 'src\modules\panel.v1.15.0.html'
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
$panelStartMark = '<div class="col-md-10 col-md-offset-1">'
$ps = $body.IndexOf($panelStartMark)
if ($ps -lt 0) { throw '面板模板里找不到主容器 <div class="col-md-10 col-md-offset-1">' }
if ($body.IndexOf($panelStartMark, $ps + 1) -ge 0) { throw '面板模板里主容器出现了多次' }
$headPart = $body.Substring(0, $ps)
if ($headPart.IndexOf('<title>') -lt 0) { throw '面板主容器之前没有 <title>（head 段落不对）' }
if ($headPart.IndexOf('class="row"') -lt 0) { throw '面板主容器之前没有外层 row 的开标签（head 段落不对）' }
$newBody = $headPart + $panelHtml.TrimEnd("`n")
$text = $text.Substring(0, $bodyStart) + $newBody + $text.Substring($bodyEnd)

# ---------- 5) 考试端：v1.14.0 六层 → v1.15.0 七层（加「AI 链层」） ----------
#   状态层 → 设置层 → 速览层 → 来源策略层 → **AI 链层（新）** → 面板层 → 业务层
# ⚠️ 这几个都是**普通 JS 代码**（不在模板串里）⇒ 反引号是合法的，不查反引号。
$examMods = @(
    @{ path = 'src\modules\examstate.v1.13.9.js';    label = '考试端状态层' },
    @{ path = 'src\modules\examsettings.v1.15.0.js'; label = '考场临时设置层' },
    @{ path = 'src\modules\examinfo.v1.14.0.js';    label = '考试速览层' },
    @{ path = 'src\modules\sources.v1.14.0.js';      label = '答题来源策略层' },
    @{ path = 'src\modules\aichain.v1.15.0.js';      label = 'AI 链层' },
    @{ path = 'src\modules\exampanel.v1.15.0.js';    label = '考场面板层' },
    @{ path = 'src\modules\exam.v1.15.0.js';         label = '考试端业务层' }
)
$parts = @()
foreach ($m in $examMods) {
    $p = Join-Path $root $m.path
    if (-not (Test-Path -LiteralPath $p)) { throw "找不到模块源码: $p" }
    $code = ([System.IO.File]::ReadAllText($p)) -replace "`r`n", "`n"
    $parts += $code.TrimEnd("`n")
}
$examNew = ($parts -join ($nl + $nl))

$text = Replace-Block $text `
    '//==================== v1.13.9 考试状态（纯逻辑）开始 ====================' `
    '//==================== v1.14.0 考试端（速览 + 瘦身 + 续跑）结束 ====================' `
    $examNew '考试端分层块'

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
$setStart = $text.IndexOf('//==================== v1.15.0 设置中心开始 ====================')
$setEnd = $text.IndexOf('//==================== v1.15.0 设置中心结束 ====================')
if ($setStart -lt 0 -or $setEnd -lt $setStart) { throw '找不到 v1.15.0 设置中心模块' }
$setCode = $text.Substring($setStart, $setEnd - $setStart)
if ($setCode.Contains('.scrollIntoView(')) { throw '设置中心还在调用 scrollIntoView（会连带滚动背后的页面）' }
if (-not $setCode.Contains("'unrivalCfgSave'")) { throw '设置中心没有接「保存设置」按钮' }
if ($setCode.Contains("history.replaceState")) { throw '设置中心还在改地址栏（会跟超星课程页的 hash 路由打架）' }
if ($setCode.Contains("else close();")) { throw '设置中心还会因为宿主页改 hash 就把自己关掉' }
#   ⑤-2 v1.15.0：设置中心必须**真锁住宿主页滚动**（顶层文档 + body 标准滚动锁）
if (-not $setCode.Contains('lockPageScroll')) { throw '设置中心没有锁住背后的页面' }
if (-not $setCode.Contains('onViewScroll')) { throw '设置中心没有滚动守卫' }
if (-not $setCode.Contains('w.top')) { throw '设置中心没有锁最上层文档的滚动（iframe 里的宿主页照样能滚）' }
if (-not $setCode.Contains("el.style.position = 'fixed'")) { throw '设置中心没有做 body 的标准滚动锁（transform 祖先下 fixed 会失效）' }
if (-not $setCode.Contains('GESTURE_MS')) { throw '设置中心没有放宽滚动守卫的手势窗口' }
#   ⑤-3 v1.15.0：AI 链界面（预设 / 拉模型 / 上下移 / 启用）
foreach ($nid in @('unrivalAiPreset', 'unrivalAiFetchModels', 'unrivalAiUpButton', 'unrivalAiDownButton', 'unrivalAiProviderEnabled', 'unrivalAiModelList')) {
    if (-not $text.Contains('id="' + $nid + '"')) { throw "AI 链控件不在 DOM 里: $nid" }
}
#   ⑥ 考试端：分层七件套都在
foreach ($mod in @('window.unrivalExamState = api', 'window.unrivalExamSettings = api', 'window.unrivalExamInfo = api', 'window.unrivalSources = api', 'window.unrivalAiChain = api', 'window.unrivalExamPanel = panel')) {
    $c = ([regex]::Matches($text, [regex]::Escape($mod))).Count
    if ($c -ne 1) { throw "考试端分层模块挂载点不对（$mod 命中 $c 次）" }
}
foreach ($nid in @('unrivalExamStart', 'unrivalExamPause', 'unrivalExamCfgBtn', 'unrivalExamCfgBox', 'unrivalExamDetail')) {
    if (-not $text.Contains("'" + $nid + "'")) { throw "考试端控件缺失: $nid" }
}
#   ⑦ 状态层：暂停 / 已授权开始 / 计数 三个存储键
foreach ($k in @('unrivalExamPaused', 'unrivalExamStarted', 'unrivalExamDone')) {
    if (-not $text.Contains("'" + $k + "'")) { throw "考试端状态键缺失: $k" }
}
if (-not $text.Contains('unrivalExamPanelPos')) { throw '考试端面板位置没有记忆' }
if (-not $text.Contains('examDom.begin')) { throw '考试端没有接「开始」按钮' }
#   ⑧ 考试端设置区：8 项，且 v1.15.0 的默认值必须真的能熔断
$setStart2 = $text.IndexOf('//==================== v1.15.0 考场临时设置（schema 驱动）开始 ====================')
$setEnd2 = $text.IndexOf('//==================== v1.15.0 考场临时设置（schema 驱动）结束 ====================')
if ($setStart2 -lt 0 -or $setEnd2 -lt $setStart2) { throw '找不到考场临时设置层' }
$setLayer = $text.Substring($setStart2, $setEnd2 - $setStart2)
$schemaCount = ([regex]::Matches($setLayer, "key: '")).Count
if ($schemaCount -ne 8) { throw "考场临时设置项不是 8 条（实际 $schemaCount 条）" }
if ($setLayer.Contains('examPaste') -or $setLayer.Contains('examProbe')) {
    throw '考场临时设置里混进了对答题结果无影响的项（复制粘贴 / DOM 探针）'
}
foreach ($k in @('examSource', 'examSourceFail', 'examSourceBreak', 'guardRandomDelay', 'guardPerQDelay')) {
    if (-not $setLayer.Contains("key: '" + $k + "'")) { throw "考场临时设置缺少: $k" }
}
#   ⑧-2 v1.15.0：临时设置必须**落盘**（考试页每翻一题就整页刷新）
if (-not $setLayer.Contains('unrivalExamOverrides')) { throw '考场临时设置没有落盘（刷新一次就没了 ⇒ 改了像没生效）' }
if (-not $setLayer.Contains('setScope')) { throw '考场临时设置没有按考试身份分桶' }
#   ⑧-3 v1.15.0：熔断默认值必须是 2（0 = 永不跳过，等于没做）
if (-not $setLayer.Contains("def: 2, min: 1, max: 20")) { throw '考场临时设置里「连着失败几次」默认值不是 2' }
#   ⑨ 人话日志：考试端不该再出现「考试端：」这种内部前缀
$examStart2 = $text.IndexOf('//==================== v1.15.0 考试端（AI 链 + 当前状态 + 速览只进考前）开始 ====================')
$examEnd2 = $text.IndexOf('//==================== v1.15.0 考试端（AI 链 + 当前状态 + 速览只进考前）结束 ====================')
if ($examStart2 -lt 0 -or $examEnd2 -lt $examStart2) { throw '找不到 v1.15.0 考试端模块' }
$examCode = $text.Substring($examStart2, $examEnd2 - $examStart2)
if ($examCode.Contains("[答题]")) { throw '考试端日志还有人话改不掉的前缀「[答题]」' }
if ($examCode.Contains("'策略：")) { throw '考试端日志还在输出内部策略名' }
#   ⑩ 进考试之前的两个页面要能挂上面板
if (-not $text.Contains("return 'examEntry'")) { throw '考试入口页没被识别（用户会看到什么都不出来）' }
if (-not $text.Contains("return 'examNotes'")) { throw '考试说明页没被识别' }
#   ⑪ 速览层必须在，且**只在进考试之前**显示
$infoStart = $text.IndexOf('//==================== v1.14.0 考试速览（纯逻辑）开始 ====================')
$infoEnd = $text.IndexOf('//==================== v1.14.0 考试速览（纯逻辑）结束 ====================')
if ($infoStart -lt 0 -or $infoEnd -lt $infoStart) { throw '找不到考试速览层' }
$infoLayer = $text.Substring($infoStart, $infoEnd - $infoStart)
foreach ($fld in @('needFaceRecognition', 'snapshotMonitor', 'submitLimitTime', 'captchaCheck', 'forbidMultiterminal', 'needCode', 'expiredAutoSubmit')) {
    if (-not $infoLayer.Contains($fld)) { throw "速览层漏了字段: $fld" }
}
if (-not $infoLayer.Contains('function brief')) { throw '速览层没有 brief()（翻译成人话的那一步）' }
if (-not $examCode.Contains("kind === 'examEntry' || kind === 'examNotes'")) { throw '速览没有限定「只在进考试之前显示」' }
#   ⑫ 面板要瘦身 —— 原始探针结果不许再直接铺在日志区里
$panelStart = $text.IndexOf('//==================== v1.15.0 考场面板（UI 层）开始 ====================')
$panelEnd = $text.IndexOf('//==================== v1.15.0 考场面板（UI 层）结束 ====================')
if ($panelStart -lt 0 -or $panelEnd -lt $panelStart) { throw '找不到 v1.15.0 考场面板层' }
$panelLayer = $text.Substring($panelStart, $panelEnd - $panelStart)
if (-not $panelLayer.Contains('unrivalExamBrief')) { throw '面板没有速览区（unrivalExamBrief）' }
if (-not $panelLayer.Contains('unrivalExamProbeBox')) { throw '面板没有独立的原始探针结果块（unrivalExamProbeBox）' }
if (-not $panelLayer.Contains('var LOG_KEEP = 3;')) { throw '日志默认条数不是 3 条（面板还是太大）' }
if (-not $panelLayer.Contains('unrivalExamDetail')) { throw '面板没有「当前状态」那一行' }
#   ⑫-1 数值项分支必须用**面板层自己的循环变量**（it）
if ($panelLayer.Contains("item.type === 'number'")) { throw '面板数值项分支引用了不存在的变量 item（设置区会整块空白）' }
if (-not $panelLayer.Contains("it.type === 'number'")) { throw '面板数值项分支没写（连着失败几次 / 每题间隔 没法输入）' }
#   ⑫-2 v1.15.0：面板控件初值必须是**当前生效值**
if (-not $panelLayer.Contains('getSettingValue')) { throw '面板控件没有回填当前生效值（改了像没生效）' }
#   ⑬ AI 链层必须在（顺序 / 每家独立熔断）
$chainStart = $text.IndexOf('//==================== v1.15.0 AI 链（纯逻辑）开始 ====================')
$chainEnd = $text.IndexOf('//==================== v1.15.0 AI 链（纯逻辑）结束 ====================')
if ($chainStart -lt 0 -or $chainEnd -lt $chainStart) { throw '找不到 AI 链层' }
$chainLayer = $text.Substring($chainStart, $chainEnd - $chainStart)
foreach ($fn in @('function normalize(', 'function isTripped(', 'function recordFail(', 'function recordOk(')) {
    if (-not $chainLayer.Contains($fn)) { throw "AI 链层缺少函数: $fn" }
}
if (-not $chainLayer.Contains("'unrivalAiChain'")) { throw 'AI 链层没有自己的状态键' }
#   ⑬-2 考试链路必须真的按链试
foreach ($fn in @('examAiRunChain', 'examAiAskOne', 'aiChain', 'aiTripped', 'aiFail')) {
    if (-not $examCode.Contains($fn)) { throw "考试业务层没有接: $fn" }
}
if (-not $examCode.Contains("examAiRunChain(function")) { throw '考试端的 AI 作答没有按链试' }
#   ⑭ 设置中心的文案必须**说实话**（考试端已接上的不许再写「开不生效」）
$cfgStart2 = $text.IndexOf('//==================== v1.15.0 统一配置存储开始 ====================')
$cfgEnd2 = $text.IndexOf('//==================== v1.15.0 统一配置存储结束 ====================')
if ($cfgStart2 -lt 0 -or $cfgEnd2 -lt $cfgStart2) { throw '找不到 v1.15.0 统一配置存储模块' }
$cfgLayer = $text.Substring($cfgStart2, $cfgEnd2 - $cfgStart2)
foreach ($k in @("key: 'guardRandomDelay'", "key: 'guardPerQDelay'")) {
    $i = $cfgLayer.IndexOf($k)
    if ($i -lt 0) { throw "统一配置里找不到: $k" }
    $nextItem = $cfgLayer.IndexOf("key: '", $i + $k.Length)
    if ($nextItem -lt 0) { $nextItem = $cfgLayer.Length }
    $seg = $cfgLayer.Substring($i, $nextItem - $i)
    if ($seg -match '在考试里开不生效') { throw "设置中心的文案不实话（考试端已接上，却还写着「考试里开不生效」）: $k" }
}
#   ⑭-2 v1.15.0：三个考试来源键必须在设置中心里有全局行
foreach ($k in @("key: 'examSource'", "key: 'examSourceFail'", "key: 'examSourceBreak'", "key: 'aiTimeout'")) {
    if (-not $cfgLayer.Contains($k)) { throw "设置中心缺少全局项: $k" }
}
if (-not $cfgLayer.Contains("'unrivalAiTimeout'")) { throw '设置中心缺少单次请求超时的存储键' }
#   ⑮ 页面文档仍只有一份、样式块仍只有一块
$htmlCount = ([regex]::Matches($text, [regex]::Escape('</html>'))).Count
if ($htmlCount -ne 1) { throw "产物里 </html> 数量是 $htmlCount（应为 1 次）" }
$styleCount = ([regex]::Matches($text, [regex]::Escape('<style id="unrivalPanelStyle">'))).Count
if ($styleCount -ne 1) { throw "产物里样式块数量是 $styleCount（应为 1 次）" }
#   ⑯ 密钥不落盘：源码里不许出现像真密钥的东西
if ($text -match 'sk-[A-Za-z0-9]{16,}') { throw '产物里出现了疑似硬编码的 API Key' }

# ---------- 7) 元数据块复查（更新通道的硬规则） ----------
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
#   密钥不许出现在元数据块里
foreach ($secret in @('sk-', 'Bearer sk-', 'mavis_key')) {
    if ($meta.Contains($secret)) { throw "元数据块里出现了疑似密钥: $secret" }
}

# ---------- 8) 写出 ----------
[System.IO.File]::WriteAllText($OutPath, $text)
Write-Output ("patch-v1.15.0 完成: {0} -> {1}" -f $InPath, $OutPath)
