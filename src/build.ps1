# =============================================================================
# build.ps1 —— 一键重建发布件
# =============================================================================
# 目录约定：
#   src/baseline/   本仓库的基线（脱敏后的 v1.8.2 发布件），补丁链的起点
#   src/patches/    增量补丁脚本，每个负责一个版本跃迁
#   src/modules/    整块注入脚本的独立模块源码
#   src/assets/     被内联进脚本的第三方资产（字形映射表等）
#   src/tools/      构建期工具 + 本机调试工具
#   build/          中间产物（已 gitignore，可随时删）
#   dist/           发布件（提交进版本库，也是 GitHub Release 的资产源）
#
# 链条：
#   src/baseline/chaoxing-helper.base.js
#     ├─ patch-v1.9.0 (official) ─→ build/chaoxing-helper.v1.9.0.js
#     │   └─ patch-v1.10.0 ─→ build/chaoxing-helper.v1.10.0.js
#     │       └─ patch-v1.11.0 ─→ build/chaoxing-helper.v1.11.0.js
#     │           └─ patch-v1.11.1 ─→ build/chaoxing-helper.v1.11.1.js
#     │               └─ patch-v1.11.2 ─→ build/chaoxing-helper.v1.11.2.js
#     │                   └─ patch-v1.11.3 ─→ build/chaoxing-helper.v1.11.3.js
#     │                       └─ patch-v1.11.4 ─→ build/chaoxing-helper.v1.11.4.js
#     │                           └─ patch-v1.11.5 ─→ build/chaoxing-helper.v1.11.5.js
#     │                               └─ patch-v1.11.6 ─→ build/chaoxing-helper.v1.11.6.js
#     │                                   └─ patch-v1.11.7 ─→ build/chaoxing-helper.user.js
#     │                                       └─ patch-v1.11.8 ─→ build/chaoxing-helper.v1.11.8.js
#     │                                                            ├─ patch-v1.12.0 ─→ build/chaoxing-helper.v1.12.0.js
#     │                                                            └─ patch-v1.12.1 ─→ build/chaoxing-helper.v1.12.1.js
#     │                                                               ├─ patch-v1.12.2 ─→ build/chaoxing-helper.v1.12.2.js
#     │                                                               └─ patch-v1.12.3 ─→ build/chaoxing-helper.v1.12.3.js
#     │                                                                  └─ patch-v1.12.4 ─→ build/chaoxing-helper.v1.12.4.js
#     │                                                                      └─ patch-v1.12.5 ─→ build/chaoxing-helper.v1.12.5.js
#     │                                                                         └─ patch-v1.12.6 ─→ build/chaoxing-helper.v1.12.6.js
#     │                                                                                └─ patch-v1.12.8 ─→ build/chaoxing-helper.v1.12.8.js
#     │                                                                                  └─ patch-v1.12.9 ─→ build/chaoxing-helper.v1.12.9.js
#     │                                                                                └─ patch-v1.12.7 ─→ build/chaoxing-helper.v1.12.7.js
#     │                                                                                  ─→ build/chaoxing-helper.user.js
#     │                                                                                    ─→ dist/chaoxing-helper.user.js
#     │                                                                                      ─→ dist/chaoxing-helper.meta.js
#     │                                                                                    └─ patch-v1.13.0 ─→ build/chaoxing-helper.v1.13.0.js
#     │                                                                                      └─ patch-v1.13.1 ─→ build/chaoxing-helper.v1.13.1.js
#     │                                                                                        ─→ build/chaoxing-helper.user.js
#     │                                                                                          ─→ dist/chaoxing-helper.user.js
#     │                                                                                            ─→ dist/chaoxing-helper.meta.js
#     └─ patch-v1.9.0 (debug)   ─→ build/chaoxing-helper.debug.user.js
#                                  build/chaoxing-helper.debug.meta.js
#
# 【两种变体只差两行元数据】
#   正式版：@updateURL 与 @downloadURL **是同一个地址** —— jsDelivr 的
#           **fastly.jsdelivr.net 节点**上 **@main 分支**的完整脚本（v1.13.6 起；
#           v1.13.5 用的是 gcore + @main，v1.13.2~v1.13.4 用的是 gcore + @latest）。
#           为什么是 @main 而不是 @latest：
#             **@latest 是标签别名**，解析结果走各边缘的独立缓存、TTL 最长 12 小时，
#             官方 purge 接口只刷得到 CF / FY 两层 ⇒ 2026-12-21 实测
#             gcore@latest 停在 1.13.2、jsd@latest 停在 1.12.6（会倒退），
#             而 cdn / fastly / testingcf 当时是 1.13.4。
#             **@main 是分支**，发版时 dist/ 与 tag 同一 commit ⇒ 指向最新构建。
#           为什么节点是 fastly 而不是 gcore：
#             2026-12-21 17:00~17:20 实测（发 v1.13.5 之后连续三轮）：
#               节点              @main 实际返回     @v1.13.5（不可变 tag）
#               fastly           **1.13.5 ✅**        1.13.5 ✅
#               cdn              1.13.4 ❌           1.13.5 ✅
#               testingcf        1.13.4 ❌           1.13.5 ✅
#               gcore            1.13.4 ❌           1.13.5 ✅
#               jsd(onmicrosoft) 1.13.4 ❌           1.13.5 ✅
#             五个节点都能取到不可变 tag（区域都同步到了），
#             差的只是「可变引用 → 具体 commit」这层边缘缓存；
#             purge 之后**只有 fastly（FY 层）立刻前进** ⇒ 选它。
#             代价：fastly 直连延迟最高（实测 5 轮平均 7.6 s，jsd 只要 163 ms），
#             但更新是后台动作，几秒延迟可接受，而「更新停滞」不可接受。
#           单地址设计仍然保留：@updateURL 与 @downloadURL 指向**同一个**完整脚本，
#           ⇒「读到的版本号」与「下载到的字节」必然同源，
#           结构上不可能出现「版本号说是新版、下到的却是旧版」（v1.11.6 踩过的坑）；
#           全程不依赖 GitHub，国内直连可达；
#   调试版：@updateURL/@downloadURL 指向本机接收端 127.0.0.1:8124
#           → 本机自用：接收端发现新版本 → 脚本自动弹出安装页 → 点「重新安装」；
#              配合脚本里的调试命令通道（默认关闭），AI agent 无需截图即可操控脚本。
#
# 用法：pwsh -File src/build.ps1
# 约定：改代码时改「生成脚本」，不要直接手改产出文件。
# =============================================================================
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot          # src → 仓库根
$buildDir = Join-Path $root 'build'
$distDir = Join-Path $root 'dist'

