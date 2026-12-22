// =============================================================================
// release-meta.test.js —— 发布件与「发布卫生」闸门
// =============================================================================
// 这个测试守三件事：
//
//   ① 发布件的形态对不对
//      · dist/ 里只留当前发布件（脚本 + 它的元数据块），文件名固定不带版本号；
//      · 正式版声明的更新地址是同一个地址（jsDelivr 大陆镜像 @latest 的完整脚本），
//        既是「会前进的版本号源」，也是「内容确定的下载源」，且不依赖 GitHub；
//      · 元数据块能被 ScriptCat 的 HEADER_BLOCK 规则解析出 @version；
//      · 调试变体（build/）指向本机接收端，且与正式版**版本号一致**
//        —— 不一致的话接收端的版本自检会误判，调试更新链路直接断掉。
//
//   ② 发布件里**不能**有本机地址
//      正式版一旦带着 127.0.0.1 的更新地址发出去，
//      别人点「检查更新」会去连他自己机器上的 8124 端口 —— 必然失败。
//
//   ③ 发布卫生：发布件里不许残留
//      · 上游原版注入的挖矿载荷（域名 / 账号 / 启动调用）；
//      · 他人的邮箱等个人信息；
//      · 硬编码的密钥形态。
//      这三条是公开仓库的红线，写成测试才能保证**每次构建**都自动复查，
//      而不是靠人记得看一眼。
//
// 运行：node tests/release-meta.test.js
// =============================================================================
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const distDir = path.join(root, 'dist');
const scriptFile = path.join(distDir, 'chaoxing-helper.user.js');
const metaFile = path.join(distDir, 'chaoxing-helper.meta.js');
const debugFile = path.join(root, 'build', 'chaoxing-helper.debug.user.js');

// v1.11.8 起，两个更新地址**合并成同一个**（jsDelivr 的完整脚本，单地址设计）；
// 节点与 ref 换过三轮（jsd → gcore → fastly → cdn），**v1.13.7 定型**为
// 「cdn.jsdelivr.net + @latest」—— 下面是全部实测依据，别再随手改回去：
//
//   【2026-12-21 逐节点实测：可变引用（@latest / @main）的解析缓存是「按 POP」的】
//     节点                @latest 实际返回        @main 实际返回       直连延迟
//     cdn.jsdelivr.net    **1.13.6-AI ✅ 最新**  1.13.5-AI           1,362 ms
//     fastly.jsdelivr.net 1.13.4-AI              1.13.4/1.13.5-AI    7,558 ms
//     testingcf           1.13.4-AI              1.13.4-AI           1,989 ms
//     gcore               **1.13.2-AI ❌ 停两版** 1.13.4-AI           3,741 ms
//     jsd.onmicrosoft.cn  **1.11.7-AI ❌ 毒化**  1.13.4-AI             163 ms
//     （不可变 @v1.13.6 在五个节点都精确正确 ⇒ 问题出在「可变引用的解析缓存」，不是内容。）
//
//   【三条结论】
//     ① **节点必须选 cdn**：它两轮实测都跟上了当时的最新（16:30 → 1.13.4、17:45 → 1.13.6），
//        且是 Cloudflare 前置 ⇒ 官方 purge 接口刷得到（CF/FY 两层之一）。
//     ② **gcore 与 jsd.onmicrosoft.cn 永远不要做更新通道**：前者 @latest 停两版，
//        后者的 @latest 是毒化缓存（会返回旧版本甚至倒退）。
//     ③ **不要用 @main 做更新通道**：分支 → commit 的映射同样滞后
//        （实测 cdn@main 停在 1.13.5，比 @latest 还慢一步）；
//        但 @main 用在 **@icon** 上是安全的 —— 静态文件、只要文件存在就行，
//        且 src/assets/icon.png 从 v1.13.3 起才有，用 @latest 反而可能 404。
//
//   【为什么单地址设计仍然保留】
//   @updateURL 与 @downloadURL 指向**同一个**完整脚本 ⇒「读到的版本号」与
//   「下载到的字节」必然同源，结构上不可能「版本号说是新版、下到的却是旧版」
//   （v1.11.6 踩过的更新循环坑）；全程不依赖 GitHub，国内直连可用。
//
//   @updateURL   ┐
//                ├→ https://fastly.jsdelivr.net/gh/…@main/dist/chaoxing-helper.user.js
//   @downloadURL ┘
const CDN_BASE = 'https://cdn.jsdelivr.net/gh/qianbkk/chaoxing-helper@latest/dist';
const UPDATE_URL = CDN_BASE + '/chaoxing-helper.user.js';
const DOWNLOAD_URL = CDN_BASE + '/chaoxing-helper.user.js';

