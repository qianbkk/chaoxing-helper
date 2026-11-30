# =============================================================================
# patch-v1.11.8.ps1 —— v1.11.7-AI → v1.11.8-AI 增量补丁（补丁版本号：只改最后一段）
#
# 【v1.11.8 内容：把「读版本号」和「下载脚本」合并到同一个地址 —— jsDelivr 大陆镜像 @latest】
#
#   ① 版本号 1.11.7-AI → 1.11.8-AI
#
#   ② 正式版的两个更新地址都换成同一个 URL：
#      从：
#        @updateURL    https://fastly.jsdelivr.net/gh/…@main/dist/chaoxing-helper.meta.js
#        @downloadURL  https://github.com/qianbkk/chaoxing-helper/releases/latest/download/chaoxing-helper.user.js
#      到：
#        @updateURL    https://jsd.onmicrosoft.cn/gh/…@latest/dist/chaoxing-helper.user.js
#        @downloadURL  https://jsd.onmicrosoft.cn/gh/…@latest/dist/chaoxing-helper.user.js
#
#   ③ 调试变体不动（仍指向本机接收端 127.0.0.1:8124）
#
# ------------------------------------------------------------------
# 【为什么推翻 v1.11.7 的「两个地址分家」】
#
#   v1.11.7 的分家设计本身是自洽的（读版本号要「会前进」、下载要「内容确定」），
#   但它有两个硬伤：
#
#   硬伤一：**@downloadURL 依赖 GitHub 可达**。
#     国内直连要作为一等约束考虑，不能把「必须能连 GitHub」当前提。
#     本轮纯直连实测：GitHub Releases 的 546 KB 资产波动极大
#     （23.7 s / 3.4 s 各出现过，连接失败要重试到第 4 次才成功）。
#
#   硬伤二：**CDN 的 @main 实测不可靠**（v1.11.7 发版后逐节点逐字节比对）：
#     节点                     meta.js              user.js
#     jsd.onmicrosoft.cn       1,982 B（旧设计）❌   1.11.5（545,899 B）❌
#     gcore.jsdelivr.net       —                    545,903 B（旧设计）❌
#     testingcf.jsdelivr.net   —                    545,903 B（旧设计）❌
#     fastly.jsdelivr.net      1,986 B（= 本地）✅   545,907 B（= 本地）✅
#     根因：@main 是**可变引用**，且边缘 s-maxage=43200（12 小时），
#     purge.jsdelivr.net 只覆盖 Cloudflare + Fastly 两个 provider，刷不到其它接入层。
#
# ------------------------------------------------------------------
# 【新设计：一个地址同时负责「读版本号」和「下载脚本」】
#
#   依据一：**内容确定** —— @latest 解析到仓库的**不可变 tag**。
#     本轮纯直连实测，五个节点 @latest 的 user.js 与本地 dist/ 逐字节一致：
#       sha256 854f5650af08f5efb6b0210e3dd3be787d23570537519b37a021f758291d4dc9
#       545,908 B，jsd.onmicrosoft.cn 0.34 s / cdn 0.95 s / gcore 0.65 s
#       / fastly 1.04 s / testingcf 0.87 s（同轮单样本，仅作横向参考）
#
#   依据二：**版本号会前进** —— @latest 跟随最高 semver tag。
#     实测现在指向 v1.11.7（五个节点一致）；发 v1.11.8 后自动前进，无需改任何地址。
#
#   依据三：**结构上不可能错配**（这是本版最重要的一条）。
#     ScriptCat 源码 src/app/service/service_worker/script.ts 第 1393-1399 行：
#         const url = script.downloadUrl || script.checkUpdateUrl;
#         return url
#           ? url === script.checkUpdateUrl
#             ? (entry.result.code as string)      // ← 复用检查更新时已取回的字节
#             : await fetchScriptBody(url)        // ← 否则再下一次
#           : "";
#     也就是说：**下载地址与检查地址是同一个 URL 时，更新时直接复用
#     「检查更新时已经下载好的那份字节」**，既不二次请求，也不可能出现
#     「版本号说是新版、下到的却是旧版」。
#     拆成两个地址（meta.js + user.js）就会重现 v1.11.6 踩过的坑：
#     CDN 的「文件树」与「文件内容」是两套缓存、刷新不同步
#     （实测 ms-cn 上 meta.js=1.11.6、user.js=1.11.5）→ 用户永远卡在更新循环。
#
#   依据四：**完整脚本也能解析出版本号**。
#     ScriptCat 的 parseMetadata 用 HEADER_BLOCK 正则从**任意文本**里提取
#     ==UserScript== 块（src/pkg/utils/script.ts 与 service_worker/script.ts），
#     填完整 .user.js 一样能取到 @version —— 所以 @updateURL 指向完整脚本没问题。
#
#   依据五：**国内直连优先，且不依赖 GitHub**。
#     统一走 jsDelivr 大陆镜像 jsd.onmicrosoft.cn（接入层在国内）。
#     GitHub Releases 降级为「README 里的另一条安装地址」，不再是更新的前提。
#
#   流量账：检查更新改拉完整脚本（546 KB），但原设计是「2 KB meta + 546 KB 下载」，
#   总流量相同，而现在**少一次请求**（检查结果直接被更新动作复用）。
#
#   已知代价（写清楚，不藏着）：CDN 边缘 s-maxage=43200（12 小时），
#   purge 只覆盖 Cloudflare + Fastly → ms-cn / gcore / testingcf 节点
#   最多可能滞后 12 小时才知道有新版本。**这只是「晚点知道」，无害** ——
#   结构性错配已经消除，不会下到旧版、不会卡在更新循环。
#
# ------------------------------------------------------------------
# 【两个字段必须同时存在】
#   ScriptCat 的 parseScriptFromCode（service_worker/script.ts 第 181-186 行）：
#       if (metadata.updateurl && metadata.downloadurl) { … }
#       else { checkUpdateUrl = deriveMetaUrl(origin); }
#   只写一个 → ScriptCat 会回退到从「安装地址」推算 meta.js，检查地址就指错了地方。
#
# 【改产出文件前必须先改本脚本 —— dist/ 是构建出来的，不手改】
#
# 用法：
#   pwsh -File src/patches/patch-v1.11.8.ps1 -Mode official -InPath <v1.11.7 产物>
#   pwsh -File src/patches/patch-v1.11.8.ps1 -Mode debug   -InPath <v1.11.7 调试产物>
# =============================================================================
param(
    [ValidateSet('official', 'debug')]
    [string]$Mode = 'official',
    [string]$InPath,
    [string]$OutPath
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)   # src/patches → src → 仓库根

