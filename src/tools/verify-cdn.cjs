// 自检：校验 CDN 上的发布件与本地 dist/ **逐字节一致**
//
// 用法：
//   node src/tools/verify-cdn.cjs
//   node src/tools/verify-cdn.cjs --host cdn.jsdelivr.net
//   node src/tools/verify-cdn.cjs --wait 300      # 最多等 300 秒等它同步
//
// 【为什么必须比对字节，而不能只看 @version】
//   v1.11.6 发版实测踩到的坑：jsDelivr 大陆镜像（jsd.onmicrosoft.cn）上，
//   `chaoxing-helper.meta.js` 已经刷成新版（@version 1.11.6-AI），
//   但 `chaoxing-helper.user.js` **仍是旧版**（@version 1.11.5-AI）。
//   也就是说 —— 只看 meta.js 的版本号会得到「已经同步了」的假结论。
//
//   而这个状态是**危险**的：用户点「检查更新」，脚本猫读 meta.js 得知有新版本，
//   再去 @downloadURL 下载 —— 拿到的是旧版，装上去版本没变，
//   下次检查还是「有新版本」，用户会一直卡在循环里。
//
//   另一个坑：`purge.jsdelivr.net` 的 purge 接口**刷不到大陆镜像**（独立缓存）。
//
// 【退出码】0 = 全部一致；1 = 有不一致或超时。

const fs = require('fs');
const https = require('https');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..', '..');
const DIST = path.join(ROOT, 'dist');

// 正式版实际在用的域名（v1.11.6 起）
const DEFAULT_HOST = 'jsd.onmicrosoft.cn';

function arg(name, dflt) {
    const i = process.argv.indexOf('--' + name);
    return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : dflt;
}

const host = arg('host', DEFAULT_HOST);
const waitSec = parseInt(arg('wait', '0'), 10);
const FILES = ['chaoxing-helper.meta.js', 'chaoxing-helper.user.js'];

function fetchTo(url) {
    return new Promise((resolve, reject) => {
        const req = https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0', 'Cache-Control': 'no-cache' } }, (res) => {
            if (res.statusCode !== 200) {
                res.resume();
                reject(new Error('HTTP ' + res.statusCode));
                return;
            }
            const chunks = [];
            res.on('data', (c) => chunks.push(c));
            res.on('end', () => resolve(Buffer.concat(chunks)));
        });
        req.on('error', reject);
        req.setTimeout(30000, () => req.destroy(new Error('timeout')));
    });
}

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

function localOf(f) {
    const p = path.join(DIST, f);
    if (!fs.existsSync(p)) return null;
    return fs.readFileSync(p);
}

function versionOf(buf) {
    const m = buf.toString('utf8').match(/@version\s+(\S+)/);
    return m ? m[1] : '?';
}

async function checkOnce() {
    const rows = [];
    for (const f of FILES) {
        const local = localOf(f);
        if (!local) { rows.push({ f, ok: false, note: '本地 dist/ 里没有这个文件' }); continue; }
        const url = `https://${host}/gh/qianbkk/chaoxing-helper@main/dist/${f}`;
        let remote;
        try { remote = await fetchTo(url); }
        catch (e) { rows.push({ f, ok: false, note: '拉取失败: ' + e.message }); continue; }
        const lh = sha256(local), rh = sha256(remote);
        rows.push({
            f, ok: lh === rh,
            note: lh === rh ? '一致' : `不一致（本地 ${lh.slice(0, 12)} / CDN ${rh.slice(0, 12)}；CDN 版本 ${versionOf(remote)}，本地版本 ${versionOf(local)}）`,
        });
    }
    return rows;
}

(async () => {
    console.log(`校验目标: https://${host}/gh/qianbkk/chaoxing-helper@main/dist/`);
    console.log('本地基准: dist/');
    console.log('');

    const deadline = Date.now() + waitSec * 1000;
    let rows = await checkOnce();
    let attempt = 1;

    while (rows.some((r) => !r.ok) && Date.now() < deadline) {
        const bad = rows.filter((r) => !r.ok).map((r) => r.f).join(', ');
        console.log(`第 ${attempt} 次：${bad} 还不一致，继续等（最多 ${waitSec}s）…`);
        await new Promise((r) => setTimeout(r, 15000));
        rows = await checkOnce();
        attempt++;
    }

    console.log('');
    let failed = 0;
    for (const r of rows) {
        console.log(`  [${r.ok ? 'OK  ' : 'FAIL'}] ${r.f}  ${r.note}`);
        if (!r.ok) failed++;
    }
    console.log('');
    if (failed) {
        console.log(`结果: ${failed} 个文件与本地 dist/ 不一致`);
        console.log('');
        console.log('处理办法：');
        console.log('  1. 再等一会儿重跑（CDN 内容存储滞后是常见现象）');
        console.log('  2. node src/tools/purge-cdn.cjs   （只对 jsDelivr 主站有效，');
        console.log('     对 jsd.onmicrosoft.cn 无效 —— 它是独立缓存）');
        console.log('  3. 绝不要在这种状态下发 Release —— 用户会下载到旧版并卡在更新循环里');
        process.exit(1);
    }
    console.log('结果: 全部与本地 dist/ 逐字节一致');
    process.exit(0);
})();