New-Item -ItemType Directory -Force -Path $buildDir, $distDir | Out-Null

# ---- 0) 闸门 A：补丁脚本必须是 LF（锚点匹配逐字比对行尾，CRLF 会让构建挂掉）----
# 补丁脚本里的替换锚点是多行字符串，产物里的行尾是 LF。
# 脚本一旦被检出成 CRLF（.gitattributes 写错 / 编辑器存成 CRLF），
# 锚点就匹配不上 → 报「锚点命中 0 次（应为 1 次）」，而且报错位置离原因很远。
# 这里主动拦一次，把原因说清楚。
$crlfPatches = @()
Get-ChildItem (Join-Path $PSScriptRoot 'patches') -Filter *.ps1 -File | ForEach-Object {
    $bytes = [System.IO.File]::ReadAllBytes($_.FullName)
    for ($i = 0; $i -lt $bytes.Length - 1; $i++) {
        if ($bytes[$i] -eq 13 -and $bytes[$i + 1] -eq 10) { $crlfPatches += $_.Name; break }
    }
}
if ($crlfPatches.Count -gt 0) {
    throw ("补丁脚本含 CRLF 行尾，锚点会匹配不上：" + ($crlfPatches -join ', ') +
        "`n请把行尾改回 LF（.gitattributes 里 *.ps1 是 text eol=lf，.editorconfig 同口径）。")
}

# ---- 0) 完整性闸门：基线里内联的字体映射表必须与 src/assets/ 源表逐条一致 ----
# 两者一旦失配，脚本里的查表会静默失配（表现为「字体解密不命中」，题干全是乱码）。
Write-Output '==> 校验基线内联的字体映射表'
& node (Join-Path $PSScriptRoot 'tools\verify-baseline-font-table.cjs')
if ($LASTEXITCODE -ne 0) { throw '字体映射表完整性校验失败（基线内联表与源表不一致）' }

# ---- 1) 正式版（更新通道 = jsDelivr gcore 节点 @latest 的完整脚本，单地址）----
# 补丁链是逐版递进的：基线 → v1.9.0 → v1.10.0 → …
# 每一步都作用在上一步的产物上，中间产物落在 build/（gitignore）。
Write-Output '==> 构建 v1.9.0 中间产物'
& (Join-Path $PSScriptRoot 'patches\patch-v1.9.0.ps1') -Mode official -OutPath (Join-Path $buildDir 'chaoxing-helper.v1.9.0.js')

