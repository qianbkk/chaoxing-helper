# =============================================================================
# patch-v1.12.9.ps1 —— v1.12.8-AI → v1.12.9-AI 增量补丁
#
# 【v1.12.9 内容：把「AI 不通」这件事变得看得见 + 可配置】
#
#   起因（2026-12-20 第 4 轮真机复测：v1.12.8 装在 ScriptCat 里跑）：
#     H. **「AI 答不上」的真实原因只在服务端，日志却什么都不说** ——
#        那次 MiniMax 返回的是 **HTTP 429 / 错误码 2056「已达到 Token Plan 用量上限」**
#        （账号额度用尽；不是网络断、不是脚本坏、不是模型名错）。
#        但考试端日志只写「未能作答」四个字 —— 失败原因在 write() 里被丢掉了。
#        ⇒ 考试端模块把**状态码 + 服务端文案**一路透传到日志。
#     I. **AI 不可用时的兜底会覆盖已答对的题** ——
#        旧兜底是「只选第一项」：在「强制重答」开启时会把服务端已有的正确答案覆盖掉；
#        多选更糟 —— 多勾一个错项就是 0 分（超星多选错选直接 0 分）。
#        ⇒ 兜底策略**做成面板可配**（GM 键 unrivalAiFallback）：
#          'keep'（默认）= 不作答、保留原答案；'first' = 旧行为（只选第一项）。
#     J. **AI 接口只支持一套配置** —— 用户手里可能有多套 Key / 多家服务，
#        换一套就得把面板里的值全改一遍，改错了旧的也找不回来。
#        ⇒ 面板支持**多供应商**：可保存多套（名称 + Base URL + 模型 + Key），
#          下拉切换当前生效的那一套；老的三个 GM 键继续写、继续读（兼容老用户）。
#
#   本补丁做六件事：
#     ① 版本号 1.12.8-AI → 1.12.9-AI。
#     ② 考试端模块**整段替换**（src/modules/exam.v1.12.9.js）：上面 H/I 两处。
#     ③ 插入**多供应商管理器 aiProv**，aiState / aiReload 改成「优先取当前供应商」。
#     ④ 面板「答题设置 · AI 接口」整块替换成多供应商 UI，并接上保存 / 切换 / 新增 / 删除。
#     ⑤ 面板「附加功能」加「AI 不可用时的兜底策略」下拉（默认保留原答案），
#        并顺手修掉「附加功能状态文案载入时不回填」的小毛病。
#     ⑥ （2026-12-20 第 5 轮真机复核，v1.12.9 装进 ScriptCat 后点面板查出来的两处漏网）
#        · 面板「测试连通性」失败时只写「HTTP 429」，**服务端那句「Token Plan 用量上限 (2056)」**
#          看不到 —— 而这正是用户排查时最先点的地方 ⇒ 复用 aiErrorText() 把文案带出来。
#        · 载入时的「附加功能状态」清单**漏了三项**（考试页探针 / 阅读助手 / 直播任务点），
#          与「保存附加功能」时写的那一份对不上 ⇒ 两处清单改成完全一致。
#
#   【不变的东西（有测试盯着，不许顺手改）】
#     · **仍然只作答、不自动交卷**（tests/v125-module.test.js 第 12 节 + 本补丁安全网）。
#     · 探针仍然**只读**：不点、不请求（默认关闭 unrivalExExamProbe）。
#     · 三个只读页（交卷页 / 试卷详情页 / 考试说明页）仍然一律不识别。
#     · 「下一步」按钮仍然**不点**。
#     · 「强制重答」开关仍然**默认关闭**（老用户升级后行为不变）。
#     · 题库与 AI 的设置仍然**分成两块、各存各的**（saveCtButton / saveAiButton）。
#     · **密钥绝不进源码**：面板里的 Key 只写进 ScriptCat 存储。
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

