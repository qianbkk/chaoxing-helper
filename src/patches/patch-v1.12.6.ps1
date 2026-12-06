# =============================================================================
# patch-v1.12.6.ps1 —— v1.12.5-AI → v1.12.6-AI 增量补丁
#
# 【v1.12.6 内容：面板可用性改造（布局 / 开关 / 文案）】
#
#   起因（用户原话：「按钮布局比较杂乱，描述也或多或少或者不够清晰，
#                      要打造成高效工具」）
#     v1.12.5 的面板是 v1.10.0 那套两栏布局：左栏一长条表单，右栏运行控制。
#     问题有三个：
#       ① **布尔开关不是开关**：复习模式 / 自动答题 / 自动提交 / 自动保存
#          四个老按钮是 <a class="btn">，靠「class 变绿」表示开；
#          而其它布尔项（托管、阅读助手、直播助手…）是原生 checkbox。
#          同一个面板里两套控件、两套心智模型。
#       ② **按钮用「&nbsp;|&nbsp;」文本分隔符**排成一长串，
#          加上每个面板下面的说明是整段灰字，「谁管什么」看不出来。
#       ③ **描述不统一**：有的开关把后果写在同一行（挤），有的写在下面
#          （又对不齐），读者要自己拼出「开了会发生什么」。
#
#   本补丁做四件事：
#     ① 版本号 1.12.5-AI → 1.12.6-AI。
#     ② 追加一段 CSS（面板可读性）：统一的说明文字 .unrival-hint /
#        面板引导句 .unrival-lead / 分组小标题 .unrival-subhead /
#        按钮组 .unrival-actions（用 gap 取代 &nbsp;|&nbsp;）/
#        开关 .unrival-switch（自绘的开关样式）/ 状态行 .unrival-status /
#        主按钮 .btn.unrival-primary。
#     ③ 面板 HTML 整段替换（src/modules/panel.v1.12.6.html）：
#        · 四个老按钮改成 .unrival-switch 开关（**id 不变**，行为等价）；
#        · 每个面板加一句引导句 .unrival-lead；
#        · 每个开关下面加一句后果说明 .unrival-switch-desc；
#        · 按钮按语义分组：开关是开关、一次性动作是按钮、外部入口弱化；
#        · 状态文字统一 .unrival-status（原来只有内联 color，各处不一样）。
#     ④ 四个开关的 JS 改写：onclick → onchange，
#        「class 全等比较」→ 「this.checked」，状态回填改成回填 .checked。
#
#   【不变的东西（有测试盯着，不许顺手改）】
#     · 一级区块的**顺序和标题原文**（AGENTS 规则 14 / tests/v110-module.test.js）：
#       任务配置 → 答题设置·题库 │ 答题设置·AI 接口 → 章节测验/作业自动作答
#       → 运行日志 → 任务列表 → 附加功能 → 调试模式（最后），
#       后面只剩「学习进度」「章节测试」两个默认隐藏面板。
#     · 右栏「运行控制」仍然只放开始/继续 + 暂停两个按钮
#       （tests/v112-module.test.js 断言任务配置里不能出现它们）。
#     · 题库与 AI 仍然**分成两块、各存各的**（saveCtButton / saveAiButton）。
#     · 所有控件的 **id 不变**（多处测试按 id 定位）。
#     · 四条日志文案**逐字保留**（tests/v112-module.test.js 盯着出现次数）。
#     · 开关的存储键、默认值、运行时全局变量一律不动
#       （unrivalreview / unrivaldowork / unrivalautosubmit / unrivalautosave）。
#
#   【两个技术细节（踩过才知道）】
#     · 面板 HTML 在产物里是**模板串**（`_d.getElementsByTagName("html")[0].innerHTML = \`…\`;`），
#       所以新 HTML 里**不能出现反引号和 `${`**（tests/v110-module.test.js 会断言）。
#     · 内联 <style> 在 bootstrap 的 <link> **之前**，同优先级时 bootstrap 覆盖内联样式。
#       所以主按钮必须写成 `.btn.unrival-primary`（两个类，特异性更高）才压得住 `.btn-default`。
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

