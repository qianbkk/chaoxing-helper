//==================== v1.12.1 直播播放页接管开始 ====================
// 【v1.12.1 解决什么】
//   v1.12.0 的模式 A 是「后台打开官方回放页，时长由官方播放器产生」。
//   实测下来这条路**最小化就不计时**；卡点在官方播放器自己的心跳定时器 / 播放状态上，
//   具体是哪一条（见下面的实测数据）**尚未定论**。
//
// 【官方播放器的心跳是怎么发的 —— 读源码读出来的，不是猜的】
//   官方回放页（https://zhibo.chaoxing.com/<liveId>）的内联脚本里有：
//       function playHandler() {
//           window.clearInterval(setT);
//           setT = window.setInterval(setFunction, 1000);   // ← 1 秒一拍
//           window.setInterval(handleWatchMomentJob, 1000); // ← 断点续看打点
//       }
//       function setFunction() {
//           watchTime += 1;                                  // ← 计时就靠这个变量
//           if (watchTime == 1)      → GET /saveTimePc?…&isStart=0
//           if (watchTime % 30 == 0) → GET /saveTimePc?…&isStart=1
//       }
//   也就是说：**心跳节奏 = watchTime 每涨 1 走一拍**，而 watchTime 由页面定时器推进。
//   Chrome 对隐藏标签页的定时器有节流（隐藏后钳到 1 秒；隐藏超过 5 分钟进入强化节流，
//   每分钟才跑一次）—— 但**本机到底是不是被它掐的，尚未实测确认**（见下）。
//
// 【本机实测数据（tmp/ 里的取证脚本，见 tmp/player-observation.out.txt）】
//   · 窗口可见、播放器在播 → 账本 +30000 ms（官方 30 秒节奏确实记分）
//   · 窗口最小化           → 账本 +0
//   ⚠️ **「最小化不计时」的成因目前未定**，不要写成已证结论：
//     · 那次最小化观测窗只有约 91 秒，而 Chrome 对隐藏标签页**前 5 分钟**仍按约 1 秒/次
//       触发定时器 —— 单靠「被节流」解释不了「完全 +0」；
//     · 另一次窗口**可见**、但播放器显示 Pause 时，账本同样 +0 —— 还有「后台自动暂停」
//       这条可能路径。
//     ⇒ 本模块的接管**同时覆盖两种可能**（定时器被掐 / 后台被自动暂停）：
//       既换掉时钟，也负责在页面隐藏时把暂停的播放器静音续播。
//       到底哪一条是主因，装上后用「可见 / 最小化各跑一次 liveprobe，
//       对比 watchTime 与接管驱动次数」再定论（⚠️ 待实测，尚未验证）。
//
// 【v1.12.1 的做法：只换时钟，不自己造请求】
//   · 本模块**不新增任何 GM_xmlhttpRequest**：真正发请求的仍然是官方自己的
//     setFunction()，请求参数、Cookie、节奏全部沿用官方逻辑 ——
//     服务端看到的就是「官方播放器在播」。
//   · 只做两件事：
//     ① 把官方那个 1 秒定时器接管掉（clearInterval(setT)）——
//        无论它掐不掐表，之后都由我们自己按 1 秒一拍驱动；
//        时钟改用**媒体时钟**（video 的 timeupdate 事件，由媒体管线驱动，
//        不受后台定时器节流影响）+ **Worker 时钟**（兜底）
//        按 1 秒一次的节奏去调用 setFunction()；
//     ② 页面被切到后台时，若播放器自己暂停了，就**静音续播**
//        （visibilitychange → play()）—— 真的在解码播放，不是伪造。
//   · **只在视频真的在播时驱动**（!paused && !ended && readyState >= 2）：
//     没在播就不发心跳 —— 绝不给「没看」的时间发上报。
//
// 【与「无人值守模式 B」的区别（别混为一谈）】
//   · B：脚本自己造心跳请求，连播放都不需要 —— 「不看也能计时」，v1.12.0 起仍然不开放。
//   · 本模块：视频是真的在播，只是**心跳时钟由我们接管** —— 计时口径与官方完全一致。
//
// 【边界（必须写清楚）】
//   · 接管只解决「后台时官方心跳停摆」，不加速：驱动节奏固定 1 秒/拍，
//     服务端记的仍是真实流逝时间；不伪造时间戳、不加密节奏、不加密度。
//   · 若官方改版换掉函数名（setFunction / handleWatchMomentJob），
//     接管会自动失效并退回「不驱动」，此时日志会说明原因。
// =============================================================================

