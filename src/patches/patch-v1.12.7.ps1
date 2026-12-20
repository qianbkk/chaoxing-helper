# =============================================================================
# patch-v1.12.7.ps1 —— v1.12.6-AI → v1.12.7-AI 增量补丁
#
# 【v1.12.7 内容：考试端按「实测的真实答题页」重做】
#
#   起因（2026-12-20 实测，用户自建测试卷「新建试卷20261220130643」）：
#     v1.12.5 之前，考试端的所有选择器都来自**试卷详情页**
#     （.questionLi / span.qtContent / ul.mark_letter>li）。
#     这次终于在真实答题页上实测过一遍，结论是：
#     **详情页和答题页是两套题面 DOM** —— 根容器 class 相同（都是 .questionLi），
#     题块内部完全不是一套。⇒ 旧策略在答题页上「命中题块但一道题都读不出来」。
#
#   实测到的真实答题页结构（每个题块）：
#     h2.type_tit                          题型分组标题
#     h3.mark_name > span.colorShallow     「(单选题, 5.0 分)」
#     h3.mark_name > div > p               题干
#     .stem_answer > div.answerBg          选项**行**（onclick=addChoice/addMultipleChoice）
#       行内 span[data]                    字母（A/B/C/D；判断题 data="true"/"false"）
#       行内 div.answer_p                  选项正文
#     input#typeName<qid>                  题型中文名
#     input[name=type<qid>]                题型代码（0单选 1多选 2填空 3判断 4简答）
#     textarea[name^=answerEditor<qid>]    填空用的 UEditor
#     textarea#answer<qid>                 简答用的 UEditor
#     .Marking_right_280 ul.topicNumber_list li[data-asq]   答题卡（当前题 li.current）
#     .nextDiv a.jb_btn                    「下一题」；**最后一题是「下一步」**（跳整卷预览）
#     ⇒ **没有任何 input[type=radio|checkbox]**，选项是 div + 内联 onclick；
#     ⇒ 翻页是**整页刷新**（先 POST 暂存 → location.href），不是 SPA；
#     ⇒ 交卷限制 `submitLimitTime=10`：**开考 10 分钟内服务端拒绝交卷**（实测第 8~9 分钟被拒）。
#
#   本补丁做两件事：
#     ① 版本号 1.12.6-AI → 1.12.7-AI。
#     ② 考试端模块**整段替换**（src/modules/exam.v1.12.7.js）：
#        · 新增 S0「答题页式」策略并排在最前（题型读 input#typeName<qid>，
#          选项按「行 + 字母 span[data] + 正文 .answer_p」三件套解析）；
#        · 填空 / 简答从「直接跳过」变成「可作答」——用页面自己的 UEditor 实例写入；
#        · 翻页认真实按钮：只点「下一题」，遇到「下一步」（最后一题）**停手**；
#          答题卡改用 li[data-asq] + li.current；
#        · 重入保护：整页刷新会重新注入脚本，靠「已作答就跳过」避免重复作答。
#
#   【不变的东西（有测试盯着，不许顺手改）】
#     · **仍然只作答、不自动交卷**：模块里不出现任何交卷选择器/点击逻辑
#       （tests/v125-module.test.js 第 12 节有断言守着）。
#     · 探针仍然**只读**：不点、不请求（默认关闭 unrivalExExamProbe）。
#     · 三个只读页（交卷页 / 试卷详情页 / 考试说明页）仍然一律不识别。
#     · 旧的三套策略（detail / newStu / text）保留为兜底，行为不动。
#
#   【取证归档】
#     原始 DOM / 交互语义 / 交卷规则 / 标准答案：工作区 exam-research/
#     （仓库外，不入库 —— 含个人标识）。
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

