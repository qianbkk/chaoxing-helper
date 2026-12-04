# =============================================================================
# patch-v1.12.1.ps1 —— v1.12.0-AI → v1.12.1-AI 增量补丁
#
# 【v1.12.1 内容：让「最小化也能计时」真正成立 + 修掉 v1.12.0 的两个真 bug】
#
#   ① 新增「直播播放页接管」模块（src/modules/liveplayer.v1.12.1.js）
#      · 官方回放页的心跳是它**自己页面里的 1 秒定时器**发的
#        （setInterval(setFunction,1000) → watchTime 每涨 1 走一拍，
#          watchTime==1 发 isStart=0、watchTime%30==0 发 isStart=1）。
#        Chrome 会掐后台标签页的定时器 → watchTime 不涨 → 心跳发不出去 →
#        服务端账本不涨。本机实测：窗口可见 +30000 ms/30 秒，最小化 +0。
#      · v1.12.1 **只换时钟，不自己造请求**：
#        用媒体时钟（video 的 timeupdate 事件，媒体管线驱动，不受后台节流影响）
#        + Worker 时钟（兜底）按 1 秒一拍调用**官方自己的** setFunction()；
#        请求参数、Cookie、节奏全部沿用官方逻辑。
#      · 页面被切后台后若播放器自己暂停了 → 静音续播（visibilitychange → play()）。
#      · **只在视频真的在播时驱动**（!paused && !ended && readyState>=2）：
#        没在播就不发心跳 —— 不给「没看」的时间发上报。
#      · 本模块**不新增任何 GM_xmlhttpRequest**。
#
#   ② 修 v1.12.0 的两个 bug（都是「用户看不到反应」的原因）：
#      · **面板状态文字里永远没有「直播任务点」**：
#        v1.12.0 把 `on.push('直播任务点')` 写在基线代码那句 `var on = [];` **之前**，
#        数组被重新声明 → push 被清空 → 状态文字与保存日志都只写「阅读助手」。
#        v1.12.1 把 push 挪到 `var on = [];` 之后。
#      · **开关没开时一声不吭**：liveAssist.start() 在开关关闭时直接 return false，
#        不打任何日志 → 用户只看到任务列表写着「未支持的任务（live）」。
#        v1.12.1 包了一层：开关没开就说明原因并把任务记下来；
#        面板保存开关后、点「开始/继续」时都会调 liveAssist.retry() 重新接管，
#        **不必再重载整页**。
#
#   ③ 状态行加「直播接管=已接管/未接管」，方便一眼看出接管有没有生效。
#
# 【重要边界 —— 别把这一版当成「秒过直播」】
#   · 接管只解决「浏览器掐表」，不加速：驱动节奏固定 1 秒/拍，
#     服务端记的仍是真实流逝时间；不伪造时间戳、不加密节奏、不加密度。
#   · 视频是真的在解码播放 —— 这是「让官方播放器在后台继续正常计时」，
#     不是「不看也能计时」。后者（无人值守模式 B）仍然不开放。
#   · 若官方改版换掉函数名，接管会自动失效并退回「不驱动」，日志会说明原因。
#
# 【改产出文件前必须先改本脚本 —— dist/ 是构建出来的，不手改】
#
# 用法：
#   pwsh -File src/patches/patch-v1.12.1.ps1 -Mode official -InPath <v1.12.0 产物>
#   pwsh -File src/patches/patch-v1.12.1.ps1 -Mode debug   -InPath <v1.12.0 调试产物>
# =============================================================================
param(
    [ValidateSet('official', 'debug')]
    [string]$Mode = 'official',
    [string]$InPath,
    [string]$OutPath
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)   # src/patches → src → 仓库根

