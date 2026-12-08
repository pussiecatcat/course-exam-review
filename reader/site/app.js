(function () {
  'use strict';
  const D = window.COURSE;
  if (!D || !window.katex) return; // 缺文件时由 index.html 里的自检说明原因
  const $ = s => document.querySelector(s);
  const pages = D.pages;
  const byId = Object.fromEntries(pages.map((p, i) => [p.id, i]));
  const fileOf = Object.fromEntries(D.files.map(f => [f.id, f]));
  const chOf = Object.fromEntries(D.chapters.map(c => [c.id, c]));
  const ST_NAMES = D.statusNames;
  const store = {
    get(k, d) { try { const v = localStorage.getItem('course.' + D.key + '.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('course.' + D.key + '.' + k, JSON.stringify(v)); } catch (e) { } }
  };
  let cur = -1;

  // ---------- 状态 ----------
  const stCls = s => s === '已完成' ? 's-done' : s === '不适用' ? 's-na' : s === '进行中' ? 's-doing' : 's-todo';
  const pageState = p => {
    const v = D.statusItems.map(k => p.status[k]);
    if (v.every(s => s === '已完成' || s === '不适用')) return 'done';
    if (v.some(s => s === '未开始') && !p.done) return 'todo';
    return 'doing';
  };

  // ---------- 目录 ----------
  function buildToc() {
    const html = ['<a class="ck-link" id="toc-ck">查看逐页完成清单 →</a>'];
    for (const c of D.chapters) {
      html.push(`<details class="ch" data-ch="${c.id}"><summary>${esc(c.name)}<small>${esc(c.en)}</small></summary>`);
      for (const fid of c.files) {
        const f = fileOf[fid];
        html.push(`<details class="fl" data-f="${fid}"><summary>${esc(f.short)} · ${esc(f.name)}（${f.count} 页）</summary>`);
        pages.filter(p => p.f === fid).forEach(p => {
          const s = pageState(p);
          html.push(`<a href="#${p.id}" data-id="${p.id}"><span class="dot ${s === 'done' ? '' : s}"></span><span class="pn">p${p.p}</span><span>${tHTML(p)}</span></a>`);
        });
        html.push('</details>');
      }
      html.push('</details>');
    }
    $('#toc-inner').innerHTML = html.join('');
    $('#toc-ck').onclick = () => { showChecklist(); };
    $('#toc-inner').addEventListener('click', e => { const a = e.target.closest('a[data-id]'); if (a && innerWidth < 1400) document.body.classList.remove('toc-open'); });
  }
  function syncToc() {
    const p = pages[cur];
    document.querySelectorAll('#toc a.cur').forEach(a => a.classList.remove('cur'));
    const a = document.querySelector(`#toc a[data-id="${p.id}"]`);
    if (!a) return;
    a.classList.add('cur');
    a.closest('details.fl').open = true; a.closest('details.ch').open = true;
    if (document.body.classList.contains('toc-open')) a.scrollIntoView({ block: 'nearest' });
  }

  // ---------- 文件选择 ----------
  function buildFileSel() {
    $('#file-sel').innerHTML = D.files.map(f => `<option value="${f.id}">${esc(f.short)}</option>`).join('');
    $('#file-sel').onchange = e => go(byId[`${e.target.value}-p001`]);
  }

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  const _tcache = {};
  // 页标题中的 $...$ 渲染成公式（目录、顶栏、搜索结果、清单共用）
  function tHTML(p) {
    if (_tcache[p.id]) return _tcache[p.id];
    const out = String(p.title).split(/(\$[^$]+\$)/).map(seg => {
      if (/^\$[^$]+\$$/.test(seg) && window.katex) {
        try { return katex.renderToString(seg.slice(1, -1), { throwOnError: false, macros: Object.assign({}, D.macros), strict: 'ignore' }); } catch (e) { return esc(seg); }
      }
      return esc(seg);
    }).join('');
    return (_tcache[p.id] = out);
  }

  // ---------- 渲染 ----------
  function renderMath(root) {
    root.querySelectorAll('.m-i,.m-d').forEach(el => {
      if (el.dataset.done) return;
      const tex = el.textContent;
      try { katex.render(tex, el, { displayMode: el.classList.contains('m-d'), throwOnError: false, macros: Object.assign({}, D.macros), strict: 'ignore' }); }
      catch (e) { el.textContent = tex; }
      el.dataset.done = 1; el.title = '';
    });
  }

  function go(i, opts) {
    opts = opts || {};
    if (i == null || i < 0 || i >= pages.length) return;
    cur = i;
    const p = pages[i], f = fileOf[p.f], ch = chOf[f.ch];
    $('#loc-1').textContent = `${ch.name.replace(/\s+/g, ' ')} · ${f.name}`;
    $('#loc-2').innerHTML = `原始第 ${p.p} 页 / 共 ${f.count} 页 · ${tHTML(p)}`;
    $('#file-sel').value = p.f;
    $('#jump').value = p.p; $('#jump-total').textContent = '/ ' + f.count;
    $('#page-badge').textContent = `${f.short} · p${p.p}`;
    $('#open-img').href = p.img;
    const op = $('#open-pdf');
    op.hidden = !f.orig;
    if (f.orig) { op.href = f.orig + (f.pdf ? '#page=' + p.p : ''); op.textContent = f.pdf ? 'PDF' : '原文件'; }
    const img = $('#slide');
    img.onload = () => { img.hidden = false; $('#img-miss').hidden = true; applyZoom(); };
    img.onerror = () => { img.hidden = true; $('#img-miss').hidden = false; $('#img-miss-path').textContent = p.img; };
    img.src = p.img;
    $('#btn-prev').disabled = $('#b-prev').disabled = i === 0;
    $('#btn-next').disabled = $('#b-next').disabled = i === pages.length - 1;

    const head = `<div class="u-head"><div class="u-loc"><span>${esc(ch.name)}</span><span>文件：<b>${esc(f.name)}</b></span><span>原始页码：<b>${p.p}</b> / ${f.count}</span></div>
      <h1 class="u-title">${tHTML(p)}</h1>
      <div class="u-status">${D.statusItems.map(k => `<span class="st ${stCls(p.status[k])}" title="${ST_NAMES[k]}">${ST_NAMES[k]}：${p.status[k]}</span>`).join('')}</div></div>`;
    let body;
    if (!p.blocks.length) body = `<div class="empty">本页的翻译与讲解尚未完成（已列入完成清单的“未开始”）。左侧原页可正常查看。</div>`;
    else body = p.blocks.map(b => `<div class="blk ${b.cls}" id="${p.id}-${b.id}"><div class="blk-h"><span>${b.lh || esc(b.label)}</span><em>${esc(b.tag)}</em></div><div class="blk-b">${b.html}</div></div>`).join('');
    const issues = p.issues.length ? `<div class="issues"><b>本页待处理：</b>${p.issues.map(esc).join('；')}</div>` : '';
    const unit = $('#unit');
    unit.innerHTML = head + issues + `<div class="u-body">${body}</div>`;
    renderMath(unit);
    if (opts.hl) highlight(unit, opts.hl);
    const right = $('#right');
    if (opts.block) {
      const el = document.getElementById(`${p.id}-${opts.block}`);
      if (el) { el.scrollIntoView({ block: 'start' }); el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }
    } else right.scrollTop = 0;
    $('#viewer').scrollTop = 0;
    const h = '#' + p.id + (opts.block ? '/' + opts.block : '');
    if (location.hash !== h) try { history.replaceState(null, '', h); } catch (e) { }
    store.set('last', p.id);
    syncToc();
  }

  function highlight(root, terms) {
    const re = new RegExp('(' + terms.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'gi');
    const walker = document.createTreeWalker(root.querySelector('.u-body'), NodeFilter.SHOW_TEXT, {
      acceptNode: n => n.parentElement.closest('.katex,summary') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    const nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const n of nodes) {
      if (!re.test(n.nodeValue)) continue; re.lastIndex = 0;
      const span = document.createElement('span');
      span.innerHTML = esc(n.nodeValue).replace(re, '<mark>$1</mark>');
      n.parentNode.replaceChild(span, n);
      const det = span.closest('details'); if (det) det.open = true;
    }
  }

  // ---------- 缩放 ----------
  let zoomMode = store.get('zoomMode', 'width'), zoom = 1;
  function applyZoom() {
    const img = $('#slide'), v = $('#viewer');
    if (!img.naturalWidth) return;
    const aw = v.clientWidth - 22, ah = v.clientHeight - 22;
    if (zoomMode === 'width') zoom = aw / img.naturalWidth;
    else if (zoomMode === 'fit') zoom = Math.min(aw / img.naturalWidth, ah / img.naturalHeight);
    img.style.width = Math.round(img.naturalWidth * zoom) + 'px';
    $('#zoom-label').textContent = zoomMode === 'width' ? '适应宽度' : zoomMode === 'fit' ? '整页' : Math.round(zoom * 100 / (aw / img.naturalWidth)) + '%';
  }
  function setZoom(mode, factor) {
    const img = $('#slide'), v = $('#viewer');
    const cx = (v.scrollLeft + v.clientWidth / 2) / (img.offsetWidth || 1), cy = (v.scrollTop + v.clientHeight / 2) / (img.offsetHeight || 1);
    if (mode === 'in' || mode === 'out') {
      const base = (v.clientWidth - 22) / img.naturalWidth;
      zoom = Math.max(base * 0.4, Math.min(base * 6, zoom * (factor || (mode === 'in' ? 1.25 : 0.8))));
      zoomMode = 'manual';
    } else zoomMode = mode;
    store.set('zoomMode', zoomMode === 'manual' ? 'width' : zoomMode);
    applyZoom();
    v.scrollLeft = cx * img.offsetWidth - v.clientWidth / 2; v.scrollTop = cy * img.offsetHeight - v.clientHeight / 2;
  }
  document.querySelectorAll('#viewer-tools [data-z]').forEach(b => b.onclick = () => b.dataset.z === 'big' ? openLightbox() : setZoom(b.dataset.z));
  $('#viewer').addEventListener('wheel', e => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); setZoom(e.deltaY < 0 ? 'in' : 'out', e.deltaY < 0 ? 1.1 : 0.91); } }, { passive: false });
  function dragPan(el) {
    let sx, sy, sl, st, on = false;
    el.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse' || e.button !== 0) return; on = true; sx = e.clientX; sy = e.clientY; sl = el.scrollLeft; st = el.scrollTop; el.classList.add('dragging'); });
    addEventListener('pointermove', e => { if (!on) return; el.scrollLeft = sl - (e.clientX - sx); el.scrollTop = st - (e.clientY - sy); });
    addEventListener('pointerup', () => { on = false; el.classList.remove('dragging'); });
  }
  dragPan($('#viewer'));
  $('#slide').addEventListener('dblclick', openLightbox);

  // 大图
  let lbz = 1;
  function openLightbox() {
    const lb = $('#lightbox'), img = $('#lb-img');
    img.src = pages[cur].img; lb.hidden = false;
    img.onload = () => lbFit(); if (img.complete) lbFit();
  }
  function lbFit() { const img = $('#lb-img'), s = $('#lb-stage'); lbz = Math.min((s.clientWidth - 20) / img.naturalWidth, (s.clientHeight - 20) / img.naturalHeight); lbApply(); }
  function lbApply() { const img = $('#lb-img'); img.style.width = Math.round(img.naturalWidth * lbz) + 'px'; $('#lb-zoom').textContent = Math.round(lbz * 100) + '%'; }
  document.querySelectorAll('#lb-tools [data-lb]').forEach(b => b.onclick = () => {
    const a = b.dataset.lb; if (a === 'close') $('#lightbox').hidden = true; else if (a === 'fit') lbFit(); else { lbz *= a === 'in' ? 1.25 : 0.8; lbApply(); }
  });
  $('#lb-stage').addEventListener('wheel', e => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); lbz *= e.deltaY < 0 ? 1.1 : 0.91; lbApply(); } }, { passive: false });
  dragPan($('#lb-stage'));

  // ---------- 分隔条 ----------
  (function () {
    const sp = $('#splitter'), root = document.documentElement;
    const setW = pct => { pct = Math.max(18, Math.min(78, pct)); root.style.setProperty('--left-w', pct + '%'); store.set('leftW', pct); applyZoom(); };
    const w = store.get('leftW', null); if (w) root.style.setProperty('--left-w', w + '%');
    let on = false;
    sp.addEventListener('pointerdown', e => { on = true; sp.classList.add('on'); sp.setPointerCapture(e.pointerId); });
    sp.addEventListener('pointermove', e => { if (on) setW(e.clientX / innerWidth * 100); });
    sp.addEventListener('pointerup', () => { on = false; sp.classList.remove('on'); });
    sp.addEventListener('dblclick', () => setW(48));
    sp.addEventListener('keydown', e => {
      const curW = parseFloat(getComputedStyle(root).getPropertyValue('--left-w')) || 48;
      if (e.key === 'ArrowLeft') { setW(curW - 2); e.preventDefault(); } if (e.key === 'ArrowRight') { setW(curW + 2); e.preventDefault(); }
    });
    addEventListener('resize', applyZoom);
  })();

  // ---------- 搜索 ----------
  const idx = [];
  pages.forEach((p, i) => {
    idx.push({ i, block: null, src: '页标题', text: p.title, low: p.title.toLowerCase() });
    p.blocks.forEach(b => idx.push({ i, block: b.id, src: b.label, text: b.text, low: b.text.toLowerCase() }));
    if (p.raw) idx.push({ i, block: null, src: '课件英文原文', text: p.raw, low: p.raw.toLowerCase() });
  });
  let results = [], sel = -1, lastTerms = [];
  function doSearch(q) {
    const terms = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    lastTerms = terms;
    if (!terms.length) { document.body.classList.remove('search-open'); return; }
    results = idx.filter(r => terms.every(t => r.low.includes(t))).slice(0, 300);
    $('#search-head').textContent = results.length ? `找到 ${results.length}${results.length === 300 ? '+' : ''} 处（空格分隔 = 同时包含；↑↓ 选择，回车跳转）` : '没有匹配结果';
    $('#search-results').innerHTML = results.map((r, k) => {
      const p = pages[r.i], f = fileOf[p.f];
      const pos = r.low.indexOf(terms[0]); const s = Math.max(0, pos - 40);
      let snip = esc(r.text.slice(s, s + 150));
      terms.forEach(t => { snip = snip.replace(new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), m => `<mark>${m}</mark>`); });
      return `<li data-k="${k}"><span class="r-loc">${esc(f.short)} p${p.p}</span> ${tHTML(p)}<span class="r-src">· ${esc(r.src)}</span><div class="r-snip">${s > 0 ? '…' : ''}${snip}…</div></li>`;
    }).join('');
    sel = -1; document.body.classList.add('search-open');
  }
  function pick(k) { const r = results[k]; if (!r) return; go(r.i, { block: r.block, hl: lastTerms }); if (innerWidth < 900) document.body.classList.remove('search-open'); }
  let tmr;
  $('#q').addEventListener('input', e => { clearTimeout(tmr); tmr = setTimeout(() => doSearch(e.target.value), 160); });
  $('#q').addEventListener('focus', e => { if (e.target.value.trim()) doSearch(e.target.value); });
  $('#q').addEventListener('keydown', e => {
    const lis = document.querySelectorAll('#search-results li');
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); sel = Math.max(0, Math.min(lis.length - 1, sel + (e.key === 'ArrowDown' ? 1 : -1)));
      lis.forEach(l => l.classList.remove('sel')); if (lis[sel]) { lis[sel].classList.add('sel'); lis[sel].scrollIntoView({ block: 'nearest' }); }
    } else if (e.key === 'Enter') pick(sel < 0 ? 0 : sel);
    else if (e.key === 'Escape') { document.body.classList.remove('search-open'); e.target.blur(); }
  });
  $('#search-results').addEventListener('click', e => { const li = e.target.closest('li'); if (li) pick(+li.dataset.k); });
  document.addEventListener('click', e => { if (!e.target.closest('#search-panel,#q')) document.body.classList.remove('search-open'); });

  // ---------- 清单 ----------
  function showChecklist(filter) {
    filter = filter || 'all';
    const tot = pages.length;
    const done = pages.filter(p => pageState(p) === 'done');
    const remain = pages.filter(p => pageState(p) !== 'done');
    const chk = p => p.blocks.filter(b => b.t === 'check').map(b => b.label.replace(/^疑点 \/ 待核实[：:]?\s*/, '') || b.text.slice(0, 40));
    const withIssue = pages.filter(p => p.issues.length || chk(p).length);
    const nChecks = pages.reduce((a, p) => a + chk(p).length, 0);
    const list = filter === 'remain' ? remain : filter === 'issue' ? withIssue : pages;
    const cell = s => `<td class="c ${s === '已完成' ? 'c-done' : s === '不适用' ? 'c-na' : s === '进行中' ? 'c-doing' : 'c-todo'}">${s}</td>`;
    const remainTxt = remain.length ? remain.map(p => `${esc(fileOf[p.f].short)} p${p.p}`).join('、') : '无';
    $('#modal-body').innerHTML = `<h2>逐页完成清单</h2>
      <div class="ck-sum"><span>总页数 <b>${tot}</b></span><span>已完成 <b>${done.length}</b></span><span>仍需处理 <b>${remain.length}</b></span><span>含课件疑点 / 待核实 <b>${withIssue.length}</b> 页（${nChecks} 处）</span></div>
      <p style="font-size:13px;color:#57606a;margin:4px 0">状态说明：“不适用”只用于该页确实没有对应内容（如封面无公式）。“内容校对”= 撰写时逐行对照原页自查 + 构建脚本自动检查（公式可编译、无占位文字、交叉链接有效）；这一页还有没处理完的事时标为“进行中”。</p>
      <p style="font-size:13px"><b>仍需处理的页面：</b>${remainTxt}</p>
      <p style="font-size:13px;color:#57606a">“有疑问”列出页面中带“疑点 / 勘误”标注的页：课件原文的笔误、记号前后不一致、截图字迹无法辨认等。这些已在对应页的红框中说明，不影响该页完成状态。</p>
      <div class="ck-tools"><button class="tb" data-ft="all">全部</button><button class="tb" data-ft="remain">仍需处理</button><button class="tb" data-ft="issue">有疑问（课件疑点）</button><a class="tb" href="逐页完成清单.csv" download style="display:inline-flex;align-items:center;text-decoration:none">下载 CSV</a></div>
      <table class="ck"><thead><tr><th>文件</th><th>页</th><th>主题</th>${D.statusItems.map(k => `<th>${ST_NAMES[k]}</th>`).join('')}<th>问题</th></tr></thead><tbody>
      ${list.map(p => `<tr data-id="${p.id}"><td>${esc(fileOf[p.f].short)}</td><td class="c">${p.p}</td><td>${tHTML(p)}</td>${D.statusItems.map(k => cell(p.status[k])).join('')}<td>${esc(p.issues.concat(chk(p)).join('；'))}</td></tr>`).join('')}
      </tbody></table>`;
    $('#modal').hidden = false;
    document.querySelectorAll('#modal [data-ft]').forEach(b => b.onclick = () => showChecklist(b.dataset.ft));
    document.querySelector('#modal tbody').onclick = e => { const tr = e.target.closest('tr'); if (tr) { $('#modal').hidden = true; go(byId[tr.dataset.id]); } };
  }
  function showHelp() {
    $('#modal-body').innerHTML = `<h2>使用说明</h2>
    <ul>
      <li><b>左栏</b>：课件原页图片。＋/− 或 Ctrl/⌘+滚轮缩放，按住拖动平移；“大图”全屏查看（双击原页也可）；“原图”新标签打开；“PDF”打开原 PDF 对应页。</li>
      <li><b>右栏</b>：本页主题 → 完整中文翻译（课件原文）→ 知识点详解 / 公式解读 / 图表解读 / 推导 / 例题（补充讲解）→ 易错点 / 复习要点 → 疑点。每块右上角标签注明来源：<i>课件原文 / 补充讲解 / 推导 / 补充例题 / 疑问</i>。</li>
      <li><b>翻页</b>：← → 键、顶栏按钮或底部按钮；下拉框选文件，输入原始页码回车跳转。阅读顺序按讲次排列，同一讲的补充材料和笔记紧随课件。</li>
      <li><b>搜索</b>：按 / 聚焦；空格分隔多个词表示同时包含；可搜英文原文、中文译文、讲解；点击结果跳到对应知识块并高亮。</li>
      <li><b>栏宽</b>：拖动中间分隔线，双击复原；聚焦分隔线后可用方向键。手机上自动变为上下布局，底部可切换“只看原页 / 只看讲解”。</li>
      <li><b>目录</b>（T）：按讲次 → 文件 → 原始页码列出；圆点绿色 = 各项已完成，黄色 = 进行中，红色 = 未开始。</li>
    </ul>
    <p>所有数据都在本地文件夹中，离线可用；阅读位置、栏宽只保存在本浏览器。</p>`;
    $('#modal').hidden = false;
  }
  $('#btn-check').onclick = () => showChecklist();
  $('#btn-help').onclick = showHelp;
  $('.modal-x').onclick = () => $('#modal').hidden = true;
  $('#modal').addEventListener('click', e => { if (e.target.id === 'modal') $('#modal').hidden = true; });

  // ---------- 导航 ----------
  $('#btn-toc').onclick = () => { document.body.classList.toggle('toc-open'); syncToc(); setTimeout(applyZoom, 200); };
  $('#btn-prev').onclick = $('#b-prev').onclick = () => go(cur - 1);
  $('#btn-next').onclick = $('#b-next').onclick = () => go(cur + 1);
  $('#jump').addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    const n = parseInt(e.target.value, 10); const f = fileOf[pages[cur].f];
    if (n >= 1 && n <= f.count) go(byId[`${f.id}-p${String(n).padStart(3, '0')}`]); else e.target.value = pages[cur].p;
  });
  document.querySelectorAll('#mobile-switch button').forEach(b => b.onclick = () => {
    document.querySelectorAll('#mobile-switch button').forEach(x => x.classList.toggle('on', x === b));
    document.body.classList.remove('m-left', 'm-right'); if (b.dataset.mode !== 'both') document.body.classList.add('m-' + b.dataset.mode);
    applyZoom();
  });
  document.addEventListener('keydown', e => {
    if (e.target.closest('input,select,textarea')) return;
    if (!$('#lightbox').hidden) { if (e.key === 'Escape') $('#lightbox').hidden = true; return; }
    if (e.key === 'Escape') { $('#modal').hidden = true; document.body.classList.remove('toc-open', 'search-open'); }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'ArrowLeft') go(cur - 1); else if (e.key === 'ArrowRight') go(cur + 1);
    else if (e.key === '/') { e.preventDefault(); $('#q').focus(); }
    else if (e.key === 't' || e.key === 'T') document.body.classList.toggle('toc-open');
    else if (e.key === 'f' || e.key === 'F') openLightbox();
    else if (e.key === '+' || e.key === '=') setZoom('in'); else if (e.key === '-') setZoom('out'); else if (e.key === '0') setZoom('width');
  });
  function fromHash() {
    const h = decodeURIComponent(location.hash.slice(1)); if (!h) return false;
    const [id, block] = h.split('/'); if (byId[id] == null) return false;
    if (byId[id] !== cur || block) go(byId[id], { block }); return true;
  }
  addEventListener('hashchange', () => { if (document.activeElement !== $('#q')) document.body.classList.remove('search-open'); fromHash(); });
  // 讲解中的页内链接
  $('#unit').addEventListener('click', e => {
    const a = e.target.closest('a[href^="#"]'); if (!a) return;
    e.preventDefault(); const [id, block] = a.getAttribute('href').slice(1).split('/'); if (byId[id] != null) go(byId[id], { block });
  });

  buildToc(); buildFileSel();
  if (!fromHash()) { const last = byId[store.get('last', '')]; go(last == null ? 0 : last); }
  window.__started = true;
})();
