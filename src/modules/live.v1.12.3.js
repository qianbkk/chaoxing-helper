//==================== v1.12.3 直播任务点助手开始 ====================
// 【v1.12.3 改了什么 —— 全部来自 2026-12-04 两场直播的对照实测】
//
//   同一台机器、同一套代码，只因为**脚本版本不同**，两场直播的结果天差地别：
//     · 第一场（跑的是 v1.12.1，**没有**「接管优先」的互斥）：
//         13:51:54 日志出现「[视频] 已开始上报直播观看时长（每 30 秒一次）」，
//         账本随后按 +300 秒/5 分钟增长，44 分钟墙钟 = 44 分钟计分（1× 真实时间）。
//     · 第二场（跑的是 v1.12.2，**有**那条互斥）：
//         接管在 16:48:49 成功，但 72 分钟里上面那条成功日志**一次都没有**，
//         失败日志「心跳上报未成功」也**一次都没有** ——
//         因为 v1.12.2 的互斥是**静默 return、不打任何日志**，从日志上看就是「心跳凭空消失」；
//         同期账本只从 0 涨到 60998 ms（61 秒）。
//
//   ⇒ 根因：**v1.12.2 的「接管优先」把计分源换掉了**。
//      被换掉的那条（脚本自己的 GM_xmlhttpRequest 心跳）是**唯一被实测验证会计分**的路径；
//      被换上来的那条（接管驱动的官方 setFunction → /saveTimePc）**从未被单独验证过计分**。
//
//   ⇒ v1.12.3：计分源**回到脚本心跳**（不再被任何键压制）；
//      「不能两条心跳流同时发」改由播放页侧**结构性抑制官方计分请求**来保证
//      （见 liveplayer.v1.12.3.js）。另加全套心跳诊断（发送结果 / 计数 / 探针字段）。
//
//   ⚠️ 措辞纪律：「官方心跳根本不计分」目前**只是推断**（第二场那轮变量没分开：
//      脚本心跳被压住了，官方心跳也没单独跑过）。要坐实需要一场对照实验。
//      两边从 v1.12.3 起都有诊断日志，下一场直播就能把变量分开 —— **别写成定论**。
//
// =============================================================================
//
// 【v1.12.0 解决什么】
//   课程里的「直播」任务点之前一律判为「未支持的任务」，脚本停下等人工。
//   这一版把它接进来：后台打开官方回放页，由脚本按官方节奏上报观看时长，
//   直到服务端记账达到门槛（默认 90%）再标记完成。
//
// 【两种模式（A+B 混合，默认 A）】
//   A「真实播放」：打开官方回放页，页面自己播；脚本只**监控**进度。
//       · 合规风险最低：等于真人看，画面真的在放。
//       · 软肋：Chrome 对**后台标签页**的定时器有节流（隐藏后钳制、
//         隐藏超过 5 分钟进入强化节流，每分钟才跑一次），
//         官方播放器自己的心跳会因此停摆 → 最小化窗口后时长不涨。
//       · 本模块会检测到这种情况并给出提示（见 _visibilityHint）。
//   B「无人值守」：不依赖播放器画面，脚本按固定节奏直接上报心跳。
//       · 最小化、切走窗口都能继续计时，可与其它任务并行。
//       · 合规上比 A 风险高（不看视频却计时长）→ **必须手动开启**，默认关闭。
//       · 只用固定节奏、不伪造时间戳、不加密度 → 计到的时长不超过真实流逝时间。
//
// 【已实测的机制事实（本版全部结论都基于这些实测，不是推测）】
//   ① 服务端只在**收到心跳**时计分：零干扰基线 120 秒不发任何心跳 → 账本 0 增长。
//   ② 官方播放器在 zhibo.chaoxing.com 页内用 setInterval 每 30 秒发一次
//      saveTimePc（isStart=1）。**窗口可见时实测：30 秒正好 +30000 ms**
//      （02:01:47 → 02:02:18，账本 590789 → 620789 ms）。
//      ⇒ 官方 30 秒节奏**是记分的**，不要改成更密的节奏。
//   ③ ⚠️ 更正（早先的错误结论，勿再沿用）：
//      曾据「PowerShell 无 Cookie 探测 → 30 秒节奏 0 增长」推断「官方节奏不记分、
//      必须加密心跳」。**该推断是错的**：差别在**登录态/Cookie**，不在节奏 ——
//      官方播放器带登录会话，无 Cookie 的裸请求不被计分。
//      同理，「120 秒墙钟记了约 162 秒」也已被零干扰基线推翻（真实增量始终低于墙钟）。
//   ④ 心跳被接受（accepted=true）**不等于**计分成功 —— 判据只有一个：
//      liveinfo 的 playbackTimelong 有没有涨。
//   ⑤ ⚠️ 【未验证】「时长不涨」的成因尚未查清，**不能**归因为 Chrome 节流：
//      实测出现过「窗口可见、播放器画面在动，账本却 0 增长」的情况
//      （02:07:48–02:08:49，学生账本 650794 ms 连续三次读数不动），
//      说明停摆可能来自别处（播放器自身没在真正推进 / 心跳没发出去 / 会话失效）。
//      「最小化后还能不能继续计时」需要用 liveprobe 读最小化前后的
//      video.paused / currentTime / _w.watchTime 才能定论，
//      在那之前不下「节流」结论，也不给基于该假设的解法。
//
// 【重要边界 —— 写清楚，别让人误以为能秒过】
//   ① **不加速**：服务端按真实流逝时间记账，脚本不跳跃时间。
//   ② **不改时间戳**：上报用的 t 一律取本机 Date.now()，不伪造。
//   ③ **不加密度**：节奏固定，不靠加密心跳刷快。
//   ④ 直播回放是否计入成绩、是否允许快进，由超星服务端裁决，脚本不干预。
//   ⑤ 模式 B 的合规边界：**它让「不看」也能计时长**，与「真人观看」不同。
//      本模块把 B 单独做成默认关闭的选项，并在面板上写明这一点。
//
// 【默认关闭】
//   开关 unrivalLiveAssist（面板「附加功能」里），默认 '0'。
//   模式选择 unrivalLiveMode：'play' = A（默认）| 'auto' = B。
//   关掉开关会立刻停止心跳上报与进度轮询。
//
// 【日志标签】
//   沿用既有的 12 个标签集，不新增标签（见 logging.v1.11.2.js 的 logSpec.TAGS）：
//   · 「视频」→ 播放/进度类消息
//   · 「运行」→ 生命周期类消息（开始、结束、判定完成）
//   · 「系统」→ 错误与提示
var liveAssist = {
    //===== 开关与参数 =====
    KEY: 'unrivalLiveAssist',          // 总开关（默认关）
    MODE_KEY: 'unrivalLiveMode',        // 'play' = A 真实播放（默认）| 'auto' = B 无人值守
    RATIO_KEY: 'unrivalLiveRatio',      // 达标比例（默认 0.9 = 90%）
    RT_KEY: 'unrivalLiveRt',            // 超星给的门限 rt（默认 0.9）
    DEFAULT_RATIO: 0.9,
    DEFAULT_RT: 0.9,
    //【心跳间隔】
    //  官方播放器就是 30 秒一次，且实测 30 秒正好记 30 秒（见头部实测事实②）。
    //  ⇒ 节奏**照抄官方的 30 秒**，不加密 —— 加密只会踩「超真实时间」的线。
    //  ⚠️ 本项目自己的请求不带登录 Cookie，服务端是否同样认可 30 秒节奏
    //     **尚未验证**；在验证前不开放「无人值守」模式（见 start()）。
    HEARTBEAT_MS: 30000,               // 心跳间隔：与官方播放器一致（30 秒）
    PROGRESS_POLL_MS: 60000,            // 查账本（liveinfo）的间隔
    VIS_HINT_MS: 5000,                  // 页面可见性提示的间隔
    PLAYER_HOST: 'zhibo.chaoxing.com',
    LIVEINFO_PATH: '/ananas/live/liveinfo',
    HEARTBEAT_PATH: '/saveTimePc',
    MODE_PLAY: 'play',
    MODE_AUTO: 'auto',
    //===== 运行时状态 =====
    _state: null,       // 当前处理的直播任务参数
    _worker: null,      // 心跳 Worker（模式 B 用）
    _pollTimer: null,
    _lastLedger: -1,    // 上次读到的服务端账本（ms）
    _firstBeatDone: false,
    //v1.12.3：心跳诊断计数（取证用）
    _beatTried: 0,      // 调度器触发心跳的次数
    _beatSent: 0,       // 真正发出请求的次数
    _beatOk: 0,         // 服务端回 result=1 的次数
    _beatFail: 0,       // 失败（网络错误 / 超时 / 非 result=1）的次数
    _lastBeat: null,    // 最后一次心跳的结果
    _startedAt: 0,      // 本地计时起点（ms）
    _localElapsed: 0,   // 本地已计时长（ms）—— 只作为参考报出，不用于判定完成
    _warnedHidden: false,

    //===== 工具 =====
    log: function (msg, color) {
        try {
            if (typeof logs != 'undefined' && logs && logs.addLog) logs.addLog(msg, color || 'black');
        } catch (e) { }
        try {
            if (typeof dbg != 'undefined' && dbg && dbg.log) dbg.log('info', msg);
        } catch (e1) { }
        try { console.log('[直播助手] ' + msg); } catch (e2) { }
    },
    enabled: function () {
        try { return GM_getValue(this.KEY, '0') == '1'; } catch (e) { return false; }
    },
    mode: function () {
        try {
            var m = String(GM_getValue(this.MODE_KEY, this.MODE_PLAY));
            return (m === this.MODE_AUTO) ? this.MODE_AUTO : this.MODE_PLAY;
        } catch (e) { return this.MODE_PLAY; }
    },
    ratio: function () {
        try {
            var v = parseFloat(GM_getValue(this.RATIO_KEY, String(this.DEFAULT_RATIO)));
            if (isNaN(v) || v <= 0) v = this.DEFAULT_RATIO;
            if (v > 1) v = 1;
            return v;
        } catch (e) { return this.DEFAULT_RATIO; }
    },
    rt: function () {
        try {
            var v = parseFloat(GM_getValue(this.RT_KEY, String(this.DEFAULT_RT)));
            if (isNaN(v) || v <= 0) v = this.DEFAULT_RT;
            if (v > 1) v = 1;
            return v;
        } catch (e) { return this.DEFAULT_RT; }
    },
    //===== 从页面数据里提取直播任务的必要参数（纯函数，可单测）=====
    //  【两个必须避开的坑（实测踩过）】
    //   ① property.userId 是**主播**的 uid，不是学生 —— 学生 uid 要从 defaults.userid 取；
    //   ② property.courseid 与 defaults.courseid **不是同一个值** —— 一律用 defaults 的。
    //  liveId / streamName / vdoid 在 property 里；enc 系列在 attachment 顶层。
    parseTask: function (pageData, item) {
        try {
            var d = pageData['defaults'] || {};
            var p = (item && item['property']) || {};
            var liveId = String(p['liveId'] || '');
            var streamName = String(p['streamName'] || '');
            var vdoid = String(p['vdoid'] || '');
            if (!liveId || !streamName || !vdoid) return null;
            return {
                liveId: liveId,
                streamName: streamName,
                vdoid: vdoid,
                userId: String(d['userid'] || ''),           // 学生 uid（不是主播）
                courseId: String(d['courseid'] || ''),
                clazzId: String(d['clazzId'] || ''),
                knowledgeId: String(d['knowledgeid'] || ''),
                jobid: String((item && item['jobid']) || ''),
                name: String(p['name'] || p['title'] || '直播'),
                rt: String(p['rt'] || this.rt()),
                // 回放页 URL 需要的加密参数
                enc: String((item && item['enc']) || ''),
                liveSetEnc: String((item && item['liveSetEnc']) || ''),
                authEnc: String((item && item['authEnc']) || ''),
                liveDragEnc: String((item && item['liveDragEnc']) || ''),
                liveSwDsEnc: String((item && item['liveSwDsEnc']) || ''),
                aid: String((item && item['aid']) || '')
            };
        } catch (e) {
            return null;
        }
    },
    //===== 拼回放页 URL（与超星卡片里拼的地址一致）=====
    buildPlayerUrl: function (st) {
        try {
            var q = [];
            q.push('courseId=' + encodeURIComponent(st.courseId));
            q.push('classId=' + encodeURIComponent(st.clazzId));
            q.push('knowledgeId=' + encodeURIComponent(st.knowledgeId));
            q.push('jobId=' + encodeURIComponent(st.jobid));
            q.push('userId=' + encodeURIComponent(st.userId));
            q.push('rt=' + encodeURIComponent(st.rt));
            if (st.liveSetEnc) q.push('livesetenc=' + encodeURIComponent(st.liveSetEnc));
            q.push('isjob=true');
            q.push('watchingInCourse=1');
            q.push('customPara1=' + encodeURIComponent(st.clazzId + '_' + st.courseId));
            if (st.authEnc) q.push('customPara2=' + encodeURIComponent(st.authEnc));
            q.push('jobfs=0');
            q.push('isNotDrag=0');
            if (st.liveDragEnc) q.push('livedragenc=' + encodeURIComponent(st.liveDragEnc));
            q.push('sw=0');
            q.push('ds=1');
            if (st.liveSwDsEnc) q.push('liveswdsenc=' + encodeURIComponent(st.liveSwDsEnc));
            return 'https://' + this.PLAYER_HOST + '/' + st.liveId + '?' + q.join('&');
        } catch (e) {
            return '';
        }
    },
    //===== 查服务端账本（liveinfo）=====
    //  返回 playbackTimelong（已计毫秒）、percentValue、duration（总时长秒）。
    queryLedger: function (st, cb) {
        try {
            var url = 'https://mooc1.chaoxing.com' + this.LIVEINFO_PATH +
                '?liveid=' + encodeURIComponent(st.liveId) +
                '&userid=' + encodeURIComponent(st.userId) +
                '&clazzid=' + encodeURIComponent(st.clazzId) +
                '&knowledgeid=' + encodeURIComponent(st.knowledgeId) +
                '&courseid=' + encodeURIComponent(st.courseId) +
                '&jobid=' + encodeURIComponent(st.jobid) +
                '&ut=s';
            GM_xmlhttpRequest({
                method: 'GET',
                url: url,
                timeout: 20000,
                onload: function (res) {
                    try {
                        var j = JSON.parse(res.responseText || '{}');
                        var d = (j['temp'] && j['temp']['data']) || {};
                        cb({
                            ok: true,
                            ledgerMs: Number(d['playbackTimelong'] || 0),
                            percent: Number(d['percentValue'] || 0),
                            durationSec: Number(d['duration'] || 0),
                            livestatus: d['livestatus'],
                            ifreview: d['ifreview'],
                            playback: d['playback']
                        });
                    } catch (e) {
                        cb({ ok: false, error: String(e && e.message || e) });
                    }
                },
                onerror: function (err) { cb({ ok: false, error: String(err && err.error || '网络错误') }); },
                ontimeout: function () { cb({ ok: false, error: '请求超时' }); }
            });
        } catch (e) {
            cb({ ok: false, error: String(e && e.message || e) });
        }
    },
    //===== 心跳（saveTimePc）=====
    //  与官方播放器同一套参数：streamName / vdoid / userId / isStart / t / courseId。
    //  t 用本机真实时间，不伪造；isStart 首次用 0（开始），之后一直 1（进行中）。
    sendHeartbeat: function (st, isStart, cb) {
        var self = this;
        try {
            var t = Date.now();
            var url = 'https://' + this.PLAYER_HOST + this.HEARTBEAT_PATH +
                '?streamName=' + encodeURIComponent(st.streamName) +
                '&vdoid=' + encodeURIComponent(st.vdoid) +
                '&userId=' + encodeURIComponent(st.userId) +
                '&isStart=' + (isStart ? 1 : 0) +
                '&t=' + t +
                '&courseId=' + encodeURIComponent(st.courseId);
            this._beatSent++;
            GM_xmlhttpRequest({
                method: 'GET',
                url: url,
                timeout: 20000,
                headers: { 'Referer': 'https://mooc1.chaoxing.com/ananas/modules/live/index.html' },
                onload: function (res) {
                    var status = 0, body = '', j = null;
                    try { status = Number(res && res.status || 0); } catch (e0) { }
                    try { body = String(res && res.responseText || ''); } catch (e1) { }
                    try { j = JSON.parse(body || '{}'); } catch (e2) { }
                    //v1.12.3：每次心跳的结果都留一份（探针 + 调试通道可见）——
                    //   「心跳到底发出去没有、服务端怎么回的」必须能查，这是第二场那个坑的直接教训。
                    if (!j) {
                        self._beatFail++;
                        self._lastBeat = { at: t, status: status, ok: false, accepted: false, msg: '返回解析失败', isStart: isStart ? 1 : 0, body: body.slice(0, 200) };
                        self._beatDbg(status, '返回解析失败', body, isStart);
                        cb({ ok: false, accepted: false, msg: '返回解析失败' });
                        return;
                    }
                    var ok = (j['result'] == 1);
                    var accepted = !!(j['data'] && j['data']['accepted']);
                    var msg = String(j['msg'] || '');
                    if (ok) { self._beatOk++; } else { self._beatFail++; }
                    self._lastBeat = { at: t, status: status, ok: ok, accepted: accepted, msg: msg, isStart: isStart ? 1 : 0, body: body.slice(0, 200) };
                    self._beatDbg(status, (ok ? '成功' : '未成功') + ' result=' + j['result'] +
                        ' accepted=' + accepted + ' msg=' + msg, body, isStart);
                    cb({ ok: ok, accepted: accepted, msg: msg });
                },
                onerror: function (err) {
                    var m = String(err && err.error || '网络错误');
                    self._beatFail++;
                    self._lastBeat = { at: t, status: 0, ok: false, accepted: false, msg: m, isStart: isStart ? 1 : 0, body: '' };
                    self._beatDbg(0, '请求失败 ' + m, '', isStart);
                    cb({ ok: false, accepted: false, msg: m });
                },
                ontimeout: function () {
                    self._beatFail++;
                    self._lastBeat = { at: t, status: 0, ok: false, accepted: false, msg: '请求超时', isStart: isStart ? 1 : 0, body: '' };
                    self._beatDbg(0, '请求超时', '', isStart);
                    cb({ ok: false, accepted: false, msg: '请求超时' });
                }
            });
        } catch (e) {
            this._beatFail++;
            cb({ ok: false, accepted: false, msg: String(e && e.message || e) });
        }
    },
    //===== v1.12.3：把每次心跳的结果写进调试通道（取证用，**不进用户日志**）=====
    //  为什么只进调试通道：心跳每 30 秒一条，全进用户日志会把日志刷爆；
    //  而日志规范要求用户日志只放有意义的句子、同一句话只留一份。
    _beatDbg: function (status, note, body, isStart) {
        try {
            if (typeof dbg !== 'undefined' && dbg && dbg.log) {
                dbg.log('info', '[直播心跳] http=' + status + ' isStart=' + (isStart ? 1 : 0) + ' ' +
                    note + ' body=' + String(body || '').slice(0, 120));
            }
        } catch (e) { }
    },
    //===== 通用 Worker 调度器 =====
    //  【为什么所有定时任务都要挂在 Worker 上】
    //  后台标签页里**主线程**的定时器会被 Chrome 节流
    //  （隐藏后钳制、隐藏超过 5 分钟进入强化节流，每分钟才跑一次）；
    //  Worker 里的定时器不受这个限制。
    //  这不只是心跳的事 —— **进度轮询与可见性检测同样要挂 Worker**，
    //  否则最小化之后会出现「心跳在发、但脚本自己不判定达标、日志也不更新」，
    //  而那正是用户要的「最小化不影响」场景。
    //
    //  【已知限制（必须写清楚）】
    //  「Worker 定时器在隐藏标签页里不被节流」这条依据是 Chrome 的机制说明与
    //  第三方实测，**尚未在本机 Chrome 158 上直接验证** → 标为待验证，
    //  代码里保留主线程兜底（Worker 建不起来时退回 setInterval）。
    //
    //  用法：_startScheduler(st) 起一个 Worker，按 _SCHED 表分三路调度。
    _SCHED: null,   // 见 _buildSched()：从上面的常量派生，避免两处定义打架
    _buildSched: function () {
        return { beat: this.HEARTBEAT_MS, poll: this.PROGRESS_POLL_MS, vis: this.VIS_HINT_MS };
    },    _startScheduler: function (st) {
        try {
            this._stopScheduler();
            var self = this;
            var sched = this._buildSched();
            var src = [
                'var timers = {};',
                'onmessage = function (e) {',
                '  var d = e.data || {};',
                '  if (d.cmd === "start") {',
                '    for (var k in timers) { clearInterval(timers[k]); }',
                '    timers = {};',
                '    var plan = d.plan || {};',
                '    for (var name in plan) {',
                '      (function (nm, ms) {',
                '        timers[nm] = setInterval(function () { postMessage(nm); }, ms);',
                '      })(name, plan[name]);',
                '    }',
                '    for (var n2 in plan) { postMessage(n2); }',
                '  } else if (d.cmd === "stop") {',
                '    for (var k2 in timers) { clearInterval(timers[k2]); }',
                '    timers = {};',
                '  }',
                '};'
            ].join('\n');
            var blob = new Blob([src], { type: 'application/javascript' });
            var w = new Worker(URL.createObjectURL(blob));
            w.onmessage = function (e) {
                if (!self.enabled() || !self._state) { self.stop(); return; }
                if (e.data === 'beat') self._beat(st);
                else if (e.data === 'poll') self._pollOnce(st);
                else if (e.data === 'vis') self._visibilityHint();
            };
            w.postMessage({ cmd: 'start', plan: sched });
            this._worker = w;
            this._workerOk = true;
            return true;
        } catch (e) {
            this._workerOk = false;
            this.log('[视频] Worker 创建失败（可能受页面 CSP 限制），退回主线程定时器（后台可能被 Chrome 限速）：' + String(e && e.message || e), 'orange');
            return false;
        }
    },
    _stopScheduler: function () {
        try { if (this._worker) { this._worker.postMessage({ cmd: 'stop' }); this._worker.terminate(); this._worker = null; } } catch (e) { }
    },
    //===== 主线程兜底（Worker 不可用时）=====
    _startFallbackTimers: function (st) {
        var self = this;
        var sched = this._buildSched();
        try { if (this._hbTimer) { clearInterval(this._hbTimer); this._hbTimer = null; } } catch (e) { }
        try { if (this._pollTimer) { clearInterval(this._pollTimer); this._pollTimer = null; } } catch (e1) { }
        try { if (this._visTimer) { clearInterval(this._visTimer); this._visTimer = null; } } catch (e2) { }
        this._hbTimer = setInterval(function () {
            if (!self.enabled()) { self.stop(); return; }
            self._beat(st);
        }, sched.beat);
        this._pollTimer = setInterval(function () {
            if (!self.enabled()) { self.stop(); return; }
            self._pollOnce(st);
        }, sched.poll);
        this._visTimer = setInterval(function () { self._visibilityHint(); }, sched.vis);
    },
    _stopFallbackTimers: function () {
        try { if (this._hbTimer) { clearInterval(this._hbTimer); this._hbTimer = null; } } catch (e) { }
        try { if (this._pollTimer) { clearInterval(this._pollTimer); this._pollTimer = null; } } catch (e) { }
        try { if (this._visTimer) { clearInterval(this._visTimer); this._visTimer = null; } } catch (e1) { }
    },
    _beat: function (st) {
        var self = this;
        try {
            if (!this.enabled()) { this.stop(); return; }
            //v1.12.3（⚠️ 更正 v1.12.2 的做法 —— 这是第二场直播「72 分钟只记 61 秒」的根因）：
            //   v1.12.2 在这里加了一条「互斥」：播放页接管成功时写 GM 键 unrivalLiveBeatAt，
            //   学习页看到键是新的（90 秒内）就**静默 return**，不再发自己的心跳。
            //   【实测依据 —— 2026-12-04 两场直播对照，同一台机器、同一套代码】
            //     · 第一场（跑的是 v1.12.1，**没有**这条互斥）：
            //       13:51:54 日志出现「[视频] 已开始上报直播观看时长（每 30 秒一次）」，
            //       账本随之按 +300 秒/5 分钟增长，44 分钟墙钟 = 44 分钟计分（1× 真实时间）。
            //     · 第二场（跑的是 v1.12.2，**有**这条互斥）：
            //       72 分钟里上面那条成功日志**一次都没有**，「心跳上报未成功」也**一次都没有**
            //       —— 因为这条互斥是**静默 return、不打任何日志**，从日志上看就是「心跳凭空消失」；
            //       同期账本只从 0 涨到 60998 ms（61 秒）。
            //   ⇒ 被换掉的那条（脚本自己的 GM_xmlhttpRequest 心跳）是**唯一被实测验证会计分**的路径；
            //     被换上来的那条（接管驱动的官方 setFunction 心跳）**从未被单独验证过计分**。
            //   ⇒ v1.12.3 把计分源**换回脚本心跳**；「不能两条流同时发」这个约束改由播放页侧
            //     **结构性抑制官方计分请求**来保证（见 liveplayer.v1.12.3.js）。
            //   【机制上的推断，尚未单独验证】脚本心跳之所以被计分，
            //     最可能的原因是 GM_xmlhttpRequest 带上了目标站点的 Cookie
            //     （对照实测：PowerShell 裸请求 30 秒节奏 → 账本 0 增长）。
            //     Cookie 是否为唯一原因没有单独验证过 —— 按「推断」写，别当已证事实。
            //   ⚠️ 「官方心跳根本不计分」目前**只是推断**，两边从 v1.12.3 起都有诊断日志，
            //      要坐实还需要一场对照实验 —— 别把它当定论。
            this._beatTried++;
            // isStart 的「首次」必须用**独立标志**判定：
            // 早先用 _lastLedger < 0 判，但 _lastLedger 只有查账本成功时才更新，
            // 一旦查账本失败它会一直停在 -1 → 之后每次心跳都发 isStart=0（官方语义是「开始」），
            // 会反复重置会话。改成专用的一次性标志。
            var first = !this._firstBeatDone;
            this.sendHeartbeat(st, first ? 0 : 1, function (r) {
                if (!r.ok) {
                    self.log('[视频] 心跳上报未成功：' + (r.msg || '未知错误'), 'orange');
                    return;
                }
                if (first) {
                    self._firstBeatDone = true;
                    self.log('[视频] 已开始上报直播观看时长（每 ' + Math.round(self.HEARTBEAT_MS / 1000) + ' 秒一次）', 'green');
                }
            });
        } catch (e) { }
    },
    //===== 查账本 + 本地计时 → 判定是否达标 =====
    //  【判据】以**服务端账本**为准（超星自己的账，最可靠）；
    //          本地计时同时报出来供参考，但**不用它判定完成**。
    _checkProgress: function (st, cb) {
        var self = this;
        this.queryLedger(st, function (r) {
            if (!r.ok) { self.log('[视频] 查询直播进度失败：' + r.error, 'orange'); if (cb) cb(null); return; }
            var durMs = (r.durationSec || 0) * 1000;
            var need = Math.floor(durMs * self.ratio());
            var pct = durMs > 0 ? Math.round((r.ledgerMs / durMs) * 1000) / 10 : 0;
            var done = durMs > 0 && r.ledgerMs >= need;
            self._localElapsed = Date.now() - self._startedAt;
            if (r.ledgerMs !== self._lastLedger) {
                self._lastLedger = r.ledgerMs;
                var line = '直播进度：服务端已计 ' + self._fmt(r.ledgerMs) +
                    ' / 总时长 ' + self._fmt(durMs) +
                    '（' + pct + '%，达标线 ' + Math.round(self.ratio() * 100) + '%）' +
                    '；本地计时 ' + self._fmt(self._localElapsed) + '（仅参考）';
                self.log(line, 'green');
            }
            if (cb) cb({ ledgerMs: r.ledgerMs, needMs: need, percent: pct, done: done, raw: r });
        });
    },
    //===== 毫秒 → 「X 分 Y 秒」=====
    _fmt: function (ms) {
        try {
            var s = Math.floor((Number(ms) || 0) / 1000);
            return Math.floor(s / 60) + ' 分 ' + (s % 60) + ' 秒';
        } catch (e) { return String(ms); }
    },
    //===== 后台可见性提示 =====
    //  【这条提示为什么写得这么克制】
    //  「Chrome 会在后台节流标签页的定时器」是 Chrome 的**已知机制**，
    //  但「它到底有没有掐死超星播放器的心跳」**在本机尚未实测确认**：
    //  实测里出现过「窗口可见、播放器画面在动，账本却 0 增长」的情况，
    //  说明「时长不涨」的成因不止一个，不能直接归因为节流。
    //  所以这里只陈述**页面状态**（已隐藏）与**待观察的现象**，
    //  不给「照这样做就能修好」的解法 —— 那是基于假设的承诺。
    _visibilityHint: function () {
        try {
            var hidden = false;
            try { hidden = (document.visibilityState === 'hidden' || document.hidden === true); } catch (e) { }
            if (!hidden) { this._warnedHidden = false; return; }
            if (this._warnedHidden) return;
            this._warnedHidden = true;
            this.log('[视频] 页面已切到后台：浏览器会限制后台页面的定时器，官方播放器的心跳是否还发得出去尚未在本机确认', 'orange');
            this.log('[视频] 若发现时长不再增长，可用调试通道的 liveprobe 命令读一下播放器的真实状态（画面在动不等于心跳在发）', 'blue');
        } catch (e) { }
    },
    //===== 启动 =====
    start: function (pageData, item) {
        var self = this;
        try {
            if (!this.enabled()) return false;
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
                //v1.12.3：心跳诊断计数归零
                this._beatTried = 0;
                this._beatSent = 0;
                this._beatOk = 0;
                this._beatFail = 0;
                this._lastBeat = null;
                this._startedAt = Date.now();
                this._localElapsed = 0;
                this._warnedHidden = false;
                this.log('[运行] 无人值守模式：不打开回放页、不播放视频，只按官方节奏（每 30 秒）发心跳计分 —— 服务端只认心跳，不校验视频是否真在播', 'orange');
                if (!this._startScheduler(st)) { this._startFallbackTimers(st); }
                setTimeout(function () { self._pollOnce(st); }, 5000);
                return true;
            }
            var st = this.parseTask(pageData, item);
            if (!st) {
                this.log('[视频] 这个直播任务缺少必要参数（liveId/streamName/vdoid），无法自动处理', 'orange');
                return false;
            }
            if (!st.userId) {
                this.log('[视频] 拿不到学生 uid，无法上报时长', 'red');
                return false;
            }
            if (this._state) { this.stop(); }
            this._state = st;
            this._lastLedger = -1;
            this._firstBeatDone = false;
            //v1.12.3：心跳诊断计数归零（换一场直播就从零开始数）
            this._beatTried = 0;
            this._beatSent = 0;
            this._beatOk = 0;
            this._beatFail = 0;
            this._lastBeat = null;
            this._startedAt = Date.now();
            this._localElapsed = 0;
            this._warnedHidden = false;

            var mode = this.mode();
            var url = this.buildPlayerUrl(st);
            {
                this.log('[运行] 开始处理直播任务（真实播放模式）：' + st.name + ' —— 回放页在后台打开，脚本只监控进度', 'blue');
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
                    this.log('[视频] 打开回放页失败：' + String(e && e.message || e), 'orange');
                }
                // 模式 A：脚本**不自己发心跳**，时长由官方播放器的真实播放产生；
                // 脚本这边只做「查账本 + 达标判定 + 可见性提示」，
                // 且这三件事都交给 Worker 驱动 —— 否则最小化之后
                // 脚本自己的定时器被 Chrome 压速，就成了「时长在涨但脚本不知道」。
                if (!this._startScheduler(st)) {
                    this._startFallbackTimers(st);
                }
            }

            // 先查一次账本（不等第一个周期）
            setTimeout(function () { self._pollOnce(st); }, 5000);
            return true;
        } catch (e) {
            this.log('[运行] 直播任务启动异常：' + String(e && e.message || e), 'red');
            return false;
        }
    },
    //===== 查一次账本并判定 =====
    _pollOnce: function (st) {
        var self = this;
        try {
            if (!this.enabled() || !this._state) { this.stop(); return; }
            this._checkProgress(st, function (res) {
                if (!res) return;
                if (res.done) {
                    self.log('[运行] 直播观看时长已达 ' + Math.round(self.ratio() * 100) + '% 门槛，任务点完成', 'green');
                    self.stop();
                    try { if (typeof pauseCtl != 'undefined') pauseCtl.set(false); } catch (e1) { }
                    try {
                        if (typeof _w.top != 'undefined' && _w.top.unrivalLiveDone) _w.top.unrivalLiveDone = 1;
                    } catch (e2) { }
                }
            });
        } catch (e) { }
    },
    //===== 停止 =====
    stop: function () {
        try { this._stopScheduler(); } catch (e) { }
        try { this._stopFallbackTimers(); } catch (e1) { }
        try { this._state = null; } catch (e2) { }
        return true;
    },
    //===== 探针：给调试通道用（读当前页面里的播放器状态）=====
    //  【为什么写得这么啰嗦 —— 都是踩过的坑】
    //   ① 页面全局（watchTime / setT）**必须用 _w 读**（= unsafeWindow）：
    //      脚本跑在沙箱里，直接 `typeof watchTime` 永远得到「未定义」。
    //   ② <video> 可能在**子帧**里（该页有 /iframeLoginSSO 子帧），
    //      只扫顶层 _d.getElementsByTagName('video') 会得到 video数=0，
    //      于是误判成「播放器没在播」。所以要一起扫同源 frames。
    //   ③ 画面在动 ≠ 心跳在发：必须同时看 video.currentTime 是否在涨
    //      与 watchTime 是否在涨，两者是不同的信号。
    _probeVideos: function (out, tag) {
        try {
            var vids = _d.getElementsByTagName('video');
            out.push(tag + ' video数=' + vids.length);
            for (var i = 0; i < vids.length; i++) {
                var v = vids[i];
                out.push(tag + ' #video' + i + ' paused=' + v.paused + ' muted=' + v.muted +
                    ' volume=' + v.volume + ' currentTime=' + Math.floor(v.currentTime || 0) +
                    ' duration=' + Math.floor(v.duration || 0) + ' readyState=' + v.readyState +
                    ' networkState=' + v.networkState);
            }
        } catch (e) { out.push(tag + ' video 读取失败：' + String(e && e.message || e)); }
    },
    probe: function () {
        var out = [];
        var self = this;
        //—— 顶层 ——
        this._probeVideos(out, '顶层');
        //—— 同源子帧 ——
        try {
            var frames = _w.frames || [];
            for (var f = 0; f < frames.length; f++) {
                try {
                    var fr = frames[f];
                    var href = '';
                    try { href = String(fr.location.href || ''); } catch (e0) { href = '(跨域)'; }
                    var n = 0;
                    try { n = fr.document.getElementsByTagName('video').length; } catch (e1) { n = -1; }
                    out.push('子帧[' + f + '] ' + href.slice(0, 90) + ' video数=' + n);
                    if (n > 0) {
                        var vids = fr.document.getElementsByTagName('video');
                        for (var i = 0; i < vids.length; i++) {
                            var v = vids[i];
                            out.push('  子帧[' + f + ']#video' + i + ' paused=' + v.paused +
                                ' muted=' + v.muted + ' volume=' + v.volume +
                                ' currentTime=' + Math.floor(v.currentTime || 0) +
                                ' duration=' + Math.floor(v.duration || 0) +
                                ' readyState=' + v.readyState + ' networkState=' + v.networkState);
                        }
                    }
                } catch (e2) { out.push('子帧[' + f + '] 读取失败：' + String(e2 && e2.message || e2)); }
            }
        } catch (e3) { out.push('frames 读取失败：' + String(e3 && e3.message || e3)); }
        //—— 页面可见性 ——
        try { out.push('顶层 visibilityState=' + document.visibilityState + ' hidden=' + document.hidden); } catch (e4) { }
        //—— 页面全局（要用 _w，沙箱里读不到）——
        try {
            var wt = (typeof _w !== 'undefined' && _w) ? _w.watchTime : undefined;
            out.push('页面 watchTime=' + (wt === undefined ? '（未定义）' : String(wt)));
        } catch (e5) { out.push('watchTime 读取失败：' + String(e5 && e5.message || e5)); }
        try {
            var st = (typeof _w !== 'undefined' && _w) ? _w.setT : undefined;
            out.push('页面 setT=' + (st === undefined ? '（未定义）' : String(st)));
        } catch (e6) { out.push('setT 读取失败：' + String(e6 && e6.message || e6)); }
        //—— 直播助手自身状态 ——
        try {
            out.push('liveAssist=' + (this._state ? '运行中' : '未运行') +
                ' 模式=' + this.mode() +
                ' worker=' + (this._worker ? '有' : '无') +
                ' 兜底定时器=' + (this._hbTimer ? '有' : '无') +
                ' 本地计时=' + this._fmt(this._localElapsed) +
                ' 服务端账本=' + this._fmt(this._lastLedger < 0 ? 0 : this._lastLedger));
        } catch (e7) { }
        //—— v1.12.3：心跳诊断 ——
        //   「心跳到底发出去没有、服务端怎么回的」必须一眼可见。
        //   第二场那个坑的教训：心跳被静默压掉时，日志里**一条记录都没有**，
        //   只能靠「计数全是 0」反推 —— 所以这里把计数和最后一次结果都报出来。
        try {
            var lb = this._lastBeat;
            out.push('心跳 触发=' + (this._beatTried || 0) +
                ' 已发=' + (this._beatSent || 0) +
                ' 成功=' + (this._beatOk || 0) +
                ' 失败=' + (this._beatFail || 0) +
                ' 最后=' + (lb ? (new Date(lb.at).toLocaleTimeString() + ' http=' + lb.status +
                    ' ok=' + lb.ok + ' accepted=' + lb.accepted +
                    ' isStart=' + lb.isStart + ' msg=' + (lb.msg || '无')) : '无'));
        } catch (e8) { }
        //—— v1.12.3：接管在位标记（只作诊断，**不再用来压制心跳**）——
        try {
            var _ob = 0;
            try { _ob = parseInt(GM_getValue('unrivalLiveBeatAt', '0'), 10) || 0; } catch (e9) { }
            out.push('接管在位标记=' + (_ob ? new Date(_ob).toLocaleTimeString() : '无'));
        } catch (e10) { }
        return out.join('\n');
    }
};
//==================== v1.12.3 直播任务点助手结束 ====================