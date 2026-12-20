# =============================================================================
# patch-v1.12.8.ps1 —— v1.12.7-AI → v1.12.8-AI 增量补丁
#
# 【v1.12.8 内容：考试端的三个「按实际情况处理」】
#
#   起因（2026-12-20 第 3 轮真机复测：用户把 v1.12.7 真装进 ScriptCat，在自建测试卷
#   「新建试卷20261220130643」上连跑三轮）：
#     E. **重考会把上一次的作答带回来** —— 服务端按「学生 + 试卷」保留答案，新一轮进场时
#        上一轮的选中态/答案域照样渲染。脚本「已作答就跳过」于是把整卷 10 题全跳了，
#        用户看着像脚本没干活。
#        ⇒ 加面板开关「考试端强制重答」（GM 键 unrivalExExamForce，**默认关**）：
#          开启后已作答的题也重新作答并覆盖。**只覆盖答案，仍然不自动交卷。**
#     F. **交卷限制是「每场考试自己的设置」，不是固定 10 分钟** —— 页面里有
#        input#submitLimitTime（开考后多少分钟内服务端拒绝交卷，分钟），另有
#        groupLimitTimeType/groupMinLimitTime（分组限制）。同一门课不同卷子的值不一样
#        （本卷读到 submitLimitTime=1，另一场是 10）。
#        ⇒ 改成**读页面上的实际值**再提示；页面没设限制时不再说「10 分钟」。
#     G. **整卷预览页被当成了答题页** —— /mooc2/exam/preview 上有全部 10 道题，但它不是答题页；
#        脚本在上面等满 15 秒超时，还自动跑了一次只读探针，报「页面结构可能又变了」（误导）。
#        ⇒ 单独识别成 examPreview：**直接停手**（不识别题、不探针、不作答）。
#
#   本补丁做四件事：
#     ① 版本号 1.12.7-AI → 1.12.8-AI。
#     ② 考试端模块**整段替换**（src/modules/exam.v1.12.8.js）：加上面 E/F/G 三处改动。
#     ③ 面板「附加功能」加一个「考试端强制重答」开关（默认关），并接上
#        extras.cfg / 回填 / 保存 / 状态文案。
#     ④ 安全网：模块代码里不能出现任何交卷动作标识（只作答、不自动交卷）。
#
#   【不变的东西（有测试盯着，不许顺手改）】
#     · **仍然只作答、不自动交卷**（tests/v125-module.test.js 第 12 节 + 本补丁安全网）。
#     · 探针仍然**只读**：不点、不请求（默认关闭 unrivalExExamProbe）。
#     · 三个只读页（交卷页 / 试卷详情页 / 考试说明页）仍然一律不识别。
#     · 「下一步」按钮仍然**不点**。
#     · 强制重答开关**默认关闭**（老用户升级后行为不变）。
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

