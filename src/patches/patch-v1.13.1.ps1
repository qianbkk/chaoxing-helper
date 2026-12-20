# =============================================================================
# patch-v1.13.1.ps1 —— v1.13.0-AI → v1.13.1-AI 增量补丁
#
# 【v1.13.1 内容：设置页独立成浏览器页面 + 「考试端」改名「考试」】
#
#   起因（用户原话）：
#     ① 「设置页改成单独一个浏览器页面，不依赖学习通内的那个：
#         独立 URL、可收藏、可单独打开，读写同一份 ScriptCat GM 存储。」
#     ② 「『考试端』改名『考试』—— 学习通有自己的考试客户端，
#         当前这个只代表**网页考试**。」
#
#   这一版做两件事：
#     ① **独立设置页**：
#        · 面板里的「打开设置中心」按钮改成用 GM_openInTab **新开一个标签**，
#          打开托管在 jsDelivr 上的 https://cdn.jsdelivr.net/gh/qianbkk/chaoxing-helper@vX.Y.Z/settings.html
#          （tag 由脚本自己的版本号推导，发版不用手改）；
#        · 面板上多一个「本页设置」小链接 —— 浮层**保留**（已经在学习通页面里
#          的时候，为一个开关再开一个标签反而碍事）；
#        · 独立页与浮层**读写同一份 ScriptCat GM 存储**；
#          跨标签页同步靠 GM_addValueChangeListener（只看 remote=true，
#          本页自己写的变更不处理，否则会自己触发自己）；
#        · 面板 HTML 整段抽成顶层变量 UNRIVAL_PANEL_HTML —— 运行面板与
#          独立页共用**同一份** HTML/CSS，不复制第二份（不产生字节膨胀）；
#        · @match 增加 cdn.jsdelivr.net/gh/qianbkk/chaoxing-helper*，
#          否则脚本根本不会在那个网址上启动。
#     ② **「考试端」→「考试」**：分组名、摘要标签、说明文案都改成
#        「只管**网页端**」的说法。**只动界面文案**，
#        运行时逻辑与全部日志文案一字不改。
#
#   【不变的东西（有测试盯着，不许顺手改）】
#     · **一个 GM 键都不改**：schema.gm 指的就是原来那批键，写盘的还是那批键；
#       运行时各处（直播助手 / 阅读助手 / 考试 / 题库 / 翻章…）照旧读那批键
#       ⇒ 功能行为与改动前逐字等价，这一版只动界面与组织方式。
#     · **所有旧控件 id 都不改**：htmlHook 的「面板已就绪」闸门靠 13 个 id 判断，
#       改 id 会让整个面板初始化静默不执行。
#     · **落盘仍由旧处理器负责**：在学习通页面里，设置中心仍然只是**触发**
#       updateRateButton / saveCtButton / saveAiButton / saveWorkAutoButton /
#       saveExButton / saveDbgButton，运行时全局变量、日志文案全不变。
#       （独立页上根本没有这些处理器 —— 那里没有运行中的脚本 ——
#         这时走「兜底写盘」：直接写同一批 GM 键。）
#
#   【两个技术细节（踩过才知道）】
#     · 面板 HTML 在产物里是**模板串**，所以新 HTML 里**不能出现反引号和 `${`**
#       （tests/v110-module.test.js 会断言）。
#     · 面板模板串**只能有一份**：抽成 UNRIVAL_PANEL_HTML 之后，
#       原来的 `innerHTML = \`...\`;` 换成 `innerHTML = UNRIVAL_PANEL_HTML;`
#       —— 两个页面（章节列表页 + 挂机小助手页）里只有前者被抽，
#       后者是另一个模板，不动。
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

