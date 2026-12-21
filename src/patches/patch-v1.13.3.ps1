# =============================================================================
# patch-v1.13.3.ps1 —— v1.13.2-AI → v1.13.3-AI 增量补丁
#
# 【v1.13.3 内容：市场发布准备（脚本猫 + Greasy Fork 上架）】
#
#   这一版**不动任何运行时逻辑**，只改发布件的**元数据块** ——
#   目的：让脚本能上两个脚本市场（脚本猫 / Greasy Fork），且审核能过。
#
#   ① **@icon 换成自制图标**
#      原来借用的是超星自己的 favicon：`http://pan-yz.chaoxing.com/favicon.ico`
#      —— 那是**别人的资产**、而且是 http（明文）。
#      现在改成本仓库自制的图标（`src/assets/icon.png`，256×256 PNG）：
#        https://gcore.jsdelivr.net/gh/qianbkk/chaoxing-helper@latest/src/assets/icon.png
#      用 `@latest` 而不是钉 tag：tag 要等发版才存在，而 `@latest` 会自动跟随最新 tag；
#      图标加载失败**不影响脚本功能**（只是市场页显示默认图标）。
#
#   ② **@namespace 改成 URL**
#      原来写的是 `unrival`（上游作者的标识）。上市场时这有两个问题：
#        · Greasy Fork 的 namespace 必须**唯一**；上游脚本也用 `unrival`，
#          同名同 namespace 会被判为重复脚本；
#        · Greasy Fork 要求 namespace 是 URL 或自有标识。
#      改成 `https://github.com/qianbkk/chaoxing-helper`。
#      ⚠️ **老用户不受影响**，两件事保证：
#        · **配置不丢**：GM 存储由 `@storageName unrivalxxt` 决定，
#          这一行**不动** ⇒ 27 项设置原样还在；
#        · **自动更新照旧**：脚本管理器是按 `@updateURL` 拉字节的，
#          与 namespace 无关 ⇒ 老用户装着的旧条目照样能升级到 v1.13.3。
#
#   ③ **补 @supportURL**（问题反馈地址）
#      两个市场都会显示它；用户遇到问题有地方提，我们也收得到线索。
#
#   ④ **@description 重写 + 加英文本地化**
#      · 中文描述压缩到 160 字以内（Greasy Fork 的描述框有长度限制），
#        并把**卖点前置**：免费题库多源打分 → AI 降级 → 字体自解密 →
#        完全免费开源 / 无广告 / 不上传数据 / Key 只存本机；
#      · 补 `@name:en` 与 `@description:en`（Tampermonkey / ScriptCat 的
#        本地化元数据写法，脚本猫 #8922 也是这么用的）⇒ 英文用户也能看懂。
#      · ⚠️ **描述里不许出现没实现的功能**（填空题、简答题、图片题、
#        考试自动交卷、手机端、多平台 —— 这些都没有，见 docs/竞品对标.md）。
#
#   ⑤ **@match 一条都不动**（⚠️ 更正我自己在对话里的一个说法）
#      我一度打算删掉 `*://*.ac.cn/*`（说它是「上游遗留、无依据」）。
#      查证后**证据不足**：无法证明 ac.cn 上的页面不是超星学习通，
#      删错会让用那个域名的学校**直接失效** ⇒ 宁可不删。
#      每一条 @match 的来源与验证状态，写在 docs/安装与自动更新.md §6，
#      有真机证据再收窄（不靠猜）。
#
#   【这一版不变的东西】
#     · 一个 GM 键都不改、一个控件 id 都不改（@storageName 也不动）；
#     · 一个字节的运行时逻辑都不改 ⇒ 行为与 v1.13.2 逐字等价。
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

