# =============================================================================
# patch-v1.11.6.ps1 —— v1.11.5-AI → v1.11.6-AI 增量补丁（补丁版本号：只改最后一段）
#
# 【v1.11.6 内容：正式版的更新通道换成 jsDelivr 的大陆镜像 jsd.onmicrosoft.cn】
#
#   ① 版本号 1.11.5-AI → 1.11.6-AI
#
#   ② 正式版的 @updateURL / @downloadURL 换域名
#      从：https://cdn.jsdelivr.net/gh/qianbkk/chaoxing-helper@main/dist/…
#      到：https://jsd.onmicrosoft.cn/gh/qianbkk/chaoxing-helper@main/dist/…
#
#      【为什么换】不是「更快」，首要理由是**国内可达性**：
#        - cdn.jsdelivr.net 落在 Cloudflare（实测解析 104.16.179.112），
#          社区一致反馈「该节点国内几乎不可用」；
#        - jsd.onmicrosoft.cn 是 jsDelivr 的**大陆镜像**，实测解析到
#          **国内 IP**（218.92.141.99 / 223.215.161.212，福建/江苏电信），
#          IPv6 也是国内段（2401:d920 / 240e:958）。
#        - 真实案例：朋友（Mac + Edge + 国内无代理）好几个 URL 全打不开，
#          其中就包括 cdn.jsdelivr.net。
#
#      【速度是次要理由，但确实更快】—— 纯直连（辽宁电信，59.45.251.14，
#      系统代理 ProxyEnable=0、无 TUN 虚拟网卡、Tailscale 未启用出口节点）
#      10 轮交错基准，每轮请求带 `Cache-Control: no-cache`（模拟脚本猫后台
#      fetch 的请求头），每次取完整的 545,899 字节：
#
#        | 节点                    | 成功率 | 平均   | 最好   | 最差   | 均速      |
#        |-------------------------|--------|--------|--------|--------|-----------|
#        | cdn.jsdelivr.net        | 10/10  | 2.81 s | 0.75 s | 7.27 s |  401 KB/s |
#        | jsd.onmicrosoft.cn      | 10/10  | 0.87 s | 0.41 s | 3.50 s |  943 KB/s |
#        | fastly.jsdelivr.net     | 10/10  | 1.24 s | 0.74 s | 5.30 s |  619 KB/s |
#
#      平均快 3.2 倍、均速快 2.35 倍、最差情况也快 2 倍。
#
#      【同步能力已实测】jsd.onmicrosoft.cn 能按 commit SHA 取到刚推送的内容，
#      @main 的 meta.js 也是最新的 1.11.5-AI —— 它镜像的是同一个 GitHub 仓库。
#
#   ③ 调试变体不动（仍指向本机接收端 127.0.0.1:8124）
#
# 【为什么 @updateURL 和 @downloadURL 仍然是两个不同路径】
#   脚本猫的检查更新逻辑（src/app/service/service_worker/script.ts）：
#     const fallbackUrl =
#       downloadUrl && downloadUrl !== checkUpdateUrl
#       && deriveMetaUrl(downloadUrl) === checkUpdateUrl ? downloadUrl : undefined;
#   deriveMetaUrl(url) = url.replace("user.js", "meta.js")
#   ⇒ 只要 @updateURL 指向 …/chaoxing-helper.meta.js、@downloadURL 指向
#     …/chaoxing-helper.user.js，脚本猫就会在 meta.js 取不到时**自动回退**去
#     下载完整脚本再解析元数据。两级冗余，不要把两个地址写成同一个路径。
#
# 【备用通道不变】GitHub Releases 照常发版，作为镜像走不通时的手动安装通道。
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

# ---------- 2) 更新通道换域名（只有正式版动）----------
# 调试版的地址本来就指向本机接收端，不能碰。
if ($Mode -eq 'official') {
    $oldHost = 'cdn.jsdelivr.net'
    $newHost = 'jsd.onmicrosoft.cn'

    # 两个地址各自只应命中一次；命中次数不对说明补丁链被改坏了
    $oldUpdate = "// @updateURL    https://$oldHost/gh/qianbkk/chaoxing-helper@main/dist/chaoxing-helper.meta.js"
    $oldDownload = "// @downloadURL  https://$oldHost/gh/qianbkk/chaoxing-helper@main/dist/chaoxing-helper.user.js"
    $newUpdate = "// @updateURL    https://$newHost/gh/qianbkk/chaoxing-helper@main/dist/chaoxing-helper.meta.js"
    $newDownload = "// @downloadURL  https://$newHost/gh/qianbkk/chaoxing-helper@main/dist/chaoxing-helper.user.js"

    # 幂等：重跑构建时地址可能已经是目标值 —— 那就不要再替换一次
    if ($text.Contains($oldUpdate)) {
        $text = Replace-Once $text $oldUpdate $newUpdate 'updateURL'
    } elseif (-not $text.Contains($newUpdate)) {
        throw "更新地址既不是旧的 $oldHost 地址，也不是新的 $newHost 地址"
    }
    if ($text.Contains($oldDownload)) {
        $text = Replace-Once $text $oldDownload $newDownload 'downloadURL'
    } elseif (-not $text.Contains($newDownload)) {
        throw "下载地址既不是旧的 $oldHost 地址，也不是新的 $newHost 地址"
    }

    # 断言：两个地址必须是同一个域名、但不同路径
    # （同路径会让脚本猫的 meta→user 回退机制失效）
    if ($text.Contains($oldHost)) {
        throw "发布件里还残留 $oldHost 的地址"
    }
    if (-not $text.Contains($newUpdate) -or -not $text.Contains($newDownload)) {
        throw '更新地址替换后没有同时命中 @updateURL 与 @downloadURL'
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