if (-not $InPath) { throw "必须显式指定 -InPath（v1.13.1 接在 v1.13.0 之后）" }
if (-not $OutPath) {
    $OutPath = if ($Mode -eq 'debug') {
        Join-Path $root 'build\chaoxing-helper.debug.v1.13.1.js'
    } else {
        Join-Path $root 'build\chaoxing-helper.v1.13.1.js'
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

$nl = "`n"
$BT = [string][char]96          # 反引号（模板串的定界符）

# ---------- 1) 版本号 ----------
if ($text.Contains('// @version      1.13.0-AI')) {
    $text = Replace-Once $text '// @version      1.13.0-AI' '// @version      1.13.1-AI' 'version'
} elseif (-not $text.Contains('// @version      1.13.1-AI')) {
    throw '版本号既不是 1.13.0-AI 也不是 1.13.1-AI'
}

# ---------- 2) @match：加一条 jsDelivr（独立设置页要在这个网址上跑起来） ----------
$matchAnchor = '// @match        *://*.ac.cn/*'
$matchNew = $matchAnchor + $nl + '// @match        *://cdn.jsdelivr.net/gh/qianbkk/chaoxing-helper*'
$text = Replace-Once $text $matchAnchor $matchNew '新增 jsDelivr 的 @match（独立设置页）'

# ---------- 3) 用 v1.13.1 的模块替换 v1.13.0 的模块 ----------
#   v1.13.0 的三个模块文件（cfg / settings / panel）**原样保留在仓库里**（审计痕迹），
#   这一版新建 *.v1.13.1.* 三个文件，补丁链仍然可复现。
$cfgPath = Join-Path $root 'src\modules\cfg.v1.13.1.js'
$setPath = Join-Path $root 'src\modules\settings.v1.13.1.js'
foreach ($p in @($cfgPath, $setPath)) {
    if (-not (Test-Path -LiteralPath $p)) { throw "找不到模块源码: $p" }
}
$cfgMod = ([System.IO.File]::ReadAllText($cfgPath)) -replace "`r`n", "`n"
$setMod = ([System.IO.File]::ReadAllText($setPath)) -replace "`r`n", "`n"
foreach ($pair in @(@($cfgMod, '统一配置存储'), @($setMod, '设置中心'))) {
    if ($pair[0].Contains($BT) -or $pair[0].Contains('${')) {
        throw ("模块源码[" + $pair[1] + "]里出现了模板串危险字符（反引号或美元号加大括号）")
    }
}
$oldModStart = '//==================== v1.13.0 统一配置存储（设置与取值的唯一真相源）===================='
$oldModEnd = '//==================== v1.13.0 设置中心结束 ===================='
$newMod = '//==================== v1.13.1 统一配置存储（设置与取值的唯一真相源）====================' + $nl +
    $cfgMod.TrimEnd("`n") + $nl +
    '//==================== v1.13.1 设置中心（独立的设置页面）====================' + $nl +
    $setMod.TrimEnd("`n")
$text = Replace-Block $text $oldModStart $oldModEnd $newMod '替换统一配置存储与设置中心模块'

# ---------- 4) 追加 v1.13.1 样式 ----------
$oldStyleEnd = '        </style>'
$newCss = @'
            /* ================= v1.13.1：独立设置页 ================= */
            /* ① 顶栏两个入口并排：「打开设置中心」（新标签页）/「本页设置」（本页浮层） */
            .unrival-topbar .unrival-actions { margin-left:auto; }
            /* ② 独立页上没有运行面板（那些按钮在那里没有用） */
            .unrival-standalone .unrival-topbar,
            .unrival-standalone .unrival-mainrow { display:none; }
            /* ③ 独立页：设置中心铺满整屏 */
            .unrival-standalone .unrival-settings { z-index:100001; }
'@
$text = Replace-Once $text $oldStyleEnd ((NL $newCss.TrimEnd("`n")) + "`n" + $oldStyleEnd) '追加 v1.13.1 样式'

# ---------- 5) 面板 HTML 整段替换（v1.13.1：考试端→考试 + 顶栏两个入口） ----------
$panelPath = Join-Path $root 'src\modules\panel.v1.13.1.html'
if (-not (Test-Path -LiteralPath $panelPath)) { throw "找不到面板源码: $panelPath" }
$panelHtml = ([System.IO.File]::ReadAllText($panelPath)) -replace "`r`n", "`n"
if ($panelHtml.Contains($BT) -or $panelHtml.Contains('${')) {
    throw '面板源码里出现了反引号或 ${ —— 会破坏产物里的模板串'
}
$divOpen = ([regex]::Matches($panelHtml, '<div\b')).Count
$divClose = ([regex]::Matches($panelHtml, '</div>')).Count
# 面板源文件里 **多一个 </div>** 是对的：外层那个 <div class="row"> 是基线里的，
# 在本文件的范围之外打开、在本文件末尾才关上（所以从文件本身看是 -1）。
if ($divClose -ne ($divOpen + 1)) { throw "面板源码里 div 标签不平衡：开 $divOpen 个 / 闭 $divClose 个（应多闭 1 个：row 容器）" }
$panelStart = '<div class="col-md-10 col-md-offset-1">'
$panelEnd = @'
`;
        //v1.10.0：运行控制两个按钮的状态统一在这里维护
'@
$text = Replace-Between $text $panelStart $panelEnd ($panelHtml.TrimEnd("`n")) '面板 HTML 整段替换'

# 安全网：产物里有**两个**页面（章节列表页 + 挂机小助手页），别把第二页一起换掉
if (-not $text.Contains('col-md-6 col-md-offset-3')) { throw '替换后第二页面板（挂机小助手页）不见了' }
$htmlCount = ([regex]::Matches($text, [regex]::Escape('</html>'))).Count
if ($htmlCount -ne 2) { throw "替换后 </html> 数量是 $htmlCount（应为 2：两个页面各一个）" }

# ---------- 6) 面板模板抽成顶层变量 + 插入独立设置页分支 ----------
#   为什么抽：独立设置页要的是**同一份**面板 HTML/CSS（里面有设置中心的骨架
#   和全部旧控件 id）。复制第二份会让产物凭空多几十 KB；
#   抽成变量则是一份 HTML、两个地方用，字节数基本不变。
$assignMark = '    _d.getElementsByTagName("html")[0].innerHTML = ' + $BT
$aIdx = $text.IndexOf($assignMark)
if ($aIdx -lt 0) { throw '找不到面板模板的赋值语句（_d.getElementsByTagName("html")[0].innerHTML = `）' }
$tplEndMark = $BT + ';' + $nl + '        //v1.10.0：运行控制两个按钮的状态统一在这里维护'
$eIdx = $text.IndexOf($tplEndMark, $aIdx)
if ($eIdx -lt 0) { throw '找不到面板模板的结束标记（`; + v1.10.0 注释）' }
$tplBody = $text.Substring($aIdx + $assignMark.Length, $eIdx - ($aIdx + $assignMark.Length))
if ($tplBody.Contains($BT)) { throw '面板模板里出现了反引号 —— 模板串会被提前截断' }
# 原处改成「用变量赋值」（尾部原有的分号保留）
$text = $text.Substring(0, $aIdx) + '    _d.getElementsByTagName("html")[0].innerHTML = UNRIVAL_PANEL_HTML' + $text.Substring($eIdx + 1)

# 独立页分支：插在 var extras = { 之前 —— 那里是 IIFE 的顶层，
# 早于任何超星相关的初始化（看门狗 / 考试端 / 附加功能…），
# 独立页上这些一律不该跑。
$standaloneBlock = '//==================== v1.13.1 面板模板（运行面板与独立设置页共用同一份 HTML）====================' + $nl +
    'var UNRIVAL_PANEL_HTML = ' + $BT + $tplBody + $BT + ';' + $nl + $nl +
    '//==================== v1.13.1 独立设置页（不依赖超星页面的单独一个浏览器页面）====================' + $nl +
    '//  托管在 jsDelivr 上的 settings.html 由脚本接管：注入同一份面板模板，' + $nl +
    '//  然后只渲染设置中心 —— 读写的是同一份 ScriptCat GM 存储。' + $nl +
    'if (settingsCenter.isStandalonePage()) {' + $nl +
    '    try {' + $nl +
    '        _d.getElementsByTagName("html")[0].innerHTML = UNRIVAL_PANEL_HTML;' + $nl +
    '        settingsCenter.initStandalone();' + $nl +
    '    } catch (eStandalone) { }' + $nl +
    '    return;' + $nl +
    '}' + $nl + $nl
$modAnchor = 'var extras = {'
$text = Replace-Once $text $modAnchor ($standaloneBlock + $modAnchor) '注入面板模板变量与独立设置页分支'

# ---------- 7) 安全网：独立页分支必须在模块之后、extras 之前 ----------
$modEndIdx = $text.IndexOf('//==================== v1.13.1 设置中心结束 ====================')
$brIdx = $text.IndexOf('if (settingsCenter.isStandalonePage()) {')
$exIdx = $text.IndexOf('var extras = {')
if ($modEndIdx -lt 0 -or $brIdx -lt 0 -or $exIdx -lt 0) { throw '独立页分支接线失败（标记缺失）' }
if (-not ($modEndIdx -lt $brIdx -and $brIdx -lt $exIdx)) { throw '独立页分支的位置不对（必须在设置中心模块之后、var extras 之前）' }
# 面板模板变量必须在独立页分支之前
$tplIdx = $text.IndexOf('var UNRIVAL_PANEL_HTML =')
if ($tplIdx -lt 0 -or -not ($tplIdx -lt $brIdx)) { throw '面板模板变量没有放在独立页分支之前' }
# 章节列表页仍然要能用面板（不能只剩变量）
if (-not $text.Contains('_d.getElementsByTagName("html")[0].innerHTML = UNRIVAL_PANEL_HTML;')) {
    throw '章节列表页没有改成用 UNRIVAL_PANEL_HTML 赋值'
}

# ---------- 8) 写出 ----------
[System.IO.File]::WriteAllText($OutPath, $text)
Write-Output ("patch-v1.13.1 完成: {0} -> {1}" -f $InPath, $OutPath)