if (-not $InPath) { throw "必须显式指定 -InPath（v1.11.8 接在 v1.11.7 之后）" }
if (-not $OutPath) {
    $OutPath = if ($Mode -eq 'debug') {
        Join-Path $root 'build\chaoxing-helper.debug.v1.11.8.js'
    } else {
        Join-Path $root 'build\chaoxing-helper.v1.11.8.js'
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
# 幂等：重跑构建时版本号可能已经是 1.11.8-AI
if ($text.Contains('// @version      1.11.7-AI')) {
    $text = Replace-Once $text '// @version      1.11.7-AI' '// @version      1.11.8-AI' 'version'
} elseif (-not $text.Contains('// @version      1.11.8-AI')) {
    throw '版本号既不是 1.11.7-AI 也不是 1.11.8-AI'
}

# ---------- 2) 正式版：两个更新地址合并成同一个（只有正式版动）----------
if ($Mode -eq 'official') {
    # 目标值：@latest（会前进）指向的完整脚本（内容确定）
    $newUrl     = 'https://jsd.onmicrosoft.cn/gh/qianbkk/chaoxing-helper@latest/dist/chaoxing-helper.user.js'
    $newUpdate  = "// @updateURL    $newUrl"
    $newDownload = "// @downloadURL  $newUrl"

    # v1.11.7 的值
    $oldUpdate   = '// @updateURL    https://fastly.jsdelivr.net/gh/qianbkk/chaoxing-helper@main/dist/chaoxing-helper.meta.js'
    $oldDownload = '// @downloadURL  https://github.com/qianbkk/chaoxing-helper/releases/latest/download/chaoxing-helper.user.js'

    # 幂等：重跑构建时地址可能已经是目标值 —— 那就不要再替换一次
    if ($text.Contains($oldUpdate)) {
        $text = Replace-Once $text $oldUpdate $newUpdate 'updateURL'
    } elseif (-not $text.Contains($newUpdate)) {
        throw '更新地址既不是 v1.11.7 的 fastly 地址，也不是新的目标地址'
    }
    if ($text.Contains($oldDownload)) {
        $text = Replace-Once $text $oldDownload $newDownload 'downloadURL'
    } elseif (-not $text.Contains($newDownload)) {
        throw '下载地址既不是 v1.11.7 的 Releases 地址，也不是预期的目标地址'
    }

    $upLine = ($text -split "`n" | Where-Object { $_ -like '*@updateURL*' } | Select-Object -First 1)
    $dlLine = ($text -split "`n" | Where-Object { $_ -like '*@downloadURL*' } | Select-Object -First 1)
    if (-not $upLine) { throw '发布件里找不到 @updateURL' }
    if (-not $dlLine) { throw '发布件里找不到 @downloadURL' }

    # ---- 结构性断言 1：两个地址必须完全相同 ----
    # ScriptCat（service_worker/script.ts 1393-1399 行）：
    #   url === checkUpdateUrl 时，更新动作直接复用「检查更新时已取回的字节」。
    #   这是「不可能下到旧版」的结构性保证，也是本版的核心。
    $upUrl = ($upLine -replace '^\s*//\s*@updateURL\s+', '').Trim()
    $dlUrl = ($dlLine -replace '^\s*//\s*@downloadURL\s+', '').Trim()
    if ($upUrl -ne $dlUrl) {
        throw "@updateURL 与 @downloadURL 必须是同一个地址（当前: $upUrl vs $dlUrl）"
    }

    # ---- 结构性断言 2：必须含 @latest（版本号要会前进）----
    if (-not $upUrl.Contains('@latest')) {
        throw '@updateURL 必须指向 @latest（钉死版本号的话，版本号永远不会前进）'
    }

    # ---- 结构性断言 3：不得指向 @main 分支（可变引用，刷新不同步）----
    if ($upUrl.Contains('@main')) {
        throw '@updateURL 不能指向 @main 分支路径（实测各节点新鲜度差两代，会读到旧版本号）'
    }

    # ---- 结构性断言 4：不得钉死版本号 / SHA ----
    if ($upUrl -match '@(v?\d+\.\d+(\.\d+)?|[0-9a-f]{7,40})/') {
        throw "@updateURL 不能钉死版本号或 SHA（那样版本号永远不会前进）: $upUrl"
    }

    # ---- 结构性断言 5：必须指向完整脚本（.user.js）----
    if (-not $upUrl.EndsWith('/chaoxing-helper.user.js')) {
        throw '@updateURL 必须指向完整脚本 chaoxing-helper.user.js（单地址设计下，检查与下载是同一份字节）'
    }

    # ---- 结构性断言 6：不得依赖 GitHub（国内直连是一等约束）----
    if ($upUrl -match 'github\.com|githubusercontent\.com') {
        throw '@updateURL 不能指向 GitHub（更新通道不能以「必须能连 GitHub」为前提）'
    }

    # ---- 结构性断言 7：正式版的元数据里不得出现本机地址 ----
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
Write-Output ("patch-v1.11.8 完成: {0} -> {1}" -f $InPath, $OutPath)