if (-not $InPath) { throw "必须显式指定 -InPath（v1.12.7 接在 v1.12.6 之后）" }
if (-not $OutPath) {
    $OutPath = if ($Mode -eq 'debug') {
        Join-Path $root 'build\chaoxing-helper.debug.v1.12.7.js'
    } else {
        Join-Path $root 'build\chaoxing-helper.v1.12.7.js'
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

# 整段替换：把 [startMark, endMark) 区间换成 $new（两个标记都保留在结果里）
function Replace-Between([string]$t, [string]$startMark, [string]$endMark, [string]$new, [string]$label) {
    $sc = ([regex]::Matches($t, [regex]::Escape($startMark))).Count
    $ec = ([regex]::Matches($t, [regex]::Escape($endMark))).Count
    if ($sc -ne 1) { throw "起始锚点[$label] 命中 $sc 次（应为 1 次）" }
    if ($ec -ne 1) { throw "结束锚点[$label] 命中 $ec 次（应为 1 次）" }
    $s = $t.IndexOf($startMark)
    $e = $t.IndexOf($endMark)
    if ($e -lt $s) { throw "结束锚点[$label] 出现在起始标记之前" }
    return $t.Substring(0, $s) + (NL $new) + "`n" + $t.Substring($e)
}

# ---------- 1) 版本号 ----------
if ($text.Contains('// @version      1.12.6-AI')) {
    $text = Replace-Once $text '// @version      1.12.6-AI' '// @version      1.12.7-AI' 'version'
} elseif (-not $text.Contains('// @version      1.12.7-AI')) {
    throw '版本号既不是 1.12.6-AI 也不是 1.12.7-AI'
}

# ---------- 2) 考试端模块整段替换 ----------
$modPath = Join-Path $root 'src\modules\exam.v1.12.7.js'
if (-not (Test-Path -LiteralPath $modPath)) { throw "找不到考试端模块源码: $modPath" }
$mod = ([System.IO.File]::ReadAllText($modPath)) -replace "`r`n", "`n"

$oldStart = '//==================== v1.12.5 考试端（多策略识别 + 只读 DOM 探针）开始 ===================='
$oldEnd = '//==================== v1.12.5 考试端（多策略识别 + 只读 DOM 探针）结束 ===================='
$newEnd = '//==================== v1.12.7 考试端（真实答题页适配 + 填空/简答）结束 ===================='

# 新的模块文件自带首尾标记；这里去掉尾部标记（Replace-Between 会把结束标记补回去）
if (-not $mod.Contains($newEnd)) { throw "模块源码里找不到结束标记：$newEnd" }
$mod = $mod.Replace($newEnd, '').TrimEnd("`n")

$sc = ([regex]::Matches($text, [regex]::Escape($oldStart))).Count
$ec = ([regex]::Matches($text, [regex]::Escape($oldEnd))).Count
if ($sc -lt 1) { throw "起始锚点[考试端模块整段替换] 命中 $sc 次（至少应有 1 次）" }
if ($ec -ne 1) { throw "结束锚点[考试端模块整段替换] 命中 $ec 次（应为 1 次）" }
# 旧模块的**起始标记在文件里出现两次**（文件头一次、模块正文前一次）——
# 所以从**第一次**出现开始替换（连旧文件头一起换掉），到结束标记之前为止。
$s = $text.IndexOf($oldStart)
$e = $text.IndexOf($oldEnd, $s)
if ($e -lt $s) { throw '结束锚点出现在起始标记之前' }
$text = $text.Substring(0, $s) + (NL $mod) + "`n" + $newEnd + $text.Substring($e + $oldEnd.Length)

# 安全网：替换后必须还有 v1.12.7 的结束标记，且旧标记不能残留
if (-not $text.Contains($newEnd)) { throw '替换后没找到 v1.12.7 的结束标记' }
if ($text.Contains($oldStart)) { throw '替换后还残留 v1.12.5 的起始标记' }

# 安全网：**代码里不能出现任何交卷动作**（只作答、不自动交卷 —— 有测试盯着）。
# 注释里会提到 submitConfirmPop（说明为什么不做），所以先去掉注释再查。
$modCode = $mod -replace '/\*[\s\S]*?\*/', ''
$modCode = ($modCode -split "`n" | Where-Object { $_ -notmatch '^\s*//' }) -join "`n"
$forbidden = @('submitConfirmPop', 'answerDirectSubmit', 'finalSubmitTest', 'submitForm(')
foreach ($f in $forbidden) {
    $c = ([regex]::Matches($modCode, [regex]::Escape($f))).Count
    if ($c -gt 0) { throw "考试端模块代码里出现了交卷相关标识 [$f]（$c 次）—— 破坏「只作答不交卷」红线" }
}

# ---------- 3) 写出 ----------
[System.IO.File]::WriteAllText($OutPath, $text)
Write-Output ("patch-v1.12.7 完成: {0} -> {1}" -f $InPath, $OutPath)
