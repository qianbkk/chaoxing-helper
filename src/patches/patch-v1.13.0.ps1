# =============================================================================
# patch-v1.13.0.ps1 —— v1.12.9-AI → v1.13.0-AI 增量补丁
#
# 【v1.13.0 内容：独立的设置中心 + 运行面板瘦身】
#
#   起因（用户原话：「能否有一个单独的设置页面，设置好之后就持久化存储在本地
#   或者本浏览器内，后续都依据这个设置来工作……正式的运行的页面的面板就简洁
#   许多」）：
#     改动之前，设置散落在 30 多个 GM 键、7 个面板、5 个「保存」按钮里：
#       · 同一个面板里混着「运行控制」和「一堆配置」，要找设置得往下翻；
#       · 改一个数要记得点**对的那一个**保存按钮，忘了点就等于没改；
#       · 「哪个键管哪个功能」只能靠翻代码（倍速 unrivalrate、门槛
#         unrivalaccuracy、托管 unrivalAutoRun……）；
#       · 每个功能各写一套校验/写盘/日志，谁也不认识谁。
#
#   这一版做四件事：
#     ① 新增「统一配置存储」模块（src/modules/cfg.v1.13.0.js）：
#        一份 schema（存哪个 GM 键 / 默认多少 / 怎么校验 / 谁负责落盘 /
#        界面上叫什么 / 开了会发生什么）+ 一个取值门面 + 导出/导入/恢复默认。
#     ② 新增「设置中心」模块（src/modules/settings.v1.13.0.js）：
#        独立的全屏设置页（#/settings），左导航右内容，**改动即时保存**。
#     ③ 面板 HTML 整段替换（src/modules/panel.v1.13.0.html）：
#        运行面板只留「运行控制 + 当前配置摘要 + 运行日志 + 任务列表」；
#        8 个设置分组搬进设置中心；**所有旧控件 id 一个都没改**。
#     ④ 追加设置中心样式 + 接线（settingsCenter.init()）。
#
#   【不变的东西（有测试盯着，不许顺手改）】
#     · **一个 GM 键都不改**：schema.gm 指的就是原来那批键，写盘的还是那批键；
#       运行时各处（直播助手 / 阅读助手 / 考试端 / 题库 / 翻章…）照旧读那批键
#       ⇒ 功能行为与改动前逐字等价，这一版只动界面与组织方式。
#     · **所有旧控件 id 都不改**：htmlHook 的「面板已就绪」闸门靠 13 个 id 判断，
#       改 id 会让整个面板初始化静默不执行。
#     · **落盘仍由旧处理器负责**：设置中心只是**触发** updateRateButton /
#       saveCtButton / saveAiButton / saveWorkAutoButton / saveExButton /
#       saveDbgButton，运行时全局变量、日志文案、暂停态下的翻章模式处理全不变。
#     · 全部旧日志文案逐字保留（tests/v112-module.test.js 盯着出现次数）。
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