if (-not $InPath) { throw "必须显式指定 -InPath（v1.13.3 接在 v1.13.2 之后）" }
if (-not $OutPath) {
    $OutPath = if ($Mode -eq 'debug') {
        Join-Path $root 'build\chaoxing-helper.debug.v1.13.3.js'
    } else {
        Join-Path $root 'build\chaoxing-helper.v1.13.3.js'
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

# 命中次数必须恰好等于 1
function Replace-Once([string]$t, [string]$old, [string]$new, [string]$label) {
    return Replace-N $t $old $new 1 $label
}

# ---------- 1) 版本号 ----------
if ($text.Contains('// @version      1.13.2-AI')) {
    $text = Replace-Once $text '// @version      1.13.2-AI' '// @version      1.13.3-AI' 'version'
} elseif (-not $text.Contains('// @version      1.13.3-AI')) {
    throw '版本号既不是 1.13.2-AI 也不是 1.13.3-AI'
}

# ---------- 2) @namespace：unrival → 本仓库 URL ----------
#   为什么改：Greasy Fork 的 namespace 必须唯一，上游脚本也用 `unrival`，
#   同名同 namespace 会被判重复；GF 还要求 namespace 是 URL。
#   为什么不影响老用户：@storageName 不动（配置不丢）、
#   更新靠 @updateURL 拉字节（与 namespace 无关）。
$text = Replace-Once $text ('// @namespace    unrival' + "`n") ('// @namespace    https://github.com/qianbkk/chaoxing-helper' + "`n") '@namespace 换成仓库 URL'

# ---------- 3) @icon：借用的超星 favicon → 自制图标 ----------
$oldIcon = '// @icon         http://pan-yz.chaoxing.com/favicon.ico'
$newIcon = '// @icon         https://gcore.jsdelivr.net/gh/qianbkk/chaoxing-helper@latest/src/assets/icon.png'
$text = Replace-Once $text $oldIcon $newIcon '@icon 换成自制图标'

# ---------- 4) 补 @supportURL ----------
$homeLine = '// @homepageURL  https://github.com/qianbkk/chaoxing-helper'
$text = Replace-Once $text $homeLine ($homeLine + "`n" + '// @supportURL  https://github.com/qianbkk/chaoxing-helper/issues') '补 @supportURL'

# ---------- 5) @description 重写 + 英文本地化 ----------
#   中文描述压到 160 字以内（Greasy Fork 描述框有长度上限），
#   卖点前置；⚠️ 不许写没实现的功能。
$oldDescLine = '// @description  超星学习通小助手（AI 版）：自动刷视频与文档、自动做章节测验/作业。章节测验先用免费题库作答（多源并发 + 打分匹配），查不到时才自动降级到 AI（OpenAI 兼容接口）；超星的加密字体自动解密，题干与选项都能正常识别。题库 Token、正确率门槛、翻章模式、AI 接口地址与密钥都可在面板配置。'
$newDescBlock = @(
    '// @description  超星学习通小助手（AI 版）：自动刷视频/文档，自动做章节测验与作业。章节测验先用免费题库作答（多源并发 + 打分匹配），查不到再自动降级到 AI（任何 OpenAI 兼容接口）；超星加密字体自动解密，题干与选项都能正常识别。完全免费开源：无广告、无挖矿、不上传任何数据，API Key 只存在你自己的浏览器里。全部设置在本页浮层，改完即生效。'
    '// @name:en      Chaoxing Learning Assistant (AI Edition)'
    '// @description:en  Auto-play videos/documents and auto-answer chapter quizzes and assignments on Chaoxing. Quizzes are answered by free question banks first (multi-source with similarity scoring) and fall back to AI (any OpenAI-compatible endpoint); Chaoxing encrypted fonts are decoded automatically. Free and open source: no ads, no mining, nothing is uploaded, and your API key never leaves your browser. Every setting lives in an in-page panel and applies instantly.'
) -join "`n"
$text = Replace-Once $text $oldDescLine $newDescBlock '@description 重写 + 英文本地化'

# ---------- 6) 安全网：元数据块必须符合上市场的要求 ----------
$mustMeta = @(
    '// @name          超星学习通小助手（AI 版）',
    '// @namespace    https://github.com/qianbkk/chaoxing-helper',
    '// @version      1.13.3-AI',
    '// @description  ',
    '// @author       qianbkk',
    '// @license      GPL-3.0-or-later',
    '// @homepageURL  https://github.com/qianbkk/chaoxing-helper',
    '// @supportURL  https://github.com/qianbkk/chaoxing-helper/issues',
    '// @icon         https://gcore.jsdelivr.net/gh/qianbkk/chaoxing-helper@latest/src/assets/icon.png',
    '// @storageName  unrivalxxt',
    '// @original-script https://scriptcat.org/script-show-page/878/',
    '// @original-author unrival',
    '// @original-license GPL-3.0-or-later'
)
foreach ($mm in $mustMeta) {
    if (-not $text.Contains($mm)) { throw "元数据缺少必需项: $mm" }
}
# 溯源三件套必须在（上游是 GPL-3.0，二次开发必须保留署名与许可）
if (-not $text.Contains('// @original-script')) { throw '缺少 @original-script（上游溯源）' }
# 借用别人 favicon 的那条必须消失
if ($text.Contains('// @icon         http://pan-yz.chaoxing.com/favicon.ico')) {
    throw '还在借用超星的 favicon 当图标'
}
# 上架红线：描述里不许出现未实现的功能
$forbiddenWords = @('填空题', '简答题', '主观题', '图片题', '自动交卷', '手机端', '智慧树', '知到')
foreach ($fw in $forbiddenWords) {
    if ($newDescBlock.Contains($fw)) { throw "描述里出现了未实现的能力: $fw" }
}
# @storageName 不许动（动了老用户配置全丢）
if (-not $text.Contains('// @storageName  unrivalxxt')) { throw '@storageName 被改了（老用户配置会丢）' }

# ---------- 7) 写出 ----------
[System.IO.File]::WriteAllText($OutPath, $text)
Write-Output ("patch-v1.13.3 完成: {0} -> {1}" -f $InPath, $OutPath)
