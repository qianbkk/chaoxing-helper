// 考试页面识别判定（只读校验，不改任何东西）
// 用途：用真实超星考试 URL 集合，跑发布件里 extras.matchExamPage 的原逻辑，看会判成什么。
// 依据：2026-12-06 从用户 Edge（另一个账号，已交卷的「实验室安全准入」考试）抓到的真实 URL。
// 用法：node src/tools/exam-probe/check-exam-match.cjs
const fs = require('fs');
const path = require('path');
const dist = path.join(__dirname, '..', '..', '..', 'dist', 'chaoxing-helper.user.js');
const src = fs.readFileSync(dist, 'utf8');

const startMark = 'matchExamPage: function (pathname, href) {';
const i = src.indexOf(startMark);
if (i < 0) throw new Error('未找到 matchExamPage');
const bodyStart = i + startMark.length;
const bodyEnd = src.indexOf('\n        },', bodyStart);
if (bodyEnd < 0) throw new Error('未找到 matchExamPage 结束位置');
const body = src.slice(bodyStart, bodyEnd);
const matchExamPage = new Function('pathname', 'href', body);

// 真实 URL（全部来自 2026-12-06 实抓）
const cases = [
  ['交卷成功页', '/exam-ans/exam/test/look?courseId=256520883&classId=131542242&examId=8034707&examAnswerId=167068014&cpi=477047770'],
  ['试卷详情页', '/exam-ans/exam/test/reVersionPaperMarkContentNew?courseId=256520883&classId=131542242&p=1&id=167068014&ut=s&newMooc=true&qbanksystem=1'],
  ['考试说明页', '/exam-ans/exam/test/examcode/examnotes?courseId=256520883&classId=131542242&cpi=477047770&examId=8034707'],
  ['答题页(带newMooc)', '/exam-ans/exam/test/reVersionTestStartNew?courseId=256520883&classId=131542242&examId=8034707&newMooc=true'],
  ['答题页(不带newMooc)', '/exam-ans/exam/test/reVersionTestStartNew?courseId=256520883&classId=131542242&examId=8034707'],
  ['答题页(旧路径带newMooc)', '/exam/test/reVersionTestStartNew?examId=8034707&newMooc=true'],
  ['新版作业', '/mooc2/work/dowork?courseId=1'],
  ['旧版作业', '/work/doHomeWorkNew?courseId=1']
];

const pad = (s, n) => { s = String(s); while (s.length < n) s += ' '; return s; };
console.log(pad('页面', 24) + pad('路径', 62) + '判定');
console.log('-'.repeat(110));
for (const [name, u] of cases) {
  const p = u.split('?')[0];
  const kind = matchExamPage(p, 'https://mooc1.chaoxing.com' + u) || '（不识别，什么都不做）';
  console.log(pad(name, 24) + pad(p, 62) + kind);
}