var livePlayer = {
    HOST_RE: /(^|\.)zhibo\.chaoxing\.com$/i,
    _armed: false,
    _worker: null,
    _timer: null,
    _vid: null,
    _lastDrive: 0,
    _driven: 0,
    _armedAt: 0,
    _tries: 0,
    _logArmed: false,
    _logIdle: false,
    _logResume: false,
    _logFail: false,

    log: function (msg, color) {
        try { if (typeof liveAssist !== 'undefined' && liveAssist && liveAssist.log) liveAssist.log(msg, color); } catch (e) { }
    },
    //===== 是不是官方直播回放页 =====
    isPlayerPage: function () {
        try {
            if (!this.HOST_RE.test(String(location.host))) return false;
            if (typeof _w === 'undefined' || !_w) return false;
            return (typeof _w.setFunction === 'function');
        } catch (e) { return false; }
    },
    //===== 取播放器的 <video> =====
    video: function () {
        try {
            if (this._vid) return this._vid;
            var v = null;
            try { if (_w && _w.myVid) v = _w.myVid; } catch (e0) { }
            if (!v && typeof _d !== 'undefined' && _d) { try { v = _d.getElementById('video'); } catch (e1) { } }
            if (v) this._vid = v;
            return v;
        } catch (e) { return null; }
    },
    //===== 视频是不是真的在播 =====
    playing: function () {
        try {
            var v = this.video();
            if (!v) return false;
            if (v.paused) return false;
            if (v.ended) return false;
            if (typeof v.readyState === 'number' && v.readyState < 2) return false;
            return true;
        } catch (e) { return false; }
    },
    //===== 被切后台后播放器自己暂停了 → 静音续播 =====
    ensurePlaying: function () {
        var v = this.video();
        if (!v) return false;
        if (this.playing()) return true;
        try {
            if (v.paused && !v.ended) {
                try { v.muted = true; } catch (e0) { }
                try {
                    var p = v.play();
                    if (p && typeof p.catch === 'function') p.catch(function () { });
                } catch (e1) { }
                if (!this._logResume) {
                    this._logResume = true;
                    this.log('[视频] 页面切到后台后播放器停播了，已静音续播（浏览器有时会自动暂停后台媒体）', 'blue');
                }
            }
        } catch (e) { }
        return false;
    },
    //===== 驱动一拍（1 秒一次，与官方节奏一致）=====
    drive: function () {
        try {
            if (!this._armed) return false;
            if (typeof liveAssist !== 'undefined' && liveAssist.enabled && !liveAssist.enabled()) {
                this.disarm();
                return false;
            }
            var now = Date.now();
            if (now - this._lastDrive < 900) return false;   // 1 秒一拍
            if (!this.playing()) {
                this.ensurePlaying();
                if (!this._logIdle) {
                    this._logIdle = true;
                    this.log('[视频] 播放器当前没有在播（暂停/未出帧），心跳不驱动 —— 不给「没看」的时间发上报', 'orange');
                }
                return false;
            }
            this._logIdle = false;
            this._lastDrive = now;
            this._driven++;
            //① 接管官方那个 1 秒定时器，避免两边重复计数
            try { if (_w.setT) { clearInterval(_w.setT); _w.setT = null; } } catch (e0) { }
            //② 调官方自己的心跳函数：参数、Cookie、节奏都由官方逻辑决定
            try { _w.setFunction(); } catch (e1) {
                if (!this._logFail) {
                    this._logFail = true;
                    this.log('[视频] 调用官方心跳函数失败，本页不再驱动心跳：' + String(e1 && e1.message || e1), 'orange');
                }
                this.disarm();
                return false;
            }
            //③ 断点续看打点（官方 playHandler 里另一个 1 秒定时器；
            //   它的句柄官方没存下来 → 清不掉，只能由我们按同样的节奏补一次）
            try { if (typeof _w.handleWatchMomentJob === 'function') _w.handleWatchMomentJob(); } catch (e2) { }
            return true;
        } catch (e) { return false; }
    },
    //===== Worker 时钟（兜底；Worker 里的定时器一般不受后台节流）=====
    _startWorker: function () {
        var self = this;
        try {
            var src = 'setInterval(function(){ postMessage(1); }, 1000);';
            var blob = new Blob([src], { type: 'application/javascript' });
            var w = new Worker(URL.createObjectURL(blob));
            w.onmessage = function () { self.drive(); };
            this._worker = w;
            return true;
        } catch (e) {
            this._worker = null;
            return false;
        }
    },
    //===== 接管 =====
    arm: function () {
        var self = this;
        try {
            if (this._armed) return true;
            if (!this.isPlayerPage()) return false;
            if (typeof liveAssist === 'undefined' || !liveAssist.enabled()) return false;
            var v = this.video();
            if (!v) return false;
            this._armed = true;
            this._armedAt = Date.now();
            //⓪ 一接管就把官方那个「会被掐表」的 1 秒定时器停掉 —— 从此刻起由我们按同样节奏驱动
            //   （否则官方那个和我们的会各走各的，watchTime 会被数两次）
            try { if (_w.setT) { clearInterval(_w.setT); _w.setT = null; } } catch (e9) { }
            //① 媒体时钟：timeupdate 由媒体管线触发，不受后台定时器节流影响
            try {
                v.addEventListener('timeupdate', function () { self.drive(); }, false);
            } catch (e0) { }
            //② 可见性变化：切后台时若被暂停就静音续播
            try {
                document.addEventListener('visibilitychange', function () {
                    if (document.visibilityState === 'hidden') {
                        self.ensurePlaying();
                        self.drive();
                    }
                }, false);
            } catch (e1) { }
            //③ Worker 时钟 + ④ 主线程兜底
            if (!this._startWorker()) {
                try { this._timer = setInterval(function () { self.drive(); }, 1000); } catch (e2) { }
            }
            if (!this._logArmed) {
                this._logArmed = true;
                this.log('[视频] 直播回放页已接管官方心跳计时（媒体时钟驱动，1 秒一拍，与官方节奏一致）—— 窗口最小化也不怕被浏览器掐表', 'green');
            }
            return true;
        } catch (e) { return false; }
    },
    //===== 解除接管 =====
    disarm: function () {
        try { if (this._worker) { this._worker.terminate(); this._worker = null; } } catch (e) { }
        try { if (this._timer) { clearInterval(this._timer); this._timer = null; } } catch (e1) { }
        this._armed = false;
        return true;
    },
    //===== 状态（给探针看）=====
    state: function () {
        var out = [];
        try {
            out.push('直播接管=' + (this._armed ? '已接管' : '未接管') +
                ' 驱动次数=' + this._driven +
                ' 上次驱动=' + (this._lastDrive ? new Date(this._lastDrive).toLocaleTimeString() : '无'));
        } catch (e) { }
        try {
            var v = this.video();
            out.push('接管页 video=' + (v ? ('paused=' + v.paused + ' muted=' + v.muted +
                ' currentTime=' + Math.floor(v.currentTime || 0) +
                ' readyState=' + v.readyState) : '未找到'));
        } catch (e1) { }
        try {
            out.push('接管页 watchTime=' + (typeof _w !== 'undefined' && _w ? String(_w.watchTime) : '（读不到）'));
        } catch (e2) { }
        return out.join('\n');
    },
    //===== 入口：只在直播回放页上生效 =====
    init: function () {
        var self = this;
        try {
            if (!this.isPlayerPage()) return false;
            //① 官方页面的内联脚本可能比脚本注入晚一点 → 轮询几秒
            var tryArm = function () {
                self._tries++;
                if (self.arm()) return true;
                if (self._tries > 60) return false;   // 约 30 秒
                setTimeout(tryArm, 500);
                return false;
            };
            setTimeout(tryArm, 300);
            //② 开关是后来才打开的 → 监听存储变化，立刻接管
            try {
                if (typeof GM_addValueChangeListener === 'function') {
                    GM_addValueChangeListener('unrivalLiveAssist', function (name, oldV, newV, remote) {
                        if (newV === '1') { self.arm(); } else { self.disarm(); }
                    });
                }
            } catch (e) { }
            return true;
        } catch (e) { return false; }
    }
};
try { livePlayer.init(); } catch (e) { console.log(e); }