if (-not $InPath) { throw "必须显式指定 -InPath（v1.12.1 接在 v1.12.0 之后）" }
if (-not $OutPath) {
    $OutPath = if ($Mode -eq 'debug') {
        Join-Path $root 'build\chaoxing-helper.debug.v1.12.1.js'
    } else {
        Join-Path $root 'build\chaoxing-helper.v1.12.1.js'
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

# ---------- 1) 版本号 ----------
if ($text.Contains('// @version      1.12.0-AI')) {
    $text = Replace-Once $text '// @version      1.12.0-AI' '// @version      1.12.1-AI' 'version'
} elseif (-not $text.Contains('// @version      1.12.1-AI')) {
    throw '版本号既不是 1.12.0-AI 也不是 1.12.1-AI'
}

# ---------- 2) 注入「直播播放页接管」模块 ----------
$lpPath = Join-Path $root 'src\modules\liveplayer.v1.12.1.js'
if (-not (Test-Path -LiteralPath $lpPath)) { throw "找不到直播接管模块源码: $lpPath" }
$lpMod = ([System.IO.File]::ReadAllText($lpPath)) -replace "`r`n", "`n"
$injectAnchor = '//==================== v1.12.0 直播任务点助手结束 ===================='
$text = Replace-Once $text $injectAnchor ($injectAnchor + "`n" + $lpMod.TrimEnd("`n")) '注入直播接管模块'

# ---------- 3) 面板保存：去掉被清空的 push，改成「存完立刻接管」 ----------
$oldSave = @'
                            GM_setValue('unrivalLiveRatio', String(_liveRatio));
                            if (_liveOn) on.push('直播任务点');
                        } catch (e0) { }
'@
$newSave = @'
                            GM_setValue('unrivalLiveRatio', String(_liveRatio));
                            //v1.12.1：v1.12.0 在这里 on.push('直播任务点')，
                            //   但基线代码后面还有一句 `var on = [];` 会把数组整个重建 → push 被清空，
                            //   状态文字与保存日志里就永远只剩「阅读助手」。
                            //   v1.12.1：这里只负责存开关 + 立刻重新接管本章的直播任务点；
                            //   「直播任务点」这几个字挪到 on 数组真正被使用之前再 push（见下面第 4 步）。
                            try { liveAssist.retry(); } catch (e0b) { }
                        } catch (e0) { }
'@
$text = Replace-Once $text (NL $oldSave) (NL $newSave) '面板保存直播开关'

# ---------- 4) 面板状态文字：把「直播任务点」push 到 on 数组初始化之后 ----------
$oldLabel = @'
                        if (extras.cfg.keep) on.push('任务页保活');
'@
$newLabel = @'
                        if (extras.cfg.keep) on.push('任务页保活');
                        //v1.12.1：必须在 var on = []; 之后 push，否则会被清空
                        if (typeof _liveOn !== 'undefined' && _liveOn) on.push('直播任务点');
'@
$text = Replace-Once $text (NL $oldLabel) (NL $newLabel) '面板状态文字直播标签'

# ---------- 5) 「开始/继续」：顺带把直播任务点接管回来 ----------
$oldStart = @'
                        pauseCtl.set(false);
                        _syncPauseUI();
                        // 恢复时把「翻章模式」下拉框同步回存储里的真实设置
'@
$newStart = @'
                        pauseCtl.set(false);
                        _syncPauseUI();
                        //v1.12.1：恢复运行时顺带把本章的直播任务点接回来
                        //   （开关是在页面枚举之后才打开的，不重试就永远轮不到它）
                        try { liveAssist.retry(); } catch (e9) { }
                        // 恢复时把「翻章模式」下拉框同步回存储里的真实设置
'@
$text = Replace-Once $text (NL $oldStart) (NL $newStart) '开始/继续时重试直播任务'

# ---------- 6) 状态行：加「直播接管」 ----------
$oldStatus = @'
            try { s.push('直播助手=' + (liveAssist.enabled() ? '开' : '关')); } catch (e3) { }
'@
$newStatus = @'
            try { s.push('直播助手=' + (liveAssist.enabled() ? '开' : '关')); } catch (e3) { }
            //v1.12.1：一眼看出「播放页接管」有没有生效
            try { s.push('直播接管=' + (typeof livePlayer !== 'undefined' && livePlayer && livePlayer._armed ? '已接管' : '未接管')); } catch (e3b) { }
'@
$text = Replace-Once $text (NL $oldStatus) (NL $newStatus) '状态行直播接管'

# ---------- 7) 写出 ----------
[System.IO.File]::WriteAllText($OutPath, $text)
Write-Output ("patch-v1.12.1 完成: {0} -> {1}" -f $InPath, $OutPath)
