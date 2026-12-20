# =============================================================================
# patch-v1.13.2.ps1 —— v1.13.1-AI → v1.13.2-AI 增量补丁
#
# 【v1.13.2 内容：修更新通道 + 独立设置页下线 + 设置界面重做】
#
#   ① **更新通道修复**（这是这一版最要紧的一条 —— 它是**功能缺陷**，不是优化）
#      起因（2026-12-21 实测）：
#        发布件里的 `@updateURL` / `@downloadURL` 指向
#        `https://jsd.onmicrosoft.cn/gh/…@latest/dist/chaoxing-helper.user.js`，
#        而这个地址的 `@latest` 别名是**毒化缓存**：
#          · 响应头恒为 `Age: 0`、`EO-Cache-Status: HIT`、`X-Cache: MISS, HIT`，
#            `Server: TencentEdgeOne` —— 边缘**永远不会重新解析别名**；
#          · 实测同一小时内先后返回过 **1.11.7-AI** 与 **1.12.6-AI**（**会倒退**）；
#          · 加随机查询参数击穿缓存后才会拿到正确的 1.13.1-AI（说明**源是好的，
#            是这个边缘的缓存条目坏了**）。
#        ⇒ 后果：**所有用户点「检查更新」都只能看到 1.12.6，永远升不到 1.13.x**，
#          而且他们看到的版本号会随边缘抖动来回变。
#      换哪个节点？实测（2026-12-21，国内直连 + 走代理各测一遍）：
#        | 节点                  | @latest 实测      | 国内直连            |
#        | jsd.onmicrosoft.cn    | 1.11.7（毒化，会倒退）| ✅ 200ms          |
#        | cdn.jsdelivr.net      | 1.13.0            | ❌ SSL 握手失败      |
#        | fastly.jsdelivr.net   | —                | ❌ 超时              |
#        | gcore.jsdelivr.net    | **1.13.1 ✅**     | ✅ 1.3s             |
#        | testingcf.jsdelivr.net| **1.13.1 ✅**     | ✅ 1.1s             |
#      ⇒ 更新通道改用 **`gcore.jsdelivr.net`**：它是 jsDelivr 自己的节点
#        （不是第三方镜像），别名**正常前进**（实测 Age=12s 就拿到了 1.13.1），
#        而且**国内可直连**。
#      三条铁律仍然成立：
#        ① `@updateURL` 与 `@downloadURL` **必须是同一个地址**（v1.11.8 起的铁律一，
#           本版继续满足 —— 检查与下载复用同一份字节，不可能错配）；
#        ② 地址必须**会前进**（用 `@latest`，不钉版本号 / SHA，也不用 `@main`）——
#           gcore 的 `@latest` 实测会前进；
#        ③ 更新通道以 **CDN 为唯一出口**，GitHub Releases 降级为备用安装地址。
#      ⚠️ **安装地址不跟着换**：安装走**不可变 tag 路径**，
#        `jsd.onmicrosoft.cn@latest` 的毒化只影响别名解析，tag 路径实测完全正常
#        （`jsd.onmicrosoft.cn/gh/…@v1.13.1/dist/chaoxing-helper.user.js`
#          → HTTP 200、795,688 B，与本地 dist 逐字节一致），
#        而它恰恰是国内直连最快（200ms）的那一个。
#        ⇒ **安装走镜像（快、直连），更新走 gcore（会前进）** —— 两者各取所长。
#
#   ② **独立设置页下线**（用户原话：「那个设置的界面，他单独那个页面一直都没有
#      加载出来……只有纯文本，而且进入这个页面也要开代理，我觉得这个不然就删掉吧，
#      保持在本页设置这里」）
#      实测依据（2026-12-21）：
#        · jsDelivr 把 `.html` 一律按 `Content-Type: text/plain` 发
#          （外加 `X-Content-Type-Options: nosniff`）⇒ 不装脚本时那页永远是源码文本；
#        · `cdn.jsdelivr.net` 在国内**直连不通**（SSL 握手失败）。
#      这一版做四件事：
#        · 删掉 `@match *://cdn.jsdelivr.net/gh/qianbkk/chaoxing-helper*`
#          （没有独立页了，脚本不需要在那个网址上启动）；
#        · 删掉产物里的独立页分支（`if (settingsCenter.isStandalonePage()) { … return; }`）；
#        · 设置中心模块换成 `settings.v1.13.2.js`：删掉
#          `isStandalonePage()` / `initStandalone()` / `openStandalone()` /
#          `standaloneUrl()` 与 `STANDALONE_BASE` / `STANDALONE_FILE`；
#          面板入口从两个（「打开设置中心」新开标签 + 「本页设置」小链接）
#          收成**一个**「设置」按钮 —— 点开就是本页的整屏浮层；
#        · 仓库根的 `settings.html` 静态壳删除（它是独立页的入口，入口没了它就是死文件）。
#      **功能一个没少**：27 项设置、供应商管理、导入导出、恢复默认，全在本页浮层里。
#
#   ③ **设置界面重做**：面板 HTML 换成 `src/modules/panel.v1.13.2.html`。
#      那份面板由**独立的设计者**按 `docs/设置界面能力清单.md`
#      （界面上「能做什么」的唯一清单）重新设计：只换**界面**，
#      **不动任何运行时逻辑、不动任何 GM 键、不动任何日志文案**。
#
#   【不变的东西（有测试盯着，不许顺手改）】
#     · **一个 GM 键都不改**：schema.gm 指的就是原来那批键，写盘的还是那批键；
#       运行时各处（直播助手 / 阅读助手 / 考试 / 题库 / 翻章…）照旧读那批键
#       ⇒ 功能行为与 v1.13.1 逐字等价。
#     · **所有旧控件 id 都不改**：htmlHook 的「面板已就绪」闸门靠 13 个 id 判断，
#       改 id 会让整个面板初始化静默不执行。
#     · **落盘仍由旧处理器负责**：设置中心仍然只是**触发**
#       updateRateButton / saveCtButton / saveAiButton / saveWorkAutoButton /
#       saveExButton / saveDbgButton。
#
#   【两个技术细节（踩过才知道）】
#     · 面板 HTML 在产物里是**模板串**，所以新 HTML 里**不能出现反引号和 `${`**
#       （tests/v110-module.test.js 会断言）。
#     · v1.13.0 起追加的样式（设置中心那一套）与 v1.13.1 追加的样式
#       （独立设置页那一套）这一版**整段删掉** —— 新面板自带完整的 `<style>`，
#       样式只留一个出处，免得两套规则互相打架。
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