if (-not $InPath) { throw "必须显式指定 -InPath（v1.12.9 接在 v1.12.8 之后）" }
if (-not $OutPath) {
    $OutPath = if ($Mode -eq 'debug') {
        Join-Path $root 'build\chaoxing-helper.debug.v1.12.9.js'
    } else {
        Join-Path $root 'build\chaoxing-helper.v1.12.9.js'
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
if ($text.Contains('// @version      1.12.8-AI')) {
    $text = Replace-Once $text '// @version      1.12.8-AI' '// @version      1.12.9-AI' 'version'
} elseif (-not $text.Contains('// @version      1.12.9-AI')) {
    throw '版本号既不是 1.12.8-AI 也不是 1.12.9-AI'
}

# ---------- 2) 考试端模块整段替换 ----------
$modPath = Join-Path $root 'src\modules\exam.v1.12.9.js'
if (-not (Test-Path -LiteralPath $modPath)) { throw "找不到考试端模块源码: $modPath" }
$mod = ([System.IO.File]::ReadAllText($modPath)) -replace "`r`n", "`n"

$oldStart = '//==================== v1.12.8 考试端（面板可控 + 预览页停手）开始 ===================='
$oldEnd = '//==================== v1.12.8 考试端（面板可控 + 预览页停手）结束 ===================='
$newEnd = '//==================== v1.12.9 考试端（失败原因可见 + 兜底可配）结束 ===================='

# 新的模块文件自带首尾标记；这里去掉尾部标记（下面会把结束标记补回去）
if (-not $mod.Contains($newEnd)) { throw "模块源码里找不到结束标记：$newEnd" }
$mod = $mod.Replace($newEnd, '').TrimEnd("`n")

$sc = ([regex]::Matches($text, [regex]::Escape($oldStart))).Count
$ec = ([regex]::Matches($text, [regex]::Escape($oldEnd))).Count
if ($sc -lt 1) { throw "起始锚点[考试端模块整段替换] 命中 $sc 次（至少应有 1 次）" }
if ($ec -ne 1) { throw "结束锚点[考试端模块整段替换] 命中 $ec 次（应为 1 次）" }
# 旧模块的**起始标记在文件里出现两次**（文件头一次、模块正文前一次）——
# 所以从**第一次**出现开始替换（连旧文件头一起换掉），到结束标记之前为止。
$s = $text.IndexOf($oldStart)
$e = $text.IndexOf($oldEnd, $s)
if ($e -lt $s) { throw '结束锚点出现在起始标记之前' }
$text = $text.Substring(0, $s) + (NL $mod) + "`n" + $newEnd + $text.Substring($e + $oldEnd.Length)

# 安全网：替换后必须还有 v1.12.9 的结束标记，且旧标记不能残留
if (-not $text.Contains($newEnd)) { throw '替换后没找到 v1.12.9 的结束标记' }
if ($text.Contains($oldStart)) { throw '替换后还残留 v1.12.8 的起始标记' }
if ($text.Contains($oldEnd)) { throw '替换后还残留 v1.12.8 的结束标记' }

# ---------- 3) 多供应商管理器（插在 AI 模块标记之后 ⇒ 老的 AI 模块单测切片也带上它）----------
$oldAiHead = @'
    //==================== v1.1 AI 答题模块 ====================
'@
$newAiHead = @'
    //==================== v1.1 AI 答题模块 ====================
    //==================== v1.12.9 多 AI 供应商 ====================
    //  【为什么做】用户手里可能有多套 Key / 多家服务（MiniMax、DeepSeek、本机 CLIProxyAPI…），
    //  旧面板只有一套「Base URL / 模型 / Key」，换一套就得全改一遍，改错了旧的也找不回来。
    //  ⇒ 面板可保存多套供应商，下拉切换当前生效的那一套。
    //  【兼容】老的三个 GM 键（unrivalAiBaseUrl / unrivalAiModel / unrivalAiKey）继续写、继续读：
    //  保存时同步写入当前供应商的值 ⇒ 旧版本脚本、别的工具读到的仍是同一套。
    //  【密钥纪律】Key 只存在本机 ScriptCat 存储里，**不进源码、不进文档**。
    var aiProv = {
        KEY: 'unrivalAiProviders',        // JSON: [{id, name, baseUrl, model, key}]
        ACTIVE: 'unrivalAiProviderActive', // 当前生效的供应商 id
        list: function () {
            try {
                var raw = GM_getValue(this.KEY, '');
                var arr = raw ? JSON.parse(raw) : [];
                if (arr && arr.length) return arr;
            } catch (e) { }
            return [];
        },
        save: function (arr) {
            try { GM_setValue(this.KEY, JSON.stringify(arr || [])); } catch (e) { }
        },
        activeId: function () {
            try { return String(GM_getValue(this.ACTIVE, '') || ''); } catch (e) { return ''; }
        },
        setActive: function (id) {
            try { GM_setValue(this.ACTIVE, String(id || '')); } catch (e) { }
        },
        //当前生效的那一套（列表为空 ⇒ null ⇒ 退回老键）
        current: function () {
            var arr = this.list();
            if (!arr.length) return null;
            var id = this.activeId();
            for (var i = 0; i < arr.length; i++) {
                if (String(arr[i].id) === id) return arr[i];
            }
            return arr[0];
        },
        byId: function (id) {
            var arr = this.list();
            for (var i = 0; i < arr.length; i++) {
                if (String(arr[i].id) === String(id)) return arr[i];
            }
            return null;
        },
        newId: function () {
            return 'p' + (new Date()).getTime().toString(36);
        },
        //把老键里那套配置收编成第一个供应商（只在列表为空时做一次）
        adoptLegacy: function () {
            var arr = this.list();
            if (arr.length) return arr;
            var b = '', m = '', k = '';
            try {
                b = String(GM_getValue('unrivalAiBaseUrl', '') || '').trim();
                m = String(GM_getValue('unrivalAiModel', '') || '').trim();
                k = String(GM_getValue('unrivalAiKey', '') || '').trim();
            } catch (e) { }
            if (!b && !m && !k) return arr;
            arr = [{ id: 'p1', name: '默认', baseUrl: b, model: m, key: k }];
            this.save(arr);
            this.setActive('p1');
            return arr;
        }
    };
'@
$text = Replace-Once $text (NL $oldAiHead.TrimEnd("`n")) (NL $newAiHead.TrimEnd("`n")) '插入多供应商管理器'

# ---------- 4) aiState / aiReload：优先取当前生效的供应商 ----------
$oldAiState = @'
    var aiState = {
        enable: (aiEnable == 1) && (GM_getValue('unrivalAiEnable', '1') == '1'),
        baseUrl: (GM_getValue('unrivalAiBaseUrl', '') || aiBaseUrl || '').toString().trim(),
        model: (GM_getValue('unrivalAiModel', '') || aiModel || '').toString().trim(),
        key: (GM_getValue('unrivalAiKey', '') || aiKey || '').toString().trim(),
        timeout: aiTimeout,
'@
$newAiState = @'
    //v1.12.9：AI 配置**优先取当前生效的供应商**（没有供应商时才退回老键）
    var _aiProvNow = aiProv.current();
    var aiState = {
        enable: (aiEnable == 1) && (GM_getValue('unrivalAiEnable', '1') == '1'),
        baseUrl: ((_aiProvNow && _aiProvNow.baseUrl) || (GM_getValue('unrivalAiBaseUrl', '') || aiBaseUrl || '')).toString().trim(),
        model: ((_aiProvNow && _aiProvNow.model) || (GM_getValue('unrivalAiModel', '') || aiModel || '')).toString().trim(),
        key: ((_aiProvNow && _aiProvNow.key) || (GM_getValue('unrivalAiKey', '') || aiKey || '')).toString().trim(),
        providerId: _aiProvNow ? String(_aiProvNow.id) : '',
        providerName: _aiProvNow ? String(_aiProvNow.name || '') : '',
        timeout: aiTimeout,
'@
$text = Replace-Once $text (NL $oldAiState.TrimEnd("`n")) (NL $newAiState.TrimEnd("`n")) 'aiState 走多供应商'

$oldAiReload = @'
    var aiReload = function () {
        aiState.enable = (aiEnable == 1) && (GM_getValue('unrivalAiEnable', '1') == '1');
        aiState.baseUrl = (GM_getValue('unrivalAiBaseUrl', '') || aiBaseUrl || '').toString().trim();
        aiState.model = (GM_getValue('unrivalAiModel', '') || aiModel || '').toString().trim();
        aiState.key = (GM_getValue('unrivalAiKey', '') || aiKey || '').toString().trim();
'@
$newAiReload = @'
    var aiReload = function () {
        //v1.12.9：优先用当前生效的供应商；没有供应商才退回老键
        var _p = aiProv.current();
        aiState.enable = (aiEnable == 1) && (GM_getValue('unrivalAiEnable', '1') == '1');
        aiState.baseUrl = ((_p && _p.baseUrl) || (GM_getValue('unrivalAiBaseUrl', '') || aiBaseUrl || '')).toString().trim();
        aiState.model = ((_p && _p.model) || (GM_getValue('unrivalAiModel', '') || aiModel || '')).toString().trim();
        aiState.key = ((_p && _p.key) || (GM_getValue('unrivalAiKey', '') || aiKey || '')).toString().trim();
        aiState.providerId = _p ? String(_p.id) : '';
        aiState.providerName = _p ? String(_p.name || '') : '';
'@
$text = Replace-Once $text (NL $oldAiReload.TrimEnd("`n")) (NL $newAiReload.TrimEnd("`n")) 'aiReload 走多供应商'

$oldStatus = "                st.innerHTML = (aiState.baseUrl && aiState.model && aiState.key) ? ('已配置：' + aiState.model + ' @ ' + aiState.baseUrl) : '未配置（退回纯题库模式）';"
$newStatus = @'
                var _pfx = aiState.providerName ? ('当前供应商「' + aiState.providerName + '」：') : '';
                st.innerHTML = (aiState.baseUrl && aiState.model && aiState.key) ? (_pfx + '已配置：' + aiState.model + ' @ ' + aiState.baseUrl) : (_pfx + '未配置（退回纯题库模式）');
'@
$text = Replace-Once $text $oldStatus (NL $newStatus.TrimEnd("`n")) 'AI 状态文案带供应商名'

# ---------- 5) 面板「答题设置 · AI 接口」整块替换（多供应商 UI）----------
$oldAiPanel = @'
                        <div class="panel panel-info" id="aiPanel">
                            <div class="panel-heading">答题设置 · AI 接口</div>
                            <div class="panel-body">
                                <p class="unrival-lead">题库查不到时用 AI 兜底。需要 OpenAI 兼容接口（自带 /chat/completions）。</p>
                                <div class="unrival-field">
                                    <span>Base URL（接口根地址，不带 /chat/completions）</span>
                                    <input type="text" id="unrivalAiBaseUrl" placeholder="https://api.deepseek.com/v1">
                                </div>
                                <div class="unrival-field">
                                    <span>模型</span>
                                    <input type="text" id="unrivalAiModel" placeholder="deepseek-chat">
                                </div>
                                <div class="unrival-field">
                                    <span>API Key</span>
                                    <input type="password" id="unrivalAiKey" placeholder="sk-...">
                                </div>
                                <div class="unrival-actions">
                                    <a id='saveAiButton' class="btn btn-default unrival-primary">保存AI设置</a>
                                    <a id='testAiButton' class="btn btn-default">测试连通性</a>
                                    <span id="aiStatusText" class="unrival-status warn">未配置</span>
                                </div>
                            </div>
                        </div>
'@
$newAiPanel = @'
                        <div class="panel panel-info" id="aiPanel">
                            <div class="panel-heading">答题设置 · AI 接口</div>
                            <div class="panel-body">
                                <p class="unrival-lead">题库查不到时用 AI 兜底。需要 OpenAI 兼容接口（自带 /chat/completions）。<b>可以保存多套供应商</b>，用下拉切换当前生效的那一套。</p>
                                <div class="unrival-field">
                                    <span>供应商（当前生效的那一套）</span>
                                    <select id="unrivalAiProviderSel" style="max-width:340px;"></select>
                                    <div class="unrival-actions">
                                        <a id="addAiProviderButton" class="btn btn-default">新增供应商</a>
                                        <a id="delAiProviderButton" class="btn btn-default">删除当前供应商</a>
                                    </div>
                                    <p class="unrival-hint">切换下拉只是把那一套填进下面的框，<b>要点「保存AI设置」才写盘</b>；Key 只存在本机 ScriptCat 存储里，不随脚本外传。</p>
                                </div>
                                <div class="unrival-field">
                                    <span>名称（自己区分用）</span>
                                    <input type="text" id="unrivalAiProviderName" placeholder="例如：MiniMax / DeepSeek / 本机代理">
                                </div>
                                <div class="unrival-field">
                                    <span>Base URL（接口根地址，不带 /chat/completions）</span>
                                    <input type="text" id="unrivalAiBaseUrl" placeholder="https://api.deepseek.com/v1">
                                </div>
                                <div class="unrival-field">
                                    <span>模型</span>
                                    <input type="text" id="unrivalAiModel" placeholder="deepseek-chat">
                                </div>
                                <div class="unrival-field">
                                    <span>API Key</span>
                                    <input type="password" id="unrivalAiKey" placeholder="sk-...">
                                </div>
                                <div class="unrival-actions">
                                    <a id='saveAiButton' class="btn btn-default unrival-primary">保存AI设置</a>
                                    <a id='testAiButton' class="btn btn-default">测试连通性</a>
                                    <span id="aiStatusText" class="unrival-status warn">未配置</span>
                                </div>
                            </div>
                        </div>
'@
$text = Replace-Once $text (NL $oldAiPanel.TrimEnd("`n")) (NL $newAiPanel.TrimEnd("`n")) 'AI 面板整块换成多供应商 UI'

# ---------- 6) 面板回填：供应商下拉 + 名称 + 三字段 ----------
$oldFill = @'
                    _d.getElementById('unrivalAiBaseUrl').value = aiState.baseUrl;
                    _d.getElementById('unrivalAiModel').value = aiState.model;
                    _d.getElementById('unrivalAiKey').value = aiState.key;
'@
$newFill = @'
                    //v1.12.9：多供应商 —— 先把老键那套收编成第一个供应商（只在列表为空时做一次），
                    //再把「当前生效的那一套」回填到面板
                    try {
                        var _aiArr = aiProv.adoptLegacy();
                        var _aiSel = _d.getElementById('unrivalAiProviderSel');
                        if (_aiSel) {
                            _aiSel.innerHTML = '';
                            for (var _aiI = 0; _aiI < _aiArr.length; _aiI++) {
                                var _aiOp = document.createElement('option');
                                _aiOp.value = String(_aiArr[_aiI].id);
                                _aiOp.textContent = String(_aiArr[_aiI].name || ('供应商 ' + (_aiI + 1)));
                                _aiSel.appendChild(_aiOp);
                            }
                            if (_aiArr.length) _aiSel.value = aiState.providerId || String(_aiArr[0].id);
                        }
                        aiReload();
                        var _aiNameEl = _d.getElementById('unrivalAiProviderName');
                        if (_aiNameEl) _aiNameEl.value = aiState.providerName || '';
                    } catch (e0p) { }
                    _d.getElementById('unrivalAiBaseUrl').value = aiState.baseUrl;
                    _d.getElementById('unrivalAiModel').value = aiState.model;
                    _d.getElementById('unrivalAiKey').value = aiState.key;
'@
$text = Replace-Once $text (NL $oldFill.TrimEnd("`n")) (NL $newFill.TrimEnd("`n")) '面板回填加供应商'

# ---------- 7) 保存 AI 设置：写进当前供应商 + 同步老键 ----------
$oldSaveAi = @'
                    _d.getElementById('saveAiButton').onclick = function () {
                        GM_setValue('unrivalAiBaseUrl', _d.getElementById('unrivalAiBaseUrl').value.trim());
                        GM_setValue('unrivalAiModel', _d.getElementById('unrivalAiModel').value.trim());
                        GM_setValue('unrivalAiKey', _d.getElementById('unrivalAiKey').value.trim());
                        aiReload();
                        var aiOkCfg = (aiState.baseUrl && aiState.model && aiState.key);
                        logs.addLog(aiOkCfg ? ('[设置] AI 设置已保存：' + aiState.model + ' @ ' + aiState.baseUrl) : '[设置] AI 设置已保存，但配置不完整（缺 Base URL / 模型 / API Key），将退回纯题库模式', aiOkCfg ? 'green' : 'orange');
                    }
'@
$newSaveAi = @'
                    //  AI 块：多供应商（名称 / Base URL / 模型 / API Key）+ 兼容老键
                    _d.getElementById('saveAiButton').onclick = function () {
                        var _aiB = _d.getElementById('unrivalAiBaseUrl').value.trim();
                        var _aiM = _d.getElementById('unrivalAiModel').value.trim();
                        var _aiK = _d.getElementById('unrivalAiKey').value.trim();
                        var _aiNmEl = _d.getElementById('unrivalAiProviderName');
                        var _aiNm = _aiNmEl ? _aiNmEl.value.trim() : '';
                        var _aiSelEl = _d.getElementById('unrivalAiProviderSel');
                        var _aiId = _aiSelEl ? String(_aiSelEl.value || '') : '';
                        var _aiArr = aiProv.adoptLegacy();
                        var _aiHit = null;
                        for (var _aiJ = 0; _aiJ < _aiArr.length; _aiJ++) {
                            if (String(_aiArr[_aiJ].id) === _aiId) { _aiHit = _aiArr[_aiJ]; break; }
                        }
                        if (!_aiHit) {
                            if (!_aiArr.length) {
                                _aiHit = { id: aiProv.newId(), name: '默认', baseUrl: '', model: '', key: '' };
                                _aiArr.push(_aiHit);
                            } else {
                                _aiHit = _aiArr[0];
                            }
                        }
                        _aiHit.name = _aiNm || _aiHit.name || '默认';
                        _aiHit.baseUrl = _aiB;
                        _aiHit.model = _aiM;
                        _aiHit.key = _aiK;
                        aiProv.save(_aiArr);
                        aiProv.setActive(String(_aiHit.id));
                        //兼容老键：旧版本脚本 / 别的工具读到的仍是同一套
                        GM_setValue('unrivalAiBaseUrl', _aiB);
                        GM_setValue('unrivalAiModel', _aiM);
                        GM_setValue('unrivalAiKey', _aiK);
                        aiReload();
                        var aiOkCfg = (aiState.baseUrl && aiState.model && aiState.key);
                        logs.addLog(aiOkCfg ? ('[设置] AI 设置已保存（供应商「' + aiState.providerName + '」）：' + aiState.model + ' @ ' + aiState.baseUrl) : '[设置] AI 设置已保存，但配置不完整（缺 Base URL / 模型 / API Key），将退回纯题库模式', aiOkCfg ? 'green' : 'orange');
                    }
                    //v1.12.9：切换供应商（只切换，不写盘 —— 要点「保存AI设置」才生效）
                    var _aiSelBox = _d.getElementById('unrivalAiProviderSel');
                    if (_aiSelBox) {
                        _aiSelBox.onchange = function () {
                            var _aiCur = aiProv.byId(String(this.value || ''));
                            if (!_aiCur) return;
                            _d.getElementById('unrivalAiBaseUrl').value = String(_aiCur.baseUrl || '');
                            _d.getElementById('unrivalAiModel').value = String(_aiCur.model || '');
                            _d.getElementById('unrivalAiKey').value = String(_aiCur.key || '');
                            var _aiNm2 = _d.getElementById('unrivalAiProviderName');
                            if (_aiNm2) _aiNm2.value = String(_aiCur.name || '');
                            aiProv.setActive(String(this.value || ''));
                            aiReload();
                            logs.addLog('[设置] 已切到供应商「' + (aiState.providerName || _aiCur.name || '') + '」，点「保存AI设置」写入', 'black');
                        };
                    }
                    //v1.12.9：新增供应商（建一个空壳，选中它再填）
                    _d.getElementById('addAiProviderButton').onclick = function () {
                        var _aiArr2 = aiProv.adoptLegacy();
                        var _aiNew = aiProv.newId();
                        _aiArr2.push({ id: _aiNew, name: '新供应商', baseUrl: '', model: '', key: '' });
                        aiProv.save(_aiArr2);
                        aiProv.setActive(_aiNew);
                        aiReload();
                        var _aiSel2 = _d.getElementById('unrivalAiProviderSel');
                        if (_aiSel2) {
                            _aiSel2.innerHTML = '';
                            for (var _aiK2 = 0; _aiK2 < _aiArr2.length; _aiK2++) {
                                var _aiOp2 = document.createElement('option');
                                _aiOp2.value = String(_aiArr2[_aiK2].id);
                                _aiOp2.textContent = String(_aiArr2[_aiK2].name || ('供应商 ' + (_aiK2 + 1)));
                                _aiSel2.appendChild(_aiOp2);
                            }
                            _aiSel2.value = _aiNew;
                        }
                        _d.getElementById('unrivalAiBaseUrl').value = '';
                        _d.getElementById('unrivalAiModel').value = '';
                        _d.getElementById('unrivalAiKey').value = '';
                        var _aiNm3 = _d.getElementById('unrivalAiProviderName');
                        if (_aiNm3) _aiNm3.value = '新供应商';
                        logs.addLog('[设置] 已新增一个空供应商，填好 Base URL / 模型 / Key 后点「保存AI设置」', 'black');
                    }
                    //v1.12.9：删除当前供应商（会连 Key 一起删 —— 先确认）
                    _d.getElementById('delAiProviderButton').onclick = function () {
                        var _aiArr3 = aiProv.adoptLegacy();
                        if (_aiArr3.length <= 1) {
                            logs.addLog('[设置] 至少保留一套供应商配置，未删除', 'orange');
                            return;
                        }
                        var _aiSel3 = _d.getElementById('unrivalAiProviderSel');
                        var _aiDelId = _aiSel3 ? String(_aiSel3.value || '') : '';
                        var _aiKeep = [];
                        for (var _aiM2 = 0; _aiM2 < _aiArr3.length; _aiM2++) {
                            if (String(_aiArr3[_aiM2].id) !== _aiDelId) _aiKeep.push(_aiArr3[_aiM2]);
                        }
                        var _aiOk = true;
                        try {
                            _aiOk = window.confirm('确定删除供应商「' + aiState.providerName + '」？该供应商的 Key 会一起删掉。');
                        } catch (e0d) { _aiOk = false; }
                        if (!_aiOk) return;
                        aiProv.save(_aiKeep);
                        aiProv.setActive(_aiKeep.length ? String(_aiKeep[0].id) : '');
                        aiReload();
                        var _aiSel4 = _d.getElementById('unrivalAiProviderSel');
                        if (_aiSel4) {
                            _aiSel4.innerHTML = '';
                            for (var _aiM3 = 0; _aiM3 < _aiKeep.length; _aiM3++) {
                                var _aiOp3 = document.createElement('option');
                                _aiOp3.value = String(_aiKeep[_aiM3].id);
                                _aiOp3.textContent = String(_aiKeep[_aiM3].name || ('供应商 ' + (_aiM3 + 1)));
                                _aiSel4.appendChild(_aiOp3);
                            }
                            if (_aiKeep.length) _aiSel4.value = String(_aiKeep[0].id);
                        }
                        _d.getElementById('unrivalAiBaseUrl').value = aiState.baseUrl;
                        _d.getElementById('unrivalAiModel').value = aiState.model;
                        _d.getElementById('unrivalAiKey').value = aiState.key;
                        var _aiNm4 = _d.getElementById('unrivalAiProviderName');
                        if (_aiNm4) _aiNm4.value = aiState.providerName || '';
                        logs.addLog('[设置] 已删除该供应商，当前生效的是「' + (aiState.providerName || '') + '」', 'orange');
                    }
'@
$text = Replace-Once $text (NL $oldSaveAi.TrimEnd("`n")) (NL $newSaveAi.TrimEnd("`n")) '保存 AI 设置写进供应商'

# ---------- 8) 附加功能：AI 不可用时的兜底策略 ----------
$oldFbSwitch = @'
                            <label class="unrival-switch">
                                <input type="checkbox" id="unrivalExExamForce">
                                <span class="unrival-switch-box"></span>
                                <span>
                                    <span class="unrival-switch-label">考试端强制重答（覆盖已有答案）</span>
                                    <span class="unrival-switch-desc">默认关闭。重考时超星会把上次的作答带回来，默认会把整卷跳过；打开后已作答的题也重新作答并覆盖（仍然不自动交卷）。</span>
                                </span>
                            </label>
'@
$newFbSwitch = @'
                            <label class="unrival-switch">
                                <input type="checkbox" id="unrivalExExamForce">
                                <span class="unrival-switch-box"></span>
                                <span>
                                    <span class="unrival-switch-label">考试端强制重答（覆盖已有答案）</span>
                                    <span class="unrival-switch-desc">默认关闭。重考时超星会把上次的作答带回来，默认会把整卷跳过；打开后已作答的题也重新作答并覆盖（仍然不自动交卷）。</span>
                                </span>
                            </label>

                            <div class="unrival-field unrival-indent">
                                <span>AI 不可用时的兜底</span>
                                <select id="unrivalAiFallback">
                                    <option value="keep">保留原答案、不作答（默认）</option>
                                    <option value="first">只选第一项（旧行为）</option>
                                </select>
                                <p class="unrival-hint">AI 额度用尽 / 接口报错时用这一档。默认「保留原答案」—— 「只选第一项」会**覆盖已答对的题**，多选还会多勾一个错项（超星多选错选直接 0 分）。</p>
                            </div>
'@
$text = Replace-Once $text (NL $oldFbSwitch.TrimEnd("`n")) (NL $newFbSwitch.TrimEnd("`n")) '附加功能加兜底策略下拉'

$oldFbFill = @'
                    //v1.12.8：考试端强制重答开关
                    var _exForceEl = _d.getElementById('unrivalExExamForce');
                    if (_exForceEl) _exForceEl.checked = extras.cfg.examForce;
'@
$newFbFill = @'
                    //v1.12.8：考试端强制重答开关
                    var _exForceEl = _d.getElementById('unrivalExExamForce');
                    if (_exForceEl) _exForceEl.checked = extras.cfg.examForce;
                    //v1.12.9：AI 不可用时的兜底策略（默认保留原答案、不作答）
                    var _exFbEl = _d.getElementById('unrivalAiFallback');
                    if (_exFbEl) {
                        var _fb = 'keep';
                        try {
                            _fb = (typeof examDom !== 'undefined' && examDom.fallbackMode) ? examDom.fallbackMode()
                                : ((String(GM_getValue('unrivalAiFallback', 'keep')) === 'first') ? 'first' : 'keep');
                        } catch (e0f) { }
                        _exFbEl.value = _fb;
                    }
                    //v1.12.9：附加功能状态文案**按当前设置回填**
                    //（原来载入时写死「全部关闭」，与实际开关不符 —— 第 4 轮实测发现）
                    //  第 5 轮真机复核又发现：**清单要和「保存附加功能」时写的那一份完全一致** ——
                    //  原来载入时漏了「考试页探针 / 阅读助手 / 直播任务点」三项。
                    try {
                        var _on0 = [];
                        if (extras.cfg.paste) _on0.push('复制粘贴');
                        if (extras.cfg.exam) _on0.push('考试端');
                        if (extras.cfg.examProbe) _on0.push('考试页探针');
                        if (extras.cfg.examForce) _on0.push('强制重答');
                        try { if (readAssist.enabled()) _on0.push('阅读助手'); } catch (e0r) { }
                        if (extras.cfg.keep) _on0.push('任务页保活');
                        try { if (liveAssist.enabled()) _on0.push('直播任务点'); } catch (e0l) { }
                        var _exSt = _d.getElementById('exStatusText');
                        if (_exSt) _exSt.innerHTML = _on0.length ? ('已开启：' + _on0.join('、')) : '全部关闭';
                    } catch (e0x) { }
'@
$text = Replace-Once $text (NL $oldFbFill.TrimEnd("`n")) (NL $newFbFill.TrimEnd("`n")) '面板回填加兜底策略与状态文案'

$oldFbSave = @'
                        //v1.12.8：考试端强制重答开关（默认关）
                        var _exForceEl2 = _d.getElementById('unrivalExExamForce');
                        extras.cfg.examForce = _exForceEl2 ? _exForceEl2.checked : false;
'@
$newFbSave = @'
                        //v1.12.8：考试端强制重答开关（默认关）
                        var _exForceEl2 = _d.getElementById('unrivalExExamForce');
                        extras.cfg.examForce = _exForceEl2 ? _exForceEl2.checked : false;
                        //v1.12.9：AI 不可用时的兜底策略（默认 keep = 保留原答案、不作答）
                        var _exFbEl2 = _d.getElementById('unrivalAiFallback');
                        GM_setValue('unrivalAiFallback', (_exFbEl2 && _exFbEl2.value === 'first') ? 'first' : 'keep');
'@
$text = Replace-Once $text (NL $oldFbSave.TrimEnd("`n")) (NL $newFbSave.TrimEnd("`n")) '保存加兜底策略'

# ---------- 8.5) AI 连通性测试：失败时把服务端给的文案也带出来 ----------
#  起因：2026-12-20 第 5 轮真机复核（v1.12.9 装进 ScriptCat 后点面板）发现 ——
#  面板的「测试连通性」失败时**只写「HTTP 429」**，服务端那句「Token Plan 用量上限 (2056)」
#  还是看不到，而这正是用户排查时最先点的地方。
#  ⇒ 复用考试端模块里的 aiErrorText()（同一条构建链、同一个作用域，模块在后面定义也没关系：
#    面板那段只在用户点按钮时才调用，那时函数已经定义好了）。
$oldAiTest = @'
            'onload': function (res) {
                cb(res.status >= 200 && res.status < 300, 'HTTP ' + res.status);
            },
'@
$newAiTest = @'
            'onload': function (res) {
                //v1.12.9：失败时把**服务端给的文案**也带出来（状态码 + 错误码/文案）
                var _ok = (res.status >= 200 && res.status < 300);
                var _msg = _ok ? ('HTTP ' + res.status)
                    : ((typeof aiErrorText === 'function') ? aiErrorText(res.status, res.responseText) : ('HTTP ' + res.status));
                cb(_ok, _msg);
            },
'@
$text = Replace-Once $text (NL $oldAiTest.TrimEnd("`n")) (NL $newAiTest.TrimEnd("`n")) 'AI 连通性测试带上失败原因'

# ---------- 9) 安全网 ----------
# ① 考试端模块代码里不能出现任何交卷动作标识（只作答、不自动交卷）
$modCode = $mod -replace '/\*[\s\S]*?\*/', ''
$modCode = ($modCode -split "`n" | Where-Object { $_ -notmatch '^\s*//' }) -join "`n"
$forbidden = @('submitConfirmPop', 'answerDirectSubmit', 'finalSubmitTest', 'submitForm(')
foreach ($f in $forbidden) {
    $c = ([regex]::Matches($modCode, [regex]::Escape($f))).Count
    if ($c -gt 0) { throw "考试端模块代码里出现了交卷相关标识 [$f]（$c 次）—— 破坏「只作答不交卷」红线" }
}
# ② 兜底策略的默认值必须是 keep（保留原答案）——不能默认改成会覆盖答案的旧行为
if (-not $mod.Contains("GM_getValue('unrivalAiFallback', 'keep')")) {
    throw '考试端模块里找不到兜底策略默认值 keep'
}
# ③ 多供应商：老键必须继续被写入（兼容旧用户 / 旧脚本）
if (-not $text.Contains("GM_setValue('unrivalAiBaseUrl', _aiB);")) {
    throw '保存 AI 设置时没有同步写老键 unrivalAiBaseUrl'
}
# ④ 面板仍是「题库 / AI 各存各的」（两块面板各一个保存按钮）
if (-not ($text.Contains("id='saveCtButton'") -and $text.Contains("id='saveAiButton'"))) {
    throw '题库与 AI 的保存按钮结构被破坏了'
}

# ---------- 10) 写出 ----------
[System.IO.File]::WriteAllText($OutPath, $text)
Write-Output ("patch-v1.12.9 完成: {0} -> {1}" -f $InPath, $OutPath)
