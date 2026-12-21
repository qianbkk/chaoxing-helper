// 自检：校验 CDN 上的发布件与本地 dist/ **逐字节一致**
//
// 用法：
//   node src/tools/verify-cdn.cjs                       # 校验更新通道（cdn + @latest）
//   node src/tools/verify-cdn.cjs --ref v1.13.6          # 校验不可变 tag 路径（发版后立刻可用）
//   node src/tools/verify-cdn.cjs --host cdn.jsdelivr.net
//   node src/tools/verify-cdn.cjs --wait 300             # 最多等 300 秒等它同步
//
// 【v1.13.7 起校验的是「更新通道」：cdn.jsdelivr.net + @latest】
//   正式版的 @updateURL 与 @downloadURL 是**同一个地址**
//   （`https://cdn.jsdelivr.net/gh/…@latest/dist/chaoxing-helper.user.js`），
//   所以要校验的就是这条路径。
//   ⚠️ 「安装地址」是另一条路径（gcore + 不可变 tag `@v1.13.6`）—— 角色不同，别混。
//     要校验安装地址用：`--host gcore.jsdelivr.net --ref v1.13.6`
//
// 【为什么必须比对字节，而不能只看 @version】
//   v1.11.6 发版实测踩到的坑：jsDelivr 大陆镜像（jsd.onmicrosoft.cn）上，
//   `chaoxing-helper.meta.js` 已经刷成新版（@version 1.11.6-AI），
//   但 `chaoxing-helper.user.js` **仍是旧版**（@version 1.11.5-AI）。
//   也就是说 —— 只看 meta.js 的版本号会得到「已经同步了」的假结论。
//
//   那个状态是**危险**的：用户点「检查更新」，脚本猫读 meta.js 得知有新版本，
//   再去 @downloadURL 下载 —— 拿到的是旧版，装上去版本没变，
//   下次检查还是「有新版本」，用户会一直卡在循环里。
//   （v1.11.8 起两个地址合并成同一个，这条风险已从结构上消除。）
//
//   另一个坑：`purge.jsdelivr.net` 的 purge 接口**只覆盖 Cloudflare + Fastly 两层**，
//   刷不到 gcore / 大陆镜像 / testingcf。
//
// 【可变引用（@main / @latest）滞后 ≠ 内容错误】
//   边缘 s-maxage=43200（12 小时）且**缓存是按 POP 分的**——
//   实测同一时刻不同节点/不同 POP 返回的版本能差一版。
//   所以可变引用没跟上时，本工具会**自动分辨**：字节与本地不一致时，
//   再去不可变 tag 路径比一次；
//   若 tag 路径的字节与本地一致，说明只是边缘/区域同步滞后（内容本身是对的），
//   报「警告」而不是「失败」。
//
// 【退出码】0 = 全部一致（或只是边缘同步滞后）；1 = 有不一致或超时。

const fs = require('fs');
const https = require('https');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..', '..');
const DIST = path.join(ROOT, 'dist');

// 正式版的更新通道（v1.13.7 起）
//   v1.11.8 ~ v1.13.1 用的是 jsd.onmicrosoft.cn（jsDelivr 大陆镜像），
//   但实测（2026-12-21）那个镜像的 @latest 是**毒化缓存**：
//   Age 恒为 0、EO-Cache-Status HIT、同一小时内返回过 1.11.7 与 1.12.6（会倒退），
//   ⇒ 用户点「检查更新」永远升不到新版本。
//   v1.13.2 ~ v1.13.6 换过 gcore + fastly，实测可变引用的解析缓存是**按 POP** 的：
//   gcore@latest 停在 1.13.2、fastly@latest 停在 1.13.4。
//   v1.13.7 起用 **cdn.jsdelivr.net + @latest** —— 实测两轮都跟上了当时的最新，
//   且 cdn 是 Cloudflare 前置 ⇒ 官方 purge 接口刷得到（CF/FY 两层之一）。
const DEFAULT_HOST = 'cdn.jsdelivr.net';
const DEFAULT_REF = 'latest';

function arg(name, dflt) {
    const i = process.argv.indexOf('--' + name);
    return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : dflt;
}

const host = arg('host', DEFAULT_HOST);
const ref = arg('ref', DEFAULT_REF);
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

// 本地发布件的版本号 → 对应的不可变 tag（v1.11.8-AI → v1.11.8）
function localTag() {
    const local = localOf('chaoxing-helper.user.js');
    if (!local) return null;
    const v = versionOf(local).split('-')[0];
    return /^v?\d+\.\d+\.\d+$/.test(v) ? 'v' + v : null;
}

async function checkOnce() {
    const rows = [];
    for (const f of FILES) {
        const local = localOf(f);
        if (!local) { rows.push({ f, ok: false, note: '本地 dist/ 里没有这个文件' }); continue; }
        const url = `https://${host}/gh/qianbkk/chaoxing-helper@${ref}/dist/${f}`;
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

// 可变引用（@main / @latest）没跟上 ≠ 内容错了：
//   去不可变 tag 路径再比一次 —— 一致就说明只是边缘/区域同步滞后。
async function classifyLag(rows) {
    if (ref !== 'latest' && ref !== 'main') return rows;
    if (!rows.some((r) => !r.ok)) return rows;
    const tag = localTag();
    if (!tag) return rows;
    for (const r of rows) {
        if (r.ok) continue;
        const local = localOf(r.f);
        if (!local) continue;
        const url = `https://${host}/gh/qianbkk/chaoxing-helper@${tag}/dist/${r.f}`;
        let remote;
        try { remote = await fetchTo(url); } catch (e) { continue; }
        if (sha256(remote) === sha256(local)) {
            r.ok = true;
            r.warn = true;
            r.note += `；但 ${tag} 路径的字节与本地一致 —— 只是 ${ref} 的边缘/区域同步还没跟上（缓存按 POP 分，TTL 最长 12 小时），内容本身正确`;
        }
    }
    return rows;
}

(async () => {
    console.log(`校验目标: https://${host}/gh/qianbkk/chaoxing-helper@${ref}/dist/`);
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

    rows = await classifyLag(rows);

    console.log('');
    let failed = 0;
    let warned = 0;
    for (const r of rows) {
        console.log(`  [${r.ok ? (r.warn ? 'WARN ' : 'OK  ') : 'FAIL'}] ${r.f}  ${r.note}`);
        if (!r.ok) failed++;
        else if (r.warn) warned++;
    }
    console.log('');
    if (failed) {
        console.log(`结果: ${failed} 个文件与本地 dist/ 不一致`);
        console.log('');
        console.log('处理办法：');
        console.log('  1. 再等一会儿重跑（CDN 内容存储滞后是常见现象）');
        console.log('  2. node src/tools/purge-cdn.cjs   （只对 jsDelivr 主站与 Fastly 有效，');
        console.log('     对 jsd.onmicrosoft.cn 无效 —— 它是独立缓存）');
        console.log('  3. 绝不要在这种状态下发 Release —— 用户会下载到旧版并卡在更新循环里');
        process.exit(1);
    }
    if (warned) {
        console.log('结果: 内容一致，但可变引用（@main / @latest）尚未指向新版本（用户可能要等边缘/区域同步才看到更新）');
        process.exit(0);
    }
    console.log('结果: 全部与本地 dist/ 逐字节一致');
    process.exit(0);
})();
