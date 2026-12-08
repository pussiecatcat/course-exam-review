#!/usr/bin/env node
// 直白翻译版：.review/translate/{course.json,pages.json,content/*.md,pages/,originals/}  ->  离线网页文件夹
// 用法：node build.js --work .review --out course-translation [--final]
//   平时随写随跑：检查已写的页，未写的页只列出来。
//   --final：交付前用，任何一页没写完或没校对都算失败（退出码 1）。
// 只需要 Node.js，不需要 npm install。
'use strict';
const fs = require('fs');
const path = require('path');
const SKILL = path.resolve(__dirname, '..');
const KATEX_DIR = path.join(SKILL, 'assets', 'katex', 'dist');
const katex = require(path.join(KATEX_DIR, 'katex.min.js'));
const MarkdownIt = require('./vendor/markdown-it.min.js');

function arg(name, dflt) { const i = process.argv.indexOf('--' + name); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : dflt; }
function die(msg) { console.error(msg); process.exit(2); }
const WORK = path.resolve(arg('work', '.review'), 'translate');
const OUT = path.resolve(arg('out', 'course-translation'));
const FINAL = process.argv.includes('--final');
const CONTENT = path.join(WORK, 'content');

function readJson(p) {
  if (!fs.existsSync(p)) die(`缺少 ${p}\n先运行：python ingest.py --input <课件> --out .review --translate`);
  try { return JSON.parse(fs.readFileSync(p, 'utf8').replace(/^﻿/, '')); } catch (e) { die(`${p} 不是合法 JSON：${e.message}`); }
}
const course = readJson(path.join(WORK, 'course.json'));
const sources = readJson(path.join(WORK, 'pages.json'));
const MACROS = course.macros || {};

// 输出目录保护：只覆盖由本脚本生成的目录
const MARK = path.join(OUT, 'assets', 'data.js');
if (fs.existsSync(OUT) && fs.readdirSync(OUT).some(n => n !== '.DS_Store') && !fs.existsSync(MARK)) die(`${OUT} 已存在且不是本脚本生成的网页，请换一个 --out`);

const md = new MarkdownIt({ html: false, linkify: false, typographer: false, breaks: false });
md.disable('code');                      // 缩进不算代码，否则列表里公式后面的译文会变成代码块；代码一律用 ```

// ---------- 块类型 ----------
const BLOCKS = {
  theme:   { label: '本页主题', tag: '导读', cls: 'intro' },
  trans:   { label: '完整中文翻译', tag: '课件原文', cls: 'orig' },
  pre:     { label: '先修补充', tag: '补充内容', cls: 'pre' },
  explain: { label: '知识点详解', tag: '补充讲解', cls: 'explain' },
  formula: { label: '公式解读', tag: '补充讲解', cls: 'formula' },
  figure:  { label: '图表解读', tag: '补充讲解', cls: 'fig' },
  algo:    { label: '算法 / 流程', tag: '补充讲解', cls: 'explain' },
  derive:  { label: '推导', tag: '推导', cls: 'derive' },
  example: { label: '课件例题详解', tag: '课件例题 · 补充解答', cls: 'ex' },
  supex:   { label: '补充例题', tag: '补充例题', cls: 'ex' },
  warn:    { label: '易错点', tag: '补充讲解', cls: 'warn' },
  check:   { label: '疑点 / 待核实', tag: '疑问', cls: 'check' },
  link:    { label: '前后联系', tag: '补充讲解', cls: 'link' },
  key:     { label: '复习要点', tag: '复习', cls: 'key' },
  source:  { label: '参考来源', tag: '外部资料', cls: 'note' },
  note:    { label: '说明', tag: '补充说明', cls: 'note' },
};
const STATUS = { original: '原页展示', translation: '完整翻译', explanation: '知识点详解', analysis: '公式与图表', proofread: '内容校对' };
const STATUS_ITEMS = Object.keys(STATUS);
const NA_KEYS = new Set(['trans', 'explain', 'formula']);

