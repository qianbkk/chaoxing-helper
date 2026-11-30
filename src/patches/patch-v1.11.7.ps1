# =============================================================================
# patch-v1.11.7.ps1 —— v1.11.6-AI → v1.11.7-AI 增量补丁（补丁版本号：只改最后一段）
#
# 【v1.11.7 内容：把「读版本号」也换到刷新最可靠的 CDN 节点】
#
#   ① 版本号 1.11.6-AI → 1.11.7-AI
#
#   ② 正式版的 @updateURL 换节点：
#      从：
#        @updateURL    https://jsd.onmicrosoft.cn/gh/…@main/dist/chaoxing-helper.meta.js
#      到：
#        @updateURL    https://fastly.jsdelivr.net/gh/…@main/dist/chaoxing-helper.meta.js
#
#      @downloadURL **不动**，仍是：
#        @downloadURL  https://github.com/qianbkk/chaoxing-helper/releases/latest/download/chaoxing-helper.user.js
#
#      【为什么要换 —— v1.11.6 发版后的实测（2026-11-30，纯直连）】
#        推完 main 约 40 分钟后，逐节点逐字节比对 CDN 上的 dist/：
#
#          节点                     meta.js              user.js
#          jsd.onmicrosoft.cn       1,982 B（旧设计）❌   1.11.5（545,899 B）❌
#          gcore.jsdelivr.net       —                    545,903 B（旧设计）❌
#          testingcf.jsdelivr.net   —                    545,903 B（旧设计）❌
#          fastly.jsdelivr.net      1,986 B（= 本地）✅   545,907 B（= 本地）✅
#
#        也就是说：**四个节点里只有 fastly 刷新到了最新字节**，
#        ms-cn 停在两个提交之前，gcore / testingcf 停在一个提交之前。
#        同一个仓库、同一批文件，四个节点的「新鲜度」差了两代。
#
#      【根因不是「某个节点坏了」，而是 @main 是可变引用】
#        实测同一时刻的三种 ref：
#          jsd.onmicrosoft.cn@main/dist/…user.js   → 545,899 B（1.11.5）❌
#          jsd.onmicrosoft.cn@v1.11.6/dist/…user.js → 545,907 B（1.11.6）✅ 1.08 s
#          jsd.onmicrosoft.cn@<SHA>/dist/…user.js   → 545,907 B（1.11.6）✅ 1.22 s
#        **不可变 ref（tag / SHA）是新缓存键，第一次请求就取到最新内容；
#        只有 @main 这条可变路径会被缓存卡住。**
#        —— 这也顺带证明：安装地址不该用 @main（否则新用户会装到上一版）。
#
#      【为什么版本号源要挑节点】
#        @updateURL 的作用是「读到最新版本号」，它**必须会前进** → 只能是 @main；
#        而 @main 在各节点的刷新并不同步 → 必须挑实测刷新最可靠的那个。
#        fastly 的 @main 是唯一实测刷新到最新字节的节点。
#        延迟不是问题（2 KB 的 meta.js，各节点 10 轮交错实测：
#          ms-cn 148 ms / gcore 288 ms / testingcf 298 ms / fastly 405 ms，全部 10/10 成功）。
#
#      【为什么 @downloadURL 继续留在 GitHub Releases，不搬回 CDN】
#        @downloadURL 要求「内容绝对确定」。CDN 的 @main 已被实测证伪
#        （ms-cn 上 user.js 停在 1.11.5 40+ 分钟，且 purge 刷不到该接入层）。
#        GitHub Releases 的资产不可变、latest 会前进 —— 这是唯一同时满足
#        「内容确定 + 会前进」的来源。
#        代价是国内直连慢（实测 546 KB 约 23.7 s），但这是**一次下载**，
#        且与版本号读取（CDN，0.4 s 内）分开，互不影响。
#
#      【两个地址的职责边界不变】
#        @updateURL   = 要「能前进、快」→ CDN 的 @main（fastly）
#        @downloadURL = 要「内容绝对正确」→ GitHub Releases 的不可变资产
#        两者不会错配：版本号源滞后只是「晚点知道有新版」，无害；
#        下载源永远拿到当前正式版，**结构上不可能下到旧版**。
#
#   ③ 调试变体不动（仍指向本机接收端 127.0.0.1:8124）
#
# 【改产出文件前必须先改本脚本 —— dist/ 是构建出来的，不手改】
#
# 用法：
#   pwsh -File src/patches/patch-v1.11.7.ps1 -Mode official
#   pwsh -File src/patches/patch-v1.11.7.ps1 -Mode debug
# =============================================================================
param(
    [ValidateSet('official', 'debug')]
    [string]$Mode = 'official',
    [string]$InPath,
    [string]$OutPath
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)   # src/patches → src → 仓库根

