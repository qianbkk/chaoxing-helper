# =============================================================================
# patch-v1.13.9.ps1 —— v1.13.8-AI → v1.13.9-AI 增量补丁
#
# 【v1.13.9 内容：考试端重做（分层 + 续跑 + 人话）+ 设置文案说实话】
#
#   ① 修「开始之后每翻一题都要再点一次开始」
#      根因：考试页**一屏一题、翻页是整页刷新**，刷新后脚本重跑 start()；
#      而 v1.13.8 的 start() 只看「有没有暂停」，**没有「这场考试是不是已经
#      点过开始」这个状态** ⇒ 每翻一页都回到「就绪 · 未开始」，什么也不做。
#      修法：新增 examstate 模块（状态层），用 sessionStorage 记
#      「已授权开始 + 考试身份 + 时间戳」：
#        · 同一场考试翻页（tId / id / courseId / classId 不变）⇒ 自动接着跑；
#        · 换一场考试 ⇒ 认不出 ⇒ 回到「就绪 · 未开始」（守住「默认不自动开始」）；
#        · 4 小时时间窗兜底，隔天开新考试不会误续跑。
#
#   ② 考试端**分层**（工程化）：四个模块，职责单一、互不认识对方的内部实现
#        · examstate.v1.13.9.js    状态与持久化（纯逻辑，可单测）
#        · examsettings.v1.13.9.js 考场临时设置 schema（纯逻辑，可单测）
#        · exampanel.v1.13.9.js    面板 UI（只管显示与交互，不含业务判断）
#        · exam.v1.13.9.js         业务层（识别页面 / 收题 / 作答 / 翻页 / 探针）
#      UI 层通过 hooks 把「点了开始 / 点了暂停 / 改了设置」回调给业务层；
#      设置区**按 schema 自动渲染**，界面与逻辑不会对不上。
#
#   ③ 考场面板重做
#        · **一个主按钮**：开始 / 暂停 / 继续，同一时刻只显示一个；
#        · 状态一句话 + 一行提示 + 已答题数；
#        · 日志默认只留最近 5 条（点「全部日志」看全部）；
#        · 设置区默认收起，且**只留真正影响答题结果的三项**：
#          自动作答 / 强制重答 / AI 答不上时怎么办。
#
#   ④ 日志全部改成人话：去掉「考试端：」「策略：xxx」「**」这类内部信息。
#
#   ⑤ 「进考试之前」那两个页面也挂上面板
#        · /exam-ans/exam/test（考试入口页）与 .../examcode/examnotes（考试说明页）
#          以前被当成只读页直接跳过 ⇒ 用户在「开始考试」那个页面**什么都看不到**。
#        · 现在认出来、挂上面板（但仍然不作答，那儿没有题目）。
#        · 在那儿点「开始作答」→ 进到答题页**自动接着做**（不用再点一次）。
#
#   ⑥ DOM 探针从考场设置里撤掉：它是开发期摸页面结构的工具，对答题零影响；
#      改成网址后面加 &unrivalprobe=1 才跑（只读）。同时保留全局开关。
#
#   ⑦ 设置中心的文案改成**说实话**（cfg 模块只改说明文字，key/gm/id/def 不动）：
#        · 「防检测与稳健性」五项：接线点全在刷课与章节测验/作业那条链路上，
#          **网页考试作答这条链路一个接线点都没有** ⇒ 明确写出来，免得以为考试也吃这套；
#        · 「DOM 探针」：注明是开发用、对答题零影响；
#        · 「强制启用复制粘贴」：注明不影响自动作答（脚本直接写答案域、点选项）。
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

