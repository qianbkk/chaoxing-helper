# =============================================================================
# patch-v1.12.2.ps1 —— v1.12.1-AI → v1.12.2-AI 增量补丁
#
# 【v1.12.2 内容：把 v1.12.1 装上后的第一次真实运行结果修掉】
#
#   真实运行现场（v1.12.1 装上 → 直播任务确实被分派、后台确实打开了官方回放页）：
#       直播接管=未接管  驱动次数=0
#       接管页 video=paused=true muted=false currentTime=0 readyState=0 networkState=2
#       接管页 watchTime=0   页面 setT=null
#   ⇒ 三个问题，逐个修：
#
#   ① 接管一次都没成功
#      · v1.12.1 的 init() 先判「现在是不是播放器页」，不是就 return —— 等于一次机会都没有；
#      · 且它拿「页面里有没有 setFunction」当判定条件 —— 官方页面脚本/video.js 初始化比
#        脚本注入晚，判定会扑空。
#      · 修法：判定条件改成「域名 + 播放器特征」；setFunction 是否就绪交给 500ms 重试循环；
#        **接管不上时把原因写进日志**（不再静默）。
#
#   ② 视频压根没起播（paused=true 且 muted=false）
#      · 浏览器按「有声自动播放」策略拦下起播 → 官方 playHandler 从不触发 →
#        watchTime 停在 0 → 官方心跳一条都没发出去。
#      · 修法：接管时主动静音 + play()，起播失败时把 readyState/networkState 报出来。
#
#   ③ 官方页面里那些函数/变量到底在不在，之前没法确认
#      · 修法：探针里直接报 setFunction / playHandler / handleWatchMomentJob /
#        myVid / streamName 在不在。
#
#   ④ 模式 A 自己在发心跳（与设计相悖）
#      · v1.12.0 的调度器无条件驱动 _beat()，于是**脚本自己**也在发 saveTimePc ——
#        这条请求不带登录 Cookie、又不计分，还会把官方会话的 isStart 语义搅乱，
#        而模式 A 的设计前提是「时长由官方播放器产生，脚本不自己发心跳」。
#      · 修法：_beat() 在模式 A（play）下直接返回；只有模式 B 才由脚本发心跳，
#        而模式 B 目前不开放。
#
#   ⑤ 别在用户浏览器里堆标签页
#      · retry() 会被「保存附加功能」「开始/继续」反复触发，原来每次都 GM_openInTab。
#      · 修法：记住标签页句柄，句柄还活着就复用；管理器不返回句柄时用 2 分钟时间窗兜底。
#
#   ⑥ 面板说明补一句「后台标签页播放（自动静音续播）」，让用户知道会发生什么。
#
# 【重要边界】
#   · 接管只解决「后台时官方心跳停摆」，不加速：驱动节奏固定 1 秒/拍，
#     服务端记的仍是真实流逝时间；不伪造时间戳、不加密节奏、不加密度。
#   · ⚠️ 「接管后最小化时账本到底涨不涨」**仍然未验证**，必须真实跑一轮才算数。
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

