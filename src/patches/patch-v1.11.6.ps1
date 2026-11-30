# =============================================================================
# patch-v1.11.6.ps1 —— v1.11.5-AI → v1.11.6-AI 增量补丁（补丁版本号：只改最后一段）
#
# 【v1.11.6 内容：更新通道重新设计 —— 检查地址与下载地址分家】
#
#   ① 版本号 1.11.5-AI → 1.11.6-AI
#
#   ② 正式版的两个更新地址改写
#      从：
#        @updateURL    https://cdn.jsdelivr.net/gh/…@main/dist/chaoxing-helper.meta.js
#        @downloadURL  https://cdn.jsdelivr.net/gh/…@main/dist/chaoxing-helper.user.js
#      到：
#        @updateURL    https://jsd.onmicrosoft.cn/gh/…@main/dist/chaoxing-helper.meta.js
#        @downloadURL  https://github.com/qianbkk/chaoxing-helper/releases/latest/download/chaoxing-helper.user.js
#
#      【为什么这么设计 —— 一条实测得出的硬规则】
#        **@downloadURL 绝不能指向任何 CDN 的 `@main` 分支路径。**
#
#        原因：CDN 的「文件树」与「文件内容」是两套缓存，刷新不同步。
#        v1.11.6 发版实测抓到的现场：
#          - cdn.jsdelivr.net 的 4 个节点（主/fastly/gcore/testingcf）：
#            推完 main 约 2 分钟内全部刷新到 1.11.6 ✅
#          - jsd.onmicrosoft.cn：**meta.js 已是 1.11.6，user.js 仍是 1.11.5** ❌
#            且轮询 5 分钟仍未刷新，`purge.jsdelivr.net` 的 purge 接口**刷不到它**
#        那个状态是**危险**的：
#          用户点「检查更新」→ 脚本猫读 meta.js 得知「有 1.11.6」→
#          去 @downloadURL 下载 → 拿到 1.11.5 → 装上去版本没变 →
#          下次检查还是「有新版」→ **用户永远卡在更新循环里**。
#
#        而 GitHub Releases 的资产是**不可变**的：`releases/latest/download/<文件名>`
#        永远返回「当前最新正式 Release 的那个文件」，既不会滞后、也不会取到半个旧文件，
#        而且 `latest` 会随新 Release 前进 —— **内容确定 + 会前进**，两个要求同时满足。
#
#      【@updateURL 为什么还留在 CDN】
#        它只用来读**版本号**（1.7 KB 的 meta.js）。万一它滞后，后果仅仅是
#        「用户晚一点才知道有新版」——**无害**；而 @downloadURL 滞后是**有害**的。
#        两个字段承担不同职责，就该走不同的通道：
#          - @updateURL   = 要「快 + 能读到最新版本号」→ CDN
#          - @downloadURL = 要「下载到的内容绝对正确」→ GitHub Releases
#
#      【为什么用 jsd.onmicrosoft.cn 而不是 cdn.jsdelivr.net 做 @updateURL】
#        v1.11.5 讨论时曾想「换到大陆镜像」。发版实测推翻了那个判断：
#          jsd.onmicrosoft.cn 响应头：Server: TencentEdgeOne，
#            X-Served-By: cache-fra-…-FRA, cache-nrt-…-NRT，Age: 1610s
#          cdn.jsdelivr.net 响应头：Server: cloudflare，
#            X-Served-By: cache-fra-…-FRA, cache-nrt-…-NRT，Age: 146s
#        **两者的边缘节点完全一样（法兰克福 + 东京）** —— 它不是「国内节点」，
#        只是接入层在国内（DNS 解析到 218.92.141.99 / 223.215.161.212），
#        命中热缓存时更快，但**刷新更顽固**（边缘 Age 1610s vs 146s），
#        而且 purge 刷不到它。
#        纯直连 10 轮交错基准（每轮取完整 545,899 字节，带 no-cache）：
#          cdn.jsdelivr.net 2.81 s / 401 KB/s · jsd.onmicrosoft.cn 0.87 s / 943 KB/s
#          · fastly.jsdelivr.net 1.24 s / 619 KB/s
#        它快在**命中**，不在线路 —— 拿它读版本号正好，要它下载脚本则不行。
#
#   ③ 调试变体不动（仍指向本机接收端 127.0.0.1:8124）
#
# 【CDN 现在的角色】
#   从「更新通道」退回「安装地址」：首次安装用 CDN 更快；
#   装好之后，脚本自带的 @updateURL/@downloadURL 就接管后续更新。
#
# 【改产出文件前必须先改本脚本 —— dist/ 是构建出来的，不手改】
#
# 用法：
#   pwsh -File src/patches/patch-v1.11.6.ps1 -Mode official
#   pwsh -File src/patches/patch-v1.11.6.ps1 -Mode debug
# =============================================================================
param(
    [ValidateSet('official', 'debug')]
    [string]$Mode = 'official',
    [string]$InPath,
    [string]$OutPath
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)   # src/patches → src → 仓库根