if (-not $InPath) { throw "必须显式指定 -InPath（v1.13.9 接在 v1.13.8 之后）" }
if (-not $OutPath) {
    $OutPath = if ($Mode -eq 'debug') {
        Join-Path $root 'build\chaoxing-helper.debug.v1.13.9.js'
    } else {
        Join-Path $root 'build\chaoxing-helper.v1.13.9.js'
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
if ($text.Contains('// @version      1.13.8-AI')) {
    $text = Replace-Once $text '// @version      1.13.8-AI' '// @version      1.13.9-AI' 'version'
} elseif (-not $text.Contains('// @version      1.13.9-AI')) {
    throw '版本号既不是 1.13.8-AI 也不是 1.13.9-AI'
}

# ---------- 2) 考试端：v1.13.8 → v1.13.9（分层 + 续跑 + 人话） ----------
# 新的考试端 = 四个模块，按依赖顺序拼接：
#   状态层 → 设置层 → 面板层 → 业务层
# ⚠️ 这四个都是**普通 JS 代码**（不在模板串里）⇒ 反引号是合法的，不查反引号。
$examMods = @(
    @{ path = 'src\modules\examstate.v1.13.9.js';    label = '考试端状态层' },
    @{ path = 'src\modules\examsettings.v1.13.9.js'; label = '考场临时设置层' },
    @{ path = 'src\modules\exampanel.v1.13.9.js';    label = '考场面板层' },
    @{ path = 'src\modules\exam.v1.13.9.js';         label = '考试端业务层' }
)
$parts = @()
foreach ($m in $examMods) {
    $p = Join-Path $root $m.path
    if (-not (Test-Path -LiteralPath $p)) { throw "找不到模块源码: $p" }
    $code = ([System.IO.File]::ReadAllText($p)) -replace "`r`n", "`n"
    $parts += $code.TrimEnd("`n")
}
$examNew = ($parts -join ($nl + $nl))

$examStartMark = '//==================== v1.13.8 考试端（可拖动 + 开始/暂停 + 临时设置）开始 ===================='
$examEndMark = '//==================== v1.13.8 考试端（可拖动 + 开始/暂停 + 临时设置）结束 ===================='
$examEndCount = ([regex]::Matches($text, [regex]::Escape($examEndMark))).Count
if ($examEndCount -ne 1) { throw "考试端结束锚点命中 $examEndCount 次（应为 1 次）" }
$examS = $text.IndexOf($examStartMark)
$examE = $text.IndexOf($examEndMark)
if ($examS -lt 0) { throw '找不到考试端起始标记' }
if ($examE -lt $examS) { throw '考试端结束标记出现在起始标记之前' }
$text = $text.Substring(0, $examS) + $examNew + $text.Substring($examE + $examEndMark.Length)

# ---------- 3) 统一配置存储：v1.13.4 → v1.13.9（只改说明文字） ----------
$cfgPath = Join-Path $root 'src\modules\cfg.v1.13.9.js'
if (-not (Test-Path -LiteralPath $cfgPath)) { throw "找不到模块源码: $cfgPath" }
$cfgMod = ([System.IO.File]::ReadAllText($cfgPath)) -replace "`r`n", "`n"
if ($cfgMod.Contains($BT) -or $cfgMod.Contains('${')) {
    throw '统一配置模块源码里出现了模板串危险字符（反引号或美元号加大括号）'
}
$cfgStartMark = '//==================== v1.13.4 统一配置存储开始 ===================='
$cfgEndMark = '//==================== v1.13.4 统一配置存储结束 ===================='
$cfgStartCount = ([regex]::Matches($text, [regex]::Escape($cfgStartMark))).Count
$cfgEndCount = ([regex]::Matches($text, [regex]::Escape($cfgEndMark))).Count
if ($cfgStartCount -ne 1) { throw "配置存储起始锚点命中 $cfgStartCount 次（应为 1 次）" }
if ($cfgEndCount -ne 1) { throw "配置存储结束锚点命中 $cfgEndCount 次（应为 1 次）" }
$cs = $text.IndexOf($cfgStartMark)
$ce = $text.IndexOf($cfgEndMark)
if ($ce -lt $cs) { throw '配置存储结束标记出现在起始标记之前' }
$text = $text.Substring(0, $cs) + $cfgMod.TrimEnd("`n") + $text.Substring($ce + $cfgEndMark.Length)

# ---------- 4) 安全网 ----------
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
#   ⑥ 考试端：分层四件套都在
foreach ($mod in @('window.unrivalExamState = api', 'window.unrivalExamSettings = api', 'window.unrivalExamPanel = panel')) {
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
#   ⑧ 考试端设置区**只留真正影响答题结果的三项**
$setStart2 = $text.IndexOf('//==================== v1.13.9 考场临时设置（schema 驱动）开始 ====================')
$setEnd2 = $text.IndexOf('//==================== v1.13.9 考场临时设置（schema 驱动）结束 ====================')
if ($setStart2 -lt 0 -or $setEnd2 -lt $setStart2) { throw '找不到考场临时设置层' }
$setLayer = $text.Substring($setStart2, $setEnd2 - $setStart2)
$schemaCount = ([regex]::Matches($setLayer, "key: '")).Count
if ($schemaCount -ne 3) { throw "考场临时设置项不是 3 条（实际 $schemaCount 条）—— 只有真影响答题结果的才该留" }
if ($setLayer.Contains('examPaste') -or $setLayer.Contains('examProbe')) {
    throw '考场临时设置里混进了对答题结果无影响的项（复制粘贴 / DOM 探针）'
}
#   ⑨ 人话日志：考试端不该再出现「考试端：」这种内部前缀
$examStart2 = $text.IndexOf('//==================== v1.13.9 考试端（续跑 + 人话日志 + 简洁面板）开始 ====================')
$examEnd2 = $text.IndexOf('//==================== v1.13.9 考试端（续跑 + 人话日志 + 简洁面板）结束 ====================')
if ($examStart2 -lt 0 -or $examEnd2 -lt $examStart2) { throw '找不到 v1.13.9 考试端模块' }
$examCode = $text.Substring($examStart2, $examEnd2 - $examStart2)
if ($examCode.Contains("[答题] 考试端：")) { throw '考试端日志还有人话改不掉的前缀「考试端：」' }
if ($examCode.Contains("'策略：")) { throw '考试端日志还在输出内部策略名' }
#   ⑩ 进考试之前的两个页面要能挂上面板
if (-not $text.Contains("return 'examEntry'")) { throw '考试入口页没被识别（用户会看到什么都不出来）' }
if (-not $text.Contains("return 'examNotes'")) { throw '考试说明页没被识别' }
#   ⑪ 页面文档仍只有一份、样式块仍只有一块
$htmlCount = ([regex]::Matches($text, [regex]::Escape('</html>'))).Count
if ($htmlCount -ne 1) { throw "产物里 </html> 数量是 $htmlCount（应为 1 次）" }
$styleCount = ([regex]::Matches($text, [regex]::Escape('<style id="unrivalPanelStyle">'))).Count
if ($styleCount -ne 1) { throw "产物里样式块数量是 $styleCount（应为 1 次）" }
#   ⑫ 元数据：更新通道不变（cdn + @latest，单地址），@storageName 不许动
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
#   ⑬ 密钥不许出现在产物里
foreach ($secret in @('sk-', 'Bearer sk-', 'mavis_key')) {
    if ($meta.Contains($secret)) { throw "元数据块里出现了疑似密钥: $secret" }
}

# ---------- 5) 写出 ----------
[System.IO.File]::WriteAllText($OutPath, $text)
Write-Output ("patch-v1.13.9 完成: {0} -> {1}" -f $InPath, $OutPath)