Write-Output '==> 构建正式版（更新通道 = jsDelivr gcore 节点 @latest 的完整脚本，单地址）'
& (Join-Path $PSScriptRoot 'patches\patch-v1.10.0.ps1') -Mode official -InPath (Join-Path $buildDir 'chaoxing-helper.v1.9.0.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.v1.10.0.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.11.0.ps1') -Mode official -InPath (Join-Path $buildDir 'chaoxing-helper.v1.10.0.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.v1.11.0.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.11.1.ps1') -Mode official -InPath (Join-Path $buildDir 'chaoxing-helper.v1.11.0.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.v1.11.1.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.11.2.ps1') -Mode official -InPath (Join-Path $buildDir 'chaoxing-helper.v1.11.1.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.v1.11.2.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.11.3.ps1') -Mode official -InPath (Join-Path $buildDir 'chaoxing-helper.v1.11.2.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.v1.11.3.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.11.4.ps1') -Mode official -InPath (Join-Path $buildDir 'chaoxing-helper.v1.11.3.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.v1.11.4.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.11.5.ps1') -Mode official -InPath (Join-Path $buildDir 'chaoxing-helper.v1.11.4.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.v1.11.5.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.11.6.ps1') -Mode official -InPath (Join-Path $buildDir 'chaoxing-helper.v1.11.5.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.v1.11.6.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.11.7.ps1') -Mode official -InPath (Join-Path $buildDir 'chaoxing-helper.v1.11.6.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.11.8.ps1') -Mode official -InPath (Join-Path $buildDir 'chaoxing-helper.user.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.v1.11.8.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.12.0.ps1') -Mode official -InPath (Join-Path $buildDir 'chaoxing-helper.v1.11.8.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.v1.12.0.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.12.1.ps1') -Mode official -InPath (Join-Path $buildDir 'chaoxing-helper.v1.12.0.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.v1.12.1.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.12.2.ps1') -Mode official -InPath (Join-Path $buildDir 'chaoxing-helper.v1.12.1.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.v1.12.2.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.12.3.ps1') -Mode official -InPath (Join-Path $buildDir 'chaoxing-helper.v1.12.2.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.v1.12.3.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.12.4.ps1') -Mode official -InPath (Join-Path $buildDir 'chaoxing-helper.v1.12.3.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.v1.12.4.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.12.5.ps1') -Mode official -InPath (Join-Path $buildDir 'chaoxing-helper.v1.12.4.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.v1.12.5.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.12.6.ps1') -Mode official -InPath (Join-Path $buildDir 'chaoxing-helper.v1.12.5.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.v1.12.6.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.12.7.ps1') -Mode official -InPath (Join-Path $buildDir 'chaoxing-helper.v1.12.6.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.v1.12.7.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.12.8.ps1') -Mode official -InPath (Join-Path $buildDir 'chaoxing-helper.v1.12.7.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.v1.12.8.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.12.9.ps1') -Mode official -InPath (Join-Path $buildDir 'chaoxing-helper.v1.12.8.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.v1.12.9.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.13.0.ps1') -Mode official -InPath (Join-Path $buildDir 'chaoxing-helper.v1.12.9.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.v1.13.0.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.13.1.ps1') -Mode official -InPath (Join-Path $buildDir 'chaoxing-helper.v1.13.0.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.v1.13.1.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.13.2.ps1') -Mode official -InPath (Join-Path $buildDir 'chaoxing-helper.v1.13.1.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.v1.13.2.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.13.3.ps1') -Mode official -InPath (Join-Path $buildDir 'chaoxing-helper.v1.13.2.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.v1.13.3.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.13.4.ps1') -Mode official -InPath (Join-Path $buildDir 'chaoxing-helper.v1.13.3.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.v1.13.4.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.13.5.ps1') -Mode official -InPath (Join-Path $buildDir 'chaoxing-helper.v1.13.4.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.v1.13.5.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.13.6.ps1') -Mode official -InPath (Join-Path $buildDir 'chaoxing-helper.v1.13.5.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.v1.13.6.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.13.7.ps1') -Mode official -InPath (Join-Path $buildDir 'chaoxing-helper.v1.13.6.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.v1.13.7.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.13.8.ps1') -Mode official -InPath (Join-Path $buildDir 'chaoxing-helper.v1.13.7.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.v1.13.8.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.13.9.ps1') -Mode official -InPath (Join-Path $buildDir 'chaoxing-helper.v1.13.8.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.v1.13.9.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.14.0.ps1') -Mode official -InPath (Join-Path $buildDir 'chaoxing-helper.v1.13.9.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.v1.14.0.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.15.0.ps1') -Mode official -InPath (Join-Path $buildDir 'chaoxing-helper.v1.14.0.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.v1.15.0.js')
Copy-Item -LiteralPath (Join-Path $buildDir 'chaoxing-helper.v1.15.0.js') -Destination (Join-Path $buildDir 'chaoxing-helper.user.js') -Force
$official = Join-Path $buildDir 'chaoxing-helper.user.js'
if (-not (Test-Path -LiteralPath $official)) { throw "构建产物缺失: $official" }
Copy-Item -LiteralPath $official -Destination (Join-Path $distDir 'chaoxing-helper.user.js') -Force

