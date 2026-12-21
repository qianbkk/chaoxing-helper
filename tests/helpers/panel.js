// =============================================================================
// tests/helpers/panel.js —— 断言用的共享工具
//
// 【为什么要有它】
//   ① **版本断言**：以前每个版本测试都写死一句
//      `t('@version 为 1.13.1-AI', src.includes('// @version      1.13.1-AI'), true)`
//      —— 每发一版就要改十几个文件（v1.13.2 时实测有 14 个文件同时挂掉）。
//      现在统一改成「**不低于某个版本**」：发版不用再动这些文件。
//   ② **面板区块定位**：v1.13.2 起面板重新设计过，不再用 Bootstrap 的
//      `panel` / `panel-heading` 标记。测试如果继续钉死
//      `'<div class="panel-heading">运行日志</div>'` 这种**标记串**，
//      改一次界面就要改一次测试 —— 那是在测「实现细节」而不是「约定」。
//      所以这里改成按**标题文字**定位区块：只钉「这个区块在不在、在什么位置」，
//      具体用什么标签、什么类名，由实现自己决定。
//
// 【被测的「约定」是什么（不能丢的那部分）】
//   · 运行视图左栏：运行日志 → 任务列表；
//   · 运行视图右栏：运行控制 → 当前配置；
//   · 设置中心 8 个分组的顺序：播放与刷课 → 题库 → AI 接口 → 章节测验与作业
//     → 直播任务点 → 阅读助手 → 考试 → 高级与调试；
//   · 两个默认隐藏的区块（学习进度 / 章节测试）在最后；
//   · 「开始/继续」「暂停」两个按钮都在运行控制里；
//   · 6 个旧保存按钮作为兼容层留在 DOM 里但不可见。
// =============================================================================
'use strict';

/* ---------- 版本 ---------- */

/** 从产物里取出版本号，形如 [1, 13, 2]；取不到返回 null */
function versionOf(src) {
    const m = String(src).match(/@version\s+(\d+)\.(\d+)\.(\d+)/);
    return m ? [parseInt(m[1], 10), parseInt(m[2], 10), parseInt(m[3], 10)] : null;
}

/** 版本比较：a > b → 1；a === b → 0；a < b → -1 */
function cmpVersion(a, b) {
    for (let i = 0; i < 3; i++) {
        if (a[i] > b[i]) return 1;
        if (a[i] < b[i]) return -1;
    }
    return 0;
}

/* ---------- 面板 ---------- */

/** 取面板模板（顶层变量 UNRIVAL_PANEL_HTML 的模板串内容；旧形态兜底） */
function panelHtmlOf(src) {
    const pmVar = src.match(/var UNRIVAL_PANEL_HTML = `([\s\S]*?)`;/);
    const pmOld = src.match(/_d\.getElementsByTagName\("html"\)\[0\]\.innerHTML = `([\s\S]*?)`;/);
    const pm = pmVar || pmOld;
    return pm ? pm[1] : '';
}

/**
 * 按**标题文字**定位一个区块在面板里的位置；找不到返回 -1。
 * 先按标题标签（h1~h6）找（新面板的卡片 / 分组标题），
 * 再按浮层标题（.unrival-modal-hd）找（学习进度 / 章节测试两个浮层），
 * 最后按 Bootstrap 的 panel-heading 找（旧面板）。
 */
function blockIndex(panelHtml, title) {
    const esc = title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const reHead = new RegExp('<h[1-6][^>]*>\\s*' + esc + '\\s*<');
    const reModal = new RegExp('<div[^>]*unrival-modal-hd[^>]*>\\s*' + esc + '\\s*<');
    const rePanel = new RegExp('<div[^>]*panel-heading[^>]*>\\s*' + esc + '\\s*<');
    const a = reHead.exec(panelHtml);
    if (a) return a.index;
    const b = reModal.exec(panelHtml);
    if (b) return b.index;
    const c = rePanel.exec(panelHtml);
    return c ? c.index : -1;
}

/** 一个标题在面板里出现了几次（同一个标题只应有一个区块） */
function blockCount(panelHtml, title) {
    const esc = title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const reHead = new RegExp('<h[1-6][^>]*>\\s*' + esc + '\\s*<', 'g');
    const reModal = new RegExp('<div[^>]*unrival-modal-hd[^>]*>\\s*' + esc + '\\s*<', 'g');
    const rePanel = new RegExp('<div[^>]*panel-heading[^>]*>\\s*' + esc + '\\s*<', 'g');
    return (panelHtml.match(reHead) || []).length
        + (panelHtml.match(reModal) || []).length
        + (panelHtml.match(rePanel) || []).length;
}

/**
 * 取某个区块的 HTML 片段：从它的标题位置起，到下一个已知标题位置止。
 * titles = 面板里全部区块标题（按出现顺序）。
 */
function blockHtml(panelHtml, title, titles) {
    const start = blockIndex(panelHtml, title);
    if (start < 0) return '';
    let end = panelHtml.length;
    for (const t of titles) {
        if (t === title) continue;
        const i = blockIndex(panelHtml, t);
        if (i > start && i < end) end = i;
    }
    return panelHtml.slice(start, end);
}

/** 面板里某个 id 的元素是否存在（不关心引号是单引号还是双引号） */
function hasId(panelHtml, id) {
    return new RegExp('id\\s*=\\s*["\']' + id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '["\']').test(panelHtml);
}

/* ---------- 模块切片（版本号会随发布变，别写死） ---------- */

/**
 * 按「模块名」切出当前产物里的那个模块。
 * 模块标记形如：
 *   //==================== v1.13.8 考试端（可拖动 + 开始/暂停 + 临时设置）开始 ====================
 * 版本号每次发版都会变 ⇒ 测试里**不许**写死整行标记，
 * 这里用正则按「模块名」匹配（考试端这种名字后面还带括号说明，也能匹配上）。
 */
function sliceModule(src, name) {
    const esc = String(name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const s = new RegExp('//=+ v1\\.\\d+\\.\\d+ ' + esc + '[^\\n]*?开始 =+').exec(src);
    const e = new RegExp('//=+ v1\\.\\d+\\.\\d+ ' + esc + '[^\\n]*?结束 =+').exec(src);
    if (!s) throw new Error('未找到模块起始标记: ' + name);
    if (!e) throw new Error('未找到模块结束标记: ' + name);
    return src.slice(s.index, e.index + e[0].length);
}

module.exports = { versionOf, cmpVersion, panelHtmlOf, blockIndex, blockCount, blockHtml, hasId, sliceModule };
