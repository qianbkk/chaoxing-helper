/* ============================================================================
 * page-probe.js —— 超星真实页面「只读取证」探针（真机复测 + P1 填空题取证）
 * ----------------------------------------------------------------------------
 * 用法：在超星章节测验 / 作业页，按 F12 打开控制台，把本文件整段粘进去回车。
 *       也可以新建一个「书签」，把本文件全部内容作为书签代码（省得每次粘）。
 *
 * 它做什么（全部只读）：
 *   ① 面板自检：脚本面板在不在、有几个可见面板 / 按钮 / 设置项 / 开关 / 导航 / 摘要
 *   ② 题型探测：这一页有哪几种题、各多少道
 *   ③ 填空题取证：填空题的 DOM 结构（input 的 name / id / class / 祖先路径）
 *
 * 它明确不做（红线）：
 *   ✘ 不点击任何选项、不填写任何输入框、不提交、不触发 change/input 事件
 *   ✘ 不发任何网络请求（唯一的例外是「复制到剪贴板」，用的是浏览器本地 API）
 *   ✘ 不访问考试页；考试端另有只读探针，且只允许在指定的那一场考试里用
 *
 * 输出：控制台打印一份 JSON，并尝试自动复制到剪贴板（失败会给手动复制提示）。
 * ========================================================================== */
