$ErrorActionPreference = 'Stop'
# =============================================================================
# 【临时探测脚本 / test】在真实 Chrome 里测「隐藏标签页的节流」
#
# 目的：验证 Web Worker 的定时器在标签页 hidden 时是否还按 100ms/1s 正常触发。
#   · 整条直播实现押在这条假设上（主线程定时器会被 Chrome 节流，Worker 不会）。
#   · 必须在**用户真实 Chrome**（PID 2400，仅 --source-shortcut-location=taskbar，
#     默认节流开启）里测，不能用自动化实例（可能带 --disable-background-timer-throttling）。
#
# 做法：
#   1. 用 aardio 把真实 Chrome 拉到前台，Ctrl+T 开新标签页，粘入 probe.html（本地 file://）
#   2. probe.html 自己把主线程与 Worker 的 tick 计数写进 localStorage（跨标签页可读）
#   3. 再开一个标签页（让 probe 页变 hidden），等 >5 分钟（Chrome 强化节流阈值）
#   4. 回到 probe 页读计数，或从任一 chaoxing 页读 localStorage
#
# 判定：
#   主线程 tick 远小于墙钟秒数  → 主线程被节流
#   Worker tick ≈ 墙钟秒数      → Worker 不被节流 → 路线成立
# =============================================================================

$probe = @'
<!DOCTYPE html><html><head><meta charset="utf-8"><title>节流探针</title></head><body>
<h3 id="s">启动中…</h3>
<script>
var K = 'thr_probe';
function load(){ try { return JSON.parse(localStorage.getItem(K) || 'null'); } catch(e){ return null; } }
function save(d){ try { localStorage.setItem(K, JSON.stringify(d)); } catch(e){} }
var st = load() || { main:0, worker:0, events:[], start:Date.now(), hiddenAt:null };
st.start = st.start || Date.now();
// 每次载入都记录一次可见性事件
st.events.push({t:Date.now()-st.start, state:document.visibilityState, at:new Date().toISOString()});
if (st.events.length > 40) st.events = st.events.slice(-40);
save(st);
setInterval(function(){ st.main++; save(st); }, 1000);
try {
  var src = "setInterval(function(){ postMessage(1); }, 1000);";
  var w = new Worker(URL.createObjectURL(new Blob([src], {type:'application/javascript'})));
  w.onmessage = function(){ st.worker++; };
  window.__w = w;
} catch(e) { st.workerErr = String(e && e.message || e); }
document.addEventListener('visibilitychange', function(){
  st.events.push({t:Date.now()-st.start, state:document.visibilityState, at:new Date().toISOString()});
  if (document.visibilityState === 'hidden') st.hiddenAt = Date.now();
  save(st);
});
function render(){
  var d = load() || st;
  document.getElementById('s').textContent =
    '主线程tick=' + d.main + ' WorkerTick=' + d.worker +
    ' 运行时长=' + Math.round((Date.now()-d.start)/1000) + 's' +
    ' 事件=' + JSON.stringify(d.events);
  setTimeout(render, 1000);
}
render();
</script></body></html>
'@
$path = 'D:\AI\MiniMax_space\chaoxing-helper\tmp\throttle-probe.test.html'
[System.IO.File]::WriteAllText($path, $probe, (New-Object System.Text.UTF8Encoding($false)))
Write-Output ("探针页已写入: {0}  ({1} 字节)" -f $path, (Get-Item $path).Length)
