# =============================================================================
# patch-v1.12.4.ps1 —— v1.12.3-AI → v1.12.4-AI 增量补丁
#
# 【v1.12.4 内容：按**实测**的超星新版考试页 DOM 重写考试端】
#
#   背景与依据（2026-12-06 实测，取证归档 src/tools/exam-probe/）：
#     用户 Edge 另一个账号**已交卷**的「实验室安全准入学习与考试」。
#     抓了两个**只读页**的源码（交卷成功页 + 试卷详情页），
#     **没有进入任何答题页，没有作答、没有交卷，没有消耗任何考试机会**。
#
#     实测到的新版考试页（mooc2 模板）题面结构：
#       · 题目容器 = .questionLi                          （脚本对上了）
#       · 题干     = h3 > span.qtContent                   （脚本找的是 'h3 div'      → 找不到）
#       · 选项     = ul.mark_letter > li                   （脚本找的是 input[type=radio]）
#       · 题型     = 服务端渲染在题干里的「(单选题, 2.0 分)」
#                                                      （脚本找的是 input[name^=type] → 没有）
#       · 不用超星加密字体（无 font-cxsecret，只有 number_font.css 数字字体）
#       · .TiMu 是**包住全部题目**的外层容器（不是「一道题」的容器）
#
#     ⇒ v1.12.3 及之前，在真实新版考试页上**一道题都识别不到**：
#       判 examNew 会被「题干选择器 + 题型」卡死；判 examOld 会被「.TiMu 是外层容器」卡死。
#
#   本补丁做四件事：
#     ① 插入新模块 src/modules/exam.v1.12.4.js（var examDom = {...}）：
#        · 页面识别：不再靠 newMooc=true 猜新旧（实测新版三个页面全是 /exam-ans/ 前缀），
#          并**明确排除**三个只读页（交卷页 / 试卷详情页 / 考试说明页）；
#        · 收题：按实测 DOM 收（题干 span.qtContent、选项 ul.mark_letter > li、
#          题型从题干解析，input[name^=type] 仍作回退）；
#        · 选项可点：有 input 点 input，没有 input 就点选项本身；
#        · 等 DOM 就绪（原来一进门收不到题就放弃）；
#        · 考试页给一个**最小日志面板**（原来考试页没有面板，日志谁都看不到）；
#        · 兜底不再「多选全选」（超星多选错选直接 0 分），改成只选第一项；
#        · 翻页兼容「下一题」按钮与答题卡题号两种方式。
#     ② 删掉 extras 里 v1.3 那套旧考试端函数（实现整体搬进 examDom）。
#     ③ extras.init 的考试分支改成调 examDom.start(kind)。
#     ④ 版本号 1.12.3-AI → 1.12.4-AI。
#
#   【安全边界（有意保留，不动）】
#     · 仍然**只作答、不自动交卷**：交卷是弹窗确认（#submitConfirmPop），
#       而且考试页「离开次数 / 切屏时长 / 多终端」任一超阈值都会**强制收卷**（实测存在）。
#     · 默认仍然关闭（unrivalExExam），要手动在「附加功能」面板勾选。
#     · 只读页一律不识别、不动作。
#
#   【未验证】
#     答题页（reVersionTestStartNew）的真实 DOM **从未看到** —— 不进考试就拿不到。
#     新模块对「新版题面」是按同一套 mooc2 模板的**详情页**写的，
#     且对选项「有 input / 无 input」两种情况都做了兼容，但仍需一次真实作答页坐实。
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

if (-not $InPath) { throw "必须显式指定 -InPath（v1.12.4 接在 v1.12.3 之后）" }
if (-not $OutPath) {
    $OutPath = if ($Mode -eq 'debug') {
        Join-Path $root 'build\chaoxing-helper.debug.v1.12.4.js'
    } else {
        Join-Path $root 'build\chaoxing-helper.v1.12.4.js'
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

# 整段替换（[startMark, endMark) 区间被 new 顶掉，endMark 本身不在结果里）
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
if ($text.Contains('// @version      1.12.3-AI')) {
    $text = Replace-Once $text '// @version      1.12.3-AI' '// @version      1.12.4-AI' 'version'
} elseif (-not $text.Contains('// @version      1.12.4-AI')) {
    throw '版本号既不是 1.12.3-AI 也不是 1.12.4-AI'
}

# ---------- 2) 插入 v1.12.4 的考试端模块 ----------
$examPath = Join-Path $root 'src\modules\exam.v1.12.4.js'
if (-not (Test-Path -LiteralPath $examPath)) { throw "找不到考试端模块源码: $examPath" }
$examMod = ([System.IO.File]::ReadAllText($examPath)) -replace "`r`n", "`n"
$text = Replace-Once $text `
    '    var extras = {' `
    ((NL $examMod.TrimEnd("`n")) + "`n`n    var extras = {") `
    '插入考试端模块'

# ---------- 3) 删掉 extras 里 v1.3 那套旧考试端函数 ----------
#   旧段的起点是「考试/作业页面识别」，终点是「强制复制粘贴」标记之前；
#   终点标记本身要保留，所以原样写回 new 里。
$oldExamEndMark = '        //===== 强制复制粘贴（移植自上游 pasteEnabler，ES5 改写）====='
$newExamEndMark = @'
        //===== 考试/作业端（v1.12.4）：实现已整体搬到 examDom（见 src/modules/exam.v1.12.4.js）=====
        //  旧的那套选择器（.TiMu / .Cy_TItle .clearfix / h3 div / input[name^=type]）
        //  与实测的新版考试页对不上，已在 examDom 里按真实 DOM 重写。
        //===== 强制复制粘贴（移植自上游 pasteEnabler，ES5 改写）=====
'@
$text = Replace-Block $text `
    '        //===== 考试/作业页面识别（纯函数，可单测）=====' `
    $oldExamEndMark `
    (NL $newExamEndMark.TrimEnd("`n")) `
    '删除旧考试端函数段'

# ---------- 4) extras.init 的考试分支改调 examDom ----------
$oldInit = @'
                if (this.cfg.exam) {
                    var kind = this.matchExamPage(_l.pathname, _l.href);
                    if (kind) this.answerExamPage(kind);
                }
'@
$newInit = @'
                if (this.cfg.exam) {
                    //v1.12.4：考试端实现已搬到 examDom（按实测 DOM 重写）
                    var kind = examDom.matchExamPage(_l.pathname, _l.href);
                    if (kind) examDom.start(kind);
                }
'@
$text = Replace-Once $text (NL $oldInit) (NL $newInit) 'extras.init 考试分支'

# ---------- 5) 写出 ----------
[System.IO.File]::WriteAllText($OutPath, $text)
Write-Output ("patch-v1.12.4 完成: {0} -> {1}" -f $InPath, $OutPath)