(function () {
  'use strict';

  var out = {
    tool: 'page-probe',
    version: '1.0',
    at: new Date().toISOString(),
    url: location.href,
    title: document.title,
    warnings: []
  };

  /* ---------- 小工具 ---------- */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function txt(el) { return el ? (el.textContent || '').replace(/\s+/g, ' ').trim() : ''; }
  function visible(el) {
    if (!el) return false;
    var r = el.getBoundingClientRect();
    var st = window.getComputedStyle(el);
    return !!(r.width || r.height) && st.display !== 'none' && st.visibility !== 'hidden' && st.opacity !== '0';
  }
  function pathOf(el) {
    var parts = [];
    var cur = el;
    while (cur && cur.nodeType === 1 && parts.length < 6) {
      var p = cur.tagName.toLowerCase();
      if (cur.id) { parts.unshift(p + '#' + cur.id); break; }
      var cls = (cur.getAttribute('class') || '').trim().split(/\s+/).filter(Boolean).slice(0, 2);
      if (cls.length) p += '.' + cls.join('.');
      parts.unshift(p);
      cur = cur.parentElement;
    }
    return parts.join(' > ');
  }
  function attrs(el) {
    var o = {};
    for (var i = 0; i < el.attributes.length; i++) {
      var a = el.attributes[i];
      o[a.name] = a.value;
    }
    return o;
  }

  /* ---------- ① 面板自检 ---------- */
  function probePanel() {
    var p = {};
    var panel = $('#unrivalPanel') || $('.unrival-panel') || $('.unrival-ui');
    p.panelFound = !!panel;
    p.panelSelector = panel ? pathOf(panel) : null;

    if (!panel) {
      out.warnings.push('页面上没找到脚本面板：确认脚本已安装并已注入（超星页面需刷新一次）。');
      return p;
    }
    // 可见的一级面板
    p.visiblePanels = $$('.unrival-card, .panel').filter(function (el) {
      return visible(el) && !el.closest('.unrival-card-bd .unrival-card');
    }).map(function (el) { return txt($('.unrival-card-hd, .panel-heading', el) || el).slice(0, 40); });
    // 运行视图里的按钮
    p.runViewButtons = $$('button, .btn, a.btn').filter(visible).map(function (el) {
      return txt(el).slice(0, 20);
    });
    // 设置项行 / 开关 / 导航 / 摘要
    p.settingsRows = $$('[data-cfg-key]').length;
    p.switches = $$('input[type="checkbox"], .unrival-switch input').length;
    p.navItems = $$('.unrival-nav-item, .unrival-nav [data-group]').length;
    p.chips = $$('.unrival-chip').length;
    p.savedLabels = $$('.unrival-saved').map(function (el) { return txt(el); });
    p.statusLabels = $$('.unrival-status').map(function (el) { return txt(el); });
    // 版本号 / 标题
    p.verText = txt($('#unrivalVer'));
    p.titleText = txt($('#unrivalTitle') || $('.unrival-panel-title'));
    // 当前配置摘要（能看出设置是否真的落盘）
    p.cfgSummary = $$('.unrival-cfg-title').map(function (el) {
      return txt(el) + (txt(el.parentElement) ? '' : '');
    });
    p.cfgChips = $$('.unrival-chip').map(function (el) { return txt(el); });
    // 设置中心是否展开
    p.settingsOpen = !!$('.unrival-settings.open, .unrival-settings.is-open, [data-unrival-settings].open');
    return p;
  }

  /* ---------- ②③ 题型探测 + 填空题取证 ---------- */
  function detectQuestions() {
    // 超星测验页常见题目容器，按可靠性依次尝试
    var containers = $$('#TiMu .TiMu, #TiMu > div, .TiMu, [id^="TiMu"] .mark_item, .mark_choice').filter(function (el) {
      return el.querySelector('input, textarea, li');
    });
    // 去重 + 过滤掉嵌套容器（只留最外层的题目）
    var uniq = [];
    containers.forEach(function (el) {
      var isChild = containers.some(function (o) { return o !== el && o.contains(el); });
      if (!isChild) uniq.push(el);
    });

    var list = [];
    var fills = [];
    uniq.forEach(function (el, i) {
      var inputs = $$('input[type="text"], input[type="number"], textarea', el);
      var radios = $$('input[type="radio"]', el);
      var checks = $$('input[type="checkbox"]', el);
      var optionLis = $$('li', el).filter(function (li) { return li.querySelector('a, span, label'); });
      var type = '未知';
      if (fills.length === 0 && inputs.length && !radios.length && !checks.length) type = '填空';
      else if (checks.length) type = '多选';
      else if (radios.length) type = '单选/判断';
      else if (optionLis.length) type = '选项(结构待辨)';

      var stem = txt(
        $('.mark_letter, .TiMu .mark_txt, .mark_subject, .Zy_TItle, .mark_content, h3, h4', el)
      ) || txt(el).slice(0, 120);

      var item = {
        index: i,
        type: type,
        container: pathOf(el),
        stemPreview: stem.slice(0, 160),
        optionCount: optionLis.length,
        radioCount: radios.length,
        checkCount: checks.length,
        inputCount: inputs.length
      };
      list.push(item);

      if (type === '填空' || inputs.length) {
        fills.push({
          index: i,
          stemPreview: stem.slice(0, 160),
          container: pathOf(el),
          containerAttrs: attrs(el),
          inputs: inputs.map(function (inp) {
            return {
              tag: inp.tagName.toLowerCase(),
              type: inp.type,
              name: inp.name || null,
              id: inp.id || null,
              class: inp.getAttribute('class') || null,
              placeholder: inp.getAttribute('placeholder') || null,
              maxlength: inp.getAttribute('maxlength') || null,
              valueLength: (inp.value || '').length,
              valuePreview: (inp.value || '').slice(0, 30),
              dataAttrs: Object.keys(attrs(inp)).filter(function (k) { return k.indexOf('data-') === 0; }),
              path: pathOf(inp)
            };
          }),
          // 提交按钮 / 表单线索（决定 P1 该触发什么事件）
          formAction: (function () {
            var f = el.closest('form');
            return f ? { method: f.method || 'get', action: f.action || null, id: f.id || null } : null;
          })(),
          buttons: $$('button, a.btn, .btn', el).map(function (b) { return txt(b).slice(0, 16); })
        });
      }
    });
    return { questionCount: list.length, questions: list, fillCandidates: fills };
  }

  /* ---------- 执行 ---------- */
  try {
    out.panel = probePanel();
  } catch (e) { out.warnings.push('面板自检出错：' + e.message); }
  try {
    out.questions = detectQuestions();
  } catch (e) { out.warnings.push('题型探测出错：' + e.message); }

  if (out.questions && !out.questions.questionCount) {
    out.warnings.push('没识别到题目容器（可能是视频页、章节列表页，或页面结构与预期不同）。');
  }

  var text = JSON.stringify(out, null, 2);
  console.log('%c[page-probe] 采集完成', 'color:#12456f;font-weight:bold');
  console.log(text);
  console.log('[page-probe] 完整 JSON（可直接复制给维护者）：\n' + text);

  function finish() {
    console.log('%c[page-probe] 已复制到剪贴板 ✅', 'color:#1a7f37;font-weight:bold');
  }
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(finish).catch(function () {
      console.warn('[page-probe] 自动复制失败（浏览器权限），请手动复制上面那段 JSON。');
    });
  } else {
    console.warn('[page-probe] 当前环境没有剪贴板 API，请手动复制上面那段 JSON。');
  }
})();
