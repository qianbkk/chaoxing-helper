// =============================================================================
// v133-module.test.js —— v1.13.3「市场发布准备（脚本猫 + Greasy Fork）」断言
//   ① 版本与构建输入
//   ② 元数据：上市场需要的字段齐不齐、准不准
//   ③ 溯源与兼容：@original-* 三件套在、@storageName 没动
//   ④ 描述红线：不许出现未实现的能力
//   ⑤ 零运行时改动：去掉元数据块后，产物与 v1.13.2 逐字相同
//   ⑥ 图标文件：存在、是合法 PNG、尺寸 256×256
// 运行：node tests/v133-module.test.js
// =============================================================================
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const file = path.join(root, 'dist', 'chaoxing-helper.user.js');

let pass = 0, fail = 0;
function t(name, actual, expect) {
    const a = JSON.stringify(actual), b = JSON.stringify(expect);
    if (a === b) { pass++; console.log('  [PASS] ' + name); }
    else { fail++; console.log('  [FAIL] ' + name + '\n         期望 ' + b + '\n         实际 ' + a); }
}
function section(title) { console.log('\n=== ' + title + ' ==='); }

if (!fs.existsSync(file)) {
    console.error('找不到发布件: ' + file + '\n请先运行 pwsh -File src/build.ps1');
    process.exit(1);
}
const src = fs.readFileSync(file, 'utf8');
const metaOf = s => (s.match(/==UserScript==[\s\S]*?==\/UserScript==/) || [''])[0];
const meta = metaOf(src);
const metaVal = key => {
    const m = meta.match(new RegExp('^//\\s*@' + key + '\\s+(.+)$', 'm'));
    return m ? m[1].trim() : null;
};

// =============================================================================
section('1) 版本与构建输入');
const verStr = (src.match(/@version\s+(\d+)\.(\d+)\.(\d+)/) || []).slice(1).join('.');
t('@version 不低于 1.13.3-AI',
    verStr.localeCompare('1.13.3', undefined, { numeric: true }) >= 0, true);
t('补丁脚本存在：src/patches/patch-v1.13.3.ps1',
    fs.existsSync(path.join(root, 'src', 'patches', 'patch-v1.13.3.ps1')), true);
t('上一版的构建输入仍在（审计痕迹）：src/modules/panel.v1.13.2.html',
    fs.existsSync(path.join(root, 'src', 'modules', 'panel.v1.13.2.html')), true);

// =============================================================================
section('2) 元数据：上市场需要的字段');
t('@name 存在', !!metaVal('name'), true);
t('@name 是中文名', metaVal('name'), '超星学习通小助手（AI 版）');
t('@namespace 是 URL（Greasy Fork 要求唯一且是 URL）',
    metaVal('namespace'), 'https://github.com/qianbkk/chaoxing-helper');
t('@author 存在', metaVal('author'), 'qianbkk');
t('@license 存在', metaVal('license'), 'GPL-3.0-or-later');
t('@homepageURL 指向仓库', metaVal('homepageURL'), 'https://github.com/qianbkk/chaoxing-helper');
t('@supportURL 存在（问题反馈入口）', metaVal('supportURL'), 'https://github.com/qianbkk/chaoxing-helper/issues');
t('@icon 是自制图标（不再借用超星 favicon）',
    metaVal('icon'), 'https://cdn.jsdelivr.net/gh/qianbkk/chaoxing-helper@main/src/assets/icon.png');
t('@icon 不是 http 明文', !String(metaVal('icon')).startsWith('http://'), true);
t('元数据里没有 pan-yz.chaoxing.com 的 favicon（不借用别人资产）',
    meta.includes('pan-yz.chaoxing.com/favicon.ico'), false);
t('有英文名 @name:en', !!meta.match(/^\/\/\s*@name:en\s+\S+/m), true);
t('有英文描述 @description:en', !!meta.match(/^\/\/\s*@description:en\s+\S+/m), true);

// =============================================================================
section('3) 更新通道（v1.13.2 的铁律不能被这一版破坏）');
t('@updateURL 与 @downloadURL 是同一个地址', metaVal('updateURL'), metaVal('downloadURL'));
// ⚠️ **v1.13.5 更正**：ref 从 @latest 换成 @main —— 实测 @latest 会滞后（gcore 停在 1.13.2），
// 详见 src/patches/patch-v1.13.5.ps1 顶部注释。
t('@updateURL 用的是可变引用（@latest 或 @main）—— 钉死版本号就不会再更新',
    /@(latest|main)/.test(String(metaVal('updateURL'))), true);
