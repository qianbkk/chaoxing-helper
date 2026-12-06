# =============================================================================
# patch-v1.12.5.ps1 —— v1.12.4-AI → v1.12.5-AI 增量补丁
#
# 【v1.12.5 内容：考试端「多策略识别 + 只读 DOM 探针」】
#
#   背景（2026-12-06 静态取证，零消耗、零登录）：
#     v1.12.4 的选择器全部来自**试卷详情页**的源码。而考试系统的样式包
#     （newBuiltStudent.css，2026-11-03）显示**答题页用的是另一套题面 DOM**：
#       · 选项是 .num_option（圆形=单选）/ .num_option_dx（方形=多选）/ .line_option
#         这些**字母块**，选项正文在 .line_option_answer / .judgment_option / .order_answer；
#       · 该样式包里**一个 input[type=radio] / input[type=checkbox] 的样式都没有**
#         ⇒ 选项不是原生 input，是 div/span + 点击事件；
#       · 题干在 .stemText / .stem_con，答题卡在 .marking_content + .mark_table。
#     实测详情页源码里 .stem_con / .stemText / .num_option / .line_option /
#     .marking_content **各 0 命中**（它用的是 .questionLi / span.qtContent /
#     ul.mark_letter，各 50 命中）。
#     ⇒ v1.12.4 的选择器在**答题页**上大概率一道题都认不到。
#
#   而答题页**进不去**：考试入口是通知 → 说明页 → 点「进入考试」才进，
#   进一次就是一次考试机会（用户原话：「应该是没有办法在不消耗的情况下进行验证」）。
#   ⇒ 唯一现实办法 = **让取证发生在用户本来就要考的那场考试里**（零额外消耗）。
#
#   本补丁做五件事：
#     ① 整段替换考试端模块（src/modules/exam.v1.12.5.js）：
#        · 多策略识别：S1 详情页式（实测）→ S2 新版学生端式（依样式包**推断**）
#          → S3 结构启发式（不依赖 class，按「A.」「B.」选项文本分组）；题目去重，题数不翻倍；
#        · 选项**正文**读不到就跳过这道题（拿 "A/B/C" 去匹配题库必然错）；
#        · 点击后回读状态；页面不给选中信号时用内部标记防重复点（多选尤其怕重复点）；
#        · **只读 DOM 探针**：关键选择器命中数 + 页面 class 清单 + 题型标记元素及其祖先链
#          + 疑似题块 outerHTML + 选项样本 → 输出到考试页面板并存 GM 存储（unrivalExamProbe）；
#        · 自动作答识别不到题时自动跑一次探针（零成本）。
#     ② extras.cfg 加 examProbe（GM 键 unrivalExExamProbe，**默认关闭**）。
#     ③ 面板「附加功能」加一个「考试页 DOM 探针（只读，不作答）」开关。
#     ④ 面板回填 / 保存 / 状态文案同步这个开关。
#     ⑤ extras.init 的考试分支改成按开关分三种模式：probe（只读）/ answer（作答）/ both。
#     ⑥ 版本号 1.12.4-AI → 1.12.5-AI。
#
#   【安全边界（有意保留，不动）】
#     · 仍然**只作答、不自动交卷**：交卷是弹窗确认（#submitConfirmPop），
#       而且考试页「离开次数 / 切屏时长 / 多终端」任一超阈值都会**强制收卷**（实测存在）。
#     · 探针**只读**：绝不 click、绝不改 DOM、绝不发任何网络请求。
#     · 考试端与探针开关**都默认关闭**，要手动勾选。
#     · 只读页（交卷页 / 试卷详情页 / 考试说明页）一律不识别、不动作。
#
#   【未验证】
#     答题页（reVersionTestStartNew）的真实 DOM **仍然从未看到**。
#     S2 策略是**依样式包推断**、S3 是**结构启发式**，都没在真实页跑过；
#     坐实这两条的唯一办法 = 探针（用户自己考的那场考试里自动取证）。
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