const errors = [];
const warns = [];
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function checkTex(tex, display, where) {
  try { katex.renderToString(tex, { displayMode: display, throwOnError: true, macros: { ...MACROS }, strict: 'ignore', trust: false }); }
  catch (e) { errors.push(`${where}: 公式错误 ${e.message.split('\n')[0]} :: ${tex.slice(0, 120)}`); }
}

// 代码里的 $ * \ 先换成私有区字符，免得被当成公式或粗体；\| 要留给表格解析
const HIDE = { '$': '', '*': '', '\\': '', '<': '' };
const SHOW = { '': '$', '': '*', '': '\\', '': '&lt;' };
const hideCode = s => s.replace(/^(```|~~~)[^\n]*\n[\s\S]*?^\1[ \t]*$|(?<!`)(`+)(?!`)[^\n]*?[^`\n]\2(?!`)/gm, c => c.replace(/[$*<]|\\(?!\|)/g, x => HIDE[x]));
const showCode = s => s.replace(/[-]/g, x => SHOW[x]);
const unesc = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

// markdown + 数学 -> html, text
function renderMd(src, where, inline) {
  const maths = [];
  let s = hideCode(src);
  if (/\\\(|\\\[/.test(s.replace(/\$\$[\s\S]+?\$\$|\$[^$\n]+?\$/g, ''))) errors.push(`${where}: 公式请用 $…$ 或 $$…$$，不要用 \\( \\) 或 \\[ \\]`);
  s = s.replace(/\\\$/g, '');                       // \$ = 普通美元符号
  s = s.replace(/\$\$([\s\S]+?)\$\$/g, (m, tex, at, all) => {
    // 独立公式前后要空行；保留所在列表项 / 引用的缩进，公式和后面的文字才会留在原来那一项里
    const [, quote, ind, mark = ''] = all.slice(all.lastIndexOf('\n', at - 1) + 1, at).match(/^((?:[ \t]*>)*)([ \t]*)((?:[-*+]|\d+[.)])[ \t]+)?/);
    const pre = quote + ind + ' '.repeat(mark.length);
    maths.push({ d: true, tex: tex.replace(/^[ \t]*>/gm, quote ? '' : '$&').trim() });
    return `\n${quote}\n${pre}@@M${maths.length - 1}@@\n${quote}\n${pre}`;
  });
  s = s.replace(/\$([^$\n]+?)\$/g, (m, tex) => { maths.push({ d: false, tex: tex.trim() }); return `@@M${maths.length - 1}@@`; });
  if (s.includes('$')) errors.push(`${where}: 有未配对的 $（普通美元符号写成 \\$）`);
  const stray = s.match(/\\[a-zA-Z]{2,}/);
  if (stray) errors.push(`${where}: 公式命令 ${stray[0]} 写在了 $…$ 外面，会原样显示`);
  // 中文标点旁的粗体：markdown-it 的定界规则会失效，用占位符自己转换
  s = s.replace(/\*\*([^*\n]+?)\*\*/g, '$1').replace(/<br\s*\/?>/gi, '');
  if (!inline) checkTables(s, where);
  let html = inline ? md.renderInline(s) : md.render(s);
  html = html.replace(//g, '<strong>').replace(//g, '</strong>').replace(//g, '<br>');
  const text = html.replace(/<[^>]+>/g, ' ');
  html = html.replace(/<p>\s*@@M(\d+)@@\s*<\/p>/g, (m, i) => mathHtml(maths[+i], where));
  html = showCode(html.replace(/@@M(\d+)@@/g, (m, i) => mathHtml(maths[+i], where)));
  let plain = showCode(text).replace(/@@M(\d+)@@/g, (m, i) => ' ' + texPlain(maths[+i].tex) + ' ');
  plain = unesc(plain).replace(/\s+/g, ' ').trim();
  return { html, plain };
}
// 某一行的格子比表头多时，markdown-it 会不声不响地丢掉多出的内容
function checkTables(s, where) {
  const cells = l => l.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/).length;
  const lines = s.replace(/^[ \t]*(```|~~~)[^\n]*\n[\s\S]*?^[ \t]*\1[ \t]*$/gm, '').split('\n');
  let cols = 0;
  lines.forEach((l, i) => {
    if (i && l.includes('|') && /^[\s|:-]*-[\s|:-]*$/.test(l)) cols = cells(lines[i - 1]);
    else if (!l.includes('|')) cols = 0;
    else if (cols && cells(l) > cols) errors.push(`${where}: 表格这一行的格子比表头多，多出的内容会丢失（格子里的竖线写成 \\|）：${l.trim().slice(0, 60)}`);
  });
}
function mathHtml(m, where) {
  checkTex(m.tex, m.d, where);
  return m.d ? `<div class="m-d">${esc(m.tex)}</div>` : `<span class="m-i">${esc(m.tex)}</span>`;
}
const GREEK = { alpha: 'α', beta: 'β', gamma: 'γ', Gamma: 'Γ', delta: 'δ', Delta: 'Δ', epsilon: 'ε', varepsilon: 'ε', eta: 'η', theta: 'θ', lambda: 'λ', mu: 'μ', pi: 'π', rho: 'ρ', sigma: 'σ', Sigma: 'Σ', tau: 'τ', phi: 'φ', varphi: 'φ', Phi: 'Φ', psi: 'ψ', omega: 'ω', Omega: 'Ω', infty: '∞', sum: 'Σ', int: '∫' };
function texPlain(t) {
  return t.replace(/\\(text|mathrm|operatorname|mathbf|boldsymbol|mathcal)\{([^}]*)\}/g, '$2')
    .replace(/\\([a-zA-Z]+)/g, (m, n) => GREEK[n] || ' ')
    .replace(/\\[,;!:]/g, ' ').replace(/[{}\\]/g, '').replace(/\s+/g, ' ');
}

// ---------- 解析内容文件 ----------
function parseFile(fid, src, name) {
  const pages = {};
  const parts = src.replace(/^﻿/, '').replace(/\r\n?/g, '\n').split(/^# p(\d+)\s*\|\s*(.*)$/m);
  if (parts[0].trim()) errors.push(`${name}: 第一个“# pN | 标题”之前有文字，会丢失：${parts[0].trim().slice(0, 50)}`);
  for (let i = 1; i < parts.length; i += 3) {
    const pn = +parts[i];
    if (pages[pn]) errors.push(`${fid} p${pn}: 页码重复`);
    pages[pn] = parsePage(fid, pn, parts[i + 1].trim(), parts[i + 2]);
  }
  return pages;
}

function parsePage(fid, pn, title, body) {
  const where = `${fid} p${pn}`;
  const na = new Set(); const issues = []; const blocks = [];
  let proof = false, cur = null;
  if (!title) errors.push(`${where}: 缺页标题`); else renderMd(title, `${where} [标题]`, true);
  for (const line of body.split('\n')) {
    if (!cur) {
      let m;
      if ((m = line.match(/^@na\s+(.+)$/))) { m[1].trim().split(/\s+/).forEach(x => { if (!NA_KEYS.has(x)) errors.push(`${where}: @na 只能写 trans / explain / formula，不认识 ${x}`); na.add(x); }); continue; }
      if ((m = line.match(/^@issue\s+(.+)$/))) { issues.push(m[1].trim()); continue; }
      if (/^@proof\s*$/.test(line)) { proof = true; continue; }
      if ((m = line.match(/^:::\s*([a-z]+)\s*(.*)$/))) {
        if (!BLOCKS[m[1]]) errors.push(`${where}: 未知块类型 ${m[1]}`);
        cur = { type: m[1], title: m[2].trim(), lines: [] }; continue;
      }
      if (line.trim()) errors.push(`${where}: 块外文字不会显示：${line.slice(0, 50)}`);
    } else {
      if (/^:::\s*$/.test(line)) { blocks.push(cur); cur = null; continue; }
      if (/^:::\s*[a-z]+/.test(line)) errors.push(`${where}: 块 ${cur.type} 还没用 ::: 结束就开始了新块`);
      cur.lines.push(line);
    }
  }
  if (cur) errors.push(`${where}: 块 ${cur.type} 未闭合`);
  const out = blocks.map((b, k) => {
    const def = BLOCKS[b.type] || BLOCKS.explain;
    const src = b.lines.join('\n');
    const bw = `${where} [${b.type}${b.title ? ' ' + b.title : ''}]`;
    if (/\bTODO\b|待补充|lorem ipsum/i.test(src)) errors.push(`${bw}: 含占位文字`);
    const r = renderMd(src, bw);
    if (!r.plain) errors.push(`${bw}: 内容为空`);
    const t = b.title ? renderMd(b.title, bw, true) : null;
    return { id: `b${k}`, t: b.type, label: def.label + (t ? '：' + t.plain : ''), lh: def.label + (t ? '：' + t.html : ''), tag: def.tag, cls: def.cls, html: r.html, text: r.plain };
  });
  const has = t => out.some(b => t.includes(b.t));
  if (!has(['theme'])) errors.push(`${where}: 缺“本页主题”（::: theme）`);
  if (na.has('trans') && has(['trans'])) warns.push(`${where}: 既有翻译又标了 @na trans`);
  const st = (types, key) => has(types) ? '已完成' : (na.has(key) ? '不适用' : '未开始');
  const status = {
    original: '已完成',
    translation: st(['trans'], 'trans'),
    explanation: st(['explain', 'pre', 'algo', 'formula', 'figure', 'derive', 'example', 'supex'], 'explain'),
    analysis: st(['formula', 'figure', 'derive', 'example', 'supex', 'algo'], 'formula'),
  };
  const filled = ['translation', 'explanation', 'analysis'].every(k => status[k] !== '未开始');
  status.proofread = !filled ? '未开始' : (proof && !issues.length ? '已完成' : '进行中');
  return { title, blocks: out, status, issues };
}

// ---------- 课程结构 ----------
const srcOf = Object.fromEntries(sources.map(s => [s.id, s]));
const chapters = course.chapters || [];
const order = chapters.flatMap(c => c.files || []);
order.forEach((fid, i) => {
  if (!srcOf[fid]) errors.push(`course.json: chapters 里的 ${fid} 不在 pages.json 中`);
  if (order.indexOf(fid) !== i) errors.push(`course.json: ${fid} 在 chapters 里出现了两次`);
});
sources.forEach(s => { if (!order.includes(s.id)) errors.push(`course.json: ${s.id}（${s.name}）没有放进任何一讲，整份课件会漏掉`); });
for (const n of fs.existsSync(CONTENT) ? fs.readdirSync(CONTENT) : []) {
  const m = n.match(/^(f\d+)(_[^.]+)?\.md$/);
  if (n.endsWith('.md') && (!m || !srcOf[m[1]])) errors.push(`content/${n}: 文件名对不上任何课件（应为 f01.md、f01_b.md 这样）`);
}

const files = [], pages = [], keep = new Set();
function put(srcRel, dstRel) {           // 复制素材；APFS 等文件系统上是写时复制，不多占空间
  const a = path.join(WORK, srcRel), b = path.join(OUT, dstRel);
  if (!fs.existsSync(a)) return false;
  keep.add(b);
  const sa = fs.statSync(a), sb = fs.existsSync(b) ? fs.statSync(b) : null;
  if (!sb || sb.size !== sa.size || sb.mtimeMs < sa.mtimeMs) { fs.mkdirSync(path.dirname(b), { recursive: true }); fs.copyFileSync(a, b, fs.constants.COPYFILE_FICLONE); }
  return true;
}
for (const fid of [...new Set(order)].filter(f => srcOf[f])) {
  const f = srcOf[fid], conf = (course.files || {})[fid] || {};
  const parts = (fs.existsSync(CONTENT) ? fs.readdirSync(CONTENT) : []).filter(n => n === fid + '.md' || (n.startsWith(fid + '_') && n.endsWith('.md'))).sort();
  const parsed = {};
  for (const n of parts) {
    const r = parseFile(fid, fs.readFileSync(path.join(CONTENT, n), 'utf8'), n);
    for (const k in r) { if (parsed[k]) errors.push(`${fid} p${k}: 页码在多个文件中重复`); parsed[k] = r[k]; }
  }
  Object.keys(parsed).forEach(pn => { if (+pn < 1 || +pn > f.count) errors.push(`${fid}: 页码 ${pn} 超出范围 1–${f.count}`); });
  let orig = '';
  if (f.original) { orig = 'assets/' + f.original; if (!put(f.original, orig)) errors.push(`${fid}: 缺原文件 ${f.original}`); }
  files.push({ id: fid, name: f.name, short: conf.short || f.name.replace(/\.[^.]+$/, ''), count: f.count, ch: chapters.find(c => c.files.includes(fid)).id, orig, pdf: /\.pdf$/i.test(orig) });
  for (let p = 1; p <= f.count; p++) {
    const img = `pages/${fid}/${String(p).padStart(3, '0')}.jpg`;
    if (!put(img, 'assets/' + img)) errors.push(`${fid} p${p}: 缺原页图片`);
    const c = parsed[p];
    pages.push({
      id: `${fid}-p${String(p).padStart(3, '0')}`, f: fid, p, img: 'assets/' + img,
      title: c ? c.title : '（本页内容尚未完成）',
      blocks: c ? c.blocks : [],
      status: c ? c.status : { original: '已完成', translation: '未开始', explanation: '未开始', analysis: '未开始', proofread: '未开始' },
      issues: c ? c.issues : [],
      raw: conf.badText ? '' : (f.pages[p - 1].raw || '').replace(/\s+/g, ' ').trim(), // 文字层是乱码的文件不进搜索
      done: !!c,
    });
  }
}

// 交叉链接
const pageById = Object.fromEntries(pages.map(p => [p.id, p]));
for (const p of pages) for (const b of p.blocks) for (const m of b.html.matchAll(/href="#([^"]+)"/g)) {
  const [pid, bid] = m[1].split('/');
  if (!pageById[pid] || (bid && !pageById[pid].blocks.some(x => x.id === bid))) errors.push(`${p.id} [${b.t}]: 失效链接 #${m[1]}`);
}

// ---------- 写网页 ----------
function prune(dir) {                    // 删掉课件改动后留下的旧图片和旧文件（只在 assets/pages、assets/originals 内）
  if (!fs.existsSync(dir)) return;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { prune(p); if (!fs.readdirSync(p).length) fs.rmdirSync(p); } else if (!keep.has(p)) fs.unlinkSync(p);
  }
}
const A = path.join(OUT, 'assets');
fs.mkdirSync(path.join(A, 'katex'), { recursive: true });
prune(path.join(A, 'pages')); prune(path.join(A, 'originals'));
const name = course.course || '课程';
const subtitle = course.subtitle || '课件对照复习';
const key = course.slug || name;
const js = x => JSON.stringify(x).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
const data = { course: name, key, built: new Date().toISOString(), macros: MACROS, files, pages, statusItems: STATUS_ITEMS, statusNames: STATUS,
  chapters: chapters.map(c => ({ id: c.id, name: c.name, en: c.en || '', files: c.files.filter(f => srcOf[f]) })) };
fs.writeFileSync(path.join(A, 'data.js'), 'window.COURSE=' + js(data) + ';\n');
const SITE = path.join(__dirname, 'site');
fs.writeFileSync(path.join(OUT, 'index.html'), fs.readFileSync(path.join(SITE, 'index.html'), 'utf8').replace(/\{\{TITLE\}\}/g, () => esc(`${name} · ${subtitle}`)));
for (const n of ['app.js', 'app.css']) fs.copyFileSync(path.join(SITE, n), path.join(A, n));
for (const n of ['katex.min.js', 'katex.min.css', 'fonts']) fs.cpSync(path.join(KATEX_DIR, n), path.join(A, 'katex', n), { recursive: true });
fs.copyFileSync(path.join(SKILL, 'assets', 'katex', 'LICENSE'), path.join(A, 'katex', 'LICENSE'));

// 完成清单
const fileOf = Object.fromEntries(files.map(f => [f.id, f]));
const q = s => `"${String(s).replace(/"/g, '""')}"`;
const csv = ['文件ID,文件名,原始页码,主题,' + STATUS_ITEMS.map(k => STATUS[k]).join(',') + ',待处理问题'];
for (const p of pages) csv.push([p.f, q(fileOf[p.f].name), p.p, q(p.title), ...STATUS_ITEMS.map(k => p.status[k]), q(p.issues.join('；'))].join(','));
fs.writeFileSync(path.join(OUT, '逐页完成清单.csv'), '﻿' + csv.join('\n') + '\n');

// 疑点清单
let nIssue = 0; const issuePages = new Set(), rows = [];
for (const f of files) {
  const r = [];
  for (const p of pages) if (p.f === f.id) for (const b of p.blocks) if (b.t === 'check') {
    const t = b.label.replace(/^疑点 \/ 待核实[：:]?\s*/, '');
    r.push(`- **第 ${p.p} 页** ${p.title.replace(/\$[^$]*\$/g, '…')}${t ? '【' + t + '】' : ''}：${b.text.slice(0, 120)}${b.text.length > 120 ? '…' : ''}`);
    nIssue++; issuePages.add(p.id);
  }
  if (r.length) rows.push(`## ${f.short}：${f.name}`, '', ...r, '');
}
fs.writeFileSync(path.join(OUT, '课件疑点与待核实清单.md'), ['# 课件疑点与待核实清单', '',
  nIssue ? `共 ${nIssue} 处，分布在 ${issuePages.size} 页，按阅读顺序排列。每一条在网页对应页的红框里有完整说明；这里的公式被简化成纯文本，以网页为准。` : '没有标注疑点。', '', ...rows].join('\n'));

fs.writeFileSync(path.join(OUT, '打开说明.txt'), '﻿' + [
  `${name} · ${subtitle}`, '',
  '1. 如果拿到的是 zip，先完整解压（Windows：右键“全部解压缩”；Mac：双击 zip）。不要在压缩包里直接打开。',
  '2. 打开解压出来的文件夹，双击 index.html。建议用 Chrome、Edge、Safari 或 Firefox 的较新版本。',
  '3. index.html 和 assets 文件夹必须放在一起，不能只复制 index.html。想放桌面请建快捷方式。',
  '4. 不需要联网。换电脑时复制整个文件夹或整个 zip。', '',
  '网页打不开时，页面上会写明原因和处理办法。', ''].join('\r\n'));

// ---------- 报告 ----------
const isDone = p => STATUS_ITEMS.every(k => p.status[k] === '已完成' || p.status[k] === '不适用');
function ranges(list) {
  return files.map(f => {
    const ns = list.filter(p => p.f === f.id).map(p => p.p), r = [];
    ns.forEach(n => { const l = r[r.length - 1]; if (l && l[1] === n - 1) l[1] = n; else r.push([n, n]); });
    return r.length ? `${f.id}（${f.short}）p${r.map(([a, b]) => a === b ? a : a + '–' + b).join('、')}` : '';
  }).filter(Boolean);
}
const unwritten = pages.filter(p => !p.done), partial = pages.filter(p => p.done && !isDone(p));
console.log(`总页数 ${pages.length}；已撰写 ${pages.length - unwritten.length}；全部完成 ${pages.filter(isDone).length}；疑点 ${nIssue} 处；错误 ${errors.length}；警告 ${warns.length}`);
if (unwritten.length) console.log('还没写：\n  ' + ranges(unwritten).join('\n  '));
if (partial.length) console.log('写了但未完成（缺块、缺 @proof 或有 @issue）：\n  ' + ranges(partial).join('\n  '));
if (warns.length) console.log('警告：\n  ' + warns.slice(0, 40).join('\n  '));
if (errors.length) console.log('错误：\n  ' + errors.slice(0, 80).join('\n  ') + (errors.length > 80 ? `\n  …还有 ${errors.length - 80} 条` : ''));
console.log(`网页：${path.join(OUT, 'index.html')}`);
if (errors.length || !pages.length || (FINAL && (unwritten.length || partial.length))) process.exitCode = 1;
