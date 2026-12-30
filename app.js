/* ============================================================================
   초등학교 교표 리디자인 — app.js
   · 데이터: data.js (window.SCHOOL_DATA) — 공식 홈페이지 교표 원본
   · 저장: localStorage(schoolEmblems.v1) + DSync(app 'school_emblems', key 'queue_v1')
   · 기능: 핀터레스트 그리드 / 필터·검색·정렬 / 복원 진행 큐 / 상세 모달 /
           학교 바로가기 / ESC·백드롭 닫기 / 라이트·다크
   ========================================================================== */
(function () {
  'use strict';

  var DATA = window.SCHOOL_DATA || { schools: [], done: [], generatedAt: '' };
  var SCHOOLS = (DATA.schools || []).slice();
  var BY_ID = {};
  SCHOOLS.forEach(function (s) { BY_ID[s.id] = s; });

  var LS_KEY = 'schoolEmblems.v1';
  var THEME_KEY = 'nr_theme';

  var STATUS = [
    { v: 'planned', label: '작업 예정' },
    { v: 'vector', label: '벡터 완료' },
    { v: 'blog', label: '블로그 발행' }
  ];
  var STATUS_LABEL = {};
  STATUS.forEach(function (s) { STATUS_LABEL[s.v] = s.label; });

  var ERA_LABEL = {
    a: '1900~1930년대',
    b: '1940~50년대',
    c: '1960~80년대'
  };
  var SIM_ORDER = { '상': 0, '중': 1, '하': 2 };
  var THIS_YEAR = 2026;

  /* ── 상태 ─────────────────────────────────────────────── */
  var store = { selected: {}, status: {}, memo: {} };
  (function loadStore() {
    try {
      var o = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
      if (o && typeof o === 'object') {
        if (o.selected && typeof o.selected === 'object') store.selected = o.selected;
        if (o.status && typeof o.status === 'object') store.status = o.status;
        if (o.memo && typeof o.memo === 'object') store.memo = o.memo;
      }
    } catch (e) {}
  })();
  function saveStore() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(store)); } catch (e) {}
  }

  var state = {
    q: '', region: 'all', era: 'all', sim: 'all', quality: 'all',
    onlySelected: false, sort: 'year',
    detailId: null, detailBg: 'light', detailAlt: false
  };

  /* ── 도우미 ───────────────────────────────────────────── */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function longSide(s) { return Math.max(s.w, s.h); }
  function isSel(id) { var e = store.selected[id]; return !!(e && e.v); }
  function statusOf(id) { var e = store.status[id]; return (e && STATUS_LABEL[e.v]) ? e.v : 'planned'; }
  function memoOf(id) { var e = store.memo[id]; return e && typeof e.v === 'string' ? e.v : ''; }
  function stuN(s) { return (s && s.student != null) ? s.student : null; }
  function stuFmt(s) { var n = stuN(s); return n == null ? '미확인' : n.toLocaleString('ko-KR') + '명'; }
  function isStable(s) { return (stuN(s) || 0) >= 100; }
  function annivOf(s) { return THIS_YEAR - Number(s.founded); }

  /* 핵심 정보 3요소 — 지역·위치 / 전교생 수 / 개교 연도(주년) */
  /* 자유 메모(출처·복원 포인트)에 섞인 px 크기·파일 형식·크롭 표현은 UI에서 정리 */
  function cleanText(s) {
    return String(s == null ? '' : s)
      .replace(/\([^)]*\d+\s*×\s*\d+[^)]*\)/g, '')
      .replace(/\d+(?:,\d+)*\s*×\s*\d+\s*(?:로|으로)?\s*/g, '')
      .replace(/\b(?:PNG|JPG|JPEG|GIF|BMP|SVG)\b\s*/gi, '')
      .replace(/크롭으로/g, '추출본으로')
      .replace(/크롭된/g, '추출된')
      .replace(/크롭/g, '추출')
      .replace(/포스터/g, '도판')
      .replace(/추출한 가장 작음/g, '추출한 것 중 가장 작음')
      .replace(/원본 작음/g, '원본 크기가 작음')
      .replace(/원본으로 작아/g, '원본이 작아')
      .replace(/원본으로 품질/g, '원본 품질')
      .replace(/\s{2,}/g, ' ')
      .replace(/\s+([.,])/g, '$1')
      .trim();
  }

  /* 카드 위치 표시용 핀 아이콘 */
  var PIN_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s7-5.7 7-11a7 7 0 1 0-14 0c0 5.3 7 11 7 11z"/><circle cx="12" cy="10" r="2.4"/></svg>';

  /* 핵심 정보: 카드=지역은 제목 칸에 노출하고 스펙은 전교생·개교 2칸, 모달=3칸 */
  function specHTML(s, mode) {
    var stuCls = isStable(s) ? ' ok' : (stuN(s) == null ? '' : ' low');
    var stuTag = isStable(s) ? '<em class="spec-tag ok">안정</em>' : (stuN(s) == null ? '' : '<em class="spec-tag low">소규모</em>');
    var ann = annivOf(s);
    var locV = esc(s.region) + ' ' + esc(s.district);
    var html = '';
    if (mode !== 'card') html += '<div class="spec spec-loc"><span class="spec-k">지역·위치</span><span class="spec-v">' + locV + '</span></div>';
    html += '<div class="spec"><span class="spec-k">' + (mode === 'card' ? '전교생' : '전교생 수') + '</span><span class="spec-v' + stuCls + '">' + esc(stuFmt(s)) + '</span>' + stuTag + '</div>';
    html += '<div class="spec"><span class="spec-k">' + (mode === 'card' ? '개교' : '개교 연도') + '</span><span class="spec-v">' + s.founded + '년</span><em class="spec-tag">' + ann + '주년</em></div>';
    return html;
  }

  /* 홍보 포인트 배지 — 100주년·지역 최고령·교표 복원 명분 */
  function promoTags(s) {
    var out = [];
    var note = String(s.note || '');
    var ann = annivOf(s);
    if (note.indexOf('100주년') >= 0 || ann === 100) out.push('개교 100주년');
    if (/최고령|최고|유일|최상위/.test(note)) out.push('지역 대표');
    if (s.quality === 'low') out.push('교표 복원 제안');
    return out.slice(0, 2);
  }
  function promoHTML(s) {
    var tags = promoTags(s).map(function (t) { return '<em class="promo-flag">' + esc(t) + '</em>'; }).join('');
    return '<div class="promo-callout"><div class="promo-head"><span class="promo-tag">홍보 포인트</span>' + tags + '</div><p class="promo-txt">' + esc(s.note) + '</p></div>';
  }

  function setSelected(id, on) {
    store.selected[id] = { v: on ? 1 : 0, t: Date.now() };
    if (on && !store.status[id]) store.status[id] = { v: 'planned', t: Date.now() };
    saveStore(); push();
  }
  function setStatus(id, v) {
    if (!STATUS_LABEL[v]) v = 'planned';
    store.status[id] = { v: v, t: Date.now() };
    if (!isSel(id)) store.selected[id] = { v: 1, t: Date.now() };
    saveStore(); push();
  }
  function setMemo(id, text) {
    store.memo[id] = { v: text, t: Date.now() };
    saveStore(); pushLater();
  }

  /* ── DSync (폰·PC 동기화) ──────────────────────────────── */
  var dsync = null;
  try { if (window.DSync) dsync = window.DSync.open('school_emblems'); } catch (e) { dsync = null; }

  function payload() {
    return { selected: store.selected, status: store.status, memo: store.memo, updatedAt: Date.now() };
  }
  function push() {
    if (!dsync) return;
    if (dsync.status() !== 'on') return;
    try { dsync.put('queue_v1', payload()); } catch (e) {}
  }
  var pushTimer = 0;
  function pushLater() {
    clearTimeout(pushTimer);
    pushTimer = setTimeout(push, 900);
  }
  function mergeMap(local, remote) {
    var out = {};
    [local, remote].forEach(function (m) {
      if (!m || typeof m !== 'object') return;
      Object.keys(m).forEach(function (id) {
        var e = m[id];
        if (!e || typeof e !== 'object') return;
        var t = Number(e.t) || 0;
        var cur = out[id];
        if (!cur || t >= (Number(cur.t) || 0)) out[id] = { v: e.v, t: t };
      });
    });
    return out;
  }
  function applyRemote(v) {
    if (!v || typeof v !== 'object') return;
    var before = JSON.stringify(store);
    store.selected = mergeMap(store.selected, v.selected);
    store.status = mergeMap(store.status, v.status);
    store.memo = mergeMap(store.memo, v.memo);
    if (JSON.stringify(store) !== before) {
      saveStore();
      renderStats();
      renderGrid();
      if (state.detailId) syncDetailControls();
    }
  }
  function initSync() {
    if (!dsync || !window.DSync) return;
    try {
      dsync.on(function (key, value) { if (key === 'queue_v1') applyRemote(value); });
      dsync.start().then(function (ok) {
        if (!ok) return;
        if (!dsync.value('queue_v1')) {
          if (Object.keys(store.selected).length || Object.keys(store.status).length || Object.keys(store.memo).length) push();
        } else {
          applyRemote(dsync.value('queue_v1'));
        }
      });
    } catch (e) {}
  }

  /* ── 필터 ─────────────────────────────────────────────── */
  function matches(s, skip) {
    if (skip !== 'region' && state.region !== 'all' && s.region !== state.region) return false;
    if (skip !== 'era' && state.era !== 'all' && s.era !== state.era) return false;
    if (skip !== 'sim' && state.sim !== 'all' && s.sim !== state.sim) return false;
    if (skip !== 'quality' && state.quality !== 'all') {
      if (state.quality === 'none') {
        if (s.quality !== 'none') return false;
      } else if (s.quality !== state.quality) return false;
    }
    if (skip !== 'onlySelected' && state.onlySelected && !isSel(s.id)) return false;
    if (skip !== 'q' && state.q) {
      var hay = [s.short, s.name, s.region, s.district, s.motif, s.note, s.points].join(' ').toLowerCase();
      var words = state.q.toLowerCase().split(/\s+/).filter(Boolean);
      for (var i = 0; i < words.length; i++) if (hay.indexOf(words[i]) < 0) return false;
    }
    return true;
  }
  function filtered() {
    var list = SCHOOLS.filter(function (s) { return matches(s); });
    var sort = state.sort;
    list.sort(function (a, b) {
      if (sort === 'year') return a.founded - b.founded || a.short.localeCompare(b.short, 'ko');
      if (sort === 'yearNew') return b.founded - a.founded || a.short.localeCompare(b.short, 'ko');
      if (sort === 'name') return a.short.localeCompare(b.short, 'ko');
      if (sort === 'pxAsc') return longSide(a) - longSide(b) || a.founded - b.founded;
      if (sort === 'sim') return SIM_ORDER[a.sim] - SIM_ORDER[b.sim] || a.founded - b.founded;
      return 0;
    });
    return list;
  }

  /* ── 렌더: 상단 통계 ──────────────────────────────────── */
  function renderStats() {
    var low = 0, ok = 0, sel = 0, stable = 0, st = { planned: 0, vector: 0, blog: 0 };
    SCHOOLS.forEach(function (s) {
      if (s.quality === 'low') low++; else if (s.quality === 'ok') ok++;
      if (isStable(s)) stable++;
      if (isSel(s.id)) { sel++; st[statusOf(s.id)]++; }
    });
    var el = $('#stats');
    var html = ''
      + '<span class="stat"><span class="dot"></span>전체 <b>' + SCHOOLS.length + '</b>곳</span>'
      + '<span class="stat s-stu"><span class="dot"></span>전교생 100명+ 안정 <b>' + stable + '</b>곳</span>'
      + '<span class="stat s-ex"><span class="dot"></span>폐교 위험 제외 <b>' + ((DATA.excluded || []).length) + '</b>곳</span>'
      + '<span class="stat s-low"><span class="dot"></span>교표 복원 제안 <b>' + low + '</b>곳</span>'
      + '<span class="stat s-ok"><span class="dot"></span>원본 양호 <b>' + ok + '</b>곳</span>'
      + '<span class="stat s-sel"><span class="dot"></span>복원 선택 <b>' + sel + '</b></span>';
    if (sel) {
      html += '<span class="stat"><span class="dot"></span>작업 예정 <b>' + st.planned + '</b> · 벡터 완료 <b>' + st.vector + '</b> · 블로그 발행 <b>' + st.blog + '</b></span>';
    }
    el.innerHTML = html;
  }

  /* ── 렌더: 필터 칩 ────────────────────────────────────── */
  var CHIP_GROUPS = [
    { key: 'region', label: '지역', opts: [{ v: 'all', l: '전체' }, { v: '서울', l: '서울' }, { v: '경기', l: '경기' }] },
    { key: 'era', label: '개교연도', opts: [{ v: 'all', l: '전체' }, { v: 'a', l: '1900~1930년대' }, { v: 'b', l: '1940~50년대' }, { v: 'c', l: '1960~80년대' }] },
    { key: 'sim', label: '형태 단순도', opts: [{ v: 'all', l: '전체' }, { v: '상', l: '상' }, { v: '중', l: '중' }, { v: '하', l: '하' }] },
    { key: 'quality', label: '이미지 상태', opts: [{ v: 'all', l: '전체' }, { v: 'low', l: '교표 복원 제안' }, { v: 'ok', l: '원본 양호' }] }
  ];
  function facetCount(groupKey, optVal) {
    var n = 0;
    SCHOOLS.forEach(function (s) {
      if (!matches(s, groupKey)) return;
      if (groupKey === 'region' && optVal !== 'all' && s.region !== optVal) return;
      if (groupKey === 'era' && optVal !== 'all' && s.era !== optVal) return;
      if (groupKey === 'sim' && optVal !== 'all' && s.sim !== optVal) return;
      if (groupKey === 'quality' && optVal !== 'all') {
        if (optVal === 'none' ? s.quality !== 'none' : s.quality !== optVal) return;
      }
      n++;
    });
    return n;
  }
  function renderChips() {
    var el = $('#chips');
    var html = '';
    CHIP_GROUPS.forEach(function (g) {
      html += '<div class="chip-group" role="group" aria-label="' + esc(g.label) + '"><span class="glabel">' + esc(g.label) + '</span>';
      g.opts.forEach(function (o) {
        var on = state[g.key] === o.v;
        html += '<button type="button" class="chip' + (on ? ' on' : '') + '" data-g="' + g.key + '" data-v="' + esc(o.v) + '" aria-pressed="' + (on ? 'true' : 'false') + '">'
          + esc(o.l) + '<span class="n">' + facetCount(g.key, o.v) + '</span></button>';
      });
      html += '</div>';
    });
    el.innerHTML = html;
    var nActive = 0;
    ['region', 'era', 'sim', 'quality'].forEach(function (k) { if (state[k] !== 'all') nActive++; });
    if (state.onlySelected) nActive++;
    var fn = $('#filterN');
    if (fn) fn.textContent = nActive ? String(nActive) : '';
  }

  /* ── 렌더: 그리드 ─────────────────────────────────────── */
  function cardHTML(s) {
    var sel = isSel(s.id);
    var st = statusOf(s.id), memo = memoOf(s.id);
    var html = '';
    html += '<article class="card' + (sel ? ' is-selected' : '') + '" data-card="' + s.id + '">';
    html += '<div class="card-mat" data-act="open" data-id="' + s.id + '" role="button" tabindex="0" aria-label="' + esc(s.short) + ' 교표 크게 보기">';
    html += '<img src="' + esc(s.img) + '" alt="' + esc(s.name) + ' 교표" decoding="async">';
    html += '<span class="mat-check" aria-hidden="true">✓</span>';
    html += '</div>';
    html += '<div class="card-body">';
    html += '<div class="c-head"><div class="c-title"><h3 class="c-name">' + esc(s.short) + '</h3>';
    html += '<span class="c-loc">' + PIN_SVG + esc(s.region) + ' ' + esc(s.district) + '</span></div>';
    html += '<span class="sim sim-' + s.sim + '" title="형태 단순도">단순 ' + s.sim + '</span></div>';
    html += '<div class="c-specs">' + specHTML(s, 'card') + '</div>';
    html += promoHTML(s);
    html += '<div class="c-actions">';
    html += '<button type="button" class="act-btn sel' + (sel ? ' on' : '') + '" data-act="select" data-id="' + s.id + '" aria-pressed="' + (sel ? 'true' : 'false') + '">' + (sel ? '✓ 복원 선택됨' : '복원 선택') + '</button>';
    html += '<a class="act-btn home" href="' + esc(s.home) + '" target="_blank" rel="noopener noreferrer" aria-label="' + esc(s.short) + ' 공식 홈페이지 새 창으로 열기">학교 바로가기 ↗</a>';
    html += '</div>';
    if (sel) {
      html += '<div class="qpanel">';
      html += '<div class="q-status"><div class="seg" role="group" aria-label="작업 상태">';
      STATUS.forEach(function (o) {
        html += '<button type="button" data-act="status" data-id="' + s.id + '" data-v="' + o.v + '" class="' + (st === o.v ? 'on' : '') + '">' + o.label + '</button>';
      });
      html += '</div><button type="button" class="memo-btn' + (memo ? ' has' : '') + '" data-act="memo" data-id="' + s.id + '">' + (memo ? '메모 편집' : '+ 메모') + '</button></div>';
      html += '<textarea class="q-memo" data-memo="' + s.id + '" rows="2" placeholder="메모 — 예: 원본 요청, 복원 포인트" hidden>' + esc(memo) + '</textarea>';
      if (memo) html += '<p class="q-memo-preview" data-memo-preview="' + s.id + '">' + esc(memo) + '</p>';
      html += '</div>';
    }
    html += '</div></article>';
    return html;
  }
  function renderGrid() {
    var list = filtered();
    var grid = $('#grid');
    grid.innerHTML = list.map(cardHTML).join('');
    $('#empty').hidden = list.length > 0;
    var total = SCHOOLS.length;
    var filteredOut = list.length !== total || state.q || state.onlySelected || state.region !== 'all' || state.era !== 'all' || state.sim !== 'all' || state.quality !== 'all';
    var fullText = '전체 ' + total + '곳 중 ' + list.length + '곳 표시' + (state.onlySelected ? ' · 복원 선택만' : '');
    var countEl = $('#count');
    countEl.innerHTML = '<b>' + list.length + '</b><span class="sep">/</span><b>' + total + '</b>';
    countEl.setAttribute('title', fullText);
    countEl.setAttribute('aria-label', fullText);
    var countFull = $('#countFull');
    if (countFull) countFull.innerHTML = '전체 <b>' + total + '</b>곳 중 <b>' + list.length + '</b>곳 표시' + (state.onlySelected ? ' · 복원 선택만' : '');
    $('#resetFilters').hidden = !filteredOut;
    renderStats();
  }

  /* ── 모달 ─────────────────────────────────────────────── */
  function openModal() {
    var el = $('#detailModal');
    el.classList.add('open');
    el.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    var panel = $('.modal-panel', el);
    setTimeout(function () { try { panel.focus({ preventScroll: true }); } catch (e) {} }, 20);
  }
  function closeModal() {
    var el = $('#detailModal');
    if (!el) return;
    el.classList.remove('open');
    el.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    state.detailId = null;
  }
  function setFilters(open) {
    var tb = $('#toolbar'), btn = $('#filterBtn');
    if (!tb || !btn) return;
    tb.setAttribute('data-filters', open ? 'open' : 'closed');
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }
  function isMobileWidth() {
    return !window.matchMedia || window.matchMedia('(max-width: 768px)').matches;
  }
  /* 모바일 필터 패널은 ESC·바깥 클릭으로 닫힘 */
  function closeFiltersIfMobile() {
    var tb = $('#toolbar');
    if (tb && isMobileWidth() && tb.getAttribute('data-filters') === 'open') setFilters(false);
  }
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    if (state.detailId) {
      e.preventDefault();
      closeModal();
      return;
    }
    closeFiltersIfMobile();
  });
  document.addEventListener('click', function (e) {
    var t = e.target;
    var c = t && t.closest ? t.closest('[data-close]') : null;
    if (c) { closeModal(); }
    // 칩을 누르면 목록이 다시 그려져 클릭된 요소가 DOM에서 빠지므로 경로(composedPath)로 판정
    var tb = $('#toolbar');
    var path = e.composedPath ? e.composedPath() : [];
    var inToolbar = (tb && path.indexOf(tb) >= 0) || (t && t.closest && t.closest('#toolbar'));
    if (!inToolbar) closeFiltersIfMobile();
  });

  /* ── 상세 모달 ────────────────────────────────────────── */
  function openDetail(id) {
    var s = BY_ID[id];
    if (!s) return;
    state.detailId = id;
    state.detailAlt = false;
    fillDetail(s);
    openModal();
  }
  function fillDetail(s) {
    var alt = state.detailAlt && s.alt;
    var src = alt ? s.alt.file : s.img;
    var img = $('#dImg');
    img.src = src;
    img.alt = s.name + ' 교표';
    setDetailBg(state.detailBg);
    $('#pixelToggle').checked = false;
    $('#dStage').classList.remove('pixelated');

    $('#dTitle').textContent = s.name;
    $('#dSub').textContent = ERA_LABEL[s.era] + ' 개교';
    $('#dSpecs').innerHTML = specHTML(s, 'modal');
    $('#dPromoFlags').innerHTML = promoTags(s).map(function (t) { return '<em class="promo-flag">' + esc(t) + '</em>'; }).join('');
    $('#dPromoText').textContent = (alt && s.alt.label ? s.alt.label + ' · ' : '') + (s.note || '');

    var rows = '';
    rows += '<dt>단순도</dt><dd><span class="sim sim-' + s.sim + '">단순 ' + s.sim + '</span></dd>';
    rows += '<dt>모티프</dt><dd>' + esc(s.motif) + '</dd>';
    if (s.flower || s.tree) {
      rows += '<dt>교화·교목</dt><dd>' + esc([s.flower, s.tree].filter(Boolean).join(' · ')) + '</dd>';
    }
    $('#dFacts').innerHTML = rows;
    $('#dPoints').textContent = cleanText(s.points);
    $('#dSrcNote').textContent = cleanText(s.srcNote);

    var page = $('#dPage');
    if (s.page) { page.hidden = false; page.href = s.page; } else { page.hidden = true; }
    var home = $('#dHome'); home.href = s.home;
    home.setAttribute('aria-label', s.short + ' 공식 홈페이지 새 창으로 열기');
    $('#dOrigImg').href = s.sourceUrl;
    var dl = $('#dDownload');
    if (dl) {
      dl.href = src;
      var parts = String(src).split('.');
      var extn = parts.length > 1 ? parts.pop() : 'png';
      dl.setAttribute('download', (alt ? s.id + '_alt' : s.id) + '_emblem.' + extn);
    }

    var altBtn = $('#dAltBtn');
    if (s.alt) {
      altBtn.hidden = false;
      altBtn.textContent = state.detailAlt ? '← 원래 교표로 돌아가기' : '같은 학교 다른 교표 보기 — ' + s.alt.label;
    } else {
      altBtn.hidden = true;
    }
    syncDetailControls();
  }
  function setDetailBg(bg) {
    state.detailBg = bg;
    var st = $('#dStage');
    st.classList.remove('bg-light', 'bg-dark');
    st.classList.add('bg-' + bg);
    $$('#detailModal [data-bg]').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-bg') === bg); });
  }
  function syncDetailControls() {
    var id = state.detailId; if (!id) return;
    var sel = isSel(id), st = statusOf(id), memo = memoOf(id);
    var sb = $('#dSelect');
    sb.classList.toggle('on', sel);
    sb.textContent = sel ? '✓ 복원 선택됨' : '복원 선택';
    sb.setAttribute('aria-pressed', sel ? 'true' : 'false');
    $$('#dStatus [data-status]').forEach(function (b) {
      b.classList.toggle('on', sel && b.getAttribute('data-status') === st);
    });
    var ta = $('#dMemo');
    if (document.activeElement !== ta) ta.value = memo;
  }

  /* ── 완료 사례 & 푸터 ─────────────────────────────────── */
  function renderDone() {
    var el = $('#doneGrid');
    el.innerHTML = (DATA.done || []).map(function (d) {
      return '<a class="done-card" href="' + esc(d.url) + '" target="_blank" rel="noopener">'
        + '<div><b>' + esc(d.name) + '</b><span>' + esc(d.district) + ' · ' + d.founded + '년 · ' + esc(d.label) + '</span></div>'
        + '<span class="go">블로그 글 보기 ↗</span></a>';
    }).join('');
    var v = DATA.verify || {};
    $('#footMeta').textContent = '데이터 기준 ' + (DATA.generatedAt || '') + ' · 교표 ' + SCHOOLS.length + '곳 원본 수집 · 전교생 수: ' + (v.student || '학교알리미 공시') + ' · 제외 ' + ((DATA.excluded || []).length) + '곳 · 진행 상태 저장: 이 브라우저 localStorage + DSync(폰·PC)';
  }

  /* ── 제외 학교 (폐교·통폐합 위험) ─────────────────────── */
  function renderExcluded() {
    var list = DATA.excluded || [];
    var nEl = $('#excludedN'); if (nEl) nEl.textContent = list.length + '곳';
    var note = $('#excludedNote');
    if (note) {
      var v = DATA.verify || {};
      note.innerHTML = '<b>제외 기준</b> — ① 폐교·휴교·통폐합 확정·진행 중 ② 전교생 60명 이하(또는 신입생 0~5명) ③ 최근 3년 통폐합·이전·폐교 검토 보도. '
        + '검증 출처: ' + esc(v.student || '학교알리미 2026 공시') + ' · ' + esc(v.closure || '교육청 통폐합 공고·뉴스 검색') + '. '
        + '기존 34곳·신규 41곳은 전교생 82~1,293명으로 모두 기준 통과(제외 0곳), 아래는 추가 발굴 후보 중 걸러낸 학교입니다.';
    }
    var tb = $('#excludedBody');
    if (!tb) return;
    tb.innerHTML = list.map(function (x) {
      var st = (x.student == null) ? '미확인' : x.student.toLocaleString('ko-KR') + '명';
      var src = x.source ? '<a class="link-btn" href="' + esc(x.source) + '" target="_blank" rel="noopener">학교알리미 ↗</a>' : '';
      return '<tr><td class="ex-name">' + esc(x.name) + '</td><td>' + esc(x.region) + ' ' + esc(x.district) + '</td><td>' + esc((x.founded || '').replace(/(\d{4})년.*/, '$1')) + '</td><td class="ex-stu">' + esc(st) + '</td><td class="ex-reason">' + esc(x.reason) + '</td><td>' + src + '</td></tr>';
    }).join('');
  }

  /* ── 이벤트 연결 ──────────────────────────────────────── */
  function bind() {
    // 검색
    $('#q').addEventListener('input', function (e) {
      state.q = e.target.value.trim();
      renderChips(); renderGrid();
    });
    // 정렬
    $('#sort').addEventListener('change', function (e) { state.sort = e.target.value; renderGrid(); });
    // 복원 선택만 보기
    $('#onlySelected').addEventListener('change', function (e) { state.onlySelected = e.target.checked; renderChips(); renderGrid(); });
    // 칩
    $('#chips').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.chip') : null;
      if (!b) return;
      var g = b.getAttribute('data-g'), v = b.getAttribute('data-v');
      state[g] = v;
      renderChips(); renderGrid();
    });
    function resetFilters() {
      state.q = ''; state.region = 'all'; state.era = 'all'; state.sim = 'all'; state.quality = 'all'; state.onlySelected = false;
      $('#q').value = ''; $('#onlySelected').checked = false;
      renderChips(); renderGrid();
    }
    $('#resetFilters').addEventListener('click', resetFilters);
    $('#emptyReset').addEventListener('click', resetFilters);

    // 그리드 위임 이벤트
    $('#grid').addEventListener('click', function (e) {
      var t = e.target.closest ? e.target.closest('[data-act]') : null;
      if (!t) return;
      var act = t.getAttribute('data-act'), id = t.getAttribute('data-id');
      if (act === 'open') { openDetail(id); return; }
      if (act === 'select') {
        setSelected(id, !isSel(id));
        renderGrid();
        if (state.detailId === id) syncDetailControls();
        return;
      }
      if (act === 'status') {
        setStatus(id, t.getAttribute('data-v'));
        renderGrid();
        if (state.detailId === id) syncDetailControls();
        return;
      }
      if (act === 'memo') {
        var card = t.closest('.card');
        var ta = $('textarea[data-memo="' + id + '"]', card);
        var pv = $('[data-memo-preview="' + id + '"]', card);
        if (ta) {
          if (pv) pv.hidden = true;
          ta.hidden = false; ta.focus();
          var len = ta.value.length; try { ta.setSelectionRange(len, len); } catch (er) {}
        }
        return;
      }
    });
    $('#grid').addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      var t = e.target.closest ? e.target.closest('[data-act="open"]') : null;
      if (!t) return;
      e.preventDefault();
      openDetail(t.getAttribute('data-id'));
    });
    $('#grid').addEventListener('input', function (e) {
      var ta = e.target.closest ? e.target.closest('textarea[data-memo]') : null;
      if (!ta) return;
      var id = ta.getAttribute('data-memo');
      setMemo(id, ta.value);
      var card = ta.closest('.card');
      var mb = $('.memo-btn', card);
      if (mb) mb.classList.toggle('has', !!ta.value.trim());
    });
    $('#grid').addEventListener('blur', function (e) {
      var ta = e.target.closest ? e.target.closest('textarea[data-memo]') : null;
      if (!ta) return;
      var id = ta.getAttribute('data-memo');
      var card = ta.closest('.card');
      var pv = $('[data-memo-preview="' + id + '"]', card);
      var val = ta.value.trim();
      if (val) {
        if (!pv) {
          pv = document.createElement('p');
          pv.className = 'q-memo-preview';
          pv.setAttribute('data-memo-preview', id);
          ta.parentNode.appendChild(pv);
        }
        pv.textContent = val; pv.hidden = false;
      } else if (pv) {
        pv.remove();
      }
      var mb = $('.memo-btn', card);
      if (mb) mb.textContent = val ? '메모 편집' : '+ 메모';
    }, true);

    // 상세 모달
    $('#detailModal').addEventListener('click', function (e) {
      var bg = e.target.closest ? e.target.closest('[data-bg]') : null;
      if (bg) { setDetailBg(bg.getAttribute('data-bg')); return; }
    });
    $('#pixelToggle').addEventListener('change', function (e) {
      $('#dStage').classList.toggle('pixelated', e.target.checked);
    });
    $('#dAltBtn').addEventListener('click', function () {
      var id = state.detailId; if (!id || !BY_ID[id].alt) return;
      state.detailAlt = !state.detailAlt;
      fillDetail(BY_ID[id]);
    });
    $('#dSelect').addEventListener('click', function () {
      var id = state.detailId; if (!id) return;
      setSelected(id, !isSel(id));
      renderGrid(); syncDetailControls();
    });
    $('#dStatus').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-status]') : null;
      if (!b || !state.detailId) return;
      setStatus(state.detailId, b.getAttribute('data-status'));
      renderGrid(); syncDetailControls();
    });
    $('#dMemo').addEventListener('input', function (e) {
      var id = state.detailId; if (!id) return;
      setMemo(id, e.target.value);
      var card = $('[data-card="' + id + '"]');
      if (card) {
        var mb = $('.memo-btn', card);
        if (mb) mb.classList.toggle('has', !!e.target.value.trim());
      }
    });

    // 필터 접기/펼치기 (PC 기본 펼침 · 모바일 기본 접힘)
    $('#filterBtn').addEventListener('click', function () {
      setFilters($('#toolbar').getAttribute('data-filters') !== 'open');
    });
    var fClose = $('#filterClose');
    if (fClose) fClose.addEventListener('click', function () { setFilters(false); });
    if (window.matchMedia) {
      var mqDesk = window.matchMedia('(min-width: 769px)');
      var onMq = function () { setFilters(mqDesk.matches); };
      if (mqDesk.addEventListener) mqDesk.addEventListener('change', onMq);
      else if (mqDesk.addListener) mqDesk.addListener(onMq);
    }
    // 안내 접기
    $('#guideBtn').addEventListener('click', function () {
      var g = $('#guide'), btn = $('#guideBtn');
      var show = g.hidden;
      g.hidden = !show;
      btn.setAttribute('aria-expanded', show ? 'true' : 'false');
      btn.textContent = show ? '안내 접기' : '안내';
    });

    // 테마
    $('#themeBtn').addEventListener('click', function () {
      var next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      try { localStorage.setItem(THEME_KEY, next); } catch (e) {}
    });
  }
  function applyTheme(t) {
    document.documentElement.dataset.theme = t;
    $('#themeBtn').textContent = t === 'dark' ? '라이트' : '다크';
  }
  function initTheme() {
    var saved = null;
    try { saved = localStorage.getItem(THEME_KEY); } catch (e) {}
    var dark = saved ? saved === 'dark' : (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    applyTheme(dark ? 'dark' : 'light');
  }

  /* ── 시작 ─────────────────────────────────────────────── */
  function init() {
    initTheme();
    setFilters(!isMobileWidth());
    bind();
    renderChips();
    renderGrid();
    renderDone();
    renderExcluded();
    initSync();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