if (-not $InPath) { throw "必须显式指定 -InPath（v1.12.5 接在 v1.12.4 之后）" }
if (-not $OutPath) {
    $OutPath = if ($Mode -eq 'debug') {
        Join-Path $root 'build\chaoxing-helper.debug.v1.12.5.js'
    } else {
        Join-Path $root 'build\chaoxing-helper.v1.12.5.js'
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

# 整段替换（[startMark, endMark) 区间被 new 顶掉，两个标记本身都不在结果里）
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

# 整段替换（**取起始标记的第一次出现**）：模块文件的头部注释里会重复一次
# 起始标记（标题 + 结尾），所以起始标记出现 2 次是正常的；
# 从**第一次**出现切，才能把「头部注释 + 代码」整段换掉，头部不会留下旧版本的说明。
function Replace-BlockFirst([string]$t, [string]$startMark, [string]$endMark, [string]$new, [string]$label) {
    $s = $t.IndexOf($startMark)
    $ec = ([regex]::Matches($t, [regex]::Escape($endMark))).Count
    if ($s -lt 0) { throw "起始锚点[$label] 没找到" }
    if ($ec -ne 1) { throw "结束锚点[$label] 命中 $ec 次（应为 1 次）" }
    $e = $t.IndexOf($endMark)
    if ($e -lt $s) { throw "结束锚点[$label] 出现在起始标记之前" }
    return $t.Substring(0, $s) + (NL $new) + $t.Substring($e + $endMark.Length)
}

# ---------- 1) 版本号 ----------
if ($text.Contains('// @version      1.12.4-AI')) {
    $text = Replace-Once $text '// @version      1.12.4-AI' '// @version      1.12.5-AI' 'version'
} elseif (-not $text.Contains('// @version      1.12.5-AI')) {
    throw '版本号既不是 1.12.4-AI 也不是 1.12.5-AI'
}

# ---------- 2) 整段替换考试端模块（v1.12.4 → v1.12.5）----------
$examPath = Join-Path $root 'src\modules\exam.v1.12.5.js'
if (-not (Test-Path -LiteralPath $examPath)) { throw "找不到考试端模块源码: $examPath" }
$examMod = ([System.IO.File]::ReadAllText($examPath)) -replace "`r`n", "`n"
$text = Replace-BlockFirst $text `
    '//==================== v1.12.4 考试端（按真实 DOM 重写）开始 ====================' `
    '//==================== v1.12.4 考试端（按真实 DOM 重写）结束 ====================' `
    (NL $examMod.TrimEnd("`n")) `
    '替换考试端模块'

# ---------- 3) extras.cfg 加 examProbe（默认关闭）----------
$oldCfg = "            exam: GM_getValue('unrivalExExam', '0') == '1', //考试/作业端自动作答（未验证）"
$newCfg = @'
            exam: GM_getValue('unrivalExExam', '0') == '1', //考试/作业端自动作答（未验证）
            //v1.12.5：考试页 DOM 探针（只读，只读取结构、不点任何选项、不作答）
            examProbe: GM_getValue('unrivalExExamProbe', '0') == '1',
'@
$text = Replace-Once $text (NL $oldCfg) (NL $newCfg.TrimEnd("`n")) 'extras.cfg 加 examProbe'

# ---------- 4) 面板加一个开关 ----------
$oldPanel = @'
                                    <label style="flex:1 1 0;min-width:230px;">
                                        <input type="checkbox" id="unrivalExExam"> 考试/作业端自动作答（只作答，不自动交卷）
                                    </label>
'@
$newPanel = @'
                                    <label style="flex:1 1 0;min-width:230px;">
                                        <input type="checkbox" id="unrivalExExam"> 考试/作业端自动作答（只作答，不自动交卷）
                                    </label>
                                    <label style="flex:1 1 0;min-width:230px;">
                                        <input type="checkbox" id="unrivalExExamProbe"> 考试页 DOM 探针（只读，不作答）
                                        <span style="color:#888;font-size:12px;">&ensp;只读取考试页结构并输出到页面面板，不点任何选项</span>
                                    </label>
'@
$text = Replace-Once $text (NL $oldPanel.TrimEnd("`n")) (NL $newPanel.TrimEnd("`n")) '面板加探针开关'

# ---------- 5) 面板回填 ----------
$oldInitRead = "                    _d.getElementById('unrivalExExam').checked = extras.cfg.exam;"
$newInitRead = @'
                    _d.getElementById('unrivalExExam').checked = extras.cfg.exam;
                    //v1.12.5：考试页 DOM 探针开关
                    var _exProbeEl = _d.getElementById('unrivalExExamProbe');
                    if (_exProbeEl) _exProbeEl.checked = extras.cfg.examProbe;
'@
$text = Replace-Once $text (NL $oldInitRead) (NL $newInitRead.TrimEnd("`n")) '面板回填探针开关'

# ---------- 6) 保存设置 ----------
$oldSaveCfg = "                        extras.cfg.exam = _d.getElementById('unrivalExExam').checked;"
$newSaveCfg = @'
                        extras.cfg.exam = _d.getElementById('unrivalExExam').checked;
                        //v1.12.5：考试页 DOM 探针开关（只读）
                        var _exProbeEl2 = _d.getElementById('unrivalExExamProbe');
                        extras.cfg.examProbe = _exProbeEl2 ? _exProbeEl2.checked : false;
'@
$text = Replace-Once $text (NL $oldSaveCfg) (NL $newSaveCfg.TrimEnd("`n")) '保存探针开关'

$oldSet = "                        GM_setValue('unrivalExExam', extras.cfg.exam ? '1' : '0');"
$newSet = @'
                        GM_setValue('unrivalExExam', extras.cfg.exam ? '1' : '0');
                        GM_setValue('unrivalExExamProbe', extras.cfg.examProbe ? '1' : '0');
'@
$text = Replace-Once $text (NL $oldSet) (NL $newSet.TrimEnd("`n")) '写回探针开关'

$oldStatus = "                        if (extras.cfg.exam) on.push('考试端');"
$newStatus = @'
                        if (extras.cfg.exam) on.push('考试端');
                        if (extras.cfg.examProbe) on.push('考试页探针');
'@
$text = Replace-Once $text (NL $oldStatus) (NL $newStatus.TrimEnd("`n")) '状态文案加探针'

# ---------- 7) extras.init 的考试分支：按开关分三种模式 ----------
$oldInit = @'
                if (this.cfg.exam) {
                    //v1.12.4：考试端实现已搬到 examDom（按实测 DOM 重写）
                    var kind = examDom.matchExamPage(_l.pathname, _l.href);
                    if (kind) examDom.start(kind);
                }
'@
$newInit = @'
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
$text = Replace-Once $text (NL $oldInit.TrimEnd("`n")) (NL $newInit.TrimEnd("`n")) 'extras.init 考试分支'

# ---------- 8) 写出 ----------
[System.IO.File]::WriteAllText($OutPath, $text)
Write-Output ("patch-v1.12.5 完成: {0} -> {1}" -f $InPath, $OutPath)