if (-not $InPath) { throw "必须显式指定 -InPath（v1.11.6 接在 v1.11.5 之后）" }
if (-not $OutPath) {
    $OutPath = if ($Mode -eq 'debug') {
        Join-Path $root 'build\chaoxing-helper.debug.user.js'
    } else {
        Join-Path $root 'build\chaoxing-helper.user.js'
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

# ---------- 1) 版本号（补丁版本：只改最后一段）----------
# 幂等：重跑构建时版本号可能已经是 1.11.6-AI
if ($text.Contains('// @version      1.11.5-AI')) {
    $text = Replace-Once $text '// @version      1.11.5-AI' '// @version      1.11.6-AI' 'version'
} elseif (-not $text.Contains('// @version      1.11.6-AI')) {
    throw '版本号既不是 1.11.5-AI 也不是 1.11.6-AI'
}

# ---------- 2) 更新通道重新设计：检查地址与下载地址分家（只有正式版动）----------
# 调试版的地址本来就指向本机接收端，不能碰。
if ($Mode -eq 'official') {
    # 目标值：
    #   @updateURL   → CDN 读版本号（快；滞后只影响「知道有新版」的早晚，无害）
    #   @downloadURL → GitHub Releases 的不可变资产（内容确定，绝不会下到旧版）
    $newUpdate   = '// @updateURL    https://jsd.onmicrosoft.cn/gh/qianbkk/chaoxing-helper@main/dist/chaoxing-helper.meta.js'
    $newDownload = '// @downloadURL  https://github.com/qianbkk/chaoxing-helper/releases/latest/download/chaoxing-helper.user.js'

    # v1.11.5 的值（两个都在 cdn.jsdelivr.net 的 @main 分支上）
    $oldUpdate   = '// @updateURL    https://cdn.jsdelivr.net/gh/qianbkk/chaoxing-helper@main/dist/chaoxing-helper.meta.js'
    $oldDownload = '// @downloadURL  https://cdn.jsdelivr.net/gh/qianbkk/chaoxing-helper@main/dist/chaoxing-helper.user.js'

    # 幂等：重跑构建时地址可能已经是目标值 —— 那就不要再替换一次
    if ($text.Contains($oldUpdate)) {
        $text = Replace-Once $text $oldUpdate $newUpdate 'updateURL'
    } elseif (-not $text.Contains($newUpdate)) {
        throw '更新地址既不是 v1.11.5 的 jsDelivr 地址，也不是新的目标地址'
    }
    if ($text.Contains($oldDownload)) {
        $text = Replace-Once $text $oldDownload $newDownload 'downloadURL'
    } elseif (-not $text.Contains($newDownload)) {
        throw '下载地址既不是 v1.11.5 的 jsDelivr 地址，也不是新的目标地址'
    }

    # ---- 结构性断言：防止以后再把 @downloadURL 指回 @main 分支 ----
    if ($text.Contains('cdn.jsdelivr.net')) {
        throw '发布件里还残留 cdn.jsdelivr.net 的地址'
    }
    # @downloadURL 必须指向 releases/latest —— 不可变资产，内容确定
    if (-not $text.Contains('// @downloadURL  https://github.com/qianbkk/chaoxing-helper/releases/latest/download/chaoxing-helper.user.js')) {
        throw '@downloadURL 必须是 GitHub Releases 的 releases/latest 资产（内容确定，不会下到旧版）'
    }
    # @downloadURL 里出现 @main 分支路径 = 倒退：CDN 分支缓存会滞后，
    # 会出现「meta.js 说有新版本、user.js 却还是旧版」的错配 → 用户卡在更新循环
    $dlLine = ($text -split "`n" | Where-Object { $_ -like '*@downloadURL*' } | Select-Object -First 1)
    if ($dlLine -and $dlLine.Contains('@main')) {
        throw '@downloadURL 不能指向 @main 分支路径（CDN 分支缓存会滞后，可能下到旧版）'
    }
    if (-not $text.Contains($newUpdate)) {
        throw '更新地址替换后没有命中 @updateURL'
    }
} else {
    # 调试版：必须仍指向本机接收端
    if (-not $text.Contains('// @updateURL    http://127.0.0.1:8124/latest.meta.js')) {
        throw '调试变体的 @updateURL 不再指向本机接收端'
    }
    if (-not $text.Contains('// @downloadURL  http://127.0.0.1:8124/latest.user.js')) {
        throw '调试变体的 @downloadURL 不再指向本机接收端'
    }
}

# ---------- 3) 写出 ----------
[System.IO.File]::WriteAllText($OutPath, $text)
Write-Output ("patch-v1.11.6 完成: {0} -> {1}" -f $InPath, $OutPath)