if (-not $InPath) { throw "必须显式指定 -InPath（v1.11.7 接在 v1.11.6 之后）" }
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
# 幂等：重跑构建时版本号可能已经是 1.11.7-AI
if ($text.Contains('// @version      1.11.6-AI')) {
    $text = Replace-Once $text '// @version      1.11.6-AI' '// @version      1.11.7-AI' 'version'
} elseif (-not $text.Contains('// @version      1.11.7-AI')) {
    throw '版本号既不是 1.11.6-AI 也不是 1.11.7-AI'
}

# ---------- 2) 读版本号的节点换到 fastly（只有正式版动）----------
# 调试版的地址本来就指向本机接收端，不能碰。
if ($Mode -eq 'official') {
    # 目标值
    $newUpdate   = '// @updateURL    https://fastly.jsdelivr.net/gh/qianbkk/chaoxing-helper@main/dist/chaoxing-helper.meta.js'
    $newDownload = '// @downloadURL  https://github.com/qianbkk/chaoxing-helper/releases/latest/download/chaoxing-helper.user.js'

    # v1.11.6 的值
    $oldUpdate   = '// @updateURL    https://jsd.onmicrosoft.cn/gh/qianbkk/chaoxing-helper@main/dist/chaoxing-helper.meta.js'
    $oldDownload = '// @downloadURL  https://github.com/qianbkk/chaoxing-helper/releases/latest/download/chaoxing-helper.user.js'

    # 幂等：重跑构建时地址可能已经是目标值 —— 那就不要再替换一次
    if ($text.Contains($oldUpdate)) {
        $text = Replace-Once $text $oldUpdate $newUpdate 'updateURL'
    } elseif (-not $text.Contains($newUpdate)) {
        throw '更新地址既不是 v1.11.6 的 jsd.onmicrosoft.cn 地址，也不是新的目标地址'
    }

    # @downloadURL 本版**不变**，但必须原样在位（防止链路上被悄悄改掉）
    if ($text.Contains($oldDownload)) {
        $text = Replace-Once $text $oldDownload $newDownload 'downloadURL'
    } elseif (-not $text.Contains($newDownload)) {
        throw '下载地址既不是 v1.11.6 的 Releases 地址，也不是预期的 Releases 地址'
    }

    # ---- 结构性断言 1：@downloadURL 必须是 releases/latest 资产 ----
    if (-not $text.Contains($newDownload)) {
        throw '@downloadURL 必须是 GitHub Releases 的 releases/latest 资产（内容确定，不会下到旧版）'
    }
    # ---- 结构性断言 2：@downloadURL 里出现 @main 分支路径 = 倒退 ----
    $dlLine = ($text -split "`n" | Where-Object { $_ -like '*@downloadURL*' } | Select-Object -First 1)
    if ($dlLine -and $dlLine.Contains('@main')) {
        throw '@downloadURL 不能指向 @main 分支路径（CDN 分支缓存会滞后，可能下到旧版）'
    }
    # ---- 结构性断言 3：@downloadURL 不能是任何 CDN 地址 ----
    if ($dlLine -and ($dlLine -match 'jsdelivr|onmicrosoft|cdn\.')) {
        throw '@downloadURL 不能指向 CDN（实测 CDN 的 @main 会滞留在旧版，且 meta/user 刷新不同步）'
    }
    # ---- 结构性断言 4：@updateURL 必须会前进（@main）+ 必须是 meta.js ----
    $upLine = ($text -split "`n" | Where-Object { $_ -like '*@updateURL*' } | Select-Object -First 1)
    if (-not $upLine) { throw '发布件里找不到 @updateURL' }
    if (-not $upLine.Contains('@main')) {
        throw '@updateURL 必须指向 @main（写死版本号的话，版本号永远不会前进）'
    }
    if (-not $upLine.Contains('chaoxing-helper.meta.js')) {
        throw '@updateURL 必须指向 meta.js（元数据块），不能指向完整脚本'
    }
    # ---- 结构性断言 5：正式版的元数据里不得出现本机地址 ----
    # 注意：调试代码本来就留在公开版里（开关默认关闭），
    # 所以这里只查**元数据行**，不是查全文。
    $metaLines = ($text -split "`n" | Where-Object { $_ -like '*@updateURL*' -or $_ -like '*@downloadURL*' })
    foreach ($ml in $metaLines) {
        if ($ml.Contains('127.0.0.1')) {
            throw "正式版的更新地址里出现了本机地址: $ml"
        }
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
Write-Output ("patch-v1.11.7 完成: {0} -> {1}" -f $InPath, $OutPath)