if (-not $InPath) { throw "必须显式指定 -InPath（v1.13.2 接在 v1.13.1 之后）" }
if (-not $OutPath) {
    $OutPath = if ($Mode -eq 'debug') {
        Join-Path $root 'build\chaoxing-helper.debug.v1.13.2.js'
    } else {
        Join-Path $root 'build\chaoxing-helper.v1.13.2.js'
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

$nl = "`n"
$BT = [string][char]96          # 反引号（模板串的定界符）

# ---------- 1) 版本号 ----------
if ($text.Contains('// @version      1.13.1-AI')) {
    $text = Replace-Once $text '// @version      1.13.1-AI' '// @version      1.13.2-AI' 'version'
} elseif (-not $text.Contains('// @version      1.13.2-AI')) {
    throw '版本号既不是 1.13.1-AI 也不是 1.13.2-AI'
}

# ---------- 2) 更新通道：换到 gcore.jsdelivr.net（会前进的那个节点） ----------
#   铁律一：两个地址必须是**同一个地址**（检查与下载复用同一份字节，不会错配）。
#   铁律二：用 @latest（会前进），不钉版本号 / SHA，也不用 @main 分支。
#   ⚠️ **只改正式版**：调试变体的更新地址是本机接收端 127.0.0.1:8124，
#      那是维护者自用的通道，与正式版的 CDN 通道无关，不能一起换。
$oldCdn = 'https://jsd.onmicrosoft.cn/gh/qianbkk/chaoxing-helper@latest/dist/chaoxing-helper.user.js'
$newCdn = 'https://gcore.jsdelivr.net/gh/qianbkk/chaoxing-helper@latest/dist/chaoxing-helper.user.js'
if ($Mode -eq 'debug') {
    if (-not $text.Contains('// @updateURL    http://127.0.0.1:8124/latest.meta.js')) {
        throw '调试变体的 @updateURL 不是本机接收端地址，补丁前提不成立'
    }
} else {
    $text = Replace-Once $text ('// @updateURL    ' + $oldCdn) ('// @updateURL    ' + $newCdn) '更新通道换到 gcore（@updateURL）'
    $text = Replace-Once $text ('// @downloadURL  ' + $oldCdn) ('// @downloadURL  ' + $newCdn) '更新通道换到 gcore（@downloadURL）'
}

# ---------- 3) @match：删掉独立设置页那一条 ----------
$matchLine = '// @match        *://cdn.jsdelivr.net/gh/qianbkk/chaoxing-helper*'
$text = Replace-Once $text ($matchLine + "`n") '' '删掉 jsDelivr 的 @match（独立设置页下线）'

# ---------- 4) 设置中心模块：v1.13.1 → v1.13.2 ----------
#   v1.13.1 的模块文件**原样保留在仓库里**（审计痕迹），这一版新建
#   settings.v1.13.2.js（去掉独立设置页那套），补丁链仍然可复现。
$setPath = Join-Path $root 'src\modules\settings.v1.13.2.js'
if (-not (Test-Path -LiteralPath $setPath)) { throw "找不到模块源码: $setPath" }
$setMod = ([System.IO.File]::ReadAllText($setPath)) -replace "`r`n", "`n"
if ($setMod.Contains($BT) -or $setMod.Contains('${')) {
    throw '设置中心模块源码里出现了模板串危险字符（反引号或美元号加大括号）'
}
$oldModStart = '//==================== v1.13.1 设置中心开始 ===================='
$oldModEnd = '//==================== v1.13.1 设置中心结束 ===================='
$text = Replace-Block $text $oldModStart $oldModEnd $setMod.TrimEnd("`n") '替换设置中心模块'

# ---------- 5) 删掉独立设置页分支 ----------
#   分支在产物里的形状：
#     //==================== v1.13.1 独立设置页（…）====================
#     //  托管在 jsDelivr 上的 settings.html 由脚本接管：…
#     if (settingsCenter.isStandalonePage()) { … return; }
#
#     var extras = {
$brStart = '//==================== v1.13.1 独立设置页（不依赖超星页面的单独一个浏览器页面）===================='
$brEnd = 'var extras = {'
$text = Replace-Block $text $brStart $brEnd $brEnd '删掉独立设置页分支'

# 面板模板变量的注释也跟着改（它不再与独立页共用了）
$text = Replace-Once $text '//==================== v1.13.1 面板模板（运行面板与独立设置页共用同一份 HTML）====================' '//==================== v1.13.1 面板模板（整页 HTML 只有这一份）====================' '面板模板变量注释'

# ---------- 6) 删掉 v1.13.0 / v1.13.1 追加的样式 ----------
#   这两段样式是「设置中心那一版」与「独立设置页那一版」带来的；
#   这一版的新面板自带完整 <style>，样式只留一个出处。
$cssStart = '            /* ================= v1.13.0：设置中心 + 精简运行面板 ================= */'
$cssEnd = '            .unrival-standalone .unrival-settings { z-index:100001; }'
$text = Replace-Block $text $cssStart $cssEnd '            /* ================= v1.13.2：面板样式随面板 HTML 一起提供（见 src/modules/panel.v1.13.2.html） ================= */' '删掉 v1.13.0/v1.13.1 追加的样式'

# ---------- 7) 面板 HTML 整段替换 ----------
#   面板在产物里是顶层变量 UNRIVAL_PANEL_HTML 的模板串内容；
#   它的边界是：`var UNRIVAL_PANEL_HTML = ` + 反引号 …… 反引号。
#   我们把**模板串里从 <div class="col-md-10 col-md-offset-1"> 到模板末尾**的整段
#   换成新的面板源码文件（文件自带结尾的 </div></body></html>）。
$panelPath = Join-Path $root 'src\modules\panel.v1.13.2.html'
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
# ---------- 7a) 删掉页面 head 里基线自带的旧样式块 ----------
#   这一段 CSS 是 **v1.8.2 基线自带的旧面板样式**（4,998 字符）。
#   v1.13.2 的新面板自带完整 <style>（`.unrival-ui` 作用域化），
#   实测旧块里的 31 个类名对新面板**全部失效**（要么不再使用，要么已被新块覆盖）
#   ⇒ 留着只是死码，还让页面 head 里塞着两套样式。
#   ⚠️ 旧块里的 `#result` / `#joblist` 两条 ID 规则（日志与任务列表的限高滚动）
#   在新块里由 `.unrival-log` / `.unrival-joblist` 承担（max-height + overflow:auto），
#   删掉不会让日志无限撑高。
#   ⚠️ 注意：下面的替换**只能做一次** —— 一旦先替换过，模板串的结束位置就变了，
#   再用旧的 $bodyEnd 去拼就会把内容拼坏（踩过一次）。
$styleOpen = '<style id="unrivalPanelStyle">'
$headPart = $body.Substring(0, $ps)
$so = $headPart.IndexOf($styleOpen)
if ($so -lt 0) { throw '找不到页面 head 里的旧样式块' }
if ($headPart.IndexOf($styleOpen, $so + 1) -ge 0) { throw '页面 head 里有多个样式块，无法确定删哪一块' }
$se = $headPart.IndexOf('</style>', $so)
if ($se -lt 0) { throw '页面 head 里的旧样式块没有结束标记' }
$newHead = $headPart.Substring(0, $so) + $headPart.Substring($se + '</style>'.Length)
$newBody = $newHead + $panelHtml.TrimEnd("`n")
$text = $text.Substring(0, $bodyStart) + $newBody + $text.Substring($bodyEnd)

# ---------- 7b) 挂机小助手页改用同一份面板 ----------
#   【为什么】挂机后台页（URL 含 `unrivalxxtbackground`，点「激活挂机」打开的那一页）
#   之前是**另一套**页面模板：标题「学习通挂机小助手」+ 两块 **Bootstrap `.panel`**
#   （任务列表 / 运行日志）—— 这是 v1.13.0 之前的老外观，
#   和已经重做过的章节列表页**完全不是一个样子**，也就是「界面还有旧影子」的来源。
#   【怎么改】直接复用同一份面板模板变量 `UNRIVAL_PANEL_HTML`：
#     - 一份面板、一个出处，后台页与主页面板**长得一模一样**；
#     - 删掉一份重复的旧模板（旧标记、新旧两套外观同时消失）；
#     - 后台页顺带获得当前配置摘要与设置中心（原来只有日志和任务列表）。
#   【作用域】`var UNRIVAL_PANEL_HTML` 声明在主脚本作用域的顶层，
#   挂机页那段代码在同一个函数作用域内（只是嵌在 if/else if 里）⇒ 变量可见。
$hbMark = '_d.getElementsByTagName("html")[0].innerHTML = ' + $BT
$hb = $text.IndexOf($hbMark)
if ($hb -lt 0) { throw '找不到挂机小助手页的模板串' }
$hbEnd = $text.IndexOf($BT + ';', $hb + $hbMark.Length)
if ($hbEnd -lt 0) { throw '找不到挂机小助手页模板串的结束位置' }
$text = $text.Substring(0, $hb) +
    '_d.getElementsByTagName("html")[0].innerHTML = UNRIVAL_PANEL_HTML;' +
    $text.Substring($hbEnd + $BT.Length + 1)

# 安全网：产物里现在只有**一份**页面文档（面板整页），挂机页复用它
if (-not $text.Contains('innerHTML = UNRIVAL_PANEL_HTML;')) { throw '挂机小助手页没有改成复用面板' }
if ($text.Contains('col-md-6 col-md-offset-3')) { throw '旧的挂机小助手页面板标记还在' }
$htmlCount = ([regex]::Matches($text, [regex]::Escape('</html>'))).Count
if ($htmlCount -ne 1) { throw "替换后 </html> 数量是 $htmlCount（应为 1：面板整页文档一份，挂机页复用它）" }
$styleCount = ([regex]::Matches($text, [regex]::Escape('<style id="unrivalPanelStyle">'))).Count
if ($styleCount -ne 1) { throw "替换后样式块数量是 $styleCount（应为 1：基线旧样式已删，只剩新面板自带的）" }

# ---------- 8) 运行时适配：面板折叠要继续能用 ----------
#   【为什么必须做这一段】
#     「点标题折叠面板」是 **v1.6 应用户要求加的**（v1.4 反馈：「界面太长，也没有折叠按钮」，
#     见 docs/v1.4章节测验与字体解密说明.md），v1.8 又重做过一次。
#     它由基线里的 layoutFix 实现，而它**认的是 Bootstrap 的类名**
#     （`.panel` / `.panel-heading` / `.panel-body`）。
#     v1.13.2 的新面板换成了自己的卡片标记（`.unrival-card` / `.unrival-card-hd` /
#     `.unrival-card-bd`）⇒ 折叠会**静默失效**（找不到 .panel，一个箭头都不加）。
#     ⇒ 这里让 layoutFix **同时认新旧两套标记**，折叠功能保持可用。
#     （这是「保留既有功能」，不是「加功能」：改的只是选择器，折叠的判定与动作一字未动。）
#
#   ① findRoot：新面板的根容器是 `.unrival-ui`（旧的靠 col-md-6 / parentNode.parentNode 兜底）
$oldFindRoot = @'
                var p = t;
                while (p && p.parentNode) {
                    if (p.className && String(p.className).indexOf('col-md-6') >= 0) return p;
                    p = p.parentNode;
                }
'@
$newFindRoot = @'
                var p = t;
                while (p && p.parentNode) {
                    if (p.className && String(p.className).indexOf('col-md-6') >= 0) return p;
                    //v1.13.2：新面板的根容器是 .unrival-ui
                    if (p.className && String(p.className).indexOf('unrival-ui') >= 0) return p;
                    p = p.parentNode;
                }
'@
$text = Replace-Once $text $oldFindRoot $newFindRoot 'layoutFix.findRoot 认新面板的根容器'

#   ② 面板集合：Bootstrap 的 .panel 与新面板的 .unrival-card 都算
$oldPanels = "                var panels = root.getElementsByClassName('panel');"
$newPanels = @'
                var panels = [];
                //v1.13.2：新面板的卡片是 .unrival-card（不再用 Bootstrap 的 .panel）
                var _pl = root.getElementsByClassName('panel');
                for (var _i = 0; _i < _pl.length; _i++) panels.push(_pl[_i]);
                var _uc = root.getElementsByClassName('unrival-card');
                for (var _j = 0; _j < _uc.length; _j++) panels.push(_uc[_j]);
'@
$text = Replace-Once $text $oldPanels $newPanels 'layoutFix 收集新面板的卡片'

#   ③ 标题行 / 内容区：新旧两套类名都认
$oldHead = "                    if (!head && cn.indexOf('panel-heading') >= 0) head = c;"
$newHead = "                    if (!head && (cn.indexOf('panel-heading') >= 0 || cn.indexOf('unrival-card-hd') >= 0)) head = c;"
$text = Replace-Once $text $oldHead $newHead 'layoutFix 认新面板的标题行'
$oldBody = "                    if (!body && cn.indexOf('panel-body') >= 0) body = c;"
$newBody = "                    if (!body && (cn.indexOf('panel-body') >= 0 || cn.indexOf('unrival-card-bd') >= 0)) body = c;"
$text = Replace-Once $text $oldBody $newBody 'layoutFix 认新面板的内容区'

#   ④ 标题行里可能有按钮（如「清空运行日志」）：点它不该顺带把面板折叠了
$oldClick = @'
                    head.onclick = function (ev) {
                        try { if (ev && ev.stopPropagation) ev.stopPropagation(); } catch (e) { }
                        var p = this.parentNode;
'@
$newClick = @'
                    head.onclick = function (ev) {
                        try { if (ev && ev.stopPropagation) ev.stopPropagation(); } catch (e) { }
                        //v1.13.2：标题行里可能有按钮（清空运行日志），点它不折叠
                        try {
                            var tg = ev && ev.target;
                            if (tg && tg.tagName && String(tg.tagName).toUpperCase() === 'BUTTON') return;
                        } catch (e2) { }
                        var p = this.parentNode;
'@
$text = Replace-Once $text $oldClick $newClick 'layoutFix：标题行里的按钮不触发折叠'

# ---------- 9) 安全网：独立设置页的痕迹必须清干净 ----------
#   只认**代码形态**（函数调用 / 函数定义 / 变量声明 / 类名），
#   不认注释里提到这些名字 —— 注释里写「删掉了 isStandalonePage()」是正常的说明。
$staleCode = @(
    'settingsCenter.isStandalonePage',
    'settingsCenter.initStandalone',
    'settingsCenter.openStandalone',
    'settingsCenter.standaloneUrl',
    'function isStandalonePage(',
    'function initStandalone(',
    'function openStandalone(',
    'function standaloneUrl(',
    'var STANDALONE_BASE',
    'var STANDALONE_FILE',
    'unrival-standalone',
    'unrivalOpenSettingsLocal'
)
foreach ($stale in $staleCode) {
    if ($text.Contains($stale)) { throw "产物里还有独立设置页的代码痕迹: $stale" }
}
#   @match 那一条必须整行消失（只认元数据里的那一种写法；
#   注释里提到这个路径是正常的说明，不算残留）
if ($text.Contains('// @match        *://cdn.jsdelivr.net/gh/qianbkk/chaoxing-helper*')) {
    throw '产物里还有 jsDelivr 仓库路径的 @match（独立设置页下线后不该再有）'
}

# ---------- 10) 安全网：面板就绪闸门靠的 13 个 id 一个都不能少 ----------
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

# ---------- 10) 写出 ----------
[System.IO.File]::WriteAllText($OutPath, $text)
Write-Output ("patch-v1.13.2 完成: {0} -> {1}" -f $InPath, $OutPath)