if (-not $InPath) { throw "必须显式指定 -InPath（v1.13.0 接在 v1.12.9 之后）" }
if (-not $OutPath) {
    $OutPath = if ($Mode -eq 'debug') {
        Join-Path $root 'build\chaoxing-helper.debug.v1.13.0.js'
    } else {
        Join-Path $root 'build\chaoxing-helper.v1.13.0.js'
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
if ($text.Contains('// @version      1.12.9-AI')) {
    $text = Replace-Once $text '// @version      1.12.9-AI' '// @version      1.13.0-AI' 'version'
} elseif (-not $text.Contains('// @version      1.13.0-AI')) {
    throw '版本号既不是 1.12.9-AI 也不是 1.13.0-AI'
}

# ---------- 2) 注入两个新模块（统一配置存储 + 设置中心） ----------
$cfgPath = Join-Path $root 'src\modules\cfg.v1.13.0.js'
$setPath = Join-Path $root 'src\modules\settings.v1.13.0.js'
foreach ($p in @($cfgPath, $setPath)) {
    if (-not (Test-Path -LiteralPath $p)) { throw "找不到模块源码: $p" }
}
$cfgMod = ([System.IO.File]::ReadAllText($cfgPath)) -replace "`r`n", "`n"
$setMod = ([System.IO.File]::ReadAllText($setPath)) -replace "`r`n", "`n"
foreach ($pair in @(@($cfgMod, '统一配置存储'), @($setMod, '设置中心'))) {
    if ($pair[0].Contains([char]96) -or $pair[0].Contains('${')) {
        throw ("模块源码[" + $pair[1] + "]里出现了模板串危险字符（反引号或美元号加大括号）")
    }
}
$modAnchor = 'var extras = {'
$modCount = ([regex]::Matches($text, [regex]::Escape($modAnchor))).Count
if ($modCount -ne 1) { throw "模块插入锚点[var extras = {] 命中 $modCount 次（应为 1 次）" }
$modBlock = @"
//==================== v1.13.0 统一配置存储（设置与取值的唯一真相源）====================
$($cfgMod.TrimEnd("`n"))
//==================== v1.13.0 设置中心（独立的设置页面）====================
$($setMod.TrimEnd("`n"))
"@
$text = Replace-Once $text $modAnchor ((NL $modBlock.TrimEnd("`n")) + "`n`n" + $modAnchor) '注入统一配置存储与设置中心模块'

# ---------- 3) 追加设置中心样式 ----------
$oldStyleEnd = '        </style>'
$newCss = @'
            /* ================= v1.13.0：设置中心 + 精简运行面板 ================= */
            /* ① 顶部条：一句说明 + 进入设置中心 */
            .unrival-topbar { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px; margin:0 0 14px; }
            .unrival-topbar-hint { font-size:12px; color:#8a93a0; line-height:1.7; }
            .unrival-topbar-hint b { color:#12456f; }
            /* ② 当前配置摘要（运行面板右栏）：一眼看清「现在是什么配置」 */
            .unrival-chips { display:flex; flex-wrap:wrap; gap:6px; }
            .unrival-chip { display:inline-block; font-size:12px; line-height:1.6; padding:3px 9px; border-radius:11px; background:#eef2f6; color:#6b7684; cursor:pointer; border:1px solid transparent; }
            .unrival-chip:hover { border-color:#c9dcf0; background:#e4ebf1; }
            .unrival-chip b { font-weight:600; }
            .unrival-chip.on { background:#e6f4ea; color:#1a7f37; }
            .unrival-chip.off { background:#f2f4f7; color:#98a2ae; }
            /* ③ 设置中心：整屏浮层（地址栏 #/settings，可收藏、可后退） */
            .unrival-settings { display:none; position:fixed; left:0; top:0; right:0; bottom:0; z-index:100000; background:#f4f6f9; overflow:auto; }
            .unrival-settings.open { display:block; }
            .unrival-settings-head { position:sticky; top:0; z-index:3; display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px; padding:12px 20px; background:#fff; border-bottom:1px solid #e3e8ef; }
            .unrival-settings-title { font-size:16px; font-weight:600; color:#1c2b3a; margin:0; }
            .unrival-settings-title small { font-weight:400; color:#8a93a0; margin-left:10px; font-size:12px; }
            .unrival-saved { font-size:12px; color:#98a2ae; }
            .unrival-saved.ok { color:#1a7f37; }
            .unrival-settings-io { max-width:1180px; margin:14px auto 0; padding:0 20px; }
            .unrival-settings-io textarea { width:100%; box-sizing:border-box; font-family:Menlo,Consolas,monospace; font-size:12px; }
            .unrival-settings-body { display:flex; align-items:flex-start; gap:18px; max-width:1180px; margin:0 auto; padding:16px 20px 60px; }
            .unrival-settings-nav { flex:0 0 170px; position:sticky; top:78px; background:#fff; border:1px solid #e3e8ef; border-radius:8px; padding:8px; }
            .unrival-settings-nav a { display:block; padding:7px 10px; border-radius:6px; font-size:13px; color:#4a5568; text-decoration:none; }
            .unrival-settings-nav a:hover { background:#eef3f9; }
            .unrival-settings-nav a.active { background:#12456f; color:#fff; }
            .unrival-settings-main { flex:1 1 auto; min-width:0; }
            .unrival-settings-main .panel { margin-bottom:16px; }
            /* ④ 设置项行：标题 + 控件一行，说明文字单独一行 */
            .unrival-cfg-row { padding:12px 0; border-bottom:1px solid #f0f3f7; }
            .unrival-cfg-row:last-child { border-bottom:none; }
            .unrival-cfg-head { display:flex; align-items:center; justify-content:space-between; gap:12px; }
            .unrival-cfg-title { font-size:14px; color:#333; font-weight:500; flex:1 1 auto; min-width:0; padding-right:12px; }
            .unrival-cfg-ctl { flex:0 0 auto; display:flex; align-items:center; gap:8px; }
            .unrival-cfg-ctl input[type="number"] { width:110px; }
            .unrival-cfg-ctl input[type="text"], .unrival-cfg-ctl input[type="password"] { width:280px; }
            .unrival-cfg-ctl select { width:320px; max-width:100%; }
            .unrival-cfg-unit { font-size:12px; color:#8a93a0; }
            .unrival-cfg-desc { font-size:12px; color:#8a93a0; line-height:1.6; margin:4px 0 0; }
            /* ⑥ 并排的两个面板**不等高拉伸**（题库比 AI 短很多，拉平会留一片空白） */
            .unrival-grid { align-items:flex-start; }
            /* ⑤ 窄屏：导航横排、控件整行 */
            @media (max-width: 900px) {
                .unrival-settings-body { flex-direction:column; }
                .unrival-settings-nav { position:static; flex:1 1 auto; width:100%; display:flex; flex-wrap:wrap; gap:4px; }
                .unrival-cfg-head { flex-direction:column; align-items:flex-start; }
                .unrival-cfg-ctl input[type="text"], .unrival-cfg-ctl input[type="password"], .unrival-cfg-ctl select { width:100%; }
            }
'@
$text = Replace-Once $text $oldStyleEnd ((NL $newCss.TrimEnd("`n")) + "`n" + $oldStyleEnd) '追加 v1.13.0 设置中心样式'

# ---------- 4) 面板 HTML 整段替换 ----------
$panelPath = Join-Path $root 'src\modules\panel.v1.13.0.html'
if (-not (Test-Path -LiteralPath $panelPath)) { throw "找不到面板源码: $panelPath" }
$panelHtml = ([System.IO.File]::ReadAllText($panelPath)) -replace "`r`n", "`n"
if ($panelHtml.Contains('`') -or $panelHtml.Contains('${')) {
    throw '面板源码里出现了反引号或 ${ —— 会破坏产物里的模板串'
}
$divOpen = ([regex]::Matches($panelHtml, '<div\b')).Count
$divClose = ([regex]::Matches($panelHtml, '</div>')).Count
# 面板源文件里 **多一个 </div>** 是对的：外层那个 <div class="row"> 是基线里的，
# 在本文件的范围之外打开、在本文件末尾才关上（所以从文件本身看是 -1）。
if ($divClose -ne ($divOpen + 1)) { throw "面板源码里 div 标签不平衡：开 $divOpen 个 / 闭 $divClose 个（应多闭 1 个：row 容器）" }
# 起点：主容器（唯一 —— 第二页面板用的是 col-md-6 col-md-offset-3）
#   这里**不带前导空格**：产物里这一行的缩进在历次补丁中变过（12 → 0 → 4），
#   带缩进做锚点会在某一次补丁后突然匹配不上。标签本身唯一，就用它。
# 终点：章节列表页那个模板串的结束处（唯一 —— 第二页的模板串后面跟的是 var logs）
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

# ---------- 5) 接线：旧面板处理器全部绑定之后，初始化设置中心 ----------
#   放在 htmlHook 的闸门块**末尾**（也就是所有旧处理器都绑好之后）有两个原因：
#     · 设置中心要先把每一行填好，闸门才过得去（行是静态的，值由设置中心填）；
#     · 即时保存触发的是旧处理器，处理器先绑好，触发才有的可依。
$initAnchor = @'
                            classId;
                    }
                }
'@
$initNew = @'
                            classId;
                    }
                    //v1.13.0：设置中心初始化（放在旧面板处理器全部绑定之后 —— 即时保存要触发它们）
                    try { settingsCenter.init(); } catch (e0cfg) { }
                }
'@
$text = Replace-Once $text (NL $initAnchor.TrimEnd("`n")) (NL $initNew.TrimEnd("`n")) '接入设置中心初始化'

# ---------- 6) 改成「即时保存」之后，两处日志文案要跟着改 ----------
#   原来这两句让人「填完点保存」，现在改一个字段就落盘了，措辞必须跟上，
#   否则界面与日志自相矛盾。
$text = Replace-Once $text "」，点「保存AI设置」写入" "」，已立即生效" '日志文案：切换供应商'
$text = Replace-Once $text "填好 Base URL / 模型 / Key 后点「保存AI设置」" "填好 Base URL / 模型 / Key 即时保存" '日志文案：新增供应商'

# ---------- 7) 写出 ----------
[System.IO.File]::WriteAllText($OutPath, $text)
Write-Output ("patch-v1.13.0 完成: {0} -> {1}" -f $InPath, $OutPath)
