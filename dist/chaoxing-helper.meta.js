// ==UserScript==
// @name          超星学习通小助手（AI 版）
// @namespace    https://github.com/qianbkk/chaoxing-helper
// @version      1.13.4-AI
// @description  超星学习通小助手（AI 版）：自动刷视频/文档，自动做章节测验与作业。章节测验先用免费题库作答（多源并发 + 打分匹配），查不到再自动降级到 AI（任何 OpenAI 兼容接口）；超星加密字体自动解密，题干与选项都能正常识别。完全免费开源：无广告、无挖矿、不上传任何数据，API Key 只存在你自己的浏览器里。全部设置在本页浮层，改完即生效。
// @name:en      Chaoxing Learning Assistant (AI Edition)
// @description:en  Auto-play videos/documents and auto-answer chapter quizzes and assignments on Chaoxing. Quizzes are answered by free question banks first (multi-source with similarity scoring) and fall back to AI (any OpenAI-compatible endpoint); Chaoxing encrypted fonts are decoded automatically. Free and open source: no ads, no mining, nothing is uploaded, and your API key never leaves your browser. Every setting lives in an in-page panel and applies instantly.
// @author       qianbkk
// @run-at       document-end
// @storageName  unrivalxxt
// @match        *://*.chaoxing.com/*
// @match        *://*.edu.cn/*
// @match        *://*.nbdlib.cn/*
// @match        *://*.hnsyu.net/*
// @match        *://*.ac.cn/*
// @icon         https://gcore.jsdelivr.net/gh/qianbkk/chaoxing-helper@latest/src/assets/icon.png
// @updateURL    https://gcore.jsdelivr.net/gh/qianbkk/chaoxing-helper@latest/dist/chaoxing-helper.user.js
// @downloadURL  https://gcore.jsdelivr.net/gh/qianbkk/chaoxing-helper@latest/dist/chaoxing-helper.user.js
// @grant        unsafeWindow
// @grant        GM_xmlhttpRequest
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_addValueChangeListener
// @grant        GM_info
// @grant        GM_openInTab
// @connect      mooc1-1.chaoxing.com
// @connect      mooc1.chaoxing.com
// @connect      mooc1-2.chaoxing.com
// @connect      passport2-api.chaoxing.com

// @connect      cx.icodef.com
// @connect      q.icodef.com
// @connect      easylearn.baidu.com
// @connect      *
// @license      GPL-3.0-or-later
// @homepageURL  https://github.com/qianbkk/chaoxing-helper
// @supportURL  https://github.com/qianbkk/chaoxing-helper/issues
// @original-script https://scriptcat.org/script-show-page/878/
// @original-author unrival
// @original-license GPL-3.0-or-later
//如果脚本提示添加安全网址，请将脚本提示内容填写到下方区域，一行一个，如果不会，请加群询问



//安全网址请填写在上方空白区域
// ==/UserScript==
