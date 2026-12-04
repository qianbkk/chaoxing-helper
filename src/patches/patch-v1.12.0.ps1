# =============================================================================
# patch-v1.12.0.ps1 —— v1.11.8-AI → v1.12.0-AI 增量补丁
#
# 【v1.12.0 内容：直播任务点支持】
#
#   ① 新增「直播任务点助手」模块（src/modules/live.v1.12.0.js）
#      · 识别 type=live 的任务点（此前一律判为「未支持的任务」，脚本停下等人工）；
#      · 在后台标签页打开官方回放页（不抢前台）；
#      · 轮询 liveinfo 读服务端账本（playbackTimelong），按 90% 门槛判定完成；
#      · 日志同时报出「服务端已计」与「本地计时」，**以服务端账本为准**。
#
#   ② 调试命令通道新增 `liveprobe`：读当前页面的
#      video.paused / currentTime / duration / muted / visibilityState
#      与页面内 watchTime、setT（心跳定时器句柄）。
#      —— 这是查「播放器到底停没停、后台心跳还在不在」的唯一手段，
#         靠肉眼看播放器会误判（画面在动 ≠ 心跳在发）。
#
#   ③ 面板「附加功能」里加「直播任务点助手」开关（默认关闭）。
#
#   ④ 直播模式的判定逻辑放在 liveAssist 里，不在补丁里写业务逻辑。
#
# 【重要边界 —— 别把这一版当成「秒过直播」】
#   · 服务端只在收到心跳时计分，且按**真实流逝时间**记账，
#     脚本不跳跃时间、不伪造时间戳、不加密心跳节奏；
#   · 「无人值守」模式（脚本自己发心跳）**当前不开放**：
#     本项目自己的请求不带登录 Cookie，服务端是否同样认可尚未验证，
#     在验证通过前不构建进发布件（见 liveAssist.start 的 MODE_AUTO 分支）。
#
# 【改产出文件前必须先改本脚本 —— dist/ 是构建出来的，不手改】
#
# 用法：
#   pwsh -File src/patches/patch-v1.12.0.ps1 -Mode official -InPath <v1.11.8 产物>
#   pwsh -File src/patches/patch-v1.12.0.ps1 -Mode debug   -InPath <v1.11.8 调试产物>
# =============================================================================
param(
    [ValidateSet('official', 'debug')]
    [string]$Mode = 'official',
    [string]$InPath,
    [string]$OutPath
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)   # src/patches → src → 仓库根