t('@updateURL 的节点在允许清单内（cdn / fastly —— gcore 与大陆镜像实测会滞后）',
    /cdn\.jsdelivr\.net|fastly\.jsdelivr\.net/.test(String(metaVal('updateURL'))), true);
t('@updateURL 不指向毒化的大陆镜像 jsd.onmicrosoft.cn',
    String(metaVal('updateURL')).includes('jsd.onmicrosoft.cn'), false);
t('@updateURL 不依赖 GitHub（国内直连是一等约束）',
    /github\.com|githubusercontent\.com/.test(String(metaVal('updateURL'))), false);

// =============================================================================
section('4) 兼容与溯源（改动这些会伤到老用户）');
t('@storageName 仍是 unrivalxxt（改了老用户配置全丢）', metaVal('storageName'), 'unrivalxxt');
t('溯源 @original-script 在', !!metaVal('original-script'), true);
t('溯源 @original-author 在', !!metaVal('original-author'), true);
t('溯源 @original-license 在', !!metaVal('original-license'), true);
t('@match 仍含 chaoxing.com（核心场景没动）',
    meta.includes('// @match        *://*.chaoxing.com/*'), true);
t('@match 仍含 *.edu.cn（学校自有域名的超星部署不能收窄）',
    meta.includes('// @match        *://*.edu.cn/*'), true);

// =============================================================================
section('5) 描述红线：不许夸大、不许写没实现的功能');
const desc = (metaVal('description') || '') + ' ' + (meta.match(/^\/\/\s*@description:en\s+(.+)$/m) || ['', ''])[1];
// ⚠️ 「挖矿」不在禁用词里 —— 描述里出现的是**正向声明**「无广告、无挖矿」，
//    那是合规声明，不是宣称有该功能；发布件里有没有挖矿载荷由 release-meta.test.js 查。
['填空', '简答', '主观题', '图片题', '自动交卷', '手机端', '智慧树', '知到', '学银在线']
    .forEach(w => t('描述里没有未实现/不该出现的词：' + w, desc.includes(w), false));
t('描述里有「免费题库 → AI 降级」这条主链路', desc.includes('AI') || desc.includes('AI'), true);
t('描述里声明了不上传数据', desc.includes('不上传') || desc.includes('never leaves'), true);
t('描述里声明了无挖矿（正向声明）', desc.includes('挖矿') || desc.includes('mining'), true);
t('中文描述不超过 200 字', (metaVal('description') || '').length <= 200, true);

// =============================================================================
section('6) 零运行时改动（v1.13.3 只动元数据）');
// v1.13.3 的核心主张：**只动元数据**。
//   ⇒ 比对的是 **v1.13.3 的产物 vs v1.13.2 的产物**（不是当前 dist —— 当前 dist 已经
//   是 v1.13.4，运行时按设计变了）。去掉元数据块后，两者必须逐字相同。
const v133 = path.join(root, 'build', 'chaoxing-helper.v1.13.3.js');
const prev = path.join(root, 'build', 'chaoxing-helper.v1.13.2.js');
if (fs.existsSync(v133) && fs.existsSync(prev)) {
    const a = fs.readFileSync(v133, 'utf8');
    const b = fs.readFileSync(prev, 'utf8');
    t('v1.13.3 去掉元数据块后与 v1.13.2 产物逐字相同',
        a.replace(metaOf(a), ''), b.replace(metaOf(b), ''));
} else {
    console.log('  [SKIP] 没有 build/chaoxing-helper.v1.13.{2,3}.js（先跑 src/build.ps1 生成）');
}

// =============================================================================
section('7) 图标文件');
const iconPath = path.join(root, 'src', 'assets', 'icon.png');
t('图标文件存在：src/assets/icon.png', fs.existsSync(iconPath), true);
if (fs.existsSync(iconPath)) {
    const buf = fs.readFileSync(iconPath);
    t('是合法 PNG（magic bytes）',
        buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47, true);
    // PNG IHDR：宽高在第 16~23 字节（大端）
    t('尺寸是 256×256', buf.readUInt32BE(16) + 'x' + buf.readUInt32BE(20), '256x256');
}

console.log('\n----------------------------------------');
console.log('结果: 通过 ' + pass + ' 项，失败 ' + fail + ' 项');
console.log('----------------------------------------');
process.exit(fail > 0 ? 1 : 0);
