//==================== v1.12.3 直播播放页接管开始 ====================
// 【v1.12.3 改了什么 —— 全部来自 2026-12-04 两场直播的对照实测】
//
//   实测现场：
//     · 第一场（跑 v1.12.1）：脚本心跳 13:51:54 起持续发（日志「[视频] 已开始上报直播观看时长」），
//       账本 44 分钟墙钟 = 44 分钟计分（1× 真实时间），同期官方播放器 watchTime 一直是 0。
//     · 第二场（跑 v1.12.2）：接管在 16:48:49 **成功**（本模块头「已接管官方心跳计时」那条日志），
//       但 72 分钟里脚本心跳**一条都没发出去**（成功日志没有、失败日志也没有 —— v1.12.2 的互斥是
//       **静默 return、不打日志**），账本只从 0 涨到 60998 ms（61 秒）。
//
//   ⇒ 根因：**v1.12.2 的「接管优先」把计分源换掉了**。
//      被换掉的那条（脚本自己的 GM_xmlhttpRequest 心跳）是**唯一被实测验证会计分**的路径；
//      被换上来的那条（接管驱动的官方 setFunction → /saveTimePc）**从未被单独验证过计分**。
//
//   ⇒ v1.12.3 的做法：**计分源回到脚本心跳；本模块不再发官方计分请求。**
//      「不能两条心跳流同时发」（否则服务端可能按两倍计分）这个约束，改由本模块
//      **结构性抑制**来保证：接管时把官方那个 setFunction 换成「只加计数、不发请求」的替身。
//
//   ⚠️ 措辞纪律：
//      「官方心跳根本不计分」目前**只是推断**（第二场 72 分钟只换来 61 秒，但那一轮脚本心跳
//      被压住了，变量没分开）。要坐实，需要一场「官方心跳单独跑」的对照实验。
//      v1.12.3 起两边都有诊断日志（接管侧「官方计分请求已抑制」、学习侧「心跳已发/成功/失败」），
//      下一场直播就能把变量分开。**在坐实之前，别把任何一边写成定论。**
//
// =============================================================================
//
// 【v1.12.2 改了什么 —— 全部来自真实页面实测（v1.12.1 装上后的第一次真实运行）】
//
//   实测现场：v1.12.1 装上 → 直播任务**确实被分派了**（后台打开了官方回放页），
//   但探针（liveprobe）显示：
//       直播接管=未接管  驱动次数=0
//       接管页 video=paused=true muted=false currentTime=0 readyState=0 networkState=2
//       接管页 watchTime=0   页面 setT=null
//   ⇒ 三个问题：
//     ① **接管一次都没成功**。v1.12.1 在 init() 里先判「现在是不是播放器页」，
//        不是就直接 return，等于**一次机会都没有**；而且它拿「页面里有没有 setFunction」
//        当判定条件，一判定扑空就再也不试。
//        ⚠️ 扑空的**原因还没定**：现有证据只能说明页面的 `var watchTime` / `var setT`
//        读得到（说明那个内联 script 块**已经跑过**），所以更可能是
//        **`setFunction` 并不是可达的全局**（它和 watchTime 在同一个 script 块里，
//        但也可能被别的结构包住）—— 要靠 v1.12.2 新加的探针字段
//        「页面函数 setFunction=有/无」来分辨，本版**不下结论**。
//        v1.12.2：判定条件改成「域名 + 播放器特征」，setFunction 是否就绪交给重试循环，
//        并且**接管不上时把原因写进日志**（不再静默）。
//     ② **视频压根没起播**：paused=true 且 muted=false → 浏览器按「有声自动播放」策略拦下，
//        官方页面自己的 playHandler 因此从不触发 → watchTime 停在 0 → 官方心跳一条都没发。
//        v1.12.2：接管时主动**静音 + play()**，并把起播失败的原因（readyState/networkState）报出来。
//     ③ 官方页面里那些函数/变量到底在不在，之前**没法确认**（只能看到 watchTime/setT 读得到）。
//        v1.12.2：探针里直接报 setFunction / playHandler / handleWatchMomentJob /
//        myVid / streamName 在不在 —— 下次不用再猜。
//
//   ⚠️ 仍需实测确认：接管成功之后，**最小化时账本到底涨不涨**。
//      这一条必须等真实跑一轮（可见 / 最小化各一次 liveprobe + 账本增量）才算数。
//
//   ⚠️ 更正（2026-12-04 同一轮的实测结论，对 v1.12.0/v1.12.1 的说法很重要）：
//      v1.12.0/v1.12.1 都写着「本项目自己的请求不带登录 Cookie，服务端是否认可尚未实测确认」，
//      并据此认为「时长只能由官方播放器产生」。**实测推翻了这条**：
//      脚本自己发的心跳**被计分，且是 1× 真实时间** —— 13:53→14:37 账本涨了 44 分钟
//      （14 个 +300 秒的台阶），同期官方播放器 watchTime 一直是 0、一条心跳都没发。
//      【机制上的推断，尚未单独验证】最可能的原因是 GM_xmlhttpRequest 带上了目标站点的 Cookie
//      （对照：PowerShell 裸请求 30 秒节奏 → 0 增长）。
//      ⇒ 「后台/最小化也能计分」靠的是**脚本自己那条心跳**，不是官方播放器；
//        官方播放器在后台标签页里连视频都起不来
//        （浏览器拦下有声自动播放 → paused=true → watchTime 永远是 0）。
//      ⇒ 所以这个「接管」模块的价值是：**让回放页真的播起来**（真实观看的合规面），
//        计时则由脚本心跳兜底；两边靠 GM 键 unrivalLiveBeatAt 协调，避免重复计分。
//      ⚠️ 更正（v1.12.3）：**「靠 GM 键协调」这条路已经被实测推翻** ——
//        那个键是**静默**判据：键一新，学习页就悄悄不发心跳了（不成功也不失败、不打任何日志）。
//        2026-12-04 第二场直播 72 分钟只记 61 秒，根因就在这里（详见本模块头）。
//        v1.12.3 改成由本模块**结构性抑制官方计分请求**，不再用键去压制学习页的心跳。
//
// =============================================================================
//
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
//   · B：脚本自己发心跳，**不打开回放页、不播放视频** —— 「不看也能计时」。
//     v1.12.2 起技术上已可行（脚本心跳实测会被计分），但**默认仍然关闭**：
//     这是「挂机」灰区里最明显的一档，属于用户自己的取舍。
//   · 本模块：回放页**真的在播**（静音续播），脚本心跳只是兜底 —— 计时口径与官方一致。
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
    //v1.12.3：官方计分请求是否已被抑制 + 官方 watchTime 推进次数 + 相关日志标志
    _beatSuppressed: false,
    _origSetFunction: null,
    _wtPushed: 0,
    _logNoSuppress: false,

    log: function (msg, color) {
        try { if (typeof liveAssist !== 'undefined' && liveAssist && liveAssist.log) liveAssist.log(msg, color); } catch (e) { }
    },
    //===== 是不是官方直播回放页 =====
    //  【v1.12.2 改这里的原因 —— 真实页面实测出来的】
    //    v1.12.1 把「页面里有 setFunction」当成接管的前提，结果实测**一次都没接管上**：
    //    探针显示 直播接管=未接管 驱动次数=0，而 watchTime=0（页面的全局变量能读到，
    //    说明页面脚本已经跑过、变量是全局的）。
    //    ⇒ 页面脚本就绪的**时机**不可靠：脚本注入的那一刻，官方页面里的
    //      setFunction / myVid 可能还没出现（官方页面的内联脚本 + video.js 初始化较晚）。
    //    所以现在：**不拿 setFunction 当判定条件**，只拿「域名 + 播放器特征」判定，
    //    setFunction 是否就绪交给 arm() 每 500ms 重试判断。
    isPlayerPage: function () {
        try {
            if (!this.HOST_RE.test(String(location.host))) return false;
            if (typeof _w === 'undefined' || !_w) return false;
            if (_w.myVid || _w.streamName || _w.vdoid) return true;
            if (typeof _d !== 'undefined' && _d && _d.getElementById && _d.getElementById('video')) return true;
            return false;
        } catch (e) { return false; }
    },
    //===== 官方心跳函数就绪了没有 =====
    hasOfficialBeat: function () {
        try {
            return !!(typeof _w !== 'undefined' && _w && typeof _w.setFunction === 'function');
        } catch (e) { return false; }
    },
    //===== v1.12.3：抑制官方那条计分请求（结构性保证「全局只有一条心跳流」）=====
    //  官方 setFunction 的内容（从官方回放页的内联脚本里读出来的）：
    //      function setFunction() {
    //          watchTime += 1;
    //          if (watchTime == 1)      → GET /saveTimePc?…&isStart=0
    //          if (watchTime % 30 == 0) → GET /saveTimePc?…&isStart=1
    //      }
    //  ⇒ 那两条 GET 就是**第二条心跳流**。v1.12.3 把它换成「只加计数、不发请求」的替身：
    //     · 官方那条 watchTime 计数照旧推进（断点续看打点要用这个值）；
    //     · /saveTimePc 一条都不再发 —— 计分只由学习页那条脚本心跳产生。
    //  这样「两条流不能同时发」就由**结构**保证，而不是靠一个会静默失效的键。
    //  ⚠️ 「官方心跳根本不计分」目前**只是推断**（见本模块头）—— 别把它写成定论。
    _suppressOfficialBeat: function () {
        try {
            if (this._beatSuppressed) return true;
            if (typeof _w === 'undefined' || !_w) return false;
            var orig = _w.setFunction;
            if (typeof orig !== 'function') return false;
            this._origSetFunction = orig;
            _w.setFunction = function () {
                //只保留官方那条 watchTime 计数，不再发 saveTimePc
                try { _w.watchTime = (Number(_w.watchTime) || 0) + 1; } catch (e) { }
            };
            this._beatSuppressed = true;
            return true;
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
    //===== 让播放器真的播起来 =====
    //  【v1.12.2 实测补充】真实页面上看到的是：
    //    顶层 <video> 存在，但 paused=true muted=false volume=1 currentTime=0 readyState=0
    //    → 浏览器按「有声自动播放」策略拦下了起播，官方页面自己的 playHandler 因此从不触发，
    //      watchTime 停在 0，官方心跳一条都没发出去。
    //    所以这里要做的是：**静音 + 主动 play()**，然后再谈接管时钟。
    ensurePlaying: function () {
        var v = this.video();
        if (!v) return false;
        if (this.playing()) { this._playTries = 0; return true; }
        try {
            if (v.paused && !v.ended) {
                try { v.muted = true; } catch (e0) { }
                try {
                    var p = v.play();
                    if (p && typeof p.catch === 'function') p.catch(function () { });
                } catch (e1) { }
                this._playTries++;
                if (this._playTries === 1) {
                    this.log('[视频] 播放器没有在播（浏览器默认拦下有声自动播放），已静音并请求播放', 'blue');
                } else if (this._playTries === 10) {
                    this.log('[视频] 播放器仍未起播（已尝试 10 次）：readyState=' + v.readyState +
                        ' networkState=' + v.networkState + ' —— 可能是视频源还没加载出来，先不心跳', 'orange');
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
            //v1.12.3：接管在位标记 —— **只作诊断**（探针能看到「接管在不在位」），
            //   不再用来压制学习页的心跳。原因见本模块头：v1.12.2 用它压制，
            //   结果把唯一被验证会计分的脚本心跳换掉了（第二场 72 分钟只记 61 秒）。
            try { GM_setValue('unrivalLiveBeatAt', String(Date.now())); } catch (e3) { }
            //① 接管官方那个 1 秒定时器，避免两边重复计数
            try { if (_w.setT) { clearInterval(_w.setT); _w.setT = null; } } catch (e0) { }
            //② v1.12.3：**不再让官方那个 setFunction 发计分请求**。
            //   官方 setFunction 内部会 GET /saveTimePc（isStart=0/1）—— 那就是第二条心跳流，
            //   两条流同时发可能被服务端按两倍计分。
            //   arm() 里已经把官方 setFunction 换成「只加计数、不发请求」的替身，
            //   这里调用它只是**推进官方那条 watchTime 计数**（断点续看打点要用）。
            try {
                if (this._beatSuppressed) {
                    _w.setFunction();
                    this._wtPushed++;
                } else if (!this._logNoSuppress) {
                    this._logNoSuppress = true;
                    this.log('[视频] 没能抑制官方计分请求，本页不再推进官方心跳时钟 —— 避免两条心跳流同时发', 'orange');
                }
            } catch (e1) {
                if (!this._logFail) {
                    this._logFail = true;
                    this.log('[视频] 推进官方 watchTime 计数失败，本页不再驱动心跳：' + String(e1 && e1.message || e1), 'orange');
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
    //  【v1.12.2】失败时要**说清原因**，不能又一次静默不接管（v1.12.1 就是栽在这）。
    arm: function () {
        var self = this;
        try {
            if (this._armed) return true;
            if (!this.isPlayerPage()) return false;
            if (typeof liveAssist === 'undefined' || !liveAssist.enabled()) return false;
            var v = this.video();
            if (!v) { this._sayWait('接管等待中：页面里还没有 <video> 元素'); return false; }
            if (!this.hasOfficialBeat()) {
                this._sayWait('接管等待中：页面里还没找到官方心跳函数 setFunction');
                return false;
            }
            //v1.12.3：先把官方那条计分请求抑制掉，再接管时钟 ——
            //   顺序不能反：抑制不成功就不能推进官方心跳时钟，否则会多出一条心跳流。
            if (!this._suppressOfficialBeat()) {
                this._sayWait('接管等待中：没能抑制官方心跳函数 setFunction 的计分请求');
                return false;
            }
            this._armed = true;
            this._armedAt = Date.now();
            //⓪ 一接管就把官方那个 1 秒定时器停掉 —— 从此刻起由我们按同样节奏驱动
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
            //⑤ 接管上就把播放器叫醒（否则官方 playHandler 不会触发，watchTime 永远是 0）
            this.ensurePlaying();
            if (!this._logArmed) {
                this._logArmed = true;
                this.log('[视频] 直播回放页已接管官方心跳计时（媒体时钟驱动，1 秒一拍，与官方节奏一致）', 'green');
            }
            return true;
        } catch (e) {
            this._sayWait('接管异常：' + String(e && e.message || e));
            return false;
        }
    },
    //===== 接管不上时把原因说出来（每种原因只说一次）=====
    _sayWait: function (why) {
        try {
            if (this._lastWhy === why) return;
            this._lastWhy = why;
            this._waitTries = (this._waitTries || 0) + 1;
            if (this._waitTries === 1 || this._waitTries % 20 === 0) {
                this.log('[视频] ' + why + '（第 ' + this._waitTries + ' 次尝试接管）', 'orange');
            }
        } catch (e) { }
    },
    //===== 解除接管 =====
    disarm: function () {
        try { if (this._worker) { this._worker.terminate(); this._worker = null; } } catch (e) { }
        try { if (this._timer) { clearInterval(this._timer); this._timer = null; } } catch (e1) { }
        //v1.12.3：解除接管时把官方 setFunction **还原**回去 ——
        //   否则用户自己手动看回放时官方页面也不再上报，等于把页面改坏了。
        try {
            if (this._beatSuppressed && this._origSetFunction && typeof _w !== 'undefined' && _w) {
                _w.setFunction = this._origSetFunction;
            }
        } catch (e2) { }
        this._beatSuppressed = false;
        this._armed = false;
        return true;
    },
    //===== 状态（给探针看）=====
    //  【v1.12.2】把「页面里到底有什么」一次性报出来，
    //    下次不用再靠猜：setFunction / myVid / streamName 在不在，一眼可见。
    state: function () {
        var out = [];
        try {
            out.push('直播接管=' + (this._armed ? '已接管' : '未接管') +
                ' 驱动次数=' + this._driven +
                ' 上次驱动=' + (this._lastDrive ? new Date(this._lastDrive).toLocaleTimeString() : '无') +
                ' 尝试接管=' + (this._tries || 0) + ' 次');
        } catch (e) { }
        //v1.12.3：官方计分请求是否已被抑制 + 官方 watchTime 推进次数（取证用）
        try {
            out.push('官方计分请求已抑制=' + (this._beatSuppressed ? '是' : '否') +
                ' 官方watchTime推进=' + (this._wtPushed || 0) + ' 次');
        } catch (e6) { }
        try {
            var v = this.video();
            out.push('接管页 video=' + (v ? ('paused=' + v.paused + ' muted=' + v.muted +
                ' currentTime=' + Math.floor(v.currentTime || 0) +
                ' readyState=' + v.readyState + ' networkState=' + v.networkState) : '未找到'));
        } catch (e1) { }
        try {
            out.push('接管页 watchTime=' + (typeof _w !== 'undefined' && _w ? String(_w.watchTime) : '（读不到）'));
        } catch (e2) { }
        try {
            out.push('页面函数 setFunction=' + (this.hasOfficialBeat() ? '有' : '无') +
                ' playHandler=' + (typeof _w !== 'undefined' && _w && typeof _w.playHandler === 'function' ? '有' : '无') +
                ' handleWatchMomentJob=' + (typeof _w !== 'undefined' && _w && typeof _w.handleWatchMomentJob === 'function' ? '有' : '无'));
        } catch (e3) { }
        try {
            out.push('页面参数 myVid=' + (typeof _w !== 'undefined' && _w && _w.myVid ? '有' : '无') +
                ' streamName=' + (typeof _w !== 'undefined' && _w && _w.streamName ? String(_w.streamName) : '无') +
                ' vdoid=' + (typeof _w !== 'undefined' && _w && _w.vdoid ? String(_w.vdoid) : '无'));
        } catch (e4) { }
        try {
            if (this._lastWhy) out.push('未接管原因=' + this._lastWhy);
        } catch (e5) { }
        return out.join('\n');
    },
    //===== 入口：不管当前是不是播放器页，都挂上重试 =====
    //  【v1.12.2 改这里的原因】v1.12.1 在 init() 里先问「现在是不是播放器页」，
    //    不是就直接 return —— 于是**一次机会都没有**（实测就是没接管上）。
    //    现在改成：无论何时都挂一个 500ms 的重试循环（最多约 60 秒），
    //    官方页面的脚本 / video.js 初始化得晚也没关系。
    init: function () {
        var self = this;
        try {
            var tryArm = function () {
                self._tries++;
                if (self.arm()) return true;
                if (self._tries > 120) return false;   // 约 60 秒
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
//==================== v1.12.3 直播播放页接管结束 ====================