if (-not $InPath) { throw "必须显式指定 -InPath（v1.12.0 接在 v1.11.8 之后）" }
if (-not $OutPath) {
    $OutPath = if ($Mode -eq 'debug') {
        Join-Path $root 'build\chaoxing-helper.debug.v1.12.0.js'
    } else {
        Join-Path $root 'build\chaoxing-helper.v1.12.0.js'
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

# 整段替换：按「起始标记 → 结束标记」区间定位
function Replace-Between([string]$t, [string]$startMark, [string]$endMark, [string]$new, [string]$label) {
    $sc = ([regex]::Matches($t, [regex]::Escape($startMark))).Count
    $ec = ([regex]::Matches($t, [regex]::Escape($endMark))).Count
    if ($sc -ne 1) { throw "起始锚点[$label] 命中 $sc 次（应为 1 次）" }
    if ($ec -ne 1) { throw "结束锚点[$label] 命中 $ec 次（应为 1 次）" }
    $s = $t.IndexOf($startMark)
    $e = $t.IndexOf($endMark)
    if ($e -le $s) { throw "结束锚点[$label] 出现在起始标记之前" }
    return $t.Substring(0, $s) + (NL $new) + $t.Substring($e)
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
if ($text.Contains('// @version      1.11.8-AI')) {
    $text = Replace-Once $text '// @version      1.11.8-AI' '// @version      1.12.0-AI' 'version'
} elseif (-not $text.Contains('// @version      1.12.0-AI')) {
    throw '版本号既不是 1.11.8-AI 也不是 1.12.0-AI'
}

# ---------- 2) 注入「直播任务点助手」模块 ----------
$livePath = Join-Path $root 'src\modules\live.v1.12.0.js'
if (-not (Test-Path -LiteralPath $livePath)) { throw "找不到直播模块源码: $livePath" }
$liveMod = ([System.IO.File]::ReadAllText($livePath)) -replace "`r`n", "`n"
$injectAnchor = '    //==================== v1.8 翻章模式存储隔离开始 ===================='
$text = Replace-Once $text $injectAnchor ($liveMod.TrimEnd("`n") + "`n" + $injectAnchor) '注入直播模块'

# ---------- 3) 调试命令通道：新增 liveprobe ----------
$oldCmd = @'
                    case 'help':
                        this.say('可用命令：pause / resume / status / reload / goto <chapterId> / set <key> <val> / log <text> / dump / help');
                        break;
'@
$newCmd = @'
                    case 'liveprobe':
                        //v1.12.0：读直播播放器的真实状态
                        //（画面在动 ≠ 心跳在发，必须读 paused / currentTime / watchTime）
                        try {
                            this.say('命令 liveprobe：\n' + liveAssist.probe());
                        } catch (e3) {
                            this.say('命令 liveprobe 执行异常：' + (e3 && e3.message ? e3.message : e3));
                        }
                        break;
                    case 'help':
                        this.say('可用命令：pause / resume / status / reload / goto <chapterId> / set <key> <val> / log <text> / dump / liveprobe / help');
                        break;
'@
$text = Replace-Once $text (NL $oldCmd) (NL $newCmd) '调试命令 liveprobe'

# ---------- 4) 面板：加「直播任务点助手」开关（默认关闭） ----------
$oldPanel = @'
                                <div style="margin-top:4px;font-size:12px;color:#999;">
                                    往下滚会加载出后续内容，助手会一直读到加载不出来为止；全程只滚动，不发任何完成上报请求。
                                </div>
'@
$newPanel = @'
                                <div style="margin-top:4px;font-size:12px;color:#999;">
                                    往下滚会加载出后续内容，助手会一直读到加载不出来为止；全程只滚动，不发任何完成上报请求。
                                </div>
                                <div style="margin-top:8px;">
                                    <label><input type="checkbox" id="unrivalLiveAssist"> 直播任务点助手（后台打开官方回放页，自动盯进度）</label>
                                    &ensp;<span style="font-size:13px;color:#666;">达标线 <input type="number" id="unrivalLiveRatio" min="0.1" max="1" step="0.05" style="width:64px;"> （默认 0.9 = 90%）</span>
                                </div>
                                <div style="margin-top:4px;font-size:12px;color:#999;">
                                    真实播放回放、脚本只监控进度与达标判定；服务端按真实流逝时间计时，脚本不加速。
                                </div>
'@
$text = Replace-Once $text (NL $oldPanel) (NL $newPanel) '面板直播开关'

# ---------- 5) 面板：读回开关状态 ----------
$oldRead = @'
                    _d.getElementById('unrivalReadAssist').checked = readAssist.enabled();
                    _d.getElementById('unrivalReadSpeed').value = readAssist.speed();
'@
$newRead = @'
                    _d.getElementById('unrivalReadAssist').checked = readAssist.enabled();
                    _d.getElementById('unrivalReadSpeed').value = readAssist.speed();
                    //v1.12.0：直播任务点助手开关与达标线
                    try {
                        _d.getElementById('unrivalLiveAssist').checked = liveAssist.enabled();
                        _d.getElementById('unrivalLiveRatio').value = liveAssist.ratio();
                    } catch (e0) { }
'@
$text = Replace-Once $text (NL $oldRead) (NL $newRead) '面板读直播开关'

# ---------- 6) 面板：保存开关状态 ----------
$oldSave = @'
                        GM_setValue('unrivalReadSpeed', String(_readSpeed));
'@
$newSave = @'
                        GM_setValue('unrivalReadSpeed', String(_readSpeed));
                        //v1.12.0：直播任务点助手一起存（默认关闭）
                        try {
                            var _liveOn = !!_d.getElementById('unrivalLiveAssist').checked;
                            GM_setValue('unrivalLiveAssist', _liveOn ? '1' : '0');
                            var _liveRatio = parseFloat(_d.getElementById('unrivalLiveRatio').value);
                            if (isNaN(_liveRatio) || _liveRatio <= 0) _liveRatio = 0.9;
                            if (_liveRatio > 1) _liveRatio = 1;
                            GM_setValue('unrivalLiveRatio', String(_liveRatio));
                            if (_liveOn) on.push('直播任务点');
                        } catch (e0) { }
'@
$text = Replace-Once $text (NL $oldSave) (NL $newSave) '面板保存直播开关'

# ---------- 7) 面板就绪检查：把直播开关加进元素齐全的判定 ----------
$oldReady = @'
                if (_d.getElementById('unrivalRate') && _d.getElementById('updateRateButton') && _d
                    .getElementById('reviewModeButton') && _d.getElementById('autoDoWorkButton') && _d
'@
$newReady = @'
                if (_d.getElementById('unrivalLiveAssist') && _d.getElementById('unrivalRate') && _d.getElementById('updateRateButton') && _d
                    .getElementById('reviewModeButton') && _d.getElementById('autoDoWorkButton') && _d
'@
$text = Replace-Once $text (NL $oldReady) (NL $newReady) '面板就绪判定'

# ---------- 8) 任务分派：把 live 类型接进来 ----------
$oldDispatch = @'
            } else {
                //v1.6：未支持的任务类型（直播/阅读等）——把类型打出来，并停下等人工处理，
                //      绝不能悄悄把还有任务点的章节跳过去。
'@
$newDispatch = @'
            } else if (item['type'] == 'live') {
                //v1.12.0：直播任务点 —— 交给直播助手（后台打开官方回放页 + 盯服务端账本）
                try {
                    var _liveStarted = liveAssist.start(pageData, item);
                    if (_liveStarted) {
                        missionList['m' + item['jobid']] = {
                            'type': 'live',
                            'jobid': item['jobid'],
                            'name': item['property']['name'] || item['property']['title'] || '直播',
                            'done': false,
                            'running': true
                        };
                        _d.getElementById('joblist').innerHTML += `
                            <div class="panel panel-default">
                                <div class="panel-body">
                                    ` + '[直播]' + (item['property']['name'] || item['property']['title'] || '直播') + `
                                </div>
                            </div>`
                        continue;
                    }
                } catch (e1) { console.log(e1); }
                //直播助手没能接管 → 落回「未支持」处理（停下等人工，绝不静默跳过）
            } else {
                //v1.6：未支持的任务类型（阅读等）——把类型打出来，并停下等人工处理，
                //      绝不能悄悄把还有任务点的章节跳过去。
'@
$text = Replace-Once $text (NL $oldDispatch) (NL $newDispatch) '任务分派 live 分支'

# ---------- 9) 状态行：加上直播助手开关 ----------
$oldStatus = @'
            try { s.push('阅读助手=' + (readAssist.enabled() ? '开' : '关')); } catch (e2) { }
'@
$newStatus = @'
            try { s.push('阅读助手=' + (readAssist.enabled() ? '开' : '关')); } catch (e2) { }
            try { s.push('直播助手=' + (liveAssist.enabled() ? '开' : '关')); } catch (e3) { }
'@
$text = Replace-Once $text (NL $oldStatus) (NL $newStatus) '状态行直播助手'

# ---------- 10) 写出 ----------
[System.IO.File]::WriteAllText($OutPath, $text)
Write-Output ("patch-v1.12.0 完成: {0} -> {1}" -f $InPath, $OutPath)
