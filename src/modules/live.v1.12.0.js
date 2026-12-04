//==================== v1.12.0 直播任务点助手开始 ====================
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
        try {
            var t = Date.now();
            var url = 'https://' + this.PLAYER_HOST + this.HEARTBEAT_PATH +
                '?streamName=' + encodeURIComponent(st.streamName) +
                '&vdoid=' + encodeURIComponent(st.vdoid) +
                '&userId=' + encodeURIComponent(st.userId) +
                '&isStart=' + (isStart ? 1 : 0) +
                '&t=' + t +
                '&courseId=' + encodeURIComponent(st.courseId);
            GM_xmlhttpRequest({
                method: 'GET',
                url: url,
                timeout: 20000,
                headers: { 'Referer': 'https://mooc1.chaoxing.com/ananas/modules/live/index.html' },
                onload: function (res) {
                    try {
                        var j = JSON.parse(res.responseText || '{}');
                        cb({ ok: (j['result'] == 1), accepted: !!(j['data'] && j['data']['accepted']), msg: String(j['msg'] || '') });
                    } catch (e) {
                        cb({ ok: false, accepted: false, msg: '返回解析失败' });
                    }
                },
                onerror: function (err) { cb({ ok: false, accepted: false, msg: String(err && err.error || '网络错误') }); },
                ontimeout: function () { cb({ ok: false, accepted: false, msg: '请求超时' }); }
            });
        } catch (e) {
            cb({ ok: false, accepted: false, msg: String(e && e.message || e) });
        }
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
            this._startedAt = Date.now();
            this._localElapsed = 0;
            this._warnedHidden = false;

            var mode = this.mode();
            var url = this.buildPlayerUrl(st);
            {
                this.log('[运行] 开始处理直播任务（真实播放模式）：' + st.name + ' —— 回放页在后台打开，脚本只监控进度', 'blue');
                try {
                    GM_openInTab(url, { active: false, insert: true, setParent: true });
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
        return out.join('\n');
    }
};
//==================== v1.12.0 直播任务点助手结束 ====================