if (-not $InPath) { throw "必须显式指定 -InPath（v1.12.6 接在 v1.12.5 之后）" }
if (-not $OutPath) {
    $OutPath = if ($Mode -eq 'debug') {
        Join-Path $root 'build\chaoxing-helper.debug.v1.12.6.js'
    } else {
        Join-Path $root 'build\chaoxing-helper.v1.12.6.js'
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
# 新内容与后面的标记之间补一个换行（否则 `}` 后面直接跟 `_d.getElementById(...)` 会粘成语法错误）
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
if ($text.Contains('// @version      1.12.5-AI')) {
    $text = Replace-Once $text '// @version      1.12.5-AI' '// @version      1.12.6-AI' 'version'
} elseif (-not $text.Contains('// @version      1.12.6-AI')) {
    throw '版本号既不是 1.12.5-AI 也不是 1.12.6-AI'
}

# ---------- 2) 追加面板可读性样式 ----------
$oldStyleEnd = '        </style>'
$newCss = @'
            /* ================= v1.12.6：面板可用性改造 ================= */
            /* ① 统一的说明文字（所有「这是干什么的 / 有什么后果」） */
            .unrival-hint { font-size:12px; color:#8a93a0; line-height:1.7; margin:2px 0 0; }
            .unrival-hint b { color:#5a6472; font-weight:600; }
            /* ② 面板开头的引导句：一句话说清这个面板是干什么的 */
            .unrival-lead { font-size:12px; color:#8a93a0; line-height:1.7; margin:0 0 10px; }
            /* ③ 面板内的分组小标题（不新增一级面板，区块顺序保持约定） */
            .unrival-subhead {
                font-size:13px; font-weight:600; color:#12456f; margin:14px 0 8px;
                padding-left:8px; border-left:3px solid #c9dcf0; line-height:1.4;
            }
            .unrival-subhead:first-child { margin-top:0; }
            .unrival-sec { border-top:1px solid #eef2f6; margin-top:12px; padding-top:2px; }
            /* ④ 按钮组：去掉竖线文本分隔符，统一用 gap 排间距 */
            .unrival-actions { display:flex; flex-wrap:wrap; align-items:center; gap:8px; }
            .unrival-actions .btn { margin:0; }
            /* ⑤ 开关：所有布尔设置统一用它，开/关一眼可见 */
            .unrival-switch { display:flex; align-items:flex-start; gap:8px; cursor:pointer; margin:0 0 8px; }
            .unrival-switch > input[type="checkbox"] { position:absolute; opacity:0; width:0; height:0; }
            .unrival-switch-box {
                flex:0 0 auto; width:38px; height:20px; margin-top:1px; border-radius:10px;
                background:#cfd8e3; position:relative; transition:background .15s;
            }
            .unrival-switch-box::after {
                content:''; position:absolute; top:2px; left:2px; width:16px; height:16px;
                border-radius:50%; background:#fff; transition:transform .15s;
                box-shadow:0 1px 3px rgba(0,0,0,.2);
            }
            .unrival-switch > input:checked + .unrival-switch-box { background:#1a7f37; }
            .unrival-switch > input:checked + .unrival-switch-box::after { transform:translateX(18px); }
            .unrival-switch > input:focus + .unrival-switch-box { box-shadow:0 0 0 3px rgba(26,127,55,.25); }
            .unrival-switch-label { font-size:14px; color:#333; line-height:1.5; }
            .unrival-switch-desc { display:block; font-size:12px; color:#8a93a0; line-height:1.6; margin:1px 0 0; }
            .unrival-indent { margin-left:46px; }
            /* ⑥ 状态行：各面板保存结果统一在这里，位置与样式一致 */
            .unrival-status { font-size:12px; color:#7a8390; }
            .unrival-status.ok { color:#1a7f37; }
            .unrival-status.warn { color:#b26a00; }
            /* ⑦ 主按钮：每个面板最多一个。
                  注意：内联 <style> 在 bootstrap 的 <link> 之前，同优先级时 bootstrap 赢，
                  所以必须写成 .btn.unrival-primary（两个类）才压得住 .btn-default。 */
            .btn.unrival-primary { background:#12456f; border-color:#0f3a5c; color:#fff; }
            .btn.unrival-primary:hover { background:#0f3a5c; color:#fff; }
'@
$text = Replace-Once $text $oldStyleEnd ((NL $newCss.TrimEnd("`n")) + "`n" + $oldStyleEnd) '追加 v1.12.6 面板样式'

# ---------- 3) 面板 HTML 整段替换 ----------
$panelPath = Join-Path $root 'src\modules\panel.v1.12.6.html'
if (-not (Test-Path -LiteralPath $panelPath)) { throw "找不到面板源码: $panelPath" }
$panelHtml = ([System.IO.File]::ReadAllText($panelPath)) -replace "`r`n", "`n"
if ($panelHtml.Contains('`') -or $panelHtml.Contains('${')) {
    throw '面板源码里出现了反引号或 ${ —— 会破坏产物里的模板串'
}
# 起点：主容器（唯一 —— 第二页面板用的是 col-md-6 col-md-offset-3）
# 终点：章节列表页那个模板串的结束处（唯一 —— 第二页的模板串后面跟的是 var logs）
$panelStart = '        <div class="col-md-10 col-md-offset-1">'
$panelEnd = @'
`;
        //v1.10.0：运行控制两个按钮的状态统一在这里维护
'@
$text = Replace-Between $text $panelStart $panelEnd ($panelHtml.TrimEnd("`n")) '面板 HTML 整段替换'

# 安全网：产物里有**两个**页面（章节列表页 + 挂机小助手页），别把第二页一起换掉
if (-not $text.Contains('col-md-6 col-md-offset-3')) { throw '替换后第二页面板（挂机小助手页）不见了' }
$htmlCount = ([regex]::Matches($text, [regex]::Escape('</html>'))).Count
if ($htmlCount -ne 2) { throw "替换后 </html> 数量是 $htmlCount（应为 2：两个页面各一个）" }

# ---------- 4) 四个老开关：onclick → onchange，class 比较 → this.checked ----------
$toggleStart = "                    _d.getElementById('reviewModeButton').onclick = function () {"
$toggleEnd = "                    _d.getElementById('videoTimeButton').onclick = function () {"
$newToggles = @'
                    //v1.12.6：这四个开关在面板上改成了 checkbox（原来是「按钮变绿」表示开）。
                    //  行为保持等价：存储键、运行时全局变量、日志文案一律不变。
                    _d.getElementById('reviewModeButton').onchange = function () {
                        if (this.checked) {
                            logs.addLog('[设置] 复习模式已开启：遇到已完成的视频任务不会跳过', 'green');
                            GM_setValue('unrivalreview', '1');
                            _w.top.unrivalReviewMode = '1';
                        } else {
                            logs.addLog('[设置] 复习模式已关闭：遇到已完成的视频任务会自动跳过', 'green');
                            GM_setValue('unrivalreview', '0');
                            _w.top.unrivalReviewMode = '0';
                        }
                    }
                    _d.getElementById('autoDoWorkButton').onchange = function () {
                        if (this.checked) {
                            logs.addLog('[设置] 章节测试自动作答已开启', 'green');
                            GM_setValue('unrivaldowork', '1');
                            _w.top.unrivalDoWork = '1';
                        } else {
                            logs.addLog('[设置] 章节测试自动作答已关闭', 'green');
                            GM_setValue('unrivaldowork', '0');
                            _w.top.unrivalDoWork = '0';
                        }
                    }
                    _d.getElementById('autoSubmitButton').onchange = function () {
                        if (this.checked) {
                            logs.addLog('[设置] 符合提交标准的章节测试将自动提交', 'green');
                            GM_setValue('unrivalautosubmit', '1');
                            _w.top.unrivalAutoSubmit = '1';
                        } else {
                            logs.addLog('[设置] 章节测试不自动提交', 'green');
                            GM_setValue('unrivalautosubmit', '0');
                            _w.top.unrivalAutoSubmit = '0';
                        }
                    }
                    _d.getElementById('autoSaveButton').onchange = function () {
                        if (this.checked) {
                            logs.addLog('[设置] 不符合提交标准的章节测试将自动保存', 'green');
                            GM_setValue('unrivalautosave', '1');
                            _w.top.unrivalAutoSave = '1';
                        } else {
                            logs.addLog('[设置] 不符合提交标准的章节测试不自动保存，请自行操作', 'green');
                            GM_setValue('unrivalautosave', '0');
                            _w.top.unrivalAutoSave = '0'; //v1.1修复：原为'1'，导致关闭自动保存后依然生效
                        }
                    }
'@
$text = Replace-Between $text $toggleStart $toggleEnd ($newToggles.TrimEnd("`n")) '四个开关的处理器'

# ---------- 5) 开关状态回填：改回填 .checked ----------
# 这一段是四句连着的赋值，用整块精确替换（断言只命中 1 次）
$oldFill = @'
                        if (_w.top.unrivalReviewMode == '1') {
                            //v1.11.2：原来这里还会再打一遍「复习模式已开启」，与按钮点击处重复 → 去掉
                            _d.getElementById('reviewModeButton').setAttribute('class', ['btn btn-default',
                                'btn btn-success'
                            ][_w.top.unrivalReviewMode]);
                        }
                        if (_w.top.unrivalDoWork == '1') {
                            //v1.11.2：原来这里还会再打一遍「自动做章节测试已开启」，与按钮点击处重复 → 去掉
                            _d.getElementById('autoDoWorkButton').setAttribute('class', ['btn btn-default',
                                'btn btn-success'
                            ][_w.top.unrivalDoWork]);
                        }
                        _d.getElementById('autoSubmitButton').setAttribute('class', ['btn btn-default',
                            'btn btn-success'
                        ][_w.top.unrivalAutoSubmit]);
                        _d.getElementById('autoSaveButton').setAttribute('class', ['btn btn-default',
                            'btn btn-success'
                        ][_w.top.unrivalAutoSave]);
'@
$newFill = @'
                        //v1.12.6：四个开关改成 checkbox 之后，这里按存储值回填勾选状态
                        //  （原来是靠换 class 表示开关；日志文案照旧不在这里重复打）
                        _d.getElementById('reviewModeButton').checked = (_w.top.unrivalReviewMode == '1');
                        _d.getElementById('autoDoWorkButton').checked = (_w.top.unrivalDoWork == '1');
                        _d.getElementById('autoSubmitButton').checked = (_w.top.unrivalAutoSubmit == '1');
                        _d.getElementById('autoSaveButton').checked = (_w.top.unrivalAutoSave == '1');
'@
$text = Replace-Once $text (NL $oldFill.TrimEnd("`n")) (NL $newFill.TrimEnd("`n")) '开关状态回填'

# ---------- 6) 写出 ----------
[System.IO.File]::WriteAllText($OutPath, $text)
Write-Output ("patch-v1.12.6 完成: {0} -> {1}" -f $InPath, $OutPath)