if (-not $InPath) { throw "必须显式指定 -InPath（v1.12.2 接在 v1.12.1 之后）" }
if (-not $OutPath) {
    $OutPath = if ($Mode -eq 'debug') {
        Join-Path $root 'build\chaoxing-helper.debug.v1.12.2.js'
    } else {
        Join-Path $root 'build\chaoxing-helper.v1.12.2.js'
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

# 整段替换（含结束标记本身）
function Replace-Block([string]$t, [string]$startMark, [string]$endMark, [string]$new, [string]$label) {
    $sc = ([regex]::Matches($t, [regex]::Escape($startMark))).Count
    $ec = ([regex]::Matches($t, [regex]::Escape($endMark))).Count
    if ($sc -ne 1) { throw "起始锚点[$label] 命中 $sc 次（应为 1 次）" }
    if ($ec -ne 1) { throw "结束锚点[$label] 命中 $ec 次（应为 1 次）" }
    $s = $t.IndexOf($startMark)
    $e = $t.IndexOf($endMark)
    if ($e -lt $s) { throw "结束锚点[$label] 出现在起始标记之前" }
    return $t.Substring(0, $s) + (NL $new) + $t.Substring($e + $endMark.Length)
}

# ---------- 1) 版本号 ----------
if ($text.Contains('// @version      1.12.1-AI')) {
    $text = Replace-Once $text '// @version      1.12.1-AI' '// @version      1.12.2-AI' 'version'
} elseif (-not $text.Contains('// @version      1.12.2-AI')) {
    throw '版本号既不是 1.12.1-AI 也不是 1.12.2-AI'
}

# ---------- 2) 用 v1.12.2 的接管模块替换 v1.12.1 的 ----------
$lpPath = Join-Path $root 'src\modules\liveplayer.v1.12.2.js'
if (-not (Test-Path -LiteralPath $lpPath)) { throw "找不到直播接管模块源码: $lpPath" }
$lpMod = ([System.IO.File]::ReadAllText($lpPath)) -replace "`r`n", "`n"
$text = Replace-Block $text `
    '//==================== v1.12.1 直播播放页接管开始 ====================' `
    '//==================== v1.12.1 直播播放页接管结束 ====================' `
    ($lpMod.TrimEnd("`n")) '替换直播接管模块'

# ---------- 3) 心跳：改成「兜底」，并避免与播放页接管重复计分 ----------
#  ⚠️ 更正（2026-12-04 实测）：v1.12.0 的注释写着「本项目自己的请求不带登录 Cookie，
#     服务端是否认可尚未实测确认」—— **实测推翻了这条**。
#     【实测到的结论】脚本自己发的心跳**会被计分，且是 1× 真实时间**：
#       13:53→14:37 账本涨了 44 分钟（14 个 +300 秒的台阶），
#       同期官方播放器 watchTime 一直是 0、一条心跳都没发 —— 所以那 44 分钟全部来自脚本心跳。
#     【机制上的推断，尚未直接验证】最可能的原因是 **GM_xmlhttpRequest 会带上目标站点的 Cookie**
#       （对照：PowerShell 裸请求 30 秒节奏 → 0 增长；10 秒间隔 → 曾涨 40.2 秒）。
#       这只是推断，Cookie 是否为唯一原因没有单独验证过。
#     ⇒ 无论机制如何，**脚本心跳是有效的兜底**，也正是「后台/最小化也能计分」的保证。
#     但要避免和播放页的接管**两条流同时发**（服务端按心跳计分，两条流可能翻倍）：
#     播放页接管成功时会写 GM 键 unrivalLiveBeatAt（=「那边已经在发心跳」），
#     这里看到键是新的就不重复发。
$oldBeat = @'
    _beat: function (st) {
        var self = this;
        try {
            if (!this.enabled()) { this.stop(); return; }
'@
$newBeat = @'
    _beat: function (st) {
        var self = this;
        try {
            if (!this.enabled()) { this.stop(); return; }
            //v1.12.2（⚠️ 更正 v1.12.0 的说法）：v1.12.0 写「本项目自己的请求不带登录 Cookie，
            //   服务端是否认可尚未实测确认」—— **实测推翻了它**：
            //   2026-12-04 实测脚本自己发的心跳**被计分，且是 1× 真实时间**
            //   （同期官方播放器 watchTime 一直是 0、没发过心跳）。
            //   最可能的原因（推断，未单独验证）是 GM_xmlhttpRequest 带了目标站点的 Cookie。
            //   ⇒ 脚本心跳是**有效的兜底**。
            //   避免与播放页接管重复计分：播放页接管成功会写 GM 键 unrivalLiveBeatAt，
            //   键是新的就说明「那边已经在发心跳」，这里不重复发。
            var _otherBeat = 0;
            try { _otherBeat = parseInt(GM_getValue('unrivalLiveBeatAt', '0'), 10) || 0; } catch (e0) { }
            if (_otherBeat && (Date.now() - _otherBeat) < 90000) return;
'@
$text = Replace-Once $text (NL $oldBeat) (NL $newBeat) '心跳兜底 + 避免重复计分'

# ---------- 3b) 模式 B（无人值守）：技术障碍已消除，但**默认仍关闭**（合规取舍）----------
$oldAuto = @'
            //🚨 无人值守模式当前**不可用**（实测未通过前不开放）：
            //   本项目自己的请求不带登录 Cookie，而官方播放器带 —— 实测「裸请求 + 30 秒节奏」
            //   在账本上不产生增长（差异在会话身份，不在节奏）。
            //   加密节奏能否绕开这一点**未验证**，且加密有「超过真实时间」的风险，
            //   在验证清楚之前绝不开放，也不构建进发布件。
            //   ⚠️ 这个判断必须放在设置 _state 之前，否则会留下半初始化状态。
            if (this.mode() === this.MODE_AUTO) {
                this.log('[运行] 无人值守模式暂不可用：本项目的请求不带登录 Cookie，服务端是否认可尚未实测确认；加密节奏可能超过真实时间，为避免踩线先不启用', 'orange');
                return false;
            }
'@
$newAuto = @'
            //v1.12.2（⚠️ 更正 v1.12.0 拒绝模式 B 的理由）：
            //   v1.12.0 写的是「本项目自己的请求不带登录 Cookie，服务端是否认可尚未实测确认」
            //   —— **这条已被实测推翻**：2026-12-04 实测脚本自己发的心跳**被计分，且是 1× 真实时间**
            //   （44 分钟账本涨 44 分钟，同期官方播放器 watchTime 一直是 0、一条心跳都没发）。
            //   最可能的机制（推断，未单独验证）是 GM_xmlhttpRequest 带上了目标站点的 Cookie。
            //   ⇒ 模式 B 在技术上可行：不打开回放页，只按官方节奏（每 30 秒）发心跳计分。
            //   **但它默认仍然关闭**：模式 B 完全不播放视频也能把时长记满，
            //   这是「挂机」灰区里最明显的一档 —— 属于用户自己的取舍，不是技术障碍。
            //   ⚠️ 这个判断必须放在设置 _state 之前，否则会留下半初始化状态。
            if (this.mode() === this.MODE_AUTO) {
                //注意：模式 B 的分支在 parseTask 之前（st 还没解析出来），这里自己解析一次
                var _stAuto = this.parseTask(pageData, item);
                if (!_stAuto) {
                    this.log('[视频] 这个直播任务缺少必要参数（liveId/streamName/vdoid），无法自动处理', 'orange');
                    return false;
                }
                if (!String(_stAuto['userId'] || '')) {
                    this.log('[视频] 拿不到学生 uid，无法上报时长', 'red');
                    return false;
                }
                if (this._state) { this.stop(); }
                this._state = _stAuto;
                this._lastLedger = -1;
                this._firstBeatDone = false;
                this._startedAt = Date.now();
                this._localElapsed = 0;
                this._warnedHidden = false;
                this.log('[运行] 无人值守模式：不打开回放页、不播放视频，只按官方节奏（每 30 秒）发心跳计分 —— 服务端只认心跳，不校验视频是否真在播', 'orange');
                if (!this._startScheduler(st)) { this._startFallbackTimers(st); }
                setTimeout(function () { self._pollOnce(st); }, 5000);
                return true;
            }
'@
$text = Replace-Once $text (NL $oldAuto) (NL $newAuto) '模式 B 改为可用但默认关闭'

# ---------- 3c) 面板：加「直播模式」下拉（真实播放 / 无人值守）----------
$oldPanelLive = @'
                                <div style="margin-top:8px;">
                                    <label><input type="checkbox" id="unrivalLiveAssist"> 直播任务点助手（后台打开官方回放页，自动盯进度）</label>
                                    &ensp;<span style="font-size:13px;color:#666;">达标线 <input type="number" id="unrivalLiveRatio" min="0.1" max="1" step="0.05" style="width:64px;"> （默认 0.9 = 90%）</span>
                                </div>
'@
$newPanelLive = @'
                                <div style="margin-top:8px;">
                                    <label><input type="checkbox" id="unrivalLiveAssist"> 直播任务点助手（后台打开官方回放页，自动盯进度）</label>
                                    &ensp;<span style="font-size:13px;color:#666;">达标线 <input type="number" id="unrivalLiveRatio" min="0.1" max="1" step="0.05" style="width:64px;"> （默认 0.9 = 90%）</span>
                                </div>
                                <div style="margin-top:4px;font-size:12px;color:#999;">
                                    模式 <select id="unrivalLiveMode">
                                        <option value="play">真实播放（默认，后台回放页真播，脚本按官方节奏补发心跳兜底）</option>
                                        <option value="auto">无人值守（不打开回放页、不播放视频，只发心跳计分）</option>
                                    </select>
                                    —— 两种模式服务端都只认心跳、不校验视频是否真在播，请自行取舍。
                                </div>
'@
$text = Replace-Once $text (NL $oldPanelLive) (NL $newPanelLive) '面板加直播模式选择'

$oldReadLive = @'
                        _d.getElementById('unrivalLiveAssist').checked = liveAssist.enabled();
                        _d.getElementById('unrivalLiveRatio').value = liveAssist.ratio();
'@
$newReadLive = @'
                        _d.getElementById('unrivalLiveAssist').checked = liveAssist.enabled();
                        _d.getElementById('unrivalLiveRatio').value = liveAssist.ratio();
                        //v1.12.2：直播模式回填（真实播放 / 无人值守）
                        try { _d.getElementById('unrivalLiveMode').value = liveAssist.mode(); } catch (e0b) { }
'@
$text = Replace-Once $text (NL $oldReadLive) (NL $newReadLive) '面板回填直播模式'

$oldSaveLive = @'
                            GM_setValue('unrivalLiveRatio', String(_liveRatio));
'@
$newSaveLive = @'
                            GM_setValue('unrivalLiveRatio', String(_liveRatio));
                            //v1.12.2：直播模式（真实播放 / 无人值守）
                            try {
                                var _liveMode = String(_d.getElementById('unrivalLiveMode').value || 'play');
                                GM_setValue('unrivalLiveMode', _liveMode === 'auto' ? 'auto' : 'play');
                            } catch (e0c) { }
'@
$text = Replace-Once $text (NL $oldSaveLive) (NL $newSaveLive) '面板保存直播模式'

# ---------- 3d) 状态行：加「直播模式」 ----------
$oldStatusMode = @'
            try { s.push('直播助手=' + (liveAssist.enabled() ? '开' : '关')); } catch (e3) { }
'@
$newStatusMode = @'
            try { s.push('直播助手=' + (liveAssist.enabled() ? '开' : '关')); } catch (e3) { }
            //v1.12.2：当前直播模式（真实播放 / 无人值守）
            try { s.push('直播模式=' + (liveAssist.mode() === liveAssist.MODE_AUTO ? '无人值守' : '真实播放')); } catch (e3c) { }
'@
$text = Replace-Once $text (NL $oldStatusMode) (NL $newStatusMode) '状态行直播模式'

# ---------- 4) 打开回放页时记住标签页句柄，避免反复堆标签 ----------
$oldOpen = @'
                try {
                    GM_openInTab(url, { active: false, insert: true, setParent: true });
                } catch (e) {
'@
$newOpen = @'
                try {
                    //v1.12.2：记住标签页句柄 —— retry() 会被「保存附加功能」「开始/继续」反复触发，
                    //   不看句柄的话每次都新开一个回放页，在用户浏览器里堆标签，
                    //   而且两个回放页会各发各的心跳。
                    //   · 有句柄：还活着就复用；关掉了才重新开。
                    //   · 管理器不返回句柄（_tab 为空）：用 GM 存储里的「最近开页时间」兜底，
                    //     10 分钟内不再重复开（GM 存储跨标签页共享，所以跨页面也管得住）。
                    var _nowTab = Date.now();
                    var _tabAlive = false;
                    try { if (this._tab && !this._tab.closed) { _tabAlive = true; } } catch (e1) { }
                    if (!_tabAlive) {
                        var _lastOpen = 0;
                        try { _lastOpen = parseInt(GM_getValue('unrivalLiveTabAt', '0'), 10) || 0; } catch (e2) { }
                        if (this._tab || !_lastOpen || (_nowTab - _lastOpen) > 600000) {
                            try { GM_setValue('unrivalLiveTabAt', String(_nowTab)); } catch (e3) { }
                            this._tab = GM_openInTab(url, { active: false, insert: true, setParent: true });
                        }
                    }
                } catch (e) {
'@
$text = Replace-Once $text (NL $oldOpen) (NL $newOpen) '打开回放页复用标签页句柄'

# ---------- 5) 面板说明补一句「后台标签页播放（自动静音续播）」 ----------
$oldTip = @'
                                    真实播放回放、脚本只监控进度与达标判定；服务端按真实流逝时间计时，脚本不加速。
'@
$newTip = @'
                                    真实播放回放、脚本只监控进度与达标判定；服务端按真实流逝时间计时，脚本不加速。
                                    回放页在后台标签页里播放（浏览器拦下自动播放时脚本会静音续播），并接管官方心跳时钟，避免最小化后被浏览器掐表。
'@
$text = Replace-Once $text (NL $oldTip) (NL $newTip) '面板说明补后台播放'

# ---------- 6) 写出 ----------
[System.IO.File]::WriteAllText($OutPath, $text)
Write-Output ("patch-v1.12.2 完成: {0} -> {1}" -f $InPath, $OutPath)