if (-not $InPath) { throw "必须显式指定 -InPath（v1.12.8 接在 v1.12.7 之后）" }
if (-not $OutPath) {
    $OutPath = if ($Mode -eq 'debug') {
        Join-Path $root 'build\chaoxing-helper.debug.v1.12.8.js'
    } else {
        Join-Path $root 'build\chaoxing-helper.v1.12.8.js'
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

# ---------- 1) 版本号 ----------
if ($text.Contains('// @version      1.12.7-AI')) {
    $text = Replace-Once $text '// @version      1.12.7-AI' '// @version      1.12.8-AI' 'version'
} elseif (-not $text.Contains('// @version      1.12.8-AI')) {
    throw '版本号既不是 1.12.7-AI 也不是 1.12.8-AI'
}

# ---------- 2) 考试端模块整段替换 ----------
$modPath = Join-Path $root 'src\modules\exam.v1.12.8.js'
if (-not (Test-Path -LiteralPath $modPath)) { throw "找不到考试端模块源码: $modPath" }
$mod = ([System.IO.File]::ReadAllText($modPath)) -replace "`r`n", "`n"

$oldStart = '//==================== v1.12.7 考试端（真实答题页适配 + 填空/简答）开始 ===================='
$oldEnd = '//==================== v1.12.7 考试端（真实答题页适配 + 填空/简答）结束 ===================='
$newEnd = '//==================== v1.12.8 考试端（面板可控 + 预览页停手）结束 ===================='

# 新的模块文件自带首尾标记；这里去掉尾部标记（下面会把结束标记补回去）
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

# 安全网：替换后必须还有 v1.12.8 的结束标记，且旧标记不能残留
if (-not $text.Contains($newEnd)) { throw '替换后没找到 v1.12.8 的结束标记' }
if ($text.Contains($oldStart)) { throw '替换后还残留 v1.12.7 的起始标记' }
if ($text.Contains($oldEnd)) { throw '替换后还残留 v1.12.7 的结束标记' }

# ---------- 3) 面板加「考试端强制重答」开关 ----------
$oldPanel = @'
                            <label class="unrival-switch">
                                <input type="checkbox" id="unrivalExExamProbe">
                                <span class="unrival-switch-box"></span>
                                <span>
                                    <span class="unrival-switch-label">考试页 DOM 探针（只读，不作答）</span>
                                    <span class="unrival-switch-desc">只读取考试页结构并输出到页面面板，不点任何选项。</span>
                                </span>
                            </label>
'@
$newPanel = @'
                            <label class="unrival-switch">
                                <input type="checkbox" id="unrivalExExamProbe">
                                <span class="unrival-switch-box"></span>
                                <span>
                                    <span class="unrival-switch-label">考试页 DOM 探针（只读，不作答）</span>
                                    <span class="unrival-switch-desc">只读取考试页结构并输出到页面面板，不点任何选项。</span>
                                </span>
                            </label>

                            <label class="unrival-switch">
                                <input type="checkbox" id="unrivalExExamForce">
                                <span class="unrival-switch-box"></span>
                                <span>
                                    <span class="unrival-switch-label">考试端强制重答（覆盖已有答案）</span>
                                    <span class="unrival-switch-desc">默认关闭。重考时超星会把上次的作答带回来，默认会把整卷跳过；打开后已作答的题也重新作答并覆盖（仍然不自动交卷）。</span>
                                </span>
                            </label>
'@
$text = Replace-Once $text (NL $oldPanel.TrimEnd("`n")) (NL $newPanel.TrimEnd("`n")) '面板加强制重答开关'

# ---------- 4) extras.cfg 加 examForce（默认关）----------
$oldCfg = @'
            //v1.12.5：考试页 DOM 探针（只读，只读取结构、不点任何选项、不作答）
            examProbe: GM_getValue('unrivalExExamProbe', '0') == '1',
'@
$newCfg = @'
            //v1.12.5：考试页 DOM 探针（只读，只读取结构、不点任何选项、不作答）
            examProbe: GM_getValue('unrivalExExamProbe', '0') == '1',
            //v1.12.8：考试端强制重答（覆盖本场考试已有的答案；**默认关**）
            examForce: GM_getValue('unrivalExExamForce', '0') == '1',
'@
$text = Replace-Once $text (NL $oldCfg.TrimEnd("`n")) (NL $newCfg.TrimEnd("`n")) 'extras.cfg 加 examForce'

# ---------- 5) 面板回填 ----------
$oldInit = @'
                    //v1.12.5：考试页 DOM 探针开关
                    var _exProbeEl = _d.getElementById('unrivalExExamProbe');
                    if (_exProbeEl) _exProbeEl.checked = extras.cfg.examProbe;
'@
$newInit = @'
                    //v1.12.5：考试页 DOM 探针开关
                    var _exProbeEl = _d.getElementById('unrivalExExamProbe');
                    if (_exProbeEl) _exProbeEl.checked = extras.cfg.examProbe;
                    //v1.12.8：考试端强制重答开关
                    var _exForceEl = _d.getElementById('unrivalExExamForce');
                    if (_exForceEl) _exForceEl.checked = extras.cfg.examForce;
'@
$text = Replace-Once $text (NL $oldInit.TrimEnd("`n")) (NL $newInit.TrimEnd("`n")) '面板回填加 examForce'

# ---------- 6) 保存 ----------
$oldSave = @'
                        //v1.12.5：考试页 DOM 探针开关（只读）
                        var _exProbeEl2 = _d.getElementById('unrivalExExamProbe');
                        extras.cfg.examProbe = _exProbeEl2 ? _exProbeEl2.checked : false;
'@
$newSave = @'
                        //v1.12.5：考试页 DOM 探针开关（只读）
                        var _exProbeEl2 = _d.getElementById('unrivalExExamProbe');
                        extras.cfg.examProbe = _exProbeEl2 ? _exProbeEl2.checked : false;
                        //v1.12.8：考试端强制重答开关（默认关）
                        var _exForceEl2 = _d.getElementById('unrivalExExamForce');
                        extras.cfg.examForce = _exForceEl2 ? _exForceEl2.checked : false;
'@
$text = Replace-Once $text (NL $oldSave.TrimEnd("`n")) (NL $newSave.TrimEnd("`n")) '保存加 examForce'

$oldSet = "                        GM_setValue('unrivalExExamProbe', extras.cfg.examProbe ? '1' : '0');"
$newSet = @'
                        GM_setValue('unrivalExExamProbe', extras.cfg.examProbe ? '1' : '0');
                        GM_setValue('unrivalExExamForce', extras.cfg.examForce ? '1' : '0');
'@
$text = Replace-Once $text $oldSet (NL $newSet.TrimEnd("`n")) 'GM_setValue 加 examForce'

# ---------- 7) 状态文案 ----------
$oldOn = "                        if (extras.cfg.examProbe) on.push('考试页探针');"
$newOn = @'
                        if (extras.cfg.examProbe) on.push('考试页探针');
                        if (extras.cfg.examForce) on.push('强制重答');
'@
$text = Replace-Once $text $oldOn (NL $newOn.TrimEnd("`n")) '状态文案加强制重答'

# ---------- 8) 安全网：**代码里不能出现任何交卷动作**（只作答、不自动交卷）----------
# 注释里会提到 submitConfirmPop（说明为什么不做），所以先去掉注释再查。
$modCode = $mod -replace '/\*[\s\S]*?\*/', ''
$modCode = ($modCode -split "`n" | Where-Object { $_ -notmatch '^\s*//' }) -join "`n"
$forbidden = @('submitConfirmPop', 'answerDirectSubmit', 'finalSubmitTest', 'submitForm(')
foreach ($f in $forbidden) {
    $c = ([regex]::Matches($modCode, [regex]::Escape($f))).Count
    if ($c -gt 0) { throw "考试端模块代码里出现了交卷相关标识 [$f]（$c 次）—— 破坏「只作答不交卷」红线" }
}

# ---------- 9) 写出 ----------
[System.IO.File]::WriteAllText($OutPath, $text)
Write-Output ("patch-v1.12.8 完成: {0} -> {1}" -f $InPath, $OutPath)