Write-Output '==> 生成正式版元数据块'
& node (Join-Path $PSScriptRoot 'tools\make-meta.cjs') (Join-Path $distDir 'chaoxing-helper.user.js') (Join-Path $distDir 'chaoxing-helper.meta.js')
if ($LASTEXITCODE -ne 0) { throw '元数据块生成失败' }

# ---- 2) 调试变体（更新地址 = 本机接收端）----
Write-Output '==> 构建调试变体（更新地址 = 本机接收端 127.0.0.1:8124）'
& (Join-Path $PSScriptRoot 'patches\patch-v1.9.0.ps1') -Mode debug -OutPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.9.0.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.10.0.ps1') -Mode debug -InPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.9.0.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.10.0.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.11.0.ps1') -Mode debug -InPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.10.0.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.11.0.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.11.1.ps1') -Mode debug -InPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.11.0.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.11.1.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.11.2.ps1') -Mode debug -InPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.11.1.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.11.2.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.11.3.ps1') -Mode debug -InPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.11.2.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.11.3.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.11.4.ps1') -Mode debug -InPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.11.3.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.11.4.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.11.5.ps1') -Mode debug -InPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.11.4.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.11.5.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.11.6.ps1') -Mode debug -InPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.11.5.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.11.6.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.11.7.ps1') -Mode debug -InPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.11.6.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.11.8.ps1') -Mode debug -InPath (Join-Path $buildDir 'chaoxing-helper.debug.user.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.11.8.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.12.0.ps1') -Mode debug -InPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.11.8.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.12.0.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.12.1.ps1') -Mode debug -InPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.12.0.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.12.1.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.12.2.ps1') -Mode debug -InPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.12.1.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.12.2.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.12.3.ps1') -Mode debug -InPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.12.2.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.12.3.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.12.4.ps1') -Mode debug -InPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.12.3.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.12.4.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.12.5.ps1') -Mode debug -InPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.12.4.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.12.5.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.12.6.ps1') -Mode debug -InPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.12.5.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.12.6.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.12.7.ps1') -Mode debug -InPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.12.6.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.12.7.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.12.8.ps1') -Mode debug -InPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.12.7.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.12.8.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.12.9.ps1') -Mode debug -InPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.12.8.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.12.9.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.13.0.ps1') -Mode debug -InPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.12.9.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.13.0.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.13.1.ps1') -Mode debug -InPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.13.0.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.13.1.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.13.2.ps1') -Mode debug -InPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.13.1.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.13.2.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.13.3.ps1') -Mode debug -InPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.13.2.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.13.3.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.13.4.ps1') -Mode debug -InPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.13.3.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.13.4.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.13.5.ps1') -Mode debug -InPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.13.4.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.13.5.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.13.6.ps1') -Mode debug -InPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.13.5.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.13.6.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.13.7.ps1') -Mode debug -InPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.13.6.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.13.7.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.13.8.ps1') -Mode debug -InPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.13.7.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.13.8.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.13.9.ps1') -Mode debug -InPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.13.8.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.13.9.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.14.0.ps1') -Mode debug -InPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.13.9.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.14.0.js')
& (Join-Path $PSScriptRoot 'patches\patch-v1.15.0.ps1') -Mode debug -InPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.14.0.js') -OutPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.15.0.js')
Copy-Item -LiteralPath (Join-Path $buildDir 'chaoxing-helper.debug.v1.15.0.js') -Destination (Join-Path $buildDir 'chaoxing-helper.debug.user.js') -Force
$debug = Join-Path $buildDir 'chaoxing-helper.debug.user.js'
if (-not (Test-Path -LiteralPath $debug)) { throw "调试变体缺失: $debug" }
& node (Join-Path $PSScriptRoot 'tools\make-meta.cjs') $debug (Join-Path $buildDir 'chaoxing-helper.debug.meta.js')
if ($LASTEXITCODE -ne 0) { throw '调试变体元数据块生成失败' }

# ---- 3) 语法校验（对两个产物都做）----
Write-Output '==> 语法校验'
node --check (Join-Path $distDir 'chaoxing-helper.user.js')
if ($LASTEXITCODE -ne 0) { throw '正式版语法校验失败' }
node --check $debug
if ($LASTEXITCODE -ne 0) { throw '调试变体语法校验失败' }
Write-Output '    node --check 两个产物均通过'

Write-Output ("==> 完成: {0}" -f (Join-Path $distDir 'chaoxing-helper.user.js'))
Write-Output ("    发布件同时也是 GitHub Release 的资产：chaoxing-helper.user.js + chaoxing-helper.meta.js")