// =============================================================================
// 【扩展 liveAssist：记住直播任务 + 开关一打开就能接管】
//
// 【为什么需要这段】
//   v1.12.0 的流程是「页面枚举任务点 → 发现 live → 调用 liveAssist.start()」。
//   问题有两个：
//     ① 开关没开时 start() 直接 return false 且**一声不吭** →
//        用户在面板里根本看不到「为什么没反应」，只看到任务列表写着「未支持的任务（live）」。
//     ② 枚举只在页面加载时做一次。用户是在**枚举之后**才打开的开关，
//        于是这一章永远不会被重新分派 —— 除非重载整页。
//   这里补上：start() 失败时把任务记下来并说明原因；retry() 可以随时重新接管，
//   面板保存开关后与点「开始/继续」时都会调一次 retry()。
// =============================================================================
(function () {
    var _origStart = null;
    var _origProbe = null;
    try {
        _origStart = liveAssist.start;
        _origProbe = liveAssist.probe;
    } catch (e) { return; }

    //—— 记住本页的直播任务（供 retry 使用）——
    try {
        liveAssist.remember = function (pageData, item) {
            try { this._pending = { pageData: pageData, item: item }; } catch (e) { }
            return true;
        };
    } catch (e0) { }

    //—— 包一层 start：开关没开时给出明确说法，并记住任务 ——
    try {
        liveAssist.start = function (pageData, item) {
            try {
                if (!liveAssist.enabled()) {
                    liveAssist.remember(pageData, item);
                    liveAssist.log('[运行] 直播任务点助手开关未打开：这一章的直播任务点暂不自动处理（在面板「附加功能」勾选「直播任务点助手」并保存后即可接管）', 'orange');
                    return false;
                }
            } catch (e) { }
            return _origStart.apply(this, arguments);
        };
    } catch (e1) { }

    //—— 重新接管：开关打开后 / 点「开始/继续」时调用 ——
    try {
        liveAssist.retry = function () {
            var self = this;
            try {
                if (!this.enabled()) return false;
                if (this._state) return true;          // 已经在跑
                if (!this._pending) return false;
                var pd = this._pending['pageData'];
                var it = this._pending['item'];
                if (!pd || !it) return false;
                var ok = _origStart.call(this, pd, it);
                if (!ok) return false;
                var name = '直播';
                try { name = (it['property'] && (it['property']['name'] || it['property']['title'])) || '直播'; } catch (e1) { }
                var jid = '';
                try { jid = String(it['jobid'] || ''); } catch (e2) { }
                try {
                    if (jid && typeof missionList !== 'undefined' && !missionList['m' + jid]) {
                        missionList['m' + jid] = {
                            'type': 'live', 'jobid': jid, 'name': name, 'done': false, 'running': true
                        };
                    }
                    var jl = _d.getElementById('joblist');
                    if (jl && String(jl.innerHTML).indexOf('[直播]') < 0) {
                        jl.innerHTML += `
                            <div class="panel panel-default">
                                <div class="panel-body">
                                    ` + '[直播]' + name + `
                                </div>
                            </div>`
                    }
                } catch (e3) { }
                //之前因为「未支持的任务」被暂停的，这里恢复运行
                try { if (typeof pauseCtl !== 'undefined' && pauseCtl) pauseCtl.set(false); } catch (e4) { }
                this.log('[运行] 已接管直播任务点：' + name + '（后台标签页播放，进度以服务端账本为准）', 'green');
                return true;
            } catch (e) { return false; }
        };
    } catch (e3) { }

    //—— 探针里补上接管状态 ——
    try {
        liveAssist.probe = function () {
            var base = '';
            try { base = _origProbe.apply(this, arguments); } catch (e) { base = ''; }
            var extra = '';
            try { extra = (typeof livePlayer !== 'undefined') ? livePlayer.state() : ''; } catch (e1) { }
            return base + (extra ? ('\n' + extra) : '');
        };
    } catch (e4) { }
})();
//==================== v1.12.1 直播播放页接管结束 ====================