let pass = 0, fail = 0;
function t(name, actual, expect) {
    const a = JSON.stringify(actual), b = JSON.stringify(expect);
    if (a === b) { pass++; console.log('  [PASS] ' + name); }
    else { fail++; console.log('  [FAIL] ' + name + '\n         期望 ' + b + '\n         实际 ' + a); }
}
function section(s) { console.log('\n=== ' + s + ' ==='); }

// 取出脚本里的「==UserScript== 元数据块」
function metaBlockOf(s) {
    const m = String(s).match(/\/\/[ \t]*==UserScript==[\s\S]*?\/\/[ \t]*==\/UserScript==/);
    return m ? m[0] : '';
}

if (!fs.existsSync(scriptFile)) {
    console.error('找不到发布件: ' + scriptFile + '\n请先运行 pwsh -File src/build.ps1');
    process.exit(1);
}
const src = fs.readFileSync(scriptFile, 'utf8');
const ver = (src.match(/@version\s+(\S+)/) || [])[1];

// =============================================================================
section('1) 发布件形态');
t('发布件存在', fs.existsSync(scriptFile), true);
t('元数据块存在', fs.existsSync(metaFile), true);
const distJs = fs.readdirSync(distDir).filter(f => /\.user\.js$/i.test(f));
t('dist/ 只留当前发布件（.user.js 恰好一个）', distJs, ['chaoxing-helper.user.js']);
t('发布件有 @version', typeof ver === 'string' && ver.length > 0, true);

section('2) 正式版的更新地址');
const meta = fs.existsSync(metaFile) ? fs.readFileSync(metaFile, 'utf8') : '';
t('@updateURL 指向 CDN @main 的完整脚本（单地址：检查与下载同一份字节）',
    src.includes('// @updateURL    ' + UPDATE_URL), true);
t('@downloadURL 与 @updateURL 完全相同（避免两套缓存错配 → 更新循环）',
    src.includes('// @downloadURL  ' + DOWNLOAD_URL), true);
const dlLine = (src.split('\n').find((l) => l.includes('@downloadURL')) || '');
const ulLine = (src.split('\n').find((l) => l.includes('@updateURL')) || '');
const ulUrl = ulLine.replace(/^\s*\/\/\s*@updateURL\s+/, '').trim();
const dlUrl = dlLine.replace(/^\s*\/\/\s*@downloadURL\s+/, '').trim();
t('两个地址解析后确实相同', ulUrl === dlUrl, true);
// v1.13.7 的硬规则一：地址必须会前进 —— 钉死版本号/SHA 的话，用户永远看不到「有新版」。
t('@updateURL 用的是可变引用 @latest（不可变 tag 钉死后就不会再更新）', ulUrl.includes('@latest'), true);
t('@updateURL 没有钉死版本号或 SHA',
    /@updateURL[^\r\n]*@(v?\d+\.\d+(\.\d+)?|[0-9a-f]{7,40})\//.test(ulLine), false);
// v1.13.7 的硬规则二：**节点必须选对**。
//   2026-12-21 16:30 与 17:45 两轮逐节点实测（可变引用的解析缓存是**按 POP** 的，
//   同一节点不同机房能差一两个版本）：
//     cdn.jsdelivr.net     @latest = 1.13.6-AI ✅（两轮都跟上了当时的最新）
//     fastly.jsdelivr.net  @latest = 1.13.4-AI
//     testingcf.jsdelivr.net @latest = 1.13.4-AI
//     gcore.jsdelivr.net   @latest = 1.13.2-AI ❌ 停两版
//     jsd.onmicrosoft.cn   @latest = 1.11.7-AI ❌ 毒化缓存，停三版
//   ⇒ 只有 cdn 的 @latest 实测能立刻解析到最新版，且 cdn 是 Cloudflare 前置、
//     官方 purge 接口刷得到。详见 src/patches/patch-v1.13.7.ps1 顶部注释。
t('@updateURL 的节点是 cdn.jsdelivr.net', ulUrl.includes('https://cdn.jsdelivr.net/'), true);
t('@updateURL 不在 gcore（实测 @latest 停在 1.13.2）', ulUrl.includes('gcore.jsdelivr.net'), false);
t('@updateURL 不在 fastly（实测 @latest 停在 1.13.4）', ulUrl.includes('fastly.jsdelivr.net'), false);
t('@updateURL 不在 testingcf（实测 @latest 停在 1.13.4）', ulUrl.includes('testingcf.jsdelivr.net'), false);
// v1.13.7 的硬规则三：**不许用 @main 做更新通道**。
//   分支 → commit 的映射同样滞后（实测 cdn@main 停在 1.13.5，比 @latest 还慢一步）。
t('@updateURL 没有指向 @main 分支', ulUrl.includes('@main'), false);
t('@downloadURL 没有指向 @main 分支', dlUrl.includes('@main'), false);
// v1.13.7 的硬规则四：更新通道不得以「必须能连 GitHub」为前提（国内直连是一等约束）。
t('@updateURL 不依赖 GitHub', /github\.com|githubusercontent\.com/.test(ulUrl), false);
t('@downloadURL 不依赖 GitHub', /github\.com|githubusercontent\.com/.test(dlUrl), false);
// 回归守卫：更新通道**不许**指向 jsd.onmicrosoft.cn（它的 @latest 是毒化缓存，会返回旧版本甚至倒退）。
t('@updateURL 不指向毒化的大陆镜像 jsd.onmicrosoft.cn', ulUrl.includes('jsd.onmicrosoft.cn'), false);
t('@downloadURL 不指向毒化的大陆镜像 jsd.onmicrosoft.cn', dlUrl.includes('jsd.onmicrosoft.cn'), false);
// v1.13.7 的硬规则五：@icon 是静态文件，**不许用 @latest**
//   （src/assets/icon.png 从 v1.13.3 起才有；若 @latest 解析到更早的 tag，图标会 404）。
const iconUrl = (meta.match(/^\/\/\s*@icon\s+(\S+)/m) || ['', ''])[1];
t('@icon 用的是 @main 而不是 @latest（更早的 tag 没有这个文件）',
    String(iconUrl).includes('@main') && !String(iconUrl).includes('@latest'), true);
// v1.11.8 的硬规则四：两个字段必须同时存在。
//   ScriptCat 的 parseScriptFromCode：只有 updateurl 与 downloadurl 同时存在时
//   才用它们，否则回退 deriveMetaUrl(origin) → 检查地址会指错地方。
t('@updateURL 与 @downloadURL 两个字段都存在', !!(ulLine && dlLine), true);
t('@updateURL 指向完整脚本（单地址设计下必须是 .user.js）',
    ulUrl.endsWith('/chaoxing-helper.user.js'), true);
t('正式版的元数据里没有本机地址', metaBlockOf(src).includes('127.0.0.1'), false);
t('正式版元数据声明了仓库主页',
    metaBlockOf(src).includes('// @homepageURL  https://github.com/qianbkk/chaoxing-helper'), true);
// 调试代码保留在公开版里，但开关默认是关的 —— 装了脚本不会往任何地址发请求
t('调试开关默认关闭', src.includes("GM_getValue('unrivalDbgEnabled', '0') == '1'"), true);

section('3) 元数据块');
t('元数据块含 ==UserScript== 头', meta.includes('// ==UserScript=='), true);
t('元数据块含 ==/UserScript== 尾', meta.includes('// ==/UserScript=='), true);
t('元数据块能被 ScriptCat 的 HEADER_BLOCK 规则解析',
    /\/\/[ \t]*==User(Script|Subscribe)==([\s\S]+?)\/\/[ \t]*==\/User\1==/.test(meta), true);
t('元数据块的 @version 与脚本一致', (meta.match(/@version\s+(\S+)/) || [])[1], ver);
t('元数据块的 @updateURL 与脚本一致',
    (meta.match(/@updateURL\s+(\S+)/) || [])[1], UPDATE_URL);
t('元数据块的 @downloadURL 与脚本一致',
    (meta.match(/@downloadURL\s+(\S+)/) || [])[1], DOWNLOAD_URL);

section('4) 调试变体（本机自用）');
if (fs.existsSync(debugFile)) {
    const dbg = fs.readFileSync(debugFile, 'utf8');
    t('调试变体存在', true, true);
    t('调试变体版本号与正式版一致（否则接收端版本自检会误判）',
        (dbg.match(/@version\s+(\S+)/) || [])[1], ver);
    t('调试变体 @updateURL 指向本机接收端',
        dbg.includes('// @updateURL    http://127.0.0.1:8124/latest.meta.js'), true);
    t('调试变体 @downloadURL 指向本机接收端',
        dbg.includes('// @downloadURL  http://127.0.0.1:8124/latest.user.js'), true);
    t('调试变体除更新地址外与正式版一致',
        dbg.split('\n').filter(l => !/@(updateURL|downloadURL)/.test(l)).join('\n'),
        src.split('\n').filter(l => !/@(updateURL|downloadURL)/.test(l)).join('\n'));
} else {
    console.log('  [SKIP] 没有 build/chaoxing-helper.debug.user.js（先跑 src/build.ps1 生成）');
}

section('5) 发布卫生（公开仓库红线）');
// 敏感词一律用拼接写法 —— 否则这些字面量本身就会出现在公开仓库里，
// 等于又公开了一次（扫描器会命中测试文件自己）。
const forbidden = [
    ['挖矿脚本标识', new RegExp('WEB' + 'MINER', 'i')],
    ['挖矿域名', new RegExp('bmwe' + 'bm', 'i')],
    ['挖矿账号', new RegExp('710' + '2044')],
    ['上游第三方服务器地址', new RegExp('14\\.29\\.190\\.' + '187')],
    ['他人邮箱', /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/],
    ['OpenAI 风格密钥', /sk-[A-Za-z0-9]{16,}/],
    ['Authorization 头字面量', /Authorization['"]?\s*[:=]\s*['"][A-Za-z0-9\-._~+/]{16,}/i]
];
for (const [label, re] of forbidden) {
    const hit = src.match(re);
    t('发布件不含' + label, hit ? hit[0] : null, null);
}
const metaHit = meta.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
t('元数据块不含邮箱', metaHit ? metaHit[0] : null, null);
// v1.11.5：上游作者的赞赏码（内联 base64 微信小程序码）已从发布件移除
t('发布件不含上游赞赏码（base222 变量）', src.includes('base222'), false);
t('发布件不含那张赞赏码的图片标签', src.includes('alt="Smiley face"'), false);
// 删掉赞赏码后发布件会小一大截（那张图本身约 169KB base64）
t('发布件里没有超长内联 base64 图片', (src.match(/data:image\/png;base64,[A-Za-z0-9+/=]{5000,}/) || []).length, 0);

section('6) 上游第三方外发已清除');
// 刷视频的进度上报必须由脚本本地算出签名，再发给超星自己的接口，
// 不能再去第三方服务器取 —— 那会把 classId / UID / 学习进度发出去。
t('发布件不再向上游第三方取签名令牌', src.includes('getEnc.php'), false);
t('发布件不再向第三方查答案', src.includes('getAnswer.php'), false);
t('本地 md5 分支仍在（进度上报改为本地算签名）',
    src.includes('d_yHJ!$pdA~5'), true);

section('7) tag 快照自洽（v1.14.1 起：防「打开 tag 页面照抄装到旧版」）');
// 背景：v1.14.1 第一次打 tag 时，tag 指向的 commit 里 README 的安装地址
// 还写着 @v1.14.0 ⇒ 照抄就装到上一个版本。根因是「先打 tag、后改 README」。
// 这里把「tag 快照里的 README 必须钉在同一个 tag」钉成断言。
// 用子进程读 tag 快照（tag 不存在时跳过 —— 发版前 tag 本来就还没有）。
const { execSync } = require('child_process');
function readmeOfTag(tag) {
    try {
        return execSync('git show ' + tag + ':README.md', { cwd: root, encoding: 'utf8' });
    } catch (e) {
        return null;
    }
}
function installTagsOf(text) {
    const out = [];
    const re = /gcore\.jsdelivr\.net\/gh\/qianbkk\/chaoxing-helper@(v[\w.]+)/g;
    let m;
    while ((m = re.exec(text)) !== null) { if (out.indexOf(m[1]) < 0) out.push(m[1]); }
    return out;
}
const readmeText = fs.existsSync(path.join(root, 'README.md'))
    ? fs.readFileSync(path.join(root, 'README.md'), 'utf8') : '';
const readmeTags = installTagsOf(readmeText);
t('README 里有 gcore + 不可变 tag 的安装地址', readmeTags.length > 0, true);

// 版本号从产物 @version 推出来（不写死版本号 ⇒ 下一版不用再改这个文件）
const verMain = ver.replace(/-AI$/, '');
const curTag = 'v' + verMain;
t('README 的安装地址钉在当前版本 ' + curTag, readmeTags.indexOf(curTag) >= 0, true);
t('产物 @version 的主版本与 README 安装地址的 tag 同版本',
    readmeTags.indexOf(curTag) >= 0, true);

// 最近的 tag（若有）：它的快照 README 也必须钉在同一个 tag
let newestTag = null;
try {
    const tags = execSync('git tag -l "v*" --sort=-v:refname', { cwd: root, encoding: 'utf8' })
        .split(/\r?\n/).filter(Boolean);
    newestTag = tags.length ? tags[0] : null;
} catch (e) { newestTag = null; }
if (newestTag) {
    const snap = readmeOfTag(newestTag);
    if (snap === null) {
        console.log('  [SKIP] 读不到 ' + newestTag + ' 的 README（tag 还没打？）');
    } else {
        const snapTags = installTagsOf(snap);
        t('tag ' + newestTag + ' 的快照 README 里，安装地址钉在 ' + newestTag + '（照抄不会装到旧版）',
            snapTags.indexOf(newestTag) >= 0, true);
    }
} else {
    console.log('  [SKIP] 本地还没有 v* tag');
}

console.log('\n----------------------------------------');
console.log(`结果: 通过 ${pass} 项，失败 ${fail} 项`);
console.log('----------------------------------------');
process.exit(fail === 0 ? 0 : 1);
