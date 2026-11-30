(function () {
  'use strict';
  var state = { idx: null, cache: {}, charts: [], cat: 'Todas', q: '', sort: 'pl', dir: -1, cmp: [], cmpBench: ['CDI'], period: '36', plMode: 'area', plLevel: 'cat', plCat: 'Todas', raceTimer: null, plChart: null, shareAdm: 50, sharePerf: 100 };
  try {
    var saved = JSON.parse(localStorage.getItem('xpa-prefs') || '{}');
    if (saved.shareAdm != null) state.shareAdm = saved.shareAdm;
    if (saved.sharePerf != null) state.sharePerf = saved.sharePerf;
    if (Array.isArray(saved.cmp)) state.cmp = saved.cmp.slice(0, 6);
    if (saved.prevMode) state.prevMode = saved.prevMode;
  } catch (e) { /* sem armazenamento */ }
  function savePrefs() { try { localStorage.setItem('xpa-prefs', JSON.stringify({ shareAdm: state.shareAdm, sharePerf: state.sharePerf, cmp: state.cmp, prevMode: state.prevMode })); } catch (e) { } }

  var CATS = ['Renda fixa', 'Multimercado', 'Ações', 'Previdência', 'ETFs', 'FIIs', 'Cambial', 'Ações (FGTS)', 'Outros'];
  var MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  var app = document.getElementById('app');

  // ------------------------------------------------------------ formatação
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function pct(x, d) { if (x == null || isNaN(x)) return '—'; return (x * 100).toLocaleString('pt-BR', { minimumFractionDigits: d == null ? 1 : d, maximumFractionDigits: d == null ? 1 : d }) + '%'; }
  function spct(x, d) { if (x == null || isNaN(x)) return '—'; return (x > 0 ? '+' : '') + pct(x, d); }
  function pp(x, d) { if (x == null || isNaN(x)) return '—'; var v = x * 100; d = d == null ? 1 : d; return (v > 0 ? '+' : '') + v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }) + ' p.p.'; }
  function taxa(x) { return x == null ? '—' : x.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + '% a.a.'; }
  function brl(x, short) {
    if (x == null || isNaN(x)) return '—';
    var a = Math.abs(x), s = x < 0 ? '−' : '';
    if (a >= 1e9) return s + 'R$ ' + (a / 1e9).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' bi';
    if (a >= 1e6) return s + 'R$ ' + (a / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: a >= 1e8 ? 0 : 1 }) + ' mi';
    if (a >= 1e3) return s + 'R$ ' + (a / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 0 }) + ' mil';
    return s + 'R$ ' + a.toLocaleString('pt-BR', { maximumFractionDigits: 0 });
  }
  function num(x) { return x == null ? '—' : Math.round(x).toLocaleString('pt-BR'); }
  function tone(x) { return x == null ? '' : x > 0.00005 ? 'pos' : x < -0.00005 ? 'neg' : ''; }
  function dbr(s) { if (!s) return '—'; var p = s.split('-'); return p[2] ? p[2] + '/' + p[1] + '/' + p[0] : MESES[+p[1] - 1] + '/' + p[0]; }
  function mlabel(ym) { var p = ym.split('-'); return MESES[+p[1] - 1] + '/' + p[0].slice(2); }
  function shortName(n) {
    return n.replace(/\s+/g, ' ').replace(/ ?(FUNDO DE INVESTIMENTO|FIF|FI |CLASSE DE INVESTIMENTO|CLASSE DE FIC DE CLASSE|CLASSE DE ÍNDICE|CLASSE DE|RESPONSABILIDADE LIMITADA|RESP\.? LIMITADA|RESP LIMITADA|EM COTAS DE|EM COTAS|DE FUNDOS|DE INVESTIMENTO|FINANCEIRO|INVESTIMENTO NO EXTERIOR|IMOBILIÁRIO|- FII|FII)\b/gi, ' ')
      .replace(/[-–]\s*$/, '').replace(/\s+-\s+-/g, ' -').replace(/\s{2,}/g, ' ').replace(/^\s+|\s+[-–]?\s*$/g, '').trim();
  }
  function fundName(f) { return f.ticker ? f.ticker + ' · ' + shortName(f.nome) : shortName(f.nome); }
  function css(v) { return getComputedStyle(document.documentElement).getPropertyValue(v).trim(); }
  function palette() { return ['--c1', '--c2', '--c3', '--c4', '--c5', '--c6', '--c7', '--c8', '--c9'].map(css); }
  function catColor(c) { var i = CATS.indexOf(c); return palette()[i < 0 ? 8 : i % 9]; }
  function rev12(f) { var r = f.receita_12m; if (!r) { if (f.receita_runrate_adm != null && f.tipo === 'FIIM') return { adm: f.receita_runrate_adm, perf: 0 }; return null; } return r; }
  function gest(r) { return r ? r.adm * state.shareAdm / 100 + r.perf * state.sharePerf / 100 : null; }
  function bruto(r) { return r ? r.adm + r.perf : null; }

  // ------------------------------------------------------------ dados
  function getJSON(u) { return fetch(u, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(u + ': ' + r.status); return r.json(); }); }
  function loadIdx() { return state.idx ? Promise.resolve(state.idx) : getJSON('data/index.json').then(function (d) { state.idx = d; return d; }); }
  function loadFund(id) { return state.cache[id] ? Promise.resolve(state.cache[id]) : getJSON('data/funds/' + id + '.json').then(function (d) { state.cache[id] = d; return d; }); }

  // ------------------------------------------------------------ gráficos
  function disposeCharts() { stopRace(); state.plChart = null; state.charts.forEach(function (c) { try { c.dispose(); } catch (e) { } }); state.charts = []; }
  function baseOpt() {
    var ink = css('--ink'), muted = css('--muted'), line = css('--line'), soft = css('--soft');
    return {
      textStyle: { fontFamily: 'Inter, system-ui, sans-serif', color: ink },
      grid: { left: 8, right: 16, top: 36, bottom: 8, containLabel: true },
      tooltip: { trigger: 'axis', backgroundColor: css('--card'), borderColor: line, textStyle: { color: ink, fontSize: 12 }, confine: true },
      legend: { top: 0, left: 0, textStyle: { color: muted, fontSize: 12 }, itemWidth: 14, itemHeight: 8, type: 'scroll' },
      xAxis: { axisLine: { lineStyle: { color: line } }, axisLabel: { color: muted, fontSize: 11 }, splitLine: { show: false }, axisTick: { show: false } },
      yAxis: { axisLine: { show: false }, axisLabel: { color: muted, fontSize: 11 }, splitLine: { lineStyle: { color: soft } } },
      _c: { ink: ink, muted: muted, line: line, soft: soft }
    };
  }
  function mk(id, opt) {
    var el = document.getElementById(id);
    if (!el || !window.echarts) return null;
    var c = echarts.init(el, null, { renderer: 'canvas' });
    var b = baseOpt();
    var o = Object.assign({}, b, opt);
    ['xAxis', 'yAxis'].forEach(function (ax) {
      if (opt[ax] && !Array.isArray(opt[ax])) o[ax] = deep(b[ax], opt[ax]);
      else if (Array.isArray(opt[ax])) o[ax] = opt[ax].map(function (a) { return deep(b[ax], a); });
    });
    if (opt.tooltip) o.tooltip = Object.assign({}, b.tooltip, opt.tooltip);
    if (opt.legend) o.legend = Object.assign({}, b.legend, opt.legend);
    if (opt.grid) o.grid = Object.assign({}, b.grid, opt.grid);
    delete o._c;
    c.setOption(o);
    state.charts.push(c);
    return c;
  }
  function deep(a, b) { var o = JSON.parse(JSON.stringify(a)); Object.keys(b).forEach(function (k) { o[k] = (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && o[k] && typeof o[k] === 'object') ? deep(o[k], b[k]) : b[k]; }); return o; }
  var pctAxis = function (d) { return function (v) { return (v * 100).toLocaleString('pt-BR', { maximumFractionDigits: d || 0 }) + '%'; }; };
  var brlAxis = function (v) { return brl(v); };
  window.addEventListener('resize', function () { state.charts.forEach(function (c) { c.resize(); }); });
  try {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () { route(); });
    new MutationObserver(function () { route(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  } catch (e) { }

  // séries derivadas
  function rolling12(arr) { var o = new Array(arr.length).fill(null); for (var i = 252; i < arr.length; i++) if (arr[i] != null && arr[i - 252] != null) o[i] = arr[i] / arr[i - 252] - 1; return o; }
  function vol63(arr) {
    var o = new Array(arr.length).fill(null), r = [0];
    for (var i = 1; i < arr.length; i++) r.push(arr[i] && arr[i - 1] ? Math.log(arr[i] / arr[i - 1]) : 0);
    for (var j = 63; j < arr.length; j++) { var s = 0, s2 = 0; for (var k = j - 62; k <= j; k++) { s += r[k]; s2 += r[k] * r[k]; } var m = s / 63; o[j] = Math.sqrt(Math.max(0, s2 / 63 - m * m)) * Math.sqrt(252); }
    return o;
  }
  function drawdown(arr) { var mx = -Infinity; return arr.map(function (v) { if (v == null) return null; mx = Math.max(mx, v); return v / mx - 1; }); }
  function monthly(d, arr) {
    var out = [], last = {}, keys = [];
    for (var i = 0; i < d.length; i++) { var k = d[i].slice(0, 7); if (!(k in last)) keys.push(k); last[k] = arr[i]; }
    var prev = arr[0];
    keys.forEach(function (k) { out.push({ m: k, r: last[k] / prev - 1 }); prev = last[k]; });
    return out;
  }
  function yearly(d, arr) {
    var last = {}, keys = [];
    for (var i = 0; i < d.length; i++) { var k = d[i].slice(0, 4); if (!(k in last)) keys.push(k); last[k] = arr[i]; }
    var prev = arr[0];
    return keys.map(function (k) { var r = last[k] / prev - 1; prev = last[k]; return { y: k, r: r }; });
  }
  function sliceFrom(d, months) {
    if (months === 'all') return 0;
    var end = new Date(d[d.length - 1]); end.setMonth(end.getMonth() - (+months));
    var iso = end.toISOString().slice(0, 10);
    for (var i = 0; i < d.length; i++) if (d[i] >= iso) return i;
    return 0;
  }

  // ------------------------------------------------------------ rotas
  function setNav(r) { document.querySelectorAll('nav.tabs a').forEach(function (a) { if (a.dataset.r === r) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }); }
  function route() {
    disposeCharts();
    var h = (location.hash || '#visao').slice(1);
    var mode = state.prevMode || 'incluir';
    loadIdx().then(function (idx0) { return (mode === 'juntar' ? loadCart() : Promise.resolve(null)).then(function (C) { return { idx0: idx0, idx: viewIdx(idx0, C) }; }); }).then(function (r) {
      var idx = r.idx;
      prevBar();
      document.getElementById('asof').textContent = idx.fundos.length + ' produtos da XP Asset · dados até ' + dbr(idx.ultima_data) + ' · gerado em ' + idx.gerado_em.replace(/(\d{4})-(\d\d)-(\d\d)/, '$3/$2/$1');
      if (h.indexOf('fundo-') === 0) { setNav('fundos'); return renderFund(h.slice(6)); }
      setNav(h);
      if (h === 'fundos') return renderList(idx);
      if (h === 'comparar') return renderCompare(r.idx0);
      if (h === 'gestora') return renderGestora(idx);
      if (h.indexOf('carteira-') === 0) { setNav('carteiras'); state.cartView = 'fundo'; state.cartFund = h.slice(9); return renderCarteiras(idx); }
      if (h === 'carteiras') return renderCarteiras(idx);
      if (h === 'termometro') return renderTermometro(idx);
      if (h === 'metodologia') return renderMetodo(idx);
      setNav('visao');
      return renderOverview(idx);
    }).catch(function (e) { app.innerHTML = '<div class="card"><h3>Não consegui carregar os dados</h3><p class="muted">' + esc(e.message) + '. Recarregue a página.</p></div>'; });
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', route);

  // ------------------------------------------------------------ previdência: incluir, excluir ou juntar com o fundo espelho
  function prevBar() {
    var el = document.getElementById('prevbar');
    if (!el) { el = document.createElement('div'); el.id = 'prevbar'; el.className = 'controls'; var b = document.getElementById('aviso'); b.parentNode.insertBefore(el, b.nextSibling); }
    var m = state.prevMode || 'incluir';
    el.innerHTML = '<span class="small muted" style="font-weight:600">Previdência nas análises:</span>' + chipRow('data-pm', [['incluir', 'Incluir'], ['excluir', 'Excluir'], ['juntar', 'Juntar com o fundo espelho']], m, 'Previdência nas análises') +
      '<span class="small muted">' + (m === 'excluir' ? 'Fundos de previdência fora de todas as abas.' : m === 'juntar' ? 'Previdência que replica um fundo aberto entra junto dele; dinheiro de um fundo da casa aplicado em outro não é contado duas vezes.' : 'Todos os produtos, cada um com o próprio patrimônio.') + '</span>';
    el.querySelectorAll('[data-pm]').forEach(function (b) { b.addEventListener('click', function () { state.prevMode = b.dataset.pm; savePrefs(); route(); }); });
  }
  function viewIdx(idx, C) {
    var mode = state.prevMode || 'incluir';
    if (mode === 'incluir') return idx;
    var v = Object.assign({}, idx), A = Object.assign({}, idx.agregados);
    if (mode === 'excluir') {
      v.fundos = idx.fundos.filter(function (f) { return !f.prev; });
      ['pl_cat', 'fl_cat', 'rev_cat'].forEach(function (k) { var o = {}; Object.keys(A[k]).forEach(function (c) { if (c !== 'Previdência') o[c] = A[k][c]; }); A[k] = o; });
    } else if (C) {
      var esp = C.espelhos || [], porBase = {}, espelho = {};
      esp.forEach(function (e) { espelho[e.prev] = e; (porBase[e.base] = porBase[e.base] || []).push(e); });
      var byId = {}; idx.fundos.forEach(function (f) { byId[f.id] = f; });
      v.fundos = idx.fundos.filter(function (f) { return !(espelho[f.id] && byId[espelho[f.id].base]); }).map(function (f) {
        var ms = (porBase[f.id] || []).filter(function (e) { return byId[e.prev]; });
        if (!ms.length) return f;
        var g = Object.assign({}, f), plm = 0, dupm = 0;
        ms.forEach(function (e) { var p = byId[e.prev]; plm += p.pl || 0; dupm += e.dup_rs || 0; g.captacao_12m = (g.captacao_12m || 0) + (p.captacao_12m || 0); });
        g.pl_proprio = f.pl; g.pl = (f.pl || 0) + plm - dupm; g.espelhos = ms.map(function (e) { return byId[e.prev]; });
        return g;
      });
      // patrimônio agregado sem dupla contagem (fundo da casa aplicado em outro fundo da casa)
      if (C.dup && C.dup.cat) {
        var mi = {}; C.meses.forEach(function (m, i) { mi[m] = i; });
        var o = {};
        Object.keys(A.pl_cat).forEach(function (c) {
          var d = C.dup.cat[c];
          o[c] = !d ? A.pl_cat[c] : A.pl_cat[c].map(function (x, i) { var m = A.pl_m[i], k = mi[m]; if (k == null) k = m > C.meses[C.meses.length - 1] ? C.meses.length - 1 : -1; return x == null ? x : Math.max(0, x - (k >= 0 ? d[k] || 0 : 0)); });
        });
        A.pl_cat = o;
      }
    }
    v.agregados = A;
    return v;
  }

  function sliders(onchange) {
    var html = '<div class="sliders">' +
      '<div class="sl"><label for="s-adm">Parte da taxa de administração que fica com a gestora <span id="v-adm">' + state.shareAdm + '%</span></label><input id="s-adm" type="range" min="0" max="100" step="5" value="' + state.shareAdm + '"><span class="legend-note">O resto vai para administrador, custodiante e distribuidor (rebate). No mercado brasileiro a gestora costuma ficar com algo entre 30% e 70%.</span></div>' +
      '<div class="sl"><label for="s-perf">Parte da taxa de performance que fica com a gestora <span id="v-perf">' + state.sharePerf + '%</span></label><input id="s-perf" type="range" min="0" max="100" step="5" value="' + state.sharePerf + '"><span class="legend-note">Em geral a performance é quase toda da gestora, mas pode haver rebate.</span></div></div>';
    setTimeout(function () {
      ['adm', 'perf'].forEach(function (k) {
        var el = document.getElementById('s-' + k);
        if (!el) return;
        el.addEventListener('input', function () {
          state[k === 'adm' ? 'shareAdm' : 'sharePerf'] = +el.value;
          document.getElementById('v-' + k).textContent = el.value + '%';
          savePrefs();
          onchange();
        });
      });
    });
    return html;
  }

  // ------------------------------------------------------------ visão geral
  function renderOverview(idx) {
    var F = idx.fundos, A = idx.agregados;
    var plTot = F.reduce(function (s, f) { return s + (f.pl || 0); }, 0);
    var flTot = F.reduce(function (s, f) { return s + (f.captacao_12m || 0); }, 0);
    var rv = F.reduce(function (s, f) { var r = rev12(f); return r ? { adm: s.adm + r.adm, perf: s.perf + r.perf } : s; }, { adm: 0, perf: 0 });
    var byCat = {};
    F.forEach(function (f) { var c = byCat[f.cat] = byCat[f.cat] || { n: 0, pl: 0, above: 0, has: 0 }; c.n++; c.pl += f.pl || 0; if (f.r_12m != null && f.b_12m != null) { c.has++; if (f.r_12m > f.b_12m) c.above++; } });
    var cats = CATS.filter(function (c) { return byCat[c]; });
    var html = '<div class="kpis">' +
      kpi('Patrimônio incluído', brl(plTot), F.length + ' produtos em ' + cats.length + ' categorias') +
      kpi('Receita bruta de taxas, 12 meses', brl(rv.adm + rv.perf), 'estimativa: ' + brl(rv.adm) + ' de administração e ' + brl(rv.perf) + ' de performance') +
      kpi('Parte estimada da gestora', '<span id="k-gest">' + brl(rv.adm * state.shareAdm / 100 + rv.perf * state.sharePerf / 100) + '</span>', 'com ' + state.shareAdm + '% da adm e ' + state.sharePerf + '% da performance (ajuste em Receita da gestora)') +
      kpi('Captação líquida, 12 meses', '<span class="' + tone(flTot) + '">' + brl(flTot) + '</span>', 'fundos abertos e previdência, informe diário da CVM') +
      '</div>';
    html += '<div class="grid2">' +
      plCard(idx) +
      card('Captação líquida por mês', 'Aplicações menos resgates informados à CVM, por categoria.', 'ch-fl', 'tall') +
      card('Receita estimada de taxas por mês', 'Taxa de administração (diária sobre o patrimônio) e de performance (estimada por semestre). Valores brutos, antes da divisão com administrador e distribuidor.', 'ch-rev', 'tall') +
      card('Onde está o patrimônio', 'Cada bloco é um produto; o tamanho é o patrimônio atual. Clique para abrir.', 'ch-tree', 'tall') +
      card('Custo contra resultado', 'Taxa de administração (eixo horizontal) e quanto o fundo ganhou ou perdeu contra o próprio benchmark em 12 meses. Bolha = patrimônio.', 'ch-cost', 'tall') +
      card('Risco contra retorno, 12 meses', 'Volatilidade anualizada e retorno em 12 meses. A linha tracejada é o CDI do período.', 'ch-risk', 'tall') +
      card('Quem bateu o benchmark em 12 meses', 'Parcela dos produtos de cada categoria com retorno acima do benchmark.', 'ch-beat') +
      card('Maiores geradores de receita, 12 meses', 'Receita bruta estimada de taxas.', 'ch-toprev') +
      '</div>';
    app.innerHTML = html;

    // PL
    var plS = Object.keys(A.pl_cat).sort(function (a, b) { return CATS.indexOf(a) - CATS.indexOf(b); }).map(function (c) { return { name: c, type: 'line', stack: 'pl', areaStyle: { opacity: .85 }, symbol: 'none', lineStyle: { width: 0 }, color: catColor(c), data: A.pl_cat[c] }; });
    bindPL(idx, plS);
    var flS = Object.keys(A.fl_cat).sort(function (a, b) { return CATS.indexOf(a) - CATS.indexOf(b); }).map(function (c) { return { name: c, type: 'bar', stack: 'fl', color: catColor(c), data: A.fl_cat[c] }; });
    mk('ch-fl', { xAxis: { type: 'category', data: A.fl_m.map(mlabel) }, yAxis: { type: 'value', axisLabel: { formatter: brlAxis } }, tooltip: { valueFormatter: brl }, series: flS, dataZoom: [{ type: 'inside' }] });
    var adm = A.rev_m.map(function (_, i) { return Object.keys(A.rev_cat).reduce(function (s, c) { return s + (A.rev_cat[c].adm[i] || 0); }, 0); });
    var perf = A.rev_m.map(function (_, i) { return Object.keys(A.rev_cat).reduce(function (s, c) { return s + (A.rev_cat[c].perf[i] || 0); }, 0); });
    mk('ch-rev', { xAxis: { type: 'category', data: A.rev_m.map(mlabel) }, yAxis: { type: 'value', axisLabel: { formatter: brlAxis } }, tooltip: { valueFormatter: brl }, series: [{ name: 'Administração', type: 'bar', stack: 'r', color: css('--c1'), data: adm }, { name: 'Performance (estimada)', type: 'bar', stack: 'r', color: css('--c3'), data: perf }], dataZoom: [{ type: 'inside' }] });
    // treemap
    var tdata = cats.map(function (c) { return { name: c, itemStyle: { color: catColor(c) }, children: F.filter(function (f) { return f.cat === c && f.pl > 0; }).map(function (f) { return { name: fundName(f), value: f.pl, id: f.id }; }) }; });
    var tc = mk('ch-tree', { tooltip: { trigger: 'item', formatter: function (p) { return esc(p.name) + '<br>' + brl(p.value); } }, series: [{ type: 'treemap', data: tdata, roam: false, nodeClick: false, breadcrumb: { show: false }, leafDepth: 2, width: '100%', height: '100%', top: 0, left: 0, label: { show: true, fontSize: 11, overflow: 'truncate', color: '#fff' }, upperLabel: { show: true, height: 20, color: '#fff', fontWeight: 600 }, levels: [{ itemStyle: { borderWidth: 0, gapWidth: 3 } }, { itemStyle: { gapWidth: 1, borderColorSaturation: .6 }, colorSaturation: [.35, .6] }] }] });
    if (tc) tc.on('click', function (p) { if (p.data && p.data.id) location.hash = 'fundo-' + p.data.id; });
    // custo x excesso
    var cs = cats.map(function (c) { return { name: c, type: 'scatter', color: catColor(c), data: F.filter(function (f) { return f.cat === c && f.adm != null && f.r_12m != null && f.b_12m != null && f.tipo !== 'FIIM'; }).map(function (f) { return { value: [f.adm, f.r_12m - f.b_12m, f.pl], name: fundName(f), id: f.id }; }), symbolSize: function (v) { return Math.max(6, Math.min(46, Math.sqrt(v[2] / 1e6) * 1.1)); }, itemStyle: { opacity: .75 } }; });
    var cc = mk('ch-cost', { tooltip: { trigger: 'item', formatter: function (p) { return '<b>' + esc(p.name) + '</b><br>Taxa de adm: ' + taxa(p.value[0]) + '<br>Contra o benchmark: ' + pp(p.value[1]) + '<br>Patrimônio: ' + brl(p.value[2]); } }, xAxis: { type: 'value', name: 'taxa de adm (% a.a.)', nameLocation: 'middle', nameGap: 26, nameTextStyle: { color: css('--muted') } }, yAxis: { type: 'value', axisLabel: { formatter: pctAxis(0) } }, series: cs, grid: { bottom: 30 } });
    if (cc) cc.on('click', function (p) { if (p.data && p.data.id) location.hash = 'fundo-' + p.data.id; });
    // risco x retorno
    var cdi12 = (F.find(function (f) { return f.c_12m != null; }) || {}).c_12m;
    var rs = cats.map(function (c) { return { name: c, type: 'scatter', color: catColor(c), data: F.filter(function (f) { return f.cat === c && f.vol_12m != null && f.r_12m != null; }).map(function (f) { return { value: [f.vol_12m, f.r_12m, f.pl], name: fundName(f), id: f.id }; }), symbolSize: 9, itemStyle: { opacity: .8 } }; });
    if (cdi12 != null) rs.push({ name: 'CDI 12m', type: 'line', data: [], markLine: { silent: true, symbol: 'none', lineStyle: { color: css('--cdi'), type: 'dashed' }, label: { formatter: 'CDI ' + pct(cdi12), color: css('--cdi') }, data: [{ yAxis: cdi12 }] } });
    var rc = mk('ch-risk', { tooltip: { trigger: 'item', formatter: function (p) { return p.value ? '<b>' + esc(p.name) + '</b><br>Volatilidade: ' + pct(p.value[0]) + '<br>Retorno 12m: ' + spct(p.value[1]) : ''; } }, xAxis: { type: 'value', axisLabel: { formatter: pctAxis(0) }, name: 'volatilidade 12m', nameLocation: 'middle', nameGap: 26, nameTextStyle: { color: css('--muted') } }, yAxis: { type: 'value', axisLabel: { formatter: pctAxis(0) } }, series: rs, grid: { bottom: 30 } });
    if (rc) rc.on('click', function (p) { if (p.data && p.data.id) location.hash = 'fundo-' + p.data.id; });
    var bc = cats.filter(function (c) { return byCat[c].has > 0; });
    mk('ch-beat', { xAxis: { type: 'category', data: bc, axisLabel: { interval: 0, rotate: bc.length > 6 ? 30 : 0 } }, yAxis: { type: 'value', max: 1, axisLabel: { formatter: pctAxis(0) } }, tooltip: { formatter: function (p) { var c = byCat[p[0].name]; return esc(p[0].name) + ': ' + c.above + ' de ' + c.has + ' (' + pct(p[0].value, 0) + ')'; } }, series: [{ type: 'bar', data: bc.map(function (c) { return { value: byCat[c].above / byCat[c].has, itemStyle: { color: catColor(c) } }; }), label: { show: true, position: 'top', formatter: function (p) { return pct(p.value, 0); }, color: css('--muted') } }] });
    var top = F.filter(function (f) { return rev12(f); }).sort(function (a, b) { return bruto(rev12(b)) - bruto(rev12(a)); }).slice(0, 15).reverse();
    var trc = mk('ch-toprev', { grid: { left: 8, right: 24, top: 30 }, xAxis: { type: 'value', splitNumber: 3, axisLabel: { formatter: brlAxis } }, yAxis: { type: 'category', data: top.map(function (f) { var n = fundName(f); return n.length > 34 ? n.slice(0, 33) + '…' : n; }), axisLabel: { fontSize: 11 } }, tooltip: { valueFormatter: brl }, series: [{ name: 'Administração', type: 'bar', stack: 't', color: css('--c1'), data: top.map(function (f) { return { value: rev12(f).adm, id: f.id }; }) }, { name: 'Performance', type: 'bar', stack: 't', color: css('--c3'), data: top.map(function (f) { return { value: rev12(f).perf, id: f.id }; }) }] });
    if (trc) trc.on('click', function (p) { if (p.data && p.data.id) location.hash = 'fundo-' + p.data.id; });
    var el = document.getElementById('ch-toprev'); if (el) el.style.height = '440px', trc && trc.resize();
  }
  function stopRace() { if (state.raceTimer) { clearInterval(state.raceTimer); state.raceTimer = null; } }
  var PL_MODES = [['area', 'Áreas'], ['race', 'Corrida'], ['ribbon', 'Ribbon'], ['bump', 'Ranking'], ['river', 'Fluxo (streamgraph)'], ['share', 'Participação %']];
  function plCard(idx) {
    var cats = CATS.filter(function (c) { return idx.fundos.some(function (f) { return f.cat === c && idx.agregados.pl_fundo[f.id]; }); });
    return '<section class="card" id="pl-card"><div class="head"><div><h3>Patrimônio ao longo do tempo</h3><p id="pl-desc"></p></div></div>' +
      '<div class="chips" role="group" aria-label="Tipo de gráfico">' + PL_MODES.map(function (m) { return '<button class="chip" data-plm="' + m[0] + '" aria-pressed="' + (state.plMode === m[0]) + '">' + m[1] + '</button>'; }).join('') + '</div>' +
      '<div class="controls"><div class="chips" role="group" aria-label="Nível">' + [['cat', 'Por categoria'], ['fund', 'Por fundo']].map(function (m) { return '<button class="chip" data-pll="' + m[0] + '" aria-pressed="' + (state.plLevel === m[0]) + '">' + m[1] + '</button>'; }).join('') + '</div>' +
      '<select id="pl-cat" aria-label="Categoria dos fundos"' + (state.plLevel === 'fund' ? '' : ' hidden') + '><option value="Todas">Todas as categorias</option>' + cats.map(function (c) { return '<option' + (state.plCat === c ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select></div>' +
      '<div class="controls" id="race-ctl" hidden><button class="btn" id="race-play" type="button">Pausar</button><input id="race-m" type="range" min="0" max="' + (idx.agregados.pl_m.length - 1) + '" value="0" aria-label="Mês" style="flex:1;min-width:140px;accent-color:var(--accent)"><b id="race-lbl" style="font-variant-numeric:tabular-nums;min-width:64px"></b></div>' +
      '<div class="chart tall" id="ch-pl" role="img" aria-label="Patrimônio ao longo do tempo"></div></section>';
  }
  function bindPL(idx, plS) {
    function redraw() {
      app.querySelectorAll('[data-plm]').forEach(function (x) { x.setAttribute('aria-pressed', x.dataset.plm === state.plMode); });
      app.querySelectorAll('[data-pll]').forEach(function (x) { x.setAttribute('aria-pressed', x.dataset.pll === state.plLevel); });
      document.getElementById('pl-cat').hidden = state.plLevel !== 'fund';
      document.getElementById('race-ctl').hidden = state.plMode !== 'race';
      drawPL(idx, plS);
    }
    app.querySelectorAll('[data-plm]').forEach(function (b) { b.addEventListener('click', function () { state.plMode = b.dataset.plm; redraw(); }); });
    app.querySelectorAll('[data-pll]').forEach(function (b) { b.addEventListener('click', function () { state.plLevel = b.dataset.pll; redraw(); }); });
    document.getElementById('pl-cat').addEventListener('change', function (e) { state.plCat = e.target.value; redraw(); });
    redraw();
  }
  // itens (categorias ou fundos) com série mensal de patrimônio
  function plItems(idx, n) {
    var A = idx.agregados, F = idx.fundos;
    if (state.plLevel === 'cat') return Object.keys(A.pl_cat).sort(function (a, b) { return CATS.indexOf(a) - CATS.indexOf(b); }).map(function (c) { return { name: c, color: catColor(c), v: A.pl_cat[c] }; });
    var pal = palette();
    var fs = F.filter(function (f) { return A.pl_fundo[f.id] && (state.plCat === 'Todas' || f.cat === state.plCat); });
    var L = A.pl_m.length;
    function peak(f) { return Math.max.apply(null, A.pl_fundo[f.id].map(function (v) { return v || 0; })); }
    fs.sort(function (a, b) { return (A.pl_fundo[b.id][L - 1] || 0) + peak(b) * .5 - (A.pl_fundo[a.id][L - 1] || 0) - peak(a) * .5; });
    return fs.slice(0, n).map(function (f, i) { var nm = fundName(f); return { name: nm.length > 32 ? nm.slice(0, 31) + '…' : nm, full: nm + ' (' + f.cat + ')', color: pal[i % 9], v: A.pl_fundo[f.id], id: f.id }; });
  }
  function quarters(A) { var out = []; A.pl_m.forEach(function (m, i) { var mm = +m.slice(5); if (mm % 3 === 0 || i === A.pl_m.length - 1) out.push(i); }); return out; }
  function qlabel(m) { var mm = +m.slice(5); return (mm % 3 === 0 ? Math.ceil(mm / 3) + 'T' : MESES[mm - 1]) + '/' + m.slice(2, 4); }
  function drawPL(idx, plS) {
    var A = idx.agregados;
    stopRace();
    if (state.plChart) { state.plChart.dispose(); state.charts = state.charts.filter(function (c) { return c !== state.plChart; }); state.plChart = null; }
    var el = document.getElementById('ch-pl');
    el.style.height = state.plMode === 'race' || state.plMode === 'bump' ? '480px' : '420px';
    var lvl = state.plLevel === 'cat' ? 'categoria' : 'fundo';
    var desc = {
      area: 'Patrimônio no fim de cada mês, empilhado por ' + lvl + '.',
      race: 'As barras se reordenam mês a mês; o primeiro colocado muda quando alguém passa à frente. Clique numa barra de fundo para abrir.',
      ribbon: 'Cada coluna é um trimestre, com o maior no topo. As faixas ligam o mesmo ' + lvl + ' entre trimestres e cruzam quando a posição muda.',
      bump: 'Posição no ranking de patrimônio a cada trimestre (1 = maior).',
      river: 'Streamgraph: a espessura de cada faixa é o patrimônio; mostra como o peso de cada ' + lvl + ' muda.',
      share: 'Participação de cada ' + lvl + ' no patrimônio total do conjunto mostrado, mês a mês.'
    }[state.plMode];
    document.getElementById('pl-desc').textContent = desc + ' ETFs ficam de fora porque não publicam patrimônio diário na CVM.' + (state.plLevel === 'fund' ? ' Por fundo: os maiores ' + (state.plCat === 'Todas' ? 'de todas as categorias' : 'de ' + state.plCat) + '.' : '');
    var nItems = state.plMode === 'race' ? 15 : state.plMode === 'area' || state.plMode === 'river' || state.plMode === 'share' ? 12 : 10;
    var items = plItems(idx, nItems);
    var ch;
    function link(c) { if (c) c.on('click', function (p) { var id = p.data && p.data.id || (items[p.seriesIndex] || {}).id; if (state.plLevel === 'fund' && id) location.hash = 'fundo-' + id; }); }
    var X = A.pl_m.map(mlabel);
    if (state.plMode === 'area' || state.plMode === 'share') {
      var share = state.plMode === 'share';
      var tot = X.map(function (_, i) { return items.reduce(function (s, x) { return s + (x.v[i] || 0); }, 0); });
      ch = mk('ch-pl', { xAxis: { type: 'category', data: X, boundaryGap: false }, yAxis: { type: 'value', max: share ? 1 : null, axisLabel: { formatter: share ? pctAxis(0) : brlAxis } }, tooltip: { valueFormatter: share ? function (v) { return pct(v); } : brl }, dataZoom: [{ type: 'inside' }],
        series: items.map(function (x) { return { name: x.name, type: 'line', stack: 'pl', areaStyle: { opacity: .85 }, symbol: 'none', lineStyle: { width: 0 }, color: x.color, data: x.v.map(function (v, i) { return share ? (tot[i] ? (v || 0) / tot[i] : null) : v; }) }; }) });
    } else if (state.plMode === 'river') {
      var rd = []; items.forEach(function (x) { A.pl_m.forEach(function (m, i) { rd.push([m + '-28', x.v[i] || 0, x.name]); }); });
      ch = mk('ch-pl', { tooltip: { trigger: 'axis', axisPointer: { type: 'line' }, valueFormatter: brl }, legend: { data: items.map(function (x) { return x.name; }) }, color: items.map(function (x) { return x.color; }),
        singleAxis: { top: 50, bottom: 30, type: 'time', axisLabel: { color: css('--muted'), fontSize: 11 }, axisLine: { lineStyle: { color: css('--line') } }, splitLine: { show: false } },
        series: [{ type: 'themeRiver', emphasis: { focus: 'self' }, label: { show: false }, data: rd }] });
    } else if (state.plMode === 'race') {
      var dur = 650;
      ch = mk('ch-pl', {
        grid: { left: 8, right: 70, top: 10, bottom: 8 },
        xAxis: { type: 'value', max: 'dataMax', splitNumber: 3, axisLabel: { formatter: brlAxis } },
        yAxis: { type: 'category', inverse: true, max: Math.min(items.length, 15) - 1, data: items.map(function (x) { return x.name; }), axisLabel: { fontSize: 11 }, animationDuration: 300, animationDurationUpdate: 300 },
        tooltip: { trigger: 'item', valueFormatter: brl }, legend: { show: false },
        series: [{ type: 'bar', realtimeSort: true, data: [], label: { show: true, position: 'right', valueAnimation: true, formatter: function (p) { return brl(p.value); }, color: css('--muted'), fontSize: 11 } }],
        animationDuration: 0, animationDurationUpdate: dur, animationEasing: 'linear', animationEasingUpdate: 'linear'
      });
      if (ch) {
        var sl = document.getElementById('race-m'), lbl = document.getElementById('race-lbl'), btn = document.getElementById('race-play');
        var show = function (i) { sl.value = i; lbl.textContent = mlabel(A.pl_m[i]); ch.setOption({ series: [{ type: 'bar', data: items.map(function (x) { return { value: x.v[i] || 0, id: x.id, itemStyle: { color: x.color } }; }) }] }); };
        var i = 0;
        var play = function () { stopRace(); btn.textContent = 'Pausar'; state.raceTimer = setInterval(function () { if (i >= A.pl_m.length - 1) { stopRace(); btn.textContent = 'Repetir'; return; } i++; show(i); }, dur); };
        btn.onclick = function () { if (state.raceTimer) { stopRace(); btn.textContent = 'Continuar'; } else { if (i >= A.pl_m.length - 1) i = 0; show(i); play(); } };
        sl.oninput = function () { stopRace(); btn.textContent = 'Continuar'; i = +sl.value; show(i); };
        var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (reduce) { i = A.pl_m.length - 1; show(i); btn.textContent = 'Repetir'; } else { show(0); play(); }
      }
    } else {
      var Q = quarters(A), QX = Q.map(function (i) { return qlabel(A.pl_m[i]); });
      // posição e faixas de cada item em cada trimestre (maior no topo)
      var lay = Q.map(function (qi) {
        var order = items.map(function (x, k) { return { k: k, v: x.v[qi] || 0 }; }).filter(function (o) { return o.v > 0; }).sort(function (a, b) { return a.v - b.v; });
        var acc = 0, pos = {}, rank = {};
        order.forEach(function (o) { pos[o.k] = [acc, acc + o.v]; acc += o.v; });
        order.slice().reverse().forEach(function (o, r) { rank[o.k] = r + 1; });
        return { pos: pos, rank: rank, tot: acc };
      });
      if (state.plMode === 'bump') {
        ch = mk('ch-pl', { grid: { left: 8, right: 150, top: 10, bottom: 8 }, legend: { show: false }, tooltip: { trigger: 'item', formatter: function (p) { return '<b>' + esc(p.seriesName) + '</b><br>' + QX[p.dataIndex] + ': ' + p.value + 'º lugar<br>' + brl(items[p.seriesIndex].v[Q[p.dataIndex]]); } },
          xAxis: { type: 'category', data: QX, boundaryGap: false }, yAxis: { type: 'value', inverse: true, min: 1, max: items.length, interval: 1, axisLabel: { formatter: '{value}º' } },
          series: items.map(function (x, k) { return { name: x.name, type: 'line', color: x.color, symbolSize: 9, lineStyle: { width: 3 }, emphasis: { focus: 'series' }, endLabel: { show: true, formatter: function (p) { return p.seriesName; }, color: css('--ink'), fontSize: 11, width: 140, overflow: 'truncate' }, data: lay.map(function (l) { return l.rank[k] || null; }) }; }) });
      } else {
        var maxT = Math.max.apply(null, lay.map(function (l) { return l.tot; }));
        var data = []; items.forEach(function (x, k) { Q.forEach(function (_, p) { if (lay[p].pos[k]) data.push([p, k]); }); });
        ch = mk('ch-pl', { grid: { left: 8, right: 16, top: 40, bottom: 8 }, legend: { data: items.map(function (x) { return { name: x.name, itemStyle: { color: x.color } }; }) },
          tooltip: { trigger: 'item', formatter: function (p) { var k = p.value[1], q = p.value[0], x = items[k]; return '<b>' + esc(x.full || x.name) + '</b><br>' + QX[q] + ': ' + brl(x.v[Q[q]]) + ' · ' + lay[q].rank[k] + 'º'; } },
          xAxis: { type: 'category', data: QX }, yAxis: { type: 'value', max: maxT, axisLabel: { formatter: brlAxis } },
          series: items.map(function (x, k) {
            return { name: x.name, type: 'custom', color: x.color, data: data.filter(function (d) { return d[1] === k; }).map(function (d) { return { value: d, id: x.id }; }),
              renderItem: function (params, api) {
                var p = api.value(0), kk = api.value(1), pr = lay[p].pos[kk];
                var c = api.coord([p, pr[1]]), c0 = api.coord([p, pr[0]]), bw = api.size([1, 0])[0] * 0.45;
                var kids = [{ type: 'rect', shape: { x: c[0] - bw / 2, y: c[1], width: bw, height: Math.max(0.5, c0[1] - c[1]) }, style: { fill: x.color } }];
                if (p + 1 < Q.length && lay[p + 1].pos[kk]) {
                  var nx = lay[p + 1].pos[kk], n1 = api.coord([p + 1, nx[1]]), n0 = api.coord([p + 1, nx[0]]);
                  kids.push({ type: 'polygon', shape: { points: [[c[0] + bw / 2, c[1]], [n1[0] - bw / 2, n1[1]], [n0[0] - bw / 2, n0[1]], [c0[0] + bw / 2, c0[1]]], smooth: 0.25 }, style: { fill: x.color, opacity: 0.35 } });
                }
                return { type: 'group', children: kids };
              } };
          }) });
      }
    }
    state.plChart = ch;
    link(ch);
  }
  function kpi(l, v, n) { return '<div class="kpi"><span class="l">' + l + '</span><span class="v">' + v + '</span><span class="n">' + n + '</span></div>'; }
  function card(t, p, id, size) { return '<section class="card"><div class="head"><div><h3>' + t + '</h3>' + (p ? '<p>' + p + '</p>' : '') + '</div></div><div class="chart ' + (size || '') + '" id="' + id + '" role="img" aria-label="' + esc(t) + '"></div></section>'; }

  // ------------------------------------------------------------ lista
  var COLS = [
    ['nome', 'Produto', 0], ['pl', 'Patrimônio', 1], ['adm', 'Taxa adm', 1], ['perf', 'Perf.', 1], ['r_12m', 'Ret. 12m', 1], ['b_12m', 'Benchmark 12m', 1], ['exc', 'Contra bench.', 1],
    ['r_36m', 'Ret. 36m', 1], ['vol_12m', 'Vol. 12m', 1], ['mdd', 'Pior queda', 1], ['sharpe_12m', 'Sharpe', 1], ['captacao_12m', 'Captação 12m', 1], ['rev', 'Receita est. 12m', 1]
  ];
  function val(f, k) { if (k === 'exc') return f.r_12m != null && f.b_12m != null ? f.r_12m - f.b_12m : null; if (k === 'rev') return bruto(rev12(f)); if (k === 'nome') return fundName(f); return f[k]; }
  function renderList(idx) {
    var F = idx.fundos;
    var counts = {}; F.forEach(function (f) { counts[f.cat] = (counts[f.cat] || 0) + 1; });
    var cats = ['Todas'].concat(CATS.filter(function (c) { return counts[c]; }));
    var html = '<section class="card"><div class="head"><div><h2>Fundos e ETFs</h2><p>Clique no nome para ver a linha do tempo e todos os gráficos. Marque até 6 para comparar.</p></div></div>' +
      '<div class="chips" role="group" aria-label="Categoria">' + cats.map(function (c) { return '<button class="chip" data-cat="' + esc(c) + '" aria-pressed="' + (state.cat === c) + '">' + esc(c) + (c === 'Todas' ? ' (' + F.length + ')' : ' (' + counts[c] + ')') + '</button>'; }).join('') + '</div>' +
      '<div class="controls"><input id="q" type="search" placeholder="Buscar por nome, ticker ou CNPJ" value="' + esc(state.q) + '" aria-label="Buscar"><span class="legend-note" id="cnt"></span><a class="btn" href="#comparar" id="go-cmp">Comparar selecionados (' + state.cmp.length + ')</a></div>' +
      '<div class="scroll"><table><thead><tr><th></th>' + COLS.map(function (c) { return '<th class="sort' + (c[2] ? ' num' : '') + '" data-k="' + c[0] + '">' + c[1] + (state.sort === c[0] ? (state.dir < 0 ? ' ↓' : ' ↑') : '') + '</th>'; }).join('') + '</tr></thead><tbody id="tb"></tbody></table></div></section>';
    app.innerHTML = html;
    function draw() {
      var q = state.q.toLowerCase();
      var rows = F.filter(function (f) { return (state.cat === 'Todas' || f.cat === state.cat) && (!q || (f.nome + ' ' + (f.ticker || '') + ' ' + f.cnpj + ' ' + f.sub).toLowerCase().indexOf(q) >= 0); });
      rows.sort(function (a, b) { var x = val(a, state.sort), y = val(b, state.sort); if (x == null) return 1; if (y == null) return -1; return (x > y ? 1 : x < y ? -1 : 0) * state.dir; });
      document.getElementById('cnt').textContent = rows.length + ' produtos';
      document.getElementById('tb').innerHTML = rows.map(function (f) {
        var exc = val(f, 'exc'), r = rev12(f);
        return '<tr><td><input type="checkbox" aria-label="Comparar" data-id="' + f.id + '"' + (state.cmp.indexOf(f.id) >= 0 ? ' checked' : '') + '></td>' +
          '<td><a class="fname" href="#fundo-' + f.id + '">' + esc(fundName(f)) + '<span class="fsub">' + esc(f.cat + ' · ' + f.sub) + (f.prev ? ' · previdência' : '') + ' · ' + esc(f.bench_nome) + (f.espelhos ? ' · inclui ' + f.espelhos.length + ' previdência' + (f.espelhos.length > 1 ? 's' : '') + ' espelho (' + brl(f.pl_proprio) + ' no próprio fundo)' : '') + '</span></a></td>' +
          '<td class="num">' + brl(f.pl) + '</td><td class="num">' + (f.adm == null ? '<span class="muted">n/d</span>' : f.adm.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + '%') + '</td><td class="num">' + (f.perf ? f.perf.toLocaleString('pt-BR') + '%' : f.perf === 0 ? '0' : '—') + '</td>' +
          '<td class="num ' + tone(f.r_12m) + '">' + spct(f.r_12m) + '</td><td class="num">' + spct(f.b_12m) + '</td><td class="num ' + tone(exc) + '">' + pp(exc) + '</td>' +
          '<td class="num ' + tone(f.r_36m) + '">' + spct(f.r_36m) + '</td><td class="num">' + pct(f.vol_12m) + '</td><td class="num neg">' + pct(f.mdd) + '</td><td class="num">' + (f.sharpe_12m == null ? '—' : f.sharpe_12m.toLocaleString('pt-BR', { maximumFractionDigits: 2 })) + '</td>' +
          '<td class="num ' + tone(f.captacao_12m) + '">' + brl(f.captacao_12m) + '</td><td class="num">' + brl(bruto(r)) + '</td></tr>';
      }).join('');
    }
    draw();
    app.querySelectorAll('.chip').forEach(function (b) { b.addEventListener('click', function () { state.cat = b.dataset.cat; app.querySelectorAll('.chip').forEach(function (x) { x.setAttribute('aria-pressed', x === b); }); draw(); }); });
    document.getElementById('q').addEventListener('input', function (e) { state.q = e.target.value; draw(); });
    app.querySelectorAll('th.sort').forEach(function (th) { th.addEventListener('click', function () { var k = th.dataset.k; if (state.sort === k) state.dir *= -1; else { state.sort = k; state.dir = k === 'nome' ? 1 : -1; } renderList(idx); }); });
    document.getElementById('tb').addEventListener('change', function (e) {
      var id = e.target.dataset.id; if (!id) return;
      var i = state.cmp.indexOf(id);
      if (e.target.checked && i < 0) { if (state.cmp.length >= 6) { e.target.checked = false; return; } state.cmp.push(id); }
      if (!e.target.checked && i >= 0) state.cmp.splice(i, 1);
      savePrefs();
      document.getElementById('go-cmp').textContent = 'Comparar selecionados (' + state.cmp.length + ')';
    });
  }

  // ------------------------------------------------------------ página do fundo
  function renderFund(id) {
    app.innerHTML = '<p class="muted">Carregando o fundo…</p>';
    loadFund(id).then(function (f) {
      var s = f.s, r = rev12(f);
      var periods = [['12', '1 ano'], ['24', '2 anos'], ['36', '3 anos'], ['60', '5 anos'], ['all', 'Tudo']];
      var badges = '<span class="badge acc">' + esc(f.cat) + '</span><span class="badge">' + esc(f.sub) + '</span>' + (f.prev ? '<span class="badge">Previdência</span>' : '') + (f.ticker ? '<span class="badge">' + esc(f.ticker) + '</span>' : '') + (f.publico ? '<span class="badge">' + esc(f.publico) + '</span>' : '') + '<span class="badge">' + esc(f.gestor) + '</span>';
      var html = '<section class="card"><div class="head"><div><p class="small"><a href="#fundos">← Fundos</a></p><h2>' + esc(fundName(f)) + '</h2><p class="small muted">' + esc(f.nome) + ' · CNPJ ' + esc(f.cnpj.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')) + '</p>' + (f.cart ? '<p class="small"><a href="#carteira-' + f.id + '">Ver a carteira ativo a ativo →</a></p>' : '') + '</div>' +
        '<label class="btn" style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="add-cmp"' + (state.cmp.indexOf(f.id) >= 0 ? ' checked' : '') + '> Comparar</label></div><div>' + badges + '</div></section>';
      html += '<div class="kpis">' +
        kpi('Retorno 12 meses', '<span class="' + tone(f.r_12m) + '">' + spct(f.r_12m) + '</span>', esc(f.bench_nome) + ': ' + spct(f.b_12m) + (f.pct_cdi_12m != null && f.bench === 'CDI' ? ' · ' + pct(f.pct_cdi_12m, 0) + ' do CDI' : ' · CDI ' + spct(f.c_12m))) +
        kpi('Patrimônio', brl(f.pl), f.pl_12m_atras ? 'há 12 meses: ' + brl(f.pl_12m_atras) : (f.tipo === 'FIIM' ? 'último informado no cadastro da CVM' : '—')) +
        kpi('Taxas', f.adm == null ? 'n/d' : taxa(f.adm), f.perf ? 'performance de ' + f.perf + '% ' + (f.perf_param ? 'sobre ' + esc(f.perf_param) : '') : 'sem taxa de performance informada') +
        kpi('Receita bruta est. 12m', brl(bruto(r)), r ? 'gestora: ~' + brl(gest(r)) + ' (' + state.shareAdm + '% adm, ' + state.sharePerf + '% perf)' : 'sem taxa ou patrimônio para estimar') +
        kpi('Volatilidade 12m', pct(f.vol_12m), 'pior queda no período: ' + pct(f.mdd)) +
        kpi('Captação líquida 12m', '<span class="' + tone(f.captacao_12m) + '">' + brl(f.captacao_12m) + '</span>', f.cotistas ? num(f.cotistas) + ' cotistas' + (f.prev ? ' (em previdência o cotista é a seguradora)' : '') : '—') +
        '</div>';
      html += '<section class="card"><div class="head"><div><h3>Linha do tempo: cota contra benchmark e CDI</h3><p>Base 100 no início do período escolhido. Arraste a barra de baixo para dar zoom. Cota ' + esc(f.fonte_cota) + '. Benchmark: ' + esc(f.bench_nome) + ' (' + esc(f.bench_fonte) + ').</p></div>' +
        '<div class="chips" role="group" aria-label="Período">' + periods.map(function (p) { return '<button class="chip" data-p="' + p[0] + '" aria-pressed="' + (state.period === p[0]) + '">' + p[1] + '</button>'; }).join('') + '</div></div><div class="chart tall" id="ch-main"></div></section>';
      html += '<section class="card"><div class="head"><div><h3>Retorno por janela</h3></div></div><div class="scroll"><table><thead><tr><th></th>' + ['1m', '3m', '6m', 'ytd', '12m', '24m', '36m', '60m', 'total'].map(function (k) { return '<th class="num">' + (k === 'ytd' ? 'No ano' : k === 'total' ? 'Desde ' + dbr(s.d[0]) : k.replace('m', ' meses').replace('1 meses', '1 mês')) + '</th>'; }).join('') + '</tr></thead><tbody>' +
        [['r', 'Fundo'], ['b', esc(f.bench_nome)], ['c', 'CDI']].map(function (row) { return '<tr><td><b>' + row[1] + '</b></td>' + ['1m', '3m', '6m', 'ytd', '12m', '24m', '36m', '60m', 'total'].map(function (k) { var v = f[row[0] + '_' + k]; return '<td class="num ' + (row[0] === 'r' ? tone(v) : '') + '">' + spct(v) + '</td>'; }).join('') + '</tr>'; }).join('') +
        '</tbody></table></div></section>';
      html += '<div class="grid2">' +
        card('Quedas a partir do pico (drawdown)', 'Quanto a cota estava abaixo do seu maior valor até então.', 'ch-dd') +
        card('Retorno acumulado em 12 meses, janela móvel', 'Cada ponto mostra o retorno dos 12 meses anteriores.', 'ch-r12') +
        card('Volatilidade móvel de 3 meses', 'Desvio padrão anualizado dos retornos diários.', 'ch-vol') +
        card('Retorno por ano contra o benchmark', '', 'ch-year') +
        card('Diferença mensal contra o benchmark', 'Retorno do mês do fundo menos o do benchmark.', 'ch-exc') +
        (s.pl ? card('Patrimônio e cotistas', '', 'ch-pl') : '') +
        (s.fl ? card('Captação líquida mensal', 'Aplicações menos resgates do mês.', 'ch-fl') : '') +
        (s.rev_m ? card('Receita estimada de taxas por mês', esc(f.metodo_receita || '') + '. Valores brutos.', 'ch-rev') : '') +
        (s.dy ? card('Rendimento distribuído (dividend yield mensal)', 'Informado pelo FII à CVM.', 'ch-dy') : '') +
        '</div>';
      html += '<section class="card"><div class="head"><div><h3>Retorno mês a mês</h3><p>Verde acima de zero, vermelho abaixo. A última coluna é o ano, com o benchmark embaixo.</p></div></div><div class="scroll" id="heat"></div></section>';
      html += '<section class="card"><h3>Ficha</h3><dl class="dl">' +
        dl('Gestora (CVM)', f.gestor) + dl('Tipo', f.tipo === 'FIIM' ? 'ETF (fundo de índice)' : f.tipo === 'FII' ? 'Fundo imobiliário listado' : 'Fundo de investimento financeiro (FIF)') + dl('Público-alvo', f.publico || '—') +
        dl('Taxa de administração', taxa(f.adm) + (f.fonte_taxa ? ' (fonte: ' + f.fonte_taxa + ')' : '')) + (f.nota_taxa ? dl('Observação sobre a taxa', f.nota_taxa) : '') +
        dl('Taxa de performance', f.perf == null ? 'não informada' : f.perf + '%' + (f.perf_param ? ' sobre ' + f.perf_param + (f.perf_pct_param ? ' (' + f.perf_pct_param + '%)' : '') : '')) +
        (f.despesa_total != null ? dl('Despesa total (lâmina)', taxa(f.despesa_total)) : '') +
        dl('Benchmark usado aqui', f.bench_nome + ' · ' + f.bench_fonte) + dl('Histórico analisado', dbr(s.d[0]) + ' a ' + dbr(s.d[s.d.length - 1]) + ' (' + s.d.length + ' dias)') +
        dl('Meses positivos', f.meses_pos + ' de ' + f.meses + (f.meses_acima_bench != null ? ' · acima do benchmark em ' + f.meses_acima_bench : '')) +
        dl('Sharpe 12m (contra CDI)', f.sharpe_12m == null ? '—' : f.sharpe_12m.toLocaleString('pt-BR', { maximumFractionDigits: 2 })) +
        '</dl></section>';
      app.innerHTML = html;
      document.getElementById('add-cmp').addEventListener('change', function (e) {
        var i = state.cmp.indexOf(f.id);
        if (e.target.checked && i < 0 && state.cmp.length < 6) state.cmp.push(f.id);
        if (!e.target.checked && i >= 0) state.cmp.splice(i, 1);
        e.target.checked = state.cmp.indexOf(f.id) >= 0; savePrefs();
      });
      var main = null;
      function drawMain() {
        if (main) { main.dispose(); state.charts = state.charts.filter(function (c) { return c !== main; }); }
        var i0 = sliceFrom(s.d, state.period);
        var d = s.d.slice(i0);
        function reb(a) { var b = a[i0]; return a.slice(i0).map(function (v) { return v == null || !b ? null : +(v / b * 100).toFixed(3); }); }
        var series = [{ name: 'Fundo', type: 'line', symbol: 'none', color: css('--accent'), lineStyle: { width: 2.2 }, data: reb(s.cota), areaStyle: { opacity: .06 } }];
        if (f.bench !== 'CDI') series.push({ name: f.bench_nome, type: 'line', symbol: 'none', color: css('--bench'), lineStyle: { width: 1.6 }, data: reb(s.bench) });
        series.push({ name: 'CDI', type: 'line', symbol: 'none', color: css('--cdi'), lineStyle: { width: 1.6, type: 'dashed' }, data: reb(s.cdi) });
        main = mk('ch-main', { xAxis: { type: 'category', data: d.map(dbr), boundaryGap: false }, yAxis: { type: 'value', scale: true }, tooltip: { valueFormatter: function (v) { return v == null ? '—' : v.toLocaleString('pt-BR', { maximumFractionDigits: 2 }); } }, dataZoom: [{ type: 'inside' }, { type: 'slider', height: 22, bottom: 4, borderColor: css('--line'), textStyle: { color: css('--muted') } }], grid: { bottom: 44 }, series: series });
      }
      drawMain();
      app.querySelectorAll('[data-p]').forEach(function (b) { b.addEventListener('click', function () { state.period = b.dataset.p; app.querySelectorAll('[data-p]').forEach(function (x) { x.setAttribute('aria-pressed', x === b); }); drawMain(); }); });
      var X = { type: 'category', data: s.d.map(dbr), boundaryGap: false };
      mk('ch-dd', { xAxis: X, yAxis: { type: 'value', max: 0, axisLabel: { formatter: pctAxis(0) } }, tooltip: { valueFormatter: function (v) { return pct(v); } }, dataZoom: [{ type: 'inside' }], series: [{ name: 'Fundo', type: 'line', symbol: 'none', color: css('--neg'), areaStyle: { opacity: .18 }, lineStyle: { width: 1.2 }, data: drawdown(s.cota) }, f.bench !== 'CDI' ? { name: f.bench_nome, type: 'line', symbol: 'none', color: css('--bench'), lineStyle: { width: 1 }, data: drawdown(s.bench) } : null].filter(Boolean) });
      var r12 = [{ name: 'Fundo', type: 'line', symbol: 'none', color: css('--accent'), data: rolling12(s.cota) }];
      if (f.bench !== 'CDI') r12.push({ name: f.bench_nome, type: 'line', symbol: 'none', color: css('--bench'), data: rolling12(s.bench) });
      r12.push({ name: 'CDI', type: 'line', symbol: 'none', color: css('--cdi'), lineStyle: { type: 'dashed' }, data: rolling12(s.cdi) });
      mk('ch-r12', { xAxis: X, yAxis: { type: 'value', axisLabel: { formatter: pctAxis(0) } }, tooltip: { valueFormatter: function (v) { return spct(v); } }, dataZoom: [{ type: 'inside' }], series: r12 });
      var vs = [{ name: 'Fundo', type: 'line', symbol: 'none', color: css('--accent'), data: vol63(s.cota) }];
      if (f.bench !== 'CDI') vs.push({ name: f.bench_nome, type: 'line', symbol: 'none', color: css('--bench'), data: vol63(s.bench) });
      mk('ch-vol', { xAxis: X, yAxis: { type: 'value', axisLabel: { formatter: pctAxis(0) } }, tooltip: { valueFormatter: function (v) { return pct(v); } }, dataZoom: [{ type: 'inside' }], series: vs });
      var yf = yearly(s.d, s.cota), yb = yearly(s.d, s.bench), yc = yearly(s.d, s.cdi);
      var ys = [{ name: 'Fundo', type: 'bar', color: css('--accent'), data: yf.map(function (x) { return x.r; }) }];
      if (f.bench !== 'CDI') ys.push({ name: f.bench_nome, type: 'bar', color: css('--bench'), data: yb.map(function (x) { return x.r; }) });
      ys.push({ name: 'CDI', type: 'bar', color: css('--cdi'), data: yc.map(function (x) { return x.r; }) });
      mk('ch-year', { xAxis: { type: 'category', data: yf.map(function (x, i) { return x.y + (i === 0 && s.d[0].slice(5) > '01-15' ? '*' : i === yf.length - 1 ? '*' : ''); }) }, yAxis: { type: 'value', axisLabel: { formatter: pctAxis(0) } }, tooltip: { valueFormatter: function (v) { return spct(v); } }, series: ys });
      var mf = monthly(s.d, s.cota), mb = monthly(s.d, s.bench);
      mk('ch-exc', { xAxis: { type: 'category', data: mf.map(function (x) { return mlabel(x.m); }) }, yAxis: { type: 'value', axisLabel: { formatter: pctAxis(1) } }, tooltip: { valueFormatter: function (v) { return pp(v); } }, dataZoom: [{ type: 'inside' }], series: [{ name: 'Fundo menos benchmark', type: 'bar', data: mf.map(function (x, i) { var v = x.r - mb[i].r; return { value: v, itemStyle: { color: v >= 0 ? css('--pos') : css('--neg') } }; }) }] });
      if (s.pl) mk('ch-pl', { xAxis: { type: 'category', data: s.pl_d.map(dbr), boundaryGap: false }, yAxis: [{ type: 'value', axisLabel: { formatter: brlAxis } }, { type: 'value', splitLine: { show: false }, axisLabel: { formatter: function (v) { return num(v); } } }], tooltip: {}, dataZoom: [{ type: 'inside' }], series: [{ name: 'Patrimônio', type: 'line', symbol: 'none', areaStyle: { opacity: .15 }, color: css('--c2'), data: s.pl, tooltip: { valueFormatter: brl } }, s.cotistas ? { name: 'Cotistas', type: 'line', yAxisIndex: 1, symbol: 'none', color: css('--c4'), data: s.cotistas, tooltip: { valueFormatter: num } } : null].filter(Boolean) });
      if (s.fl) mk('ch-fl', { xAxis: { type: 'category', data: s.fl_m.map(mlabel) }, yAxis: { type: 'value', axisLabel: { formatter: brlAxis } }, tooltip: { valueFormatter: brl }, dataZoom: [{ type: 'inside' }], series: [{ name: 'Captação líquida', type: 'bar', data: s.fl.map(function (v) { return { value: v, itemStyle: { color: v >= 0 ? css('--pos') : css('--neg') } }; }) }] });
      if (s.rev_m) mk('ch-rev', { xAxis: { type: 'category', data: s.rev_m.map(mlabel) }, yAxis: { type: 'value', axisLabel: { formatter: brlAxis } }, tooltip: { valueFormatter: brl }, dataZoom: [{ type: 'inside' }], series: [{ name: 'Administração', type: 'bar', stack: 'r', color: css('--c1'), data: s.rev_adm }, { name: 'Performance (estimada)', type: 'bar', stack: 'r', color: css('--c3'), data: s.rev_perf }] });
      if (s.dy) mk('ch-dy', { xAxis: { type: 'category', data: s.dy_m.map(mlabel) }, yAxis: { type: 'value', axisLabel: { formatter: function (v) { return v.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + '%'; } } }, tooltip: { valueFormatter: function (v) { return v == null ? '—' : v.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + '%'; } }, series: [{ name: 'Dividend yield do mês', type: 'bar', color: css('--c6'), data: s.dy }] });
      document.getElementById('heat').innerHTML = heatmap(mf, mb, yearly(s.d, s.cota), yb);
    }).catch(function (e) { app.innerHTML = '<div class="card"><h3>Fundo não encontrado</h3><p class="muted">' + esc(e.message) + '</p><p><a href="#fundos">Voltar para a lista</a></p></div>'; });
  }
  function dl(k, v) { return '<dt>' + esc(k) + '</dt><dd>' + esc(v) + '</dd>'; }
  function heatmap(mf, mb, yf, yb) {
    var by = {}; mf.forEach(function (x) { var p = x.m.split('-'); (by[p[0]] = by[p[0]] || {})[+p[1]] = x.r; });
    var years = Object.keys(by).sort().reverse();
    var yr = {}; yf.forEach(function (x) { yr[x.y] = x.r; }); var ybr = {}; yb.forEach(function (x) { ybr[x.y] = x.r; });
    var mx = 0; mf.forEach(function (x) { mx = Math.max(mx, Math.abs(x.r)); }); mx = mx || 0.01;
    var pos = css('--pos'), neg = css('--neg');
    function bg(v) { if (v == null) return ''; var a = Math.min(1, Math.abs(v) / mx) * 0.55 + 0.08; return 'background:' + hexA(v >= 0 ? pos : neg, a); }
    var h = '<table class="heat"><thead><tr><th></th>' + MESES.map(function (m) { return '<th>' + m + '</th>'; }).join('') + '<th>Ano</th></tr></thead><tbody>';
    years.forEach(function (y) {
      h += '<tr><th>' + y + '</th>' + MESES.map(function (_, i) { var v = by[y][i + 1]; return '<td style="' + bg(v) + '">' + (v == null ? '' : (v * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })) + '</td>'; }).join('') +
        '<td><b>' + spct(yr[y]) + '</b><br><span class="muted small">' + spct(ybr[y]) + '</span></td></tr>';
    });
    return h + '</tbody></table>';
  }
  function hexA(c, a) {
    var m = c.match(/^#([0-9a-f]{6})$/i);
    if (!m) return c;
    var n = parseInt(m[1], 16); return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a.toFixed(2) + ')';
  }

  // ------------------------------------------------------------ comparar
  function renderCompare(idx) {
    var F = idx.fundos, A = idx.agregados;
    var opts = F.slice().sort(function (a, b) { return (b.pl || 0) - (a.pl || 0); });
    if (!state.cmp.length) state.cmp = opts.filter(function (f) { return f.cat === 'Multimercado'; }).slice(0, 3).map(function (f) { return f.id; });
    var html = '<section class="card"><div class="head"><div><h2>Comparar fundos</h2><p>Escolha até 6 produtos e os índices de referência. As linhas partem de 100 na primeira data em que todos têm histórico.</p></div></div>' +
      '<div class="controls"><input id="cmp-q" type="search" list="cmp-dl" placeholder="Adicionar fundo ou ETF" aria-label="Adicionar fundo"><datalist id="cmp-dl">' + opts.map(function (f) { return '<option value="' + esc(fundName(f)) + '"></option>'; }).join('') + '</datalist></div>' +
      '<div class="cmp-list" id="cmp-list"></div>' +
      '<div class="chips" role="group" aria-label="Índices">' + Object.keys(A.bench_nomes).filter(function (k) { return A.bench[k]; }).map(function (k) { return '<button class="chip" data-b="' + k + '" aria-pressed="' + (state.cmpBench.indexOf(k) >= 0) + '">' + esc(A.bench_nomes[k]) + '</button>'; }).join('') + '</div>' +
      '<div class="chips" role="group" aria-label="Período">' + [['12', '1 ano'], ['24', '2 anos'], ['36', '3 anos'], ['60', '5 anos'], ['all', 'Tudo']].map(function (p) { return '<button class="chip" data-p="' + p[0] + '" aria-pressed="' + (state.period === p[0]) + '">' + p[1] + '</button>'; }).join('') + '</div>' +
      '<div class="chart tall" id="ch-cmp"></div></section>' +
      '<div class="grid2">' + card('Quedas a partir do pico', 'No período escolhido.', 'ch-cmp-dd') + card('Retorno em 12 meses, janela móvel', '', 'ch-cmp-r12') + '</div>' +
      '<section class="card"><h3>Lado a lado</h3><div class="scroll" id="cmp-tab"></div></section>';
    app.innerHTML = html;
    var inp = document.getElementById('cmp-q');
    inp.addEventListener('change', function () { var f = opts.find(function (x) { return fundName(x) === inp.value; }); if (f && state.cmp.indexOf(f.id) < 0 && state.cmp.length < 6) { state.cmp.push(f.id); savePrefs(); } inp.value = ''; draw(); });
    app.querySelectorAll('[data-b]').forEach(function (b) { b.addEventListener('click', function () { var k = b.dataset.b, i = state.cmpBench.indexOf(k); if (i >= 0) state.cmpBench.splice(i, 1); else state.cmpBench.push(k); b.setAttribute('aria-pressed', i < 0); draw(); }); });
    app.querySelectorAll('[data-p]').forEach(function (b) { b.addEventListener('click', function () { state.period = b.dataset.p; app.querySelectorAll('[data-p]').forEach(function (x) { x.setAttribute('aria-pressed', x === b); }); draw(); }); });
    function draw() {
      disposeCharts();
      var pal = palette();
      document.getElementById('cmp-list').innerHTML = state.cmp.map(function (id, i) { var f = F.find(function (x) { return x.id === id; }); return f ? '<span class="cmp-item"><span class="sw" style="background:' + pal[i % 9] + '"></span>' + esc(fundName(f)) + '<button data-rm="' + id + '" aria-label="Remover">×</button></span>' : ''; }).join('');
      document.querySelectorAll('[data-rm]').forEach(function (b) { b.addEventListener('click', function () { state.cmp.splice(state.cmp.indexOf(b.dataset.rm), 1); savePrefs(); draw(); }); });
      Promise.all(state.cmp.map(loadFund)).then(function (fs) {
        // eixo semanal comum
        var weeks = A.bench_d;
        function toWeekly(d, v) { var out = [], j = 0, last = null; for (var i = 0; i < weeks.length; i++) { while (j < d.length && d[j] <= weeks[i]) { last = v[j]; j++; } out.push(j > 0 ? last : null); } return out; }
        var lines = fs.map(function (f) { return { name: fundName(f), v: toWeekly(f.s.d, f.s.cota), f: f }; });
        state.cmpBench.forEach(function (k) { if (A.bench[k]) lines.push({ name: A.bench_nomes[k], v: A.bench[k], bench: true }); });
        var i0 = sliceFrom(weeks, state.period);
        lines.forEach(function (l) { for (var i = 0; i < l.v.length; i++) if (l.v[i] != null) { i0 = Math.max(i0, i); break; } });
        var d = weeks.slice(i0);
        var series = lines.map(function (l, k) { var b = l.v[i0]; return { name: l.name, type: 'line', symbol: 'none', color: l.bench ? (l.name === 'CDI' ? css('--cdi') : css('--bench')) : pal[k % 9], lineStyle: { width: l.bench ? 1.4 : 2, type: l.bench ? 'dashed' : 'solid' }, data: l.v.slice(i0).map(function (v) { return v == null || !b ? null : +(v / b * 100).toFixed(2); }) }; });
        mk('ch-cmp', { xAxis: { type: 'category', data: d.map(dbr), boundaryGap: false }, yAxis: { type: 'value', scale: true }, tooltip: { valueFormatter: function (v) { return v == null ? '—' : v.toLocaleString('pt-BR', { maximumFractionDigits: 1 }); } }, dataZoom: [{ type: 'inside' }, { type: 'slider', height: 22, bottom: 4, borderColor: css('--line'), textStyle: { color: css('--muted') } }], grid: { bottom: 44 }, series: series });
        mk('ch-cmp-dd', { xAxis: { type: 'category', data: d.map(dbr), boundaryGap: false }, yAxis: { type: 'value', max: 0, axisLabel: { formatter: pctAxis(0) } }, tooltip: { valueFormatter: function (v) { return pct(v); } }, series: series.map(function (s) { return Object.assign({}, s, { data: drawdown(s.data) }); }) });
        mk('ch-cmp-r12', { xAxis: { type: 'category', data: weeks.map(dbr), boundaryGap: false }, yAxis: { type: 'value', axisLabel: { formatter: pctAxis(0) } }, tooltip: { valueFormatter: function (v) { return spct(v); } }, dataZoom: [{ type: 'inside' }], series: lines.map(function (l, k) { var o = new Array(l.v.length).fill(null); for (var i = 52; i < l.v.length; i++) if (l.v[i] != null && l.v[i - 52] != null) o[i] = l.v[i] / l.v[i - 52] - 1; return { name: l.name, type: 'line', symbol: 'none', color: series[k].color, lineStyle: series[k].lineStyle, data: o }; }) });
        var rows = [['Categoria', function (f) { return esc(f.cat + ' · ' + f.sub); }], ['Patrimônio', function (f) { return brl(f.pl); }], ['Taxa de adm', function (f) { return taxa(f.adm); }], ['Taxa de performance', function (f) { return f.perf == null ? '—' : f.perf + '%'; }], ['Benchmark', function (f) { return esc(f.bench_nome); }],
          ['Retorno 12m', function (f) { return '<span class="' + tone(f.r_12m) + '">' + spct(f.r_12m) + '</span>'; }], ['Contra benchmark 12m', function (f) { return pp(f.r_12m != null && f.b_12m != null ? f.r_12m - f.b_12m : null); }], ['Retorno 36m', function (f) { return spct(f.r_36m); }], ['Retorno 60m', function (f) { return spct(f.r_60m); }],
          ['Volatilidade 12m', function (f) { return pct(f.vol_12m); }], ['Pior queda', function (f) { return pct(f.mdd); }], ['Sharpe 12m', function (f) { return f.sharpe_12m == null ? '—' : f.sharpe_12m.toLocaleString('pt-BR', { maximumFractionDigits: 2 }); }], ['Captação 12m', function (f) { return brl(f.captacao_12m); }], ['Receita est. 12m', function (f) { return brl(bruto(rev12(f))); }]];
        document.getElementById('cmp-tab').innerHTML = fs.length ? '<table><thead><tr><th></th>' + fs.map(function (f, i) { return '<th><span class="sw" style="background:' + pal[i % 9] + '"></span><a href="#fundo-' + f.id + '">' + esc(fundName(f)) + '</a></th>'; }).join('') + '</tr></thead><tbody>' + rows.map(function (r) { return '<tr><td class="muted">' + r[0] + '</td>' + fs.map(function (f) { return '<td>' + r[1](f) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>' : '<p class="muted">Adicione um fundo no campo acima.</p>';
      });
    }
    draw();
  }

  // ------------------------------------------------------------ receita da gestora
  function renderGestora(idx) {
    var F = idx.fundos, A = idx.agregados;
    var plTot = 0, plFee = 0;
    F.forEach(function (f) { plTot += f.pl || 0; if (rev12(f)) plFee += f.pl || 0; });
    var html = '<section class="card"><div class="head"><div><h2>Receita estimada da gestora</h2><p>Estimativa feita com dados públicos. Não é o resultado contábil da XP Asset, que não é divulgado por fundo. Mostra a receita de taxas que os fundos pagam e uma faixa ajustável para a parte que fica com a gestora.</p></div></div>' + sliders(update) + '</section>' +
      '<div class="kpis" id="g-kpis"></div>' +
      '<div class="grid2">' + card('Receita mensal por categoria', 'Parte estimada da gestora, com as proporções escolhidas acima.', 'g-cat', 'tall') + card('Receita dos últimos 12 meses por gestora da XP Asset', 'Separação pelo CNPJ do gestor na CVM.', 'g-ent', 'tall') +
      card('Taxa média ponderada pelo patrimônio', 'Taxa de administração média de cada categoria, pesada pelo patrimônio.', 'g-fee') + card('Receita anual estimada', 'Soma por ano civil. O ano corrente vai até o último mês com dados.', 'g-year') + '</div>' +
      '<section class="card"><h3>Ranking de receita estimada, 12 meses</h3><div class="scroll" id="g-tab"></div></section>' +
      '<section class="card prose"><h3>Como a estimativa é feita</h3><ul>' +
      '<li><b>Administração:</b> para cada dia com informe na CVM, patrimônio do dia × taxa de administração anual ÷ 252. Somado por mês.</li>' +
      '<li><b>Performance:</b> a cada semestre (junho e dezembro), se a cota superou o parâmetro (CDI, Ibovespa ou IMA-B) e a marca d\'água anterior, aplicamos a taxa sobre o ganho excedente bruto (o excedente líquido ÷ (1 − taxa)) e sobre o patrimônio médio do semestre. É uma simplificação: cada fundo tem regra própria de cálculo, datas e linha d\'água.</li>' +
      '<li><b>FIIs:</b> usamos a despesa com taxa de administração que o próprio FII informa todo mês à CVM, multiplicada pelo patrimônio. Inclui a parte do administrador.</li>' +
      '<li><b>ETFs:</b> não publicam patrimônio diário nem taxa nos dados abertos da CVM, então ficam sem receita estimada nesta versão.</li>' +
      '<li><b>Fundos de fundos:</b> quando o fundo informa taxa zero porque ela é cobrada no fundo master, usamos a despesa total da lâmina. Fundos que investem em fundos de outras gestoras pagam também as taxas desses fundos, que não entram aqui.</li>' +
      '<li><b>Cobertura:</b> ' + pct(plFee / plTot, 0) + ' do patrimônio incluído tem taxa conhecida. Os demais aparecem como "n/d" na lista de fundos.</li>' +
      '<li><b>Receita não é lucro:</b> salários, research, sistemas, impostos e a divisão com o grupo XP não são públicos por fundo.</li></ul></section>';
    app.innerHTML = html;
    function update() {
      disposeCharts();
      var tot = F.reduce(function (s, f) { var r = rev12(f); return r ? { adm: s.adm + r.adm, perf: s.perf + r.perf } : s; }, { adm: 0, perf: 0 });
      var g = tot.adm * state.shareAdm / 100 + tot.perf * state.sharePerf / 100;
      document.getElementById('g-kpis').innerHTML = kpi('Receita bruta de taxas, 12m', brl(tot.adm + tot.perf), 'paga pelos fundos incluídos') + kpi('Parte estimada da gestora', brl(g), state.shareAdm + '% da adm + ' + state.sharePerf + '% da performance') + kpi('Administração', brl(tot.adm), pct(tot.adm / (tot.adm + tot.perf), 0) + ' da receita bruta') + kpi('Performance estimada', brl(tot.perf), pct(tot.perf / (tot.adm + tot.perf), 0) + ' da receita bruta') + kpi('Receita bruta ÷ patrimônio', pct(plFee ? (tot.adm + tot.perf) / plFee : null, 2), 'sobre o patrimônio com taxa conhecida');
      var cats = Object.keys(A.rev_cat).sort(function (a, b) { return CATS.indexOf(a) - CATS.indexOf(b); });
      mk('g-cat', { xAxis: { type: 'category', data: A.rev_m.map(mlabel) }, yAxis: { type: 'value', axisLabel: { formatter: brlAxis } }, tooltip: { valueFormatter: brl }, dataZoom: [{ type: 'inside' }], series: cats.map(function (c) { return { name: c, type: 'bar', stack: 'g', color: catColor(c), data: A.rev_cat[c].adm.map(function (v, i) { return v * state.shareAdm / 100 + A.rev_cat[c].perf[i] * state.sharePerf / 100; }) }; }) });
      var ent = {}; F.forEach(function (f) { var r = rev12(f); if (!r) return; var e = ent[f.gestor] = ent[f.gestor] || { adm: 0, perf: 0 }; e.adm += r.adm * state.shareAdm / 100; e.perf += r.perf * state.sharePerf / 100; });
      var ek = Object.keys(ent);
      mk('g-ent', { xAxis: { type: 'category', data: ek.map(function (k) { return k.replace(' Asset Management', '').replace(' de Recursos', ''); }) }, yAxis: { type: 'value', axisLabel: { formatter: brlAxis } }, tooltip: { valueFormatter: brl }, series: [{ name: 'Administração', type: 'bar', stack: 'e', color: css('--c1'), data: ek.map(function (k) { return ent[k].adm; }) }, { name: 'Performance', type: 'bar', stack: 'e', color: css('--c3'), data: ek.map(function (k) { return ent[k].perf; }) }] });
      var fc = {}; F.forEach(function (f) { if (f.adm == null || !f.pl) return; var c = fc[f.cat] = fc[f.cat] || { w: 0, pl: 0 }; c.w += f.adm * f.pl; c.pl += f.pl; });
      var fk = CATS.filter(function (c) { return fc[c]; });
      mk('g-fee', { xAxis: { type: 'category', data: fk, axisLabel: { interval: 0, rotate: fk.length > 6 ? 30 : 0 } }, yAxis: { type: 'value', axisLabel: { formatter: function (v) { return v.toLocaleString('pt-BR') + '%'; } } }, tooltip: { valueFormatter: function (v) { return taxa(v); } }, series: [{ name: 'Taxa de adm média', type: 'bar', data: fk.map(function (c) { return { value: +(fc[c].w / fc[c].pl).toFixed(3), itemStyle: { color: catColor(c) } }; }), label: { show: true, position: 'top', color: css('--muted'), formatter: function (p) { return p.value.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + '%'; } } }] });
      var yrs = {}; A.rev_m.forEach(function (m, i) { var y = m.slice(0, 4); yrs[y] = yrs[y] || { adm: 0, perf: 0 }; cats.forEach(function (c) { yrs[y].adm += A.rev_cat[c].adm[i]; yrs[y].perf += A.rev_cat[c].perf[i]; }); });
      var yk = Object.keys(yrs).sort();
      mk('g-year', { xAxis: { type: 'category', data: yk }, yAxis: { type: 'value', axisLabel: { formatter: brlAxis } }, tooltip: { valueFormatter: brl }, series: [{ name: 'Administração (gestora)', type: 'bar', stack: 'y', color: css('--c1'), data: yk.map(function (y) { return yrs[y].adm * state.shareAdm / 100; }) }, { name: 'Performance (gestora)', type: 'bar', stack: 'y', color: css('--c3'), data: yk.map(function (y) { return yrs[y].perf * state.sharePerf / 100; }) }, { name: 'Administrador e distribuidor', type: 'bar', stack: 'y', color: css('--bench'), data: yk.map(function (y) { return yrs[y].adm * (100 - state.shareAdm) / 100 + yrs[y].perf * (100 - state.sharePerf) / 100; }) }] });
      var rows = F.filter(function (f) { return rev12(f); }).sort(function (a, b) { return bruto(rev12(b)) - bruto(rev12(a)); }).slice(0, 40);
      document.getElementById('g-tab').innerHTML = '<table><thead><tr><th>Produto</th><th class="num">Patrimônio</th><th class="num">Taxa adm</th><th class="num">Perf.</th><th class="num">Adm 12m</th><th class="num">Perf. 12m</th><th class="num">Gestora (est.)</th></tr></thead><tbody>' + rows.map(function (f) { var r = rev12(f); return '<tr><td><a class="fname" href="#fundo-' + f.id + '">' + esc(fundName(f)) + '<span class="fsub">' + esc(f.cat) + '</span></a></td><td class="num">' + brl(f.pl) + '</td><td class="num">' + taxa(f.adm) + '</td><td class="num">' + (f.perf ? f.perf + '%' : '—') + '</td><td class="num">' + brl(r.adm) + '</td><td class="num">' + brl(r.perf) + '</td><td class="num"><b>' + brl(gest(r)) + '</b></td></tr>'; }).join('') + '</tbody></table>';
    }
    update();
  }

  // ------------------------------------------------------------ metodologia
  function renderMetodo(idx) {
    var X = idx.excluidos, A = idx.agregados;
    var grp = {}; X.forEach(function (x) { var g = grp[x.motivo] = grp[x.motivo] || { n: 0, pl: 0, rows: [] }; g.n++; g.pl += x.pl || 0; g.rows.push(x); });
    var keys = Object.keys(grp).sort(function (a, b) { return grp[b].pl - grp[a].pl; });
    var html = '<section class="card prose"><h2>Metodologia</h2>' +
      '<h3>Quem entra</h3><p>Partimos do cadastro de fundos da CVM no formato da Resolução 175 (fundos, classes e subclasses) e pegamos as classes em funcionamento cujo gestor é um dos três CNPJs da XP Asset: XP Gestão de Recursos, XP Vista Asset Management e XP Allocation Asset Management (que também gere os ETFs Trend). A grade oficial do site da XP Asset bloqueia acesso automatizado, por isso a lista foi montada pelo gestor registrado na CVM.</p>' +
      '<h3>Previdência e fundos fechados</h3><ul><li><b>Previdência:</b> entram os fundos de previdência (FIE/FIFE, nomes com "Prev" ou "XP Seguros") geridos pela XP Asset. São exclusivos da seguradora por regra, por isso aparecem como exclusivos na CVM, mas são vendidos ao público dentro dos planos PGBL e VGBL. A taxa de carregamento e a taxa do plano não são públicas por fundo e não entram.</li><li><b>FIIs:</b> entram os FIIs listados na B3, com retorno pelo preço de mercado com proventos reinvestidos. FIIs sem negociação em bolsa ficaram de fora.</li><li><b>Fechados que ficaram de fora:</b> FIPs (cota contábil, trimestral), FIDCs (cotas sênior e subordinadas, oferta restrita), FIAGROs (informe próprio ainda não integrado) e FIFs fechados de crédito estruturado.</li></ul>' +
      '<h3>Retorno, risco e benchmark</h3><ul><li>Fundos abertos: cota diária líquida de taxas do informe diário da CVM, de janeiro de 2021 até ' + dbr(idx.ultima_data) + '. Quando a classe tem subclasses, usamos a cota da subclasse com maior patrimônio e somamos o patrimônio e os fluxos de todas.</li><li>ETFs e FIIs: preço de fechamento ajustado na B3, pelo Yahoo Finance, com correção de desdobramentos e pontos com erro.</li><li>Cada fundo tem um benchmark escolhido pelo mandato (nome, classificação e parâmetro da taxa de performance). O CDI aparece sempre ao lado. Volatilidade é anualizada pelos retornos diários; Sharpe usa o CDI como taxa livre de risco.</li></ul>' +
      '<h3>Índices usados</h3><ul>' + Object.keys(A.bench_nomes).map(function (k) { return '<li><b>' + esc(A.bench_nomes[k]) + ':</b> ' + esc(A.bench_fontes[k]) + '</li>'; }).join('') + '</ul>' +
      '<h3>Taxas e receita da gestora</h3><p>Taxas de administração e performance vêm da lâmina mensal, do extrato anual e do histórico do cadastro da CVM, usando a informação mais recente. A receita da gestora é uma estimativa; veja a aba <a href="#gestora">Receita da gestora</a> para a fórmula e os limites.</p></section>';
    html += '<section class="card"><div class="head"><div><h2>O que não foi usado e por quê</h2><p>' + X.length + ' classes ligadas a CNPJs com "XP" no nome do gestor ficaram de fora, somando ' + brl(X.reduce(function (s, x) { return s + (x.pl || 0); }, 0)) + ' de patrimônio. Abra cada grupo para ver os fundos.</p></div></div>' +
      keys.map(function (k) { var g = grp[k]; return '<details><summary>' + esc(k) + ' · ' + g.n + ' classes · ' + brl(g.pl) + '</summary><div class="scroll"><table><thead><tr><th>Nome</th><th>Tipo</th><th class="num">Patrimônio</th></tr></thead><tbody>' + g.rows.sort(function (a, b) { return (b.pl || 0) - (a.pl || 0); }).map(function (x) { return '<tr><td>' + esc(x.nome) + '<span class="fsub">CNPJ ' + esc(x.cnpj) + '</span></td><td>' + esc(x.tipo === 'FIIM' ? 'ETF' : x.tipo) + '</td><td class="num">' + brl(x.pl) + '</td></tr>'; }).join('') + '</tbody></table></div></details>'; }).join('') + '</section>';
    app.innerHTML = html;
  }

  // ------------------------------------------------------------ carteiras (CDA)
  var ACATS = ['Títulos públicos', 'Compromissadas', 'Títulos bancários', 'Crédito privado', 'Crédito estruturado', 'Cotas de fundos', 'Ações', 'BDRs', 'Exterior', 'Derivativos', 'Caixa e outros'];
  function acatColor(c) { var i = ACATS.indexOf(c); return palette()[i < 0 ? 8 : i % 9]; }
  function loadCart() { return state.cart ? Promise.resolve(state.cart) : getJSON('data/carteiras.json').then(function (d) { state.cart = d; return d; }); }
  function loadTerm() { return state.term ? Promise.resolve(state.term) : getJSON('data/termometro.json').then(function (d) { state.term = d; return d; }); }
  function fById(idx, id) { return idx.fundos.find(function (f) { return f.id === id; }); }
  function an(n) {
    return String(n || '').replace(/LETRAS FINANCEIRAS DO TESOURO/i, 'LFT').replace(/NOTAS DO TESOURO NACIONAL S[EÉ]RIE B/i, 'NTN-B').replace(/NOTAS DO TESOURO NACIONAL S[EÉ]RIE F/i, 'NTN-F').replace(/LETRAS DO TESOURO NACIONAL/i, 'LTN')
      .replace(/FUNDO DE INVESTIMENTO EM DIREITOS CREDIT[ÓO]RIOS/i, 'FIDC').replace(/FUNDO DE INVESTIMENTO (FINANCEIRO )?/i, 'FI ').replace(/ ?-? ?RESPONSABILIDADE LIMITADA| ?-? ?RESP\.? LTDA/i, '').replace(/\s{2,}/g, ' ').trim();
  }
  function trunc(s, n) { s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; }
  function chipRow(attr, opts, cur, label) { return '<div class="chips" role="group" aria-label="' + esc(label) + '">' + opts.map(function (o) { return '<button class="chip" ' + attr + '="' + esc(o[0]) + '" aria-pressed="' + (cur === o[0]) + '">' + esc(o[1]) + '</button>'; }).join('') + '</div>'; }
  function fundOptions(idx, ids, cur) {
    var fs = ids.map(function (id) { return fById(idx, id); }).filter(Boolean).sort(function (a, b) { return (b.pl || 0) - (a.pl || 0); });
    return fs.map(function (f) { return '<option value="' + f.id + '"' + (f.id === cur ? ' selected' : '') + '>' + esc(trunc(fundName(f), 70)) + ' · ' + esc(f.cat) + '</option>'; }).join('');
  }
  function narrow() { return window.innerWidth < 640; }
  function heatColors() { return [css('--neg'), css('--soft'), css('--pos')]; }
  function seqColors() { return [css('--soft'), css('--accent')]; }

  function renderCarteiras(idx) {
    app.innerHTML = '<p class="muted">Carregando carteiras…</p>';
    loadCart().then(function (C) {
      var v = state.cartView || 'consol';
      var head = '<section class="card"><div class="head"><div><h2>Carteiras ativo a ativo</h2><p>Composição mensal declarada à CVM (CDA) de ' + mlabel(C.meses[0]) + ' a ' + mlabel(C.meses[C.meses.length - 1]) + ', com ' + (C.com_cart || C.sobrep.ids).length + ' fundos. Fundos que investem em outros fundos da casa são abertos até o ativo final. A sobreposição usa ' + mlabel(C.mes_ref) + ', o último mês em que quase todos os fundos já revelaram as posições confidenciais.</p></div></div>' +
        chipRow('data-cv', [['consol', 'Toda a gestora'], ['fundo', 'Por fundo'], ['sobrep', 'Sobreposição'], ['corr', 'Correlação']], v, 'Visão') + '</section><div id="cart-body"></div>';
      app.innerHTML = head;
      app.querySelectorAll('[data-cv]').forEach(function (b) { b.addEventListener('click', function () { state.cartView = b.dataset.cv; disposeCharts(); renderCarteiras(idx); }); });
      var body = document.getElementById('cart-body');
      if (v === 'fundo') return cartFundo(idx, C, body);
      if (v === 'sobrep') return cartSobrep(idx, C, body);
      if (v === 'corr') return cartCorr(idx, C, body);
      return cartConsol(idx, C, body);
    }).catch(function (e) { app.innerHTML = '<div class="card"><h3>Não consegui carregar as carteiras</h3><p class="muted">' + esc(e.message) + '</p></div>'; });
  }

  function cartConsol(idx, C, body) {
    C = Object.assign({}, C, (C.modos && C.modos[state.prevMode]) || {});
    var M = C.meses, ir = M.indexOf(C.mes_ref);
    var tot = Object.keys(C.cat_rs).reduce(function (s, c) { return s + (C.cat_rs[c][ir] || 0); }, 0);
    var alfaTot = C.alfa_sub.reduce(function (s, x) { return s + x.alfa_rs; }, 0);
    var top = C.top_ativos.slice(0, 25);
    body.innerHTML = '<div class="kpis">' +
      kpi('Patrimônio em carteira', brl(tot), 'soma dos fundos em ' + mlabel(C.mes_ref) + ', sem dupla contagem') +
      kpi('Fundos com carteira', num(C.cobertura[ir]), 'no mês de referência') +
      kpi('Alfa somado', '<span class="' + tone(alfaTot) + '">' + brl(alfaTot) + '</span>', 'soma de peso × (retorno do ativo − benchmark do fundo) desde ' + mlabel(M[0])) +
      kpi('Maior posição', esc(trunc(top[0] && an(top[0].nome), 28)), top[0] ? 'média de ' + brl(top[0].rs_med) + ' por mês' : '') + '</div>' +
      '<div class="grid2"><section class="card"><div class="head"><div><h3>Onde o dinheiro está</h3><p>Valor de mercado por tipo de ativo, todos os fundos somados.</p></div></div><div class="chart" id="cc-cat"></div></section>' +
      '<section class="card"><div class="head"><div><h3>Retorno por tipo de ativo</h3><p>Retorno acumulado de cada tipo de ativo dentro das carteiras (média ponderada pelo peso) contra os índices.</p></div></div><div class="chart" id="cc-ret"></div></section></div>' +
      '<section class="card"><div class="head"><div><h3>As 25 maiores posições, mês a mês</h3><p>Valor somado em todos os fundos. Cor mais forte, posição maior. Passe o mouse para ver o valor.</p></div></div><div class="chart tall" id="cc-heat" style="height:640px"></div></section>' +
      '<div class="grid2"><section class="card"><div class="head"><div><h3>Alfa por tipo de ativo e categoria do fundo</h3><p>Quanto cada tipo de ativo somou ou tirou de resultado contra o benchmark de cada fundo, em reais.</p></div></div><div class="chart tall" id="cc-fa"></div></section>' +
      '<section class="card"><div class="head"><div><h3>Alfa por subcategoria</h3><p>Tipo de papel informado à CVM (debênture, LF, ação ordinária, FIDC, etc.).</p></div></div><div class="chart tall" id="cc-sub"></div></section></div>' +
      '<div class="grid2"><section class="card"><div class="head"><div><h3>Ativos que mais geraram alfa</h3><p>Em reais, somando todos os fundos.</p></div></div><div class="chart tall" id="cc-top"></div></section>' +
      '<section class="card"><div class="head"><div><h3>Ativos que mais tiraram</h3><p>Em reais, somando todos os fundos.</p></div></div><div class="chart tall" id="cc-bot"></div></section></div>' + cartNota();
    var cats = ACATS.filter(function (c) { return C.cat_rs[c]; });
    mk('cc-cat', { xAxis: { type: 'category', data: M.map(mlabel), boundaryGap: false }, yAxis: { type: 'value', axisLabel: { formatter: brlAxis } }, tooltip: { valueFormatter: brl }, legend: { top: 0 }, grid: { top: 56 },
      series: cats.map(function (c) { return { name: c, type: 'line', stack: 'a', symbol: 'none', areaStyle: { opacity: .85 }, lineStyle: { width: 0 }, color: acatColor(c), data: C.cat_rs[c] }; }),
      markLine: null });
    var rs = Object.keys(C.cat_ret).map(function (c) { return { name: c, type: 'line', symbol: 'none', color: acatColor(c), data: C.cat_ret[c] }; });
    var bc = { CDI: css('--cdi'), IBOV: css('--bench'), IMAB: css('--bench'), IFIX: css('--bench'), SPX: css('--bench'), IPCA: css('--bench') };
    Object.keys(C.bench_ret).forEach(function (b) { rs.push({ name: b, type: 'line', symbol: 'none', color: bc[b], lineStyle: { type: b === 'CDI' ? 'solid' : 'dashed', width: 1.5 }, data: C.bench_ret[b] }); });
    mk('cc-ret', { xAxis: { type: 'category', data: M.map(mlabel) }, yAxis: { type: 'value', axisLabel: { formatter: pctAxis(0) } }, tooltip: { valueFormatter: function (x) { return spct(x); } }, grid: { top: 56 }, series: rs });
    var hd = []; var mx = 0;
    top.forEach(function (a, i) { a.rs.forEach(function (x, j) { if (x) { hd.push([j, top.length - 1 - i, x]); mx = Math.max(mx, x); } }); });
    mk('cc-heat', { tooltip: { trigger: 'item', formatter: function (p) { var a = top[top.length - 1 - p.value[1]]; return '<b>' + esc(a.nome) + '</b><br>' + esc(a.cat) + '<br>' + mlabel(M[p.value[0]]) + ': ' + brl(p.value[2]); } }, grid: { top: 8, bottom: 60, left: 8, right: 8 },
      xAxis: { type: 'category', data: M.map(mlabel), splitArea: { show: false } }, yAxis: { type: 'category', data: top.map(function (a) { return trunc(an(a.nome), narrow() ? 16 : 34); }).reverse(), axisLabel: { fontSize: 10.5 } },
      visualMap: { min: 0, max: mx, calculable: false, orient: 'horizontal', left: 'center', bottom: 0, itemHeight: 140, inRange: { color: seqColors() }, textStyle: { color: css('--muted') }, formatter: function (x) { return brl(x); } },
      series: [{ type: 'heatmap', data: hd, itemStyle: { borderColor: css('--card'), borderWidth: 1 } }] });
    var fcs = [], acs = [];
    C.alfa_fcat_acat.forEach(function (r) { if (fcs.indexOf(r.fcat) < 0) fcs.push(r.fcat); if (acs.indexOf(r.cat) < 0) acs.push(r.cat); });
    acs.sort(function (a, b) { return ACATS.indexOf(a) - ACATS.indexOf(b); });
    mk('cc-fa', { tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: brl }, legend: { top: 0 }, grid: { top: 56 }, xAxis: { type: 'category', data: fcs, axisLabel: { interval: 0, rotate: 25 } }, yAxis: { type: 'value', axisLabel: { formatter: brlAxis } },
      series: acs.map(function (c) { return { name: c, type: 'bar', stack: 'x', color: acatColor(c), data: fcs.map(function (f) { var r = C.alfa_fcat_acat.find(function (x) { return x.fcat === f && x.cat === c; }); return r ? r.alfa_rs : null; }) }; }) });
    divBars('cc-sub', C.alfa_sub.slice().sort(function (a, b) { return a.alfa_rs - b.alfa_rs; }).map(function (x) { return { n: x.sub, v: x.alfa_rs }; }), brl);
    divBars('cc-top', C.alfa_ativos_top.slice(0, 15).reverse().map(function (x) { return { n: an(x.nome), v: x.alfa_rs, s: x.cat }; }), brl);
    divBars('cc-bot', C.alfa_ativos_bot.slice(0, 15).map(function (x) { return { n: an(x.nome), v: x.alfa_rs, s: x.cat }; }), brl);
  }
  function divBars(id, rows, fmt) {
    return mk(id, { grid: { left: 8, right: 30, top: 8, bottom: 8 }, tooltip: { trigger: 'item', formatter: function (p) { var r = rows[p.dataIndex]; return '<b>' + esc(r.n) + '</b>' + (r.s ? '<br>' + esc(r.s) : '') + '<br>' + fmt(r.v); } },
      xAxis: { type: 'value', splitNumber: 3, axisLabel: { formatter: function (x) { return fmt(x); } } }, yAxis: { type: 'category', data: rows.map(function (r) { return trunc(r.n, 30); }), axisLabel: { fontSize: 10.5 } },
      series: [{ type: 'bar', data: rows.map(function (r) { return { value: r.v, itemStyle: { color: r.v >= 0 ? css('--pos') : css('--neg') } }; }) }] });
  }
  function cartNota() {
    return '<section class="card prose"><h3>Como ler</h3><ul>' +
      '<li><b>Fonte:</b> composição da carteira (CDA) que todo fundo entrega à CVM todo mês. A CVM permite segurar algumas posições por até 90 dias (180 para alguns ativos); elas aparecem como "Posições confidenciais" até serem reveladas.</li>' +
      '<li><b>Peso:</b> valor de mercado do ativo / patrimônio do fundo. Vendas a descoberto, opções lançadas e valores a pagar entram com sinal negativo. Fundos da XP Asset que investem em outros fundos da casa são abertos até três níveis, na proporção da cota.</li>' +
      '<li><b>Permanência:</b> número de meses em que o ativo esteve na carteira e o peso médio ponderado pelo tempo (meses ausentes contam como zero).</li>' +
      '<li><b>Retorno do ativo:</b> preço unitário implícito (valor / quantidade, mediana entre os fundos da casa). Ações e BDRs usam o preço ajustado da B3 (com dividendos). NTN-B e NTN-F recebem o cupom no mês de pagamento. Em crédito privado e títulos bancários, meses com queda de mais de 1,5% (juros e amortização, que a CVM não detalha) ficam de fora. Compromissadas rendem CDI.</li>' +
      '<li><b>Alfa:</b> peso no fim do mês anterior × (retorno do ativo − retorno do benchmark do fundo). Em reais, multiplica pelo patrimônio. É uma decomposição aproximada: ignora operações dentro do mês, custos e taxas.</li>' +
      '<li><b>Sobreposição:</b> soma, ativo a ativo, do menor peso entre os dois fundos. Caixa, compromissadas e derivativos não entram. 100% quer dizer carteiras iguais.</li>' +
      '<li><b>Correlação:</b> retornos semanais da cota nas últimas ' + (state.cart && state.cart.corr ? state.cart.corr.semanas : 104) + ' semanas.</li></ul></section>';
  }


  // agrupar / limpar a carteira de um fundo
  var GRUPO = { 'Títulos públicos': 'Públicos', 'Compromissadas': 'Públicos', 'Títulos bancários': 'Bancários', 'Crédito privado': 'Crédito privado', 'Crédito estruturado': 'Crédito privado', 'Cotas de fundos': 'Fundos', 'Ações': 'Renda variável', 'BDRs': 'Renda variável', 'Exterior': 'Exterior', 'Derivativos': 'Derivativos', 'Caixa e outros': 'Caixa e outros' };
  var GRUPOS = ['Públicos', 'Bancários', 'Crédito privado', 'Fundos', 'Renda variável', 'Exterior', 'Derivativos', 'Caixa e outros'];
  var LIMPAR = ['Caixa e outros', 'Derivativos', 'Compromissadas'];
  function semPrazo(n) { return an(n).replace(/\s+\d{4}-\d{2}(-\d{2})?\s*$/, '').trim(); }
  function cartCtrls() {
    if (!state.cartAgr) state.cartAgr = 'ativo';
    return '<div class="controls">' + chipRow('data-agr', [['ativo', 'Ativo a ativo'], ['titulo', 'Mesmo título, prazos somados'], ['tipo', 'Tipo de ativo'], ['grupo', 'Público, bancário, privado…']], state.cartAgr, 'Agrupar') + '</div>' +
      '<div class="controls"><label class="small"><input type="checkbox" id="cx-conf"' + (state.cartHideConf ? ' checked' : '') + '> Ocultar posições confidenciais</label>' +
      '<label class="small"><input type="checkbox" id="cx-limpa"' + (state.cartLimpa ? ' checked' : '') + '> Ocultar caixa, compromissadas e derivativos</label></div>';
  }
  function bindCtrls(draw) {
    app.querySelectorAll('[data-agr]').forEach(function (b) { b.addEventListener('click', function () { state.cartAgr = b.dataset.agr; app.querySelectorAll('[data-agr]').forEach(function (x) { x.setAttribute('aria-pressed', x.dataset.agr === state.cartAgr); }); draw(); }); });
    var c1 = document.getElementById('cx-conf'), c2 = document.getElementById('cx-limpa');
    if (c1) c1.addEventListener('change', function () { state.cartHideConf = c1.checked; draw(); });
    if (c2) c2.addEventListener('change', function () { state.cartLimpa = c2.checked; draw(); });
  }
  function cartGroups(K) {
    var L = K.meses.length, mode = state.cartAgr || 'ativo';
    function zeros() { return new Array(L).fill(0); }
    function add(a, b) { for (var i = 0; i < L; i++) a[i] += b[i] || 0; }
    var conf = (K.ativos || []).filter(function (a) { return a.k && a.k.indexOf('CONFID') === 0; });
    // composição por tipo (exata, de cat_w), tirando as confidenciais se pedido
    var catw = {};
    Object.keys(K.cat_w).forEach(function (c) { catw[c] = K.cat_w[c].slice(); });
    if (state.cartHideConf) conf.forEach(function (a) { if (catw[a.cat]) for (var i = 0; i < L; i++) catw[a.cat][i] -= a.w[i] || 0; });
    if (state.cartLimpa) LIMPAR.forEach(function (c) { delete catw[c]; });
    var comp;
    if (mode === 'grupo') {
      var gw = {};
      Object.keys(catw).forEach(function (c) { var g = GRUPO[c] || 'Caixa e outros'; gw[g] = gw[g] || zeros(); add(gw[g], catw[c]); });
      comp = GRUPOS.filter(function (g) { return gw[g]; }).map(function (g, i) { return { nome: g, w: gw[g], cor: palette()[GRUPOS.indexOf(g) % 9] }; });
    } else comp = ACATS.filter(function (c) { return catw[c]; }).map(function (c) { return { nome: c, w: catw[c], cor: acatColor(c) }; });
    comp.forEach(function (x) { x.w = x.w.map(function (v) { return Math.abs(v) < 1e-6 ? 0 : +v.toFixed(5); }); });
    var rows;
    if (mode === 'tipo' || mode === 'grupo') {
      rows = comp.map(function (x) { return { nome: x.nome, cat: mode === 'grupo' ? 'grupo' : 'tipo de ativo', w: x.w, n: 1 }; });
    } else {
      var src = K.ativos.filter(function (a) { return !(state.cartHideConf && a.k && a.k.indexOf('CONFID') === 0) && !(state.cartLimpa && LIMPAR.indexOf(a.cat) >= 0); });
      if (mode === 'titulo') {
        var m = {}, ord = [];
        src.forEach(function (a) { var key = (a.k && a.k.indexOf('CONFID') === 0 ? a.nome : semPrazo(a.nome)) + '|' + a.cat; if (!m[key]) { m[key] = { nome: a.k && a.k.indexOf('CONFID') === 0 ? a.nome : semPrazo(a.nome), cat: a.cat, sub: a.sub, w: zeros(), n: 0 }; ord.push(key); } add(m[key].w, a.w); m[key].n++; });
        rows = ord.map(function (k) { return m[k]; });
      } else rows = src.map(function (a) { return { nome: a.nome, cat: a.cat, sub: a.sub, w: a.w, n: 1 }; });
    }
    rows.forEach(function (r) { r.s = r.w.reduce(function (s, v) { return s + Math.abs(v || 0); }, 0); });
    rows.sort(function (a, b) { return b.s - a.s; });
    return { comp: comp, rows: rows };
  }

  function cartFundo(idx, C, body) {
    var ids = C.com_cart || C.sobrep.ids;
    if (!state.cartFund || ids.indexOf(state.cartFund) < 0) state.cartFund = ids.map(function (i) { return fById(idx, i); }).filter(Boolean).sort(function (a, b) { return (b.pl || 0) - (a.pl || 0); })[0].id;
    body.innerHTML = '<section class="card"><div class="controls"><label class="small muted" for="cf-sel">Fundo</label><select id="cf-sel" style="flex:1;min-width:0">' + fundOptions(idx, ids, state.cartFund) + '</select></div></section><div id="cf-body"><p class="muted">Carregando…</p></div>';
    document.getElementById('cf-sel').addEventListener('change', function (e) { state.cartFund = e.target.value; disposeCharts(); cartFundo(idx, C, body); });
    loadFund(state.cartFund).then(function (f) {
      var K = f.cart, el = document.getElementById('cf-body');
      if (!K) { el.innerHTML = '<p class="muted">Sem carteira na CVM para este fundo.</p>'; return; }
      var M = K.meses, L = M.length;
      var perm = K.perm.slice(0, 40);
      el.innerHTML = '<div class="kpis">' +
        kpi('Ativos na carteira', num(K.n_ativos[L - 1]), 'em ' + mlabel(M[L - 1]) + ' · média de ' + num(K.n_ativos.reduce(function (s, x) { return s + x; }, 0) / L)) +
        kpi('Alfa estimado', '<span class="' + tone(K.alfa_total) + '">' + pp(K.alfa_total) + '</span>', 'soma mensal contra ' + esc(f.bench_nome || f.bench)) +
        kpi('Retorno explicado', spct(K.contrib_total), 'soma de peso × retorno dos ativos') +
        kpi('Ativos com preço', pct(K.cobertura_preco, 0), 'do peso médio teve retorno calculável') + '</div>' +
        '<p class="small"><a href="#fundo-' + f.id + '">Ver retorno, taxas e receita deste fundo →</a></p>' +
        '<div class="grid2"><section class="card"><div class="head"><div><h3>Composição por tipo de ativo</h3><p>Peso de cada tipo no patrimônio, mês a mês.</p></div></div><div class="chart" id="cf-cat"></div></section>' +
        '<section class="card"><div class="head"><div><h3>Retorno por tipo de ativo contra o benchmark</h3><p>Acumulado desde ' + mlabel(M[0]) + '. Linha tracejada: ' + esc(f.bench_nome || f.bench) + '.</p></div></div><div class="chart" id="cf-ret"></div></section></div>' +
        '<section class="card"><div class="head"><div><h3>Ativo a ativo, mês a mês</h3><p id="cf-heat-sub">Peso das 30 posições mais relevantes. Vazio quer dizer que o ativo não estava na carteira.</p></div></div>' + cartCtrls() + '<div class="chart" id="cf-heat" style="height:720px"></div></section>' +
        '<div class="grid2"><section class="card"><div class="head"><div><h3>O que passa mais tempo no fundo</h3><p>Cada ponto é um ativo: meses na carteira contra o peso médio ponderado pelo tempo.</p></div></div><div class="chart" id="cf-perm"></div></section>' +
        '<section class="card"><div class="head"><div><h3>Alfa por tipo de ativo</h3><p>Pontos percentuais contra o benchmark, somados no período.</p></div></div><div class="chart short" id="cf-acat"></div><h3>Alfa por subcategoria</h3><div class="chart short" id="cf-asub"></div></section></div>' +
        '<div class="grid2"><section class="card"><div class="head"><div><h3>Ativos que mais ajudaram</h3></div></div><div class="chart" id="cf-top"></div></section>' +
        '<section class="card"><div class="head"><div><h3>Ativos que mais atrapalharam</h3></div></div><div class="chart" id="cf-bot"></div></section></div>' +
        '<section class="card"><div class="head"><div><h3>Ranking de permanência</h3><p>Ordenado pelo peso médio ponderado pelo tempo.</p></div></div><div class="scroll"><table><thead><tr><th>Ativo</th><th>Tipo</th><th class="num">Meses</th><th class="num">Peso médio</th><th class="num">Peso máximo</th></tr></thead><tbody>' +
        perm.map(function (p) { return '<tr><td>' + esc(an(p.nome)) + '</td><td>' + esc(p.cat) + '</td><td class="num">' + p.meses + ' de ' + p.de + '</td><td class="num">' + pct(p.wmed) + '</td><td class="num">' + pct(p.wmax) + '</td></tr>'; }).join('') + '</tbody></table></div></section>' + cartNota();
      var rs = Object.keys(K.cat_ret).map(function (c) { return { name: c, type: 'line', symbol: 'none', color: acatColor(c), data: K.cat_ret[c] }; });
      rs.push({ name: f.bench_nome || f.bench, type: 'line', symbol: 'none', color: css('--bench'), lineStyle: { type: 'dashed', width: 2 }, data: K.bench_ret });
      if (f.bench !== 'CDI') rs.push({ name: 'CDI', type: 'line', symbol: 'none', color: css('--cdi'), lineStyle: { width: 1.5 }, data: K.cdi_ret });
      mk('cf-ret', { xAxis: { type: 'category', data: M.map(mlabel) }, yAxis: { type: 'value', axisLabel: { formatter: pctAxis(0) } }, tooltip: { valueFormatter: function (x) { return spct(x); } }, grid: { top: 56 }, series: rs });
      function drawCF() {
        state.charts = state.charts.filter(function (c) { if (c._cf) { c.dispose(); return false; } return true; });
        var g = cartGroups(K), cc = mk('cf-cat', { xAxis: { type: 'category', data: M.map(mlabel), boundaryGap: false }, yAxis: { type: 'value', axisLabel: { formatter: pctAxis(0) } }, tooltip: { valueFormatter: function (x) { return pct(x); } }, grid: { top: 56 },
          series: g.comp.map(function (x) { return { name: x.nome, type: 'line', stack: 'a', symbol: 'none', areaStyle: { opacity: .85 }, lineStyle: { width: 0 }, color: x.cor, data: x.w }; }) });
        var A = g.rows.slice(0, 30), hd = [], mx = 0, mn = 0;
        A.forEach(function (a, i) { a.w.forEach(function (x, j) { if (Math.abs(x) > 1e-5) { hd.push([j, A.length - 1 - i, x]); mx = Math.max(mx, x); mn = Math.min(mn, x); } }); });
        document.getElementById('cf-heat').style.height = Math.max(260, A.length * 22 + 90) + 'px';
        document.getElementById('cf-heat-sub').textContent = (state.cartAgr === 'ativo' ? 'Peso das ' + A.length + ' posições mais relevantes' : 'Peso de ' + A.length + ' grupos') + '. Vazio quer dizer que não estava na carteira.';
        var hc = mk('cf-heat', { tooltip: { trigger: 'item', formatter: function (p) { var a = A[A.length - 1 - p.value[1]]; return '<b>' + esc(an(a.nome)) + '</b><br>' + esc(a.cat || '') + (a.sub ? ' · ' + esc(a.sub) : '') + (a.n > 1 ? '<br>' + a.n + ' ativos somados' : '') + '<br>' + mlabel(M[p.value[0]]) + ': ' + pct(p.value[2], 2) + ' do patrimônio'; } }, grid: { top: 8, bottom: 60, left: 8, right: 8 },
          xAxis: { type: 'category', data: M.map(mlabel) }, yAxis: { type: 'category', data: A.map(function (a) { return trunc(an(a.nome) + (a.n > 1 ? ' (' + a.n + ')' : ''), narrow() ? 16 : 34); }).reverse(), axisLabel: { fontSize: 10.5 } },
          visualMap: { min: mn < 0 ? -mx : 0, max: mx || 0.01, orient: 'horizontal', left: 'center', bottom: 0, itemHeight: 140, inRange: { color: mn < 0 ? heatColors() : seqColors() }, textStyle: { color: css('--muted') }, formatter: function (x) { return pct(x, 0); } },
          series: [{ type: 'heatmap', data: hd, itemStyle: { borderColor: css('--card'), borderWidth: 1 } }] });
        [cc, hc].forEach(function (c) { if (c) c._cf = true; });
      }
      bindCtrls(drawCF);
      drawCF();
      var pc = ACATS.filter(function (c) { return K.perm.some(function (p) { return p.cat === c; }); });
      mk('cf-perm', { tooltip: { trigger: 'item', formatter: function (p) { return '<b>' + esc(p.data.n) + '</b><br>' + p.value[0] + ' meses · peso médio ' + pct(p.value[1], 2) + ' · máximo ' + pct(p.data.mx, 1); } }, grid: { top: 56, bottom: 30 }, legend: { top: 0 },
        xAxis: { type: 'value', name: 'meses na carteira', nameLocation: 'middle', nameGap: 26, nameTextStyle: { color: css('--muted') }, max: L }, yAxis: { type: 'log', axisLabel: { formatter: pctAxis(1) } },
        series: pc.map(function (c) { return { name: c, type: 'scatter', color: acatColor(c), symbolSize: 9, itemStyle: { opacity: .8 }, data: K.perm.filter(function (p) { return p.cat === c && p.wmed > 0; }).map(function (p) { return { value: [p.meses, Math.max(p.wmed, 1e-5)], n: p.nome, mx: p.wmax }; }) }; }) });
      function srt(a) { return a.filter(function (x) { return x.alfa != null; }).sort(function (x, y) { return x.alfa - y.alfa; }); }
      divBars('cf-acat', srt(K.alfa_cat).map(function (x) { return { n: x.nome, v: x.alfa, s: 'peso médio ' + pct(x.peso) + ' · contribuição ' + spct(x.contrib) }; }), function (x) { return pp(x); });
      divBars('cf-asub', srt(K.alfa_sub).slice(-10).map(function (x) { return { n: x.nome, v: x.alfa, s: 'peso médio ' + pct(x.peso) + ' · contribuição ' + spct(x.contrib) }; }), function (x) { return pp(x); });
      function topBot(id, rows, empty) {
        if (!rows.length) { document.getElementById(id).outerHTML = '<p class="muted small">' + empty + '</p>'; return; }
        divBars(id, rows.map(function (x) { return { n: an(x.nome), v: x.alfa, s: x.cat + ' · contribuição ' + spct(x.contrib) }; }), function (x) { return pp(x, 2); });
      }
      topBot('cf-top', K.alfa_top.filter(function (x) { return x.alfa > 0.00005; }).slice(0, 12).reverse(), 'Nenhum ativo gerou alfa relevante.');
      topBot('cf-bot', K.alfa_bot.filter(function (x) { return x.alfa < -0.00005; }).slice(0, 12), 'Nenhum ativo tirou resultado relevante contra o benchmark.');
    });
  }

  function subsetIds(idx, ids, cat, n) {
    return ids.map(function (i, k) { return { f: fById(idx, i), k: k }; }).filter(function (x) { return x.f && (cat === 'Todas' || x.f.cat === cat); }).sort(function (a, b) { return (b.f.pl || 0) - (a.f.pl || 0); }).slice(0, n);
  }
  function catSelect(idx, ids, cur, id) {
    var cats = CATS.filter(function (c) { return ids.some(function (i) { var f = fById(idx, i); return f && f.cat === c; }); });
    return '<select id="' + id + '" aria-label="Categoria"><option value="Todas">Todas as categorias</option>' + cats.map(function (c) { return '<option' + (cur === c ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select>';
  }
  function matrixChart(elId, sub, getV, mn, mx, colors, fmt) {
    var nw = narrow(), names = sub.map(function (x) { return trunc(fundName(x.f), nw ? 12 : 26); }), hd = [];
    sub.forEach(function (a, i) { sub.forEach(function (b, j) { var v = getV(a.k, b.k); if (v != null) hd.push([j, sub.length - 1 - i, v]); }); });
    var c = mk(elId, { tooltip: { trigger: 'item', formatter: function (p) { var a = sub[sub.length - 1 - p.value[1]].f, b = sub[p.value[0]].f; return esc(fundName(a)) + '<br>× ' + esc(fundName(b)) + '<br><b>' + fmt(p.value[2]) + '</b>'; } },
      grid: { top: 8, bottom: 60, left: 8, right: 8 }, xAxis: { type: 'category', data: names, axisLabel: { show: !nw, rotate: 60, fontSize: 9.5, interval: 0 } }, yAxis: { type: 'category', data: names.slice().reverse(), axisLabel: { fontSize: 9.5, interval: 0 } },
      visualMap: { min: mn, max: mx, orient: 'horizontal', left: 'center', bottom: 0, itemHeight: 140, inRange: { color: colors }, textStyle: { color: css('--muted') }, formatter: function (x) { return fmt(x); } },
      series: [{ type: 'heatmap', data: hd }] });
    if (c) c.on('click', function (p) { var a = sub[sub.length - 1 - p.value[1]].f, b = sub[p.value[0]].f; state.pairA = a.id; state.pairB = b.id; var s = document.getElementById('pair') || document.getElementById('cpair'); if (s) { s.dispatchEvent(new Event('refresh')); s.scrollIntoView({ behavior: 'smooth', block: 'start' }); } });
    return c;
  }

  function cartSobrep(idx, C, body) {
    var S = C.sobrep, ids = S.ids, cat = state.sobCat || 'Todas';
    var sub = subsetIds(idx, ids, cat, narrow() ? 20 : 35);
    var pairs = [];
    for (var i = 0; i < ids.length; i++) for (var j = i + 1; j < ids.length; j++) { var v = S.m[i][j]; if (v >= 300) pairs.push([i, j, v]); }
    var fa = fById(idx, ids[0]);
    var nTotal = pairs.length;
    var inCat = pairs.filter(function (p) { var a = fById(idx, ids[p[0]]), b = fById(idx, ids[p[1]]); return a && b && (cat === 'Todas' || a.cat === cat || b.cat === cat); });
    // grupos de fundos com praticamente a mesma carteira (95% ou mais), por componentes conexos
    var par = ids.map(function (_, k) { return k; });
    function root(k) { while (par[k] !== k) { par[k] = par[par[k]]; k = par[k]; } return k; }
    pairs.forEach(function (p) { if (p[2] >= 950) par[root(p[0])] = root(p[1]); });
    var grupos = {}; ids.forEach(function (_, k) { var r = root(k); (grupos[r] = grupos[r] || []).push(k); });
    var gl = Object.keys(grupos).map(function (r) { return grupos[r]; }).filter(function (g) { return g.length > 1 && g.some(function (k) { var f = fById(idx, ids[k]); return f && (cat === 'Todas' || f.cat === cat); }); })
      .sort(function (a, b) { return b.length - a.length; });
    var nIg = gl.reduce(function (s, g) { return s + g.length; }, 0);
    var big = inCat.filter(function (p) { return root(p[0]) !== root(p[1]); }).sort(function (a, b) { return b[2] - a[2]; });
    body.innerHTML = '<section class="card"><div class="head"><div><h3>Mapa de sobreposição</h3><p>Quanto da carteira de um fundo também está no outro, em ' + mlabel(C.mes_ref) + '. Mostra os ' + (narrow() ? 20 : 35) + ' maiores fundos do filtro. Clique numa célula para ver os ativos em comum.</p></div>' + catSelect(idx, ids, cat, 'sob-cat') + '</div><div class="chart" id="sob-heat" style="height:min(900px,calc(100vw + 120px))"></div></section>' +
      '<section class="card" id="pair"></section>' +
      '<section class="card"><div class="head"><div><h3>Pares mais parecidos</h3><p>' + num(inCat.length) + ' pares de fundos' + (cat === 'Todas' ? '' : ' de ' + esc(cat)) + ' têm 30% ou mais da carteira em comum. Para fundos que ainda tinham muitas posições confidenciais em ' + mlabel(C.mes_ref) + ', usamos a carteira mais recente sem esse problema (até 6 meses antes). Fundos com carteiras praticamente iguais (95% ou mais) foram juntados em grupos, logo abaixo; a tabela mostra pares de fundos que não são cópias um do outro.</p></div></div><div class="scroll"><table><thead><tr><th>Fundo A</th><th>Fundo B</th><th class="num">Em comum</th></tr></thead><tbody>' +
      big.slice(0, 30).map(function (p) { var a = fById(idx, ids[p[0]]), b = fById(idx, ids[p[1]]); return '<tr><td><a class="fname" href="#fundo-' + a.id + '">' + esc(fundName(a)) + '</a><span class="fsub">' + esc(a.cat) + '</span></td><td><a class="fname" href="#fundo-' + b.id + '">' + esc(fundName(b)) + '</a><span class="fsub">' + esc(b.cat) + '</span></td><td class="num">' + pct(p[2] / 1000, 0) + '</td></tr>'; }).join('') + '</tbody></table></div></section>' + 
      '<section class="card"><div class="head"><div><h3>Grupos com a mesma carteira</h3><p>' + gl.length + ' grupos somando ' + nIg + ' fundos têm 95% ou mais da carteira em comum entre si. Normalmente são a mesma estratégia vendida em canais ou plataformas diferentes, ou fundos que investem no mesmo fundo da casa.</p></div></div>' +
      gl.slice(0, 25).map(function (g) { var fs = g.map(function (k) { return fById(idx, ids[k]); }).filter(Boolean).sort(function (a, b) { return (b.pl || 0) - (a.pl || 0); }); var pl = fs.reduce(function (s, f) { return s + (f.pl || 0); }, 0);
        return '<details><summary>' + esc(trunc(fundName(fs[0]), 60)) + ' e mais ' + (fs.length - 1) + ' · ' + brl(pl) + '</summary><ul class="small">' + fs.map(function (f) { return '<li><a href="#fundo-' + f.id + '">' + esc(fundName(f)) + '</a> · ' + esc(f.cat) + ' · ' + brl(f.pl) + '</li>'; }).join('') + '</ul></details>'; }).join('') + '</section>' + cartNota();
    document.getElementById('sob-cat').addEventListener('change', function (e) { state.sobCat = e.target.value; disposeCharts(); cartSobrep(idx, C, body); });
    matrixChart('sob-heat', sub, function (a, b) { return S.m[a][b] / 1000; }, 0, 1, seqColors(), function (x) { return pct(x, 0); });
    if (!state.pairA || ids.indexOf(state.pairA) < 0) { var bp = big[0]; state.pairA = bp ? ids[bp[0]] : sub[0] && sub[0].f.id; state.pairB = bp ? ids[bp[1]] : sub[1] && sub[1].f.id; }
    var pel = document.getElementById('pair');
    function drawPair() {
      var ia = ids.indexOf(state.pairA), ib = ids.indexOf(state.pairB);
      var opts = function (cur) { return fundOptions(idx, ids, cur); };
      var html = '<div class="head"><div><h3>Comparar dois fundos</h3><p>Sobreposição, ativos em comum e o que só um dos dois tem.</p></div></div><div class="controls"><select id="pa" style="flex:1;min-width:0">' + opts(state.pairA) + '</select><select id="pb" style="flex:1;min-width:0">' + opts(state.pairB) + '</select></div>';
      if (ia >= 0 && ib >= 0) {
        var simA = ids.map(function (_, k) { return [k, S.m[ia][k]]; }).filter(function (x) { return x[0] !== ia; }).sort(function (x, y) { return y[1] - x[1]; }).slice(0, 5);
        html += '<div class="kpis"><div class="kpi"><span class="l">Em comum</span><span class="v">' + pct(S.m[ia][ib] / 1000, 0) + '</span><span class="n">soma dos menores pesos' + (S.mes ? ' · carteiras de ' + mlabel(S.mes[ia]) + (S.mes[ib] !== S.mes[ia] ? ' e ' + mlabel(S.mes[ib]) : '') : '') + '</span></div></div>' +
          '<div class="controls">' + chipRow('data-pagr', [['ativo', 'Ativo a ativo'], ['titulo', 'Mesmo título, prazos somados'], ['tipo', 'Tipo de ativo'], ['grupo', 'Público, bancário, privado…']], state.pairAgr || 'ativo', 'Agrupar') + '</div><div id="pair-det"><p class="muted small">Carregando as carteiras…</p></div>' +
          '<p class="small muted">Mais parecidos com A: ' + simA.map(function (x) { var f = fById(idx, ids[x[0]]); return f ? esc(trunc(fundName(f), 40)) + ' (' + pct(x[1] / 1000, 0) + ')' : ''; }).join(' · ') + '</p>';
      }
      pel.innerHTML = html;
      document.getElementById('pa').addEventListener('change', function (e) { state.pairA = e.target.value; drawPair(); });
      document.getElementById('pb').addEventListener('change', function (e) { state.pairB = e.target.value; drawPair(); });
      if (ia < 0 || ib < 0) return;
      pel.querySelectorAll('[data-pagr]').forEach(function (b) { b.addEventListener('click', function () { state.pairAgr = b.dataset.pagr; pel.querySelectorAll('[data-pagr]').forEach(function (x) { x.setAttribute('aria-pressed', x.dataset.pagr === state.pairAgr); }); detalhe(); }); });
      var fa, fb, A0 = state.pairA, B0 = state.pairB;
      Promise.all([loadFund(A0), loadFund(B0)]).then(function (r) { if (state.pairA !== A0 || state.pairB !== B0) return; fa = r[0]; fb = r[1]; detalhe(); });
      function pesos(f, mes) {
        // mesma regra da sobreposição: sem caixa, compromissadas, derivativos e confidenciais; renormalizado
        var K = f.cart, out = {}; if (!K) return out;
        var t = K.meses.indexOf(mes); if (t < 0) t = K.meses.length - 1;
        var tot = 0;
        K.ativos.forEach(function (a) { var w = a.w[t] || 0; if (w > 0 && LIMPAR.indexOf(a.cat) < 0 && !(a.k && a.k.indexOf('CONFID') === 0)) { out[a.k] = { nome: a.nome, cat: a.cat, sub: a.sub, w: w }; tot += w; } });
        Object.keys(out).forEach(function (k) { out[k].w /= tot || 1; });
        return out;
      }
      function chave(a, mode) { return mode === 'titulo' ? semPrazo(a.nome) + '|' + a.cat : mode === 'tipo' ? a.cat : mode === 'grupo' ? (GRUPO[a.cat] || 'Caixa e outros') : null; }
      function detalhe() {
        var el = document.getElementById('pair-det'); if (!el || !fa || !fb) return;
        var mode = state.pairAgr || 'ativo';
        var pa = pesos(fa, S.mes ? S.mes[ia] : null), pb = pesos(fb, S.mes ? S.mes[ib] : null);
        var keys = {}; Object.keys(pa).concat(Object.keys(pb)).forEach(function (k) { keys[k] = 1; });
        var G = {};
        Object.keys(keys).forEach(function (k) {
          var a = pa[k] || pb[k], g = mode === 'ativo' ? k : chave(a, mode);
          var x = G[g] = G[g] || { nome: mode === 'ativo' ? an(a.nome) : mode === 'titulo' ? semPrazo(a.nome) : g, cat: a.cat, a: 0, b: 0, c: 0, n: 0 };
          var wa = pa[k] ? pa[k].w : 0, wb = pb[k] ? pb[k].w : 0;
          x.a += wa; x.b += wb; x.c += Math.min(wa, wb); x.n++;
        });
        var rows = Object.keys(G).map(function (g) { return G[g]; });
        if (mode !== 'ativo') rows.forEach(function (x) { x.c = Math.min(x.a, x.b); });
        var com = rows.filter(function (x) { return x.c > 5e-5; }).sort(function (x, y) { return y.c - x.c; });
        var soA = rows.filter(function (x) { return x.a - x.c > 5e-5; }).map(function (x) { return { nome: x.nome, cat: x.cat, w: x.a - x.c, n: x.n }; }).sort(function (x, y) { return y.w - x.w; });
        var soB = rows.filter(function (x) { return x.b - x.c > 5e-5; }).map(function (x) { return { nome: x.nome, cat: x.cat, w: x.b - x.c, n: x.n }; }).sort(function (x, y) { return y.w - x.w; });
        var agr = mode !== 'ativo';
        function nm(x) { return esc(x.nome) + (agr && x.n > 1 ? ' <span class="muted">(' + x.n + ' ativos)</span>' : '') + (mode === 'ativo' || mode === 'titulo' ? '<span class="fsub">' + esc(x.cat || '') + '</span>' : ''); }
        var sa = soA.reduce(function (s, x) { return s + x.w; }, 0), sb = soB.reduce(function (s, x) { return s + x.w; }, 0);
        function lista(t, rs, tot, aberto) { return '<details' + (aberto ? ' open' : '') + '><summary>' + t + ' · ' + rs.length + ' ' + (agr ? (rs.length === 1 ? 'grupo' : 'grupos') : (rs.length === 1 ? 'ativo' : 'ativos')) + ' · ' + pct(tot, 0) + ' da carteira</summary><div class="scroll" style="max-height:420px;overflow-y:auto"><table><thead><tr><th>' + (agr ? 'Grupo' : 'Ativo') + '</th><th class="num">Peso</th></tr></thead><tbody>' + rs.map(function (x) { return '<tr><td>' + nm(x) + '</td><td class="num">' + pct(x.w) + '</td></tr>'; }).join('') + '</tbody></table></div></details>'; }
        el.innerHTML = '<details open><summary>Em comum · ' + com.length + ' ' + (agr ? (com.length === 1 ? 'grupo' : 'grupos') : (com.length === 1 ? 'ativo' : 'ativos')) + '</summary><div class="scroll" style="max-height:480px;overflow-y:auto"><table><thead><tr><th>' + (agr ? 'Grupo' : 'Ativo em comum') + '</th><th class="num">Peso em A</th><th class="num">Peso em B</th><th class="num">Em comum</th></tr></thead><tbody>' +
          (com.length ? com.map(function (x) { return '<tr><td>' + nm(x) + '</td><td class="num">' + pct(x.a) + '</td><td class="num">' + pct(x.b) + '</td><td class="num">' + pct(x.c) + '</td></tr>'; }).join('') : '<tr><td colspan="4" class="muted">Nada em comum.</td></tr>') + '</tbody></table></div></details>' +
          lista('Só em A: ' + esc(trunc(fundName(fa), 40)), soA, sa, false) + lista('Só em B: ' + esc(trunc(fundName(fb), 40)), soB, sb, false) +
          '<p class="small muted">Pesos sem caixa, compromissadas, derivativos e posições confidenciais, como no mapa. ' + (agr ? 'Agrupado, "em comum" é o menor peso de cada grupo: LFTs de vencimentos diferentes, por exemplo, passam a contar como o mesmo título. Por isso pode ser maior que a sobreposição ativo a ativo do topo.' : '') + '</p>';
      }
    }
    pel.addEventListener('refresh', drawPair);
    drawPair();
  }

  function cartCorr(idx, C, body) {
    var R = C.corr, ids = R.ids, cat = state.corCat || 'Todas';
    var sub = subsetIds(idx, ids, cat, narrow() ? 20 : 35);
    var ordem = {}; ids.forEach(function (id, k) { ordem[id] = k; });
    sub.sort(function (a, b) { return a.k - b.k; });
    var pairs = [];
    for (var i = 0; i < ids.length; i++) for (var j = i + 1; j < ids.length; j++) { var a = fById(idx, ids[i]), b = fById(idx, ids[j]); if (a && b && (cat === 'Todas' || (a.cat === cat && b.cat === cat))) pairs.push([i, j, R.m[i][j]]); }
    pairs.sort(function (x, y) { return x[2] - y[2]; });
    var S = C.sobrep, so = {}; S.ids.forEach(function (id, k) { so[id] = k; });
    function difer(p) { var a = ids[p[0]], b = ids[p[1]]; if (so[a] != null && so[b] != null) return S.m[so[a]][so[b]] < 500; var na = shortName(fById(idx, a).nome), nb = shortName(fById(idx, b).nome); return na.split(' ').slice(0, 2).join(' ') !== nb.split(' ').slice(0, 2).join(' '); }
    var neg = pairs.filter(function (p) { return p[2] < 0; }), pos = pairs.filter(function (p) { return p[2] > 0 && difer(p); }).reverse();
    function rowHtml(p) { var a = fById(idx, ids[p[0]]), b = fById(idx, ids[p[1]]); return '<tr data-cp="' + a.id + ',' + b.id + '" style="cursor:pointer" title="Clique para comparar"><td><span class="fname">' + esc(trunc(fundName(a), 50)) + '</span><span class="fsub">' + esc(a.cat) + ' · <a href="#fundo-' + a.id + '" title="Abrir a página do fundo">página</a></span></td><td><span class="fname">' + esc(trunc(fundName(b), 50)) + '</span><span class="fsub">' + esc(b.cat) + ' · <a href="#fundo-' + b.id + '" title="Abrir a página do fundo">página</a></span></td><td class="num">' + (p[2] / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '</td></tr>'; }
    function tab(t, rows, id) { return '<section class="card"><div class="head"><div><h3>' + t + '</h3><p>' + num(rows.length) + ' pares. Role a lista para ver mais.</p></div></div><div class="scroll" id="' + id + '" style="max-height:560px;overflow-y:auto"><table><thead><tr><th>Fundo A</th><th>Fundo B</th><th class="num">Correlação</th></tr></thead><tbody></tbody></table><p class="small muted" style="padding:8px" data-fim></p></div></section>'; }
    function infinite(id, rows) {
      var box = document.getElementById(id), tb = box.querySelector('tbody'), fim = box.querySelector('[data-fim]'), n = 0;
      function more() { if (n >= rows.length) return; var h = ''; rows.slice(n, n + 25).forEach(function (p) { h += rowHtml(p); }); n = Math.min(rows.length, n + 25); tb.insertAdjacentHTML('beforeend', h); fim.textContent = n < rows.length ? 'Mostrando ' + num(n) + ' de ' + num(rows.length) + '…' : (rows.length ? 'Fim da lista.' : 'Nenhum par.'); }
      box.addEventListener('click', function (e) { if (e.target.closest('a')) return; var tr = e.target.closest('[data-cp]'); if (!tr) return; var p = tr.dataset.cp.split(','); state.pairA = p[0]; state.pairB = p[1]; drawCPair(); document.getElementById('cpair').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
      box.addEventListener('scroll', function () { if (box.scrollTop + box.clientHeight > box.scrollHeight - 120) more(); });
      more(); more();
    }
    body.innerHTML = '<section class="card"><div class="head"><div><h3>Correlação entre fundos</h3><p>Retornos semanais das cotas nas últimas ' + R.semanas + ' semanas. Fundos parecidos ficam lado a lado (agrupamento hierárquico). Verde: andam juntos. Vermelho: andam em direções opostas. Mostra os ' + (narrow() ? 20 : 35) + ' maiores fundos do filtro.</p></div>' + catSelect(idx, ids, cat, 'cor-cat') + '</div><div class="chart" id="cor-heat" style="height:min(900px,calc(100vw + 120px))"></div></section>' +
      '<section class="card"><div class="head"><div><h3>Todas as correlações contra o tamanho</h3><p>Cada ponto é um par de fundos (' + num(pairs.length) + ' pares). X: correlação. Y: patrimônio, em escala log. Cores separam pares da mesma categoria e de categorias diferentes.</p></div>' + chipRow('data-ysc', [['soma', 'Soma dos dois patrimônios'], ['menor', 'Patrimônio do menor']], state.corY || 'soma', 'Eixo Y') + '</div><div class="chart tall" id="cor-sc"></div></section>' +
      '<section class="card" id="cpair"></section>' +
      '<p class="small muted">À esquerda, pares com correlação positiva e menos de 50% da carteira em comum (estratégias que parecem distintas e, na prática, se mexem igual), do maior para o menor. À direita, todos os pares com correlação negativa, do mais negativo para o menos.</p><div class="grid2">' + tab('Andam juntos com carteiras diferentes', pos, 'cor-pos') + tab('Pares que mais se compensam', neg, 'cor-neg') + '</div>' + cartNota();
    document.getElementById('cor-cat').addEventListener('change', function (e) { state.corCat = e.target.value; disposeCharts(); cartCorr(idx, C, body); });
    infinite('cor-pos', pos); infinite('cor-neg', neg);
    // comparação de dois fundos: clique no mapa, na dispersão ou numa linha das listas
    var cpel = document.getElementById('cpair');
    if (!state.pairA || ids.indexOf(state.pairA) < 0 || ids.indexOf(state.pairB) < 0) { var p0 = pos[0] || pairs[0]; if (p0) { state.pairA = ids[p0[0]]; state.pairB = ids[p0[1]]; } }
    function drawCPair() {
      state.charts = state.charts.filter(function (c) { if (c._cp) { c.dispose(); return false; } return true; });
      var ia = ids.indexOf(state.pairA), ib = ids.indexOf(state.pairB);
      var opts = function (cur) { return fundOptions(idx, ids, cur); };
      var so_ = (so[state.pairA] != null && so[state.pairB] != null) ? S.m[so[state.pairA]][so[state.pairB]] / 1000 : null;
      cpel.innerHTML = '<div class="head"><div><h3>Comparar dois fundos</h3><p>Escolha aqui ou clique numa célula do mapa, num ponto da dispersão ou numa linha das listas.</p></div></div>' +
        '<div class="controls"><select id="cpa" style="flex:1;min-width:0">' + opts(state.pairA) + '</select><select id="cpb" style="flex:1;min-width:0">' + opts(state.pairB) + '</select></div>' +
        (ia >= 0 && ib >= 0 ? '<div class="kpis">' + kpi('Correlação', (R.m[ia][ib] / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), R.semanas + ' semanas') +
          kpi('Carteira em comum', so_ == null ? '—' : pct(so_, 0), so_ == null ? 'sem carteira comparável' : '<a href="#" id="cp-sob">ver ativos em comum</a>') + '<div class="kpi" id="cp-k3"></div></div>' +
          '<div class="chart" id="cp-ch"></div><div class="chart short" id="cp-rc"></div>' : '<p class="muted">Escolha dois fundos com correlação calculada.</p>');
      document.getElementById('cpa').addEventListener('change', function (e) { state.pairA = e.target.value; drawCPair(); });
      document.getElementById('cpb').addEventListener('change', function (e) { state.pairB = e.target.value; drawCPair(); });
      var lk = document.getElementById('cp-sob'); if (lk) lk.addEventListener('click', function (e) { e.preventDefault(); state.cartView = 'sobrep'; disposeCharts(); renderCarteiras(idx); });
      if (ia < 0 || ib < 0) return;
      var A0 = state.pairA, B0 = state.pairB;
      Promise.all([loadFund(A0), loadFund(B0)]).then(function (r) {
        if (state.pairA !== A0 || state.pairB !== B0) return;
        function semanal(f) { var o = {}; f.s.d.forEach(function (d, i) { var dt = new Date(d + 'T12:00:00'); var fri = new Date(dt); fri.setDate(dt.getDate() + ((5 - dt.getDay() + 7) % 7)); o[fri.toISOString().slice(0, 10)] = f.s.cota[i]; }); return o; }
        var wa = semanal(r[0]), wb = semanal(r[1]);
        var ds = Object.keys(wa).filter(function (d) { return wb[d] != null && wa[d] != null; }).sort().slice(-(R.semanas + 1));
        if (ds.length < 10) return;
        var a0 = wa[ds[0]], b0 = wb[ds[0]];
        var c1 = mk('cp-ch', { xAxis: { type: 'category', data: ds.map(dbr) }, yAxis: { type: 'value', scale: true }, tooltip: { valueFormatter: function (x) { return x == null ? '—' : x.toFixed(1); } }, grid: { top: 40 },
          series: [{ name: trunc(fundName(r[0]), 40), type: 'line', symbol: 'none', color: css('--c1'), data: ds.map(function (d) { return wa[d] / a0 * 100; }) },
                   { name: trunc(fundName(r[1]), 40), type: 'line', symbol: 'none', color: css('--c2'), data: ds.map(function (d) { return wb[d] / b0 * 100; }) }] });
        var ra = [], rb = [];
        for (var i = 1; i < ds.length; i++) { ra.push(wa[ds[i]] / wa[ds[i - 1]] - 1); rb.push(wb[ds[i]] / wb[ds[i - 1]] - 1); }
        function corr(x, y) { var n = x.length, mx = 0, my = 0; for (var i = 0; i < n; i++) { mx += x[i]; my += y[i]; } mx /= n; my /= n; var sxy = 0, sx = 0, sy = 0; for (i = 0; i < n; i++) { sxy += (x[i] - mx) * (y[i] - my); sx += (x[i] - mx) * (x[i] - mx); sy += (y[i] - my) * (y[i] - my); } return sx && sy ? sxy / Math.sqrt(sx * sy) : null; }
        var rc = ra.map(function (_, i) { return i < 25 ? null : corr(ra.slice(i - 25, i + 1), rb.slice(i - 25, i + 1)); });
        var dif = ra.map(function (x, i) { return Math.abs(x - rb[i]); });
        var k3 = document.getElementById('cp-k3'); if (k3) k3.innerHTML = '<span class="l">Diferença semanal média</span><span class="v">' + pct(dif.reduce(function (s, x) { return s + x; }, 0) / dif.length, 2) + '</span><span class="n">distância média entre os retornos das duas cotas</span>';
        var c2 = mk('cp-rc', { title: { text: 'Correlação móvel de 26 semanas', textStyle: { fontSize: 13, color: css('--ink') } }, grid: { top: 36 }, xAxis: { type: 'category', data: ds.slice(1).map(dbr) }, yAxis: { type: 'value', min: -1, max: 1 },
          tooltip: { valueFormatter: function (x) { return x == null ? '—' : x.toLocaleString('pt-BR', { maximumFractionDigits: 2 }); } }, series: [{ type: 'line', symbol: 'none', color: css('--accent'), areaStyle: { opacity: .12 }, data: rc }] });
        [c1, c2].forEach(function (c) { if (c) c._cp = true; });
      });
    }
    cpel.addEventListener('refresh', drawCPair);
    drawCPair();
    function drawSc() {
      state.charts = state.charts.filter(function (c) { if (c._sc) { c.dispose(); return false; } return true; });
      var ym = state.corY || 'soma', mesma = [], dif = [];
      pairs.forEach(function (p) { var a = fById(idx, ids[p[0]]), b = fById(idx, ids[p[1]]); if (!a.pl || !b.pl) return; var y = ym === 'soma' ? a.pl + b.pl : Math.min(a.pl, b.pl); (a.cat === b.cat ? mesma : dif).push([p[2] / 100, y, p[0], p[1]]); });
      var c = mk('cor-sc', { grid: { top: 40, bottom: 34, left: 8, right: 16 }, legend: { top: 0 },
        tooltip: { trigger: 'item', formatter: function (p) { var a = fById(idx, ids[p.value[2]]), b = fById(idx, ids[p.value[3]]); return esc(trunc(fundName(a), 50)) + ' <span style="opacity:.7">' + esc(a.cat) + ' · ' + brl(a.pl) + '</span><br>× ' + esc(trunc(fundName(b), 50)) + ' <span style="opacity:.7">' + esc(b.cat) + ' · ' + brl(b.pl) + '</span><br><b>Correlação ' + p.value[0].toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '</b>'; } },
        xAxis: { type: 'value', min: -1, max: 1, name: 'correlação', nameLocation: 'middle', nameGap: 24, nameTextStyle: { color: css('--muted') } },
        yAxis: { type: 'log', axisLabel: { formatter: brlAxis } },
        series: [{ name: 'Mesma categoria', type: 'scatter', large: true, largeThreshold: 3000, symbolSize: 4, color: css('--c2'), itemStyle: { opacity: .45 }, data: mesma },
                 { name: 'Categorias diferentes', type: 'scatter', large: true, largeThreshold: 3000, symbolSize: 4, color: css('--c3'), itemStyle: { opacity: .45 }, data: dif }] });
      if (c) { c._sc = true; c.on('click', function (p) { state.pairA = ids[p.value[2]]; state.pairB = ids[p.value[3]]; drawCPair(); cpel.scrollIntoView({ behavior: 'smooth', block: 'start' }); }); }
    }
    app.querySelectorAll('[data-ysc]').forEach(function (b) { b.addEventListener('click', function () { state.corY = b.dataset.ysc; app.querySelectorAll('[data-ysc]').forEach(function (x) { x.setAttribute('aria-pressed', x.dataset.ysc === state.corY); }); drawSc(); }); });
    drawSc();
    matrixChart('cor-heat', sub, function (a, b) { return R.m[a][b] / 100; }, -1, 1, heatColors(), function (x) { return x.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); });
  }

  // ------------------------------------------------------------ termômetro
  var TCOMP = { cot12: ['Cotistas em 12 meses', 'p'], cot3: ['Cotistas em 3 meses', 'p'], cap12: ['Captação 12m / PL', 'p'], cap3: ['Captação 3m / PL', 'p'], cons: ['Meses com captação positiva', 'f'], liq: ['Volume diário em bolsa (3m)', 'r'], acel: ['Aceleração do volume', 'p'], picos: ['Pregões com pico de volume', 'f'], busca: ['Interesse de busca', 'p'] };
  function tval(k, v) { var t = TCOMP[k][1]; return t === 'r' ? brl(v) : t === 'f' ? pct(v, 0) : spct(v); }
  function gauge(v) { if (v == null) return '<span class="muted">—</span>'; var c = v >= 66 ? 'var(--pos)' : v <= 33 ? 'var(--neg)' : 'var(--muted)'; return '<span style="display:inline-flex;align-items:center;gap:6px"><span style="display:inline-block;width:60px;height:8px;border-radius:4px;background:var(--soft);position:relative;overflow:hidden"><span style="position:absolute;inset:0 auto 0 0;width:' + v + '%;background:' + c + '"></span></span><b>' + Math.round(v) + '</b></span>'; }
  function renderTermometro(idx) {
    app.innerHTML = '<p class="muted">Carregando o termômetro…</p>';
    loadTerm().then(function (T) {
      var cat = state.termCat || 'Todas';
      var L = T.linhas.filter(function (l) { return fById(idx, l.id) && (cat === 'Todas' || l.cat === cat); });
      var sortK = state.termSort || 'ac';
      L.sort(function (a, b) { return (b[sortK] == null ? -1 : b[sortK]) - (a[sortK] == null ? -1 : a[sortK]); });
      var nAc = T.linhas.filter(function (l) { return l.ac != null; }).length, nAt = T.linhas.filter(function (l) { return l.at != null; }).length;
      var cats = CATS.filter(function (c) { return T.linhas.some(function (l) { return l.cat === c; }); });
      var quentes = T.linhas.filter(function (l) { return l.ac != null && l.ac >= 75 && (l.pl || 0) > 5e7; }).length;
      var frios = T.linhas.filter(function (l) { return l.ac != null && l.ac <= 25 && (l.pl || 0) > 5e7; }).length;
      var html = '<section class="card"><div class="head"><div><h2>Termômetro de aceitação</h2><p>Quanto cada produto está sendo procurado, medido pelo comportamento do investidor e não por opinião. Notas de 0 a 100 são percentis entre os produtos da XP Asset: 80 quer dizer que o produto está melhor que 80% dos outros naquele sinal.</p></div>' + catSelect(idx, T.linhas.map(function (l) { return l.id; }), cat, 't-cat') + '</div></section>' +
        '<div class="kpis">' + kpi('Com nota de aceitação', num(nAc), 'cotistas e captação (CVM)') + kpi('Com nota de atenção', num(nAt), 'ETFs e FIIs com volume em bolsa') + kpi('Em alta', num(quentes), 'aceitação ≥ 75 e PL acima de R$ 50 mi') + kpi('Esfriando', num(frios), 'aceitação ≤ 25 e PL acima de R$ 50 mi') + '</div>' +
        '<div class="grid2"><section class="card"><div class="head"><div><h3>Aceitação contra desempenho</h3><p>O investidor está indo atrás de quem entregou? Eixo vertical: retorno de 12 meses menos o benchmark. Bolha: patrimônio.</p></div></div><div class="chart" id="t-sc"></div></section>' +
        '<section class="card"><div class="head"><div><h3>Aceitação mediana por categoria</h3><p>50 é o meio da distribuição.</p></div></div><div class="chart" id="t-cat-ch"></div></section></div>' +
        '<section class="card" id="t-det"></section>' +
        '<section class="card"><div class="head"><div><h3>Ranking</h3><p>Clique num produto para ver as séries. Ordene pelas colunas de nota.</p></div></div><div class="scroll"><table><thead><tr><th>Produto</th><th class="sort" data-ts="ac">Aceitação ▾</th><th class="sort" data-ts="at">Atenção ▾</th><th class="num">Cotistas</th><th class="num">Cotistas 12m</th><th class="num">Captação 12m / PL</th><th class="num">Volume 3m</th></tr></thead><tbody>' +
        L.slice(0, 150).map(function (l) { var f = fById(idx, l.id) || l; return '<tr data-tid="' + l.id + '" style="cursor:pointer"><td><span class="fname">' + esc(trunc(fundName(f), 60)) + '</span><span class="fsub">' + esc(l.cat) + ' · ' + brl(l.pl) + '</span></td><td>' + gauge(l.ac) + '</td><td>' + gauge(l.at) + '</td><td class="num">' + (l.cotistas != null && l.cotistas <= 1 ? '<span class="muted" title="fundo de previdência: o cotista é a seguradora">seguradora</span>' : num(l.cotistas)) + '</td><td class="num ' + tone(l.raw.cot12) + '">' + spct(l.raw.cot12) + '</td><td class="num ' + tone(l.raw.cap12) + '">' + spct(l.raw.cap12) + '</td><td class="num">' + (l.raw.liq != null ? brl(l.raw.liq) : '—') + '</td></tr>'; }).join('') + '</tbody></table></div>' + (L.length > 150 ? '<p class="small muted">Mostrando 150 de ' + L.length + '. Use o filtro de categoria.</p>' : '') + '</section>' +
        '<section class="card prose"><h3>Como a nota é feita</h3><p><b>Camada 1, aceitação</b>, usa só dados da CVM: crescimento de cotistas em 12 e 3 meses (base mínima de 100 cotistas), captação líquida de 12 e 3 meses dividida pelo patrimônio (base mínima de R$ 10 mi) e a fração dos últimos 12 meses com captação positiva. ETFs não informam cotistas nem captação à CVM e ficam sem essa nota.</p>' +
        '<p><b>Camada 2, atenção</b>, usa a negociação em bolsa de ETFs e FIIs: volume financeiro médio dos últimos 3 meses, aceleração contra a média de 12 meses e a fração de pregões recentes com volume acima do dobro do normal (sinal de notícia ou de onda de procura). Também lê o interesse de busca do Google Trends quando houver um arquivo exportado à mão na pasta <code>raw/social/</code>; ' + (T.tem_busca ? 'há ' + T.termos_busca.length + ' termos carregados.' : 'nenhum arquivo foi carregado nesta versão.') + '</p>' +
        '<p>Cada sinal vira percentil e a nota é a média dos percentis disponíveis (mínimo de 2). Isto mede comportamento, não opinião: comentários em redes sociais e reclamações precisariam de coleta nos próprios sites, o que ficou de fora desta versão, sem APIs.</p></section>';
      app.innerHTML = html;
      document.getElementById('t-cat').addEventListener('change', function (e) { state.termCat = e.target.value; disposeCharts(); renderTermometro(idx); });
      app.querySelectorAll('[data-ts]').forEach(function (th) { th.addEventListener('click', function () { state.termSort = th.dataset.ts; disposeCharts(); renderTermometro(idx); }); });
      app.querySelectorAll('[data-tid]').forEach(function (tr) { tr.addEventListener('click', function () { state.termFund = tr.dataset.tid; drawDet(); document.getElementById('t-det').scrollIntoView({ behavior: 'smooth', block: 'start' }); }); });
      var sc = cats.map(function (c) { return { name: c, type: 'scatter', color: catColor(c), itemStyle: { opacity: .75 }, symbolSize: function (v) { return Math.max(6, Math.min(40, Math.sqrt((v[2] || 0) / 1e6) * 1.1)); },
        data: T.linhas.filter(function (l) { var f = fById(idx, l.id); return l.cat === c && l.ac != null && f && f.r_12m != null && f.b_12m != null && (cat === 'Todas' || l.cat === cat); }).map(function (l) { var f = fById(idx, l.id); return { value: [l.ac, f.r_12m - f.b_12m, l.pl], name: fundName(f), id: l.id }; }) }; });
      var scc = mk('t-sc', { tooltip: { trigger: 'item', formatter: function (p) { return '<b>' + esc(p.name) + '</b><br>Aceitação: ' + Math.round(p.value[0]) + '<br>Contra o benchmark 12m: ' + pp(p.value[1]) + '<br>' + brl(p.value[2]); } }, grid: { top: 56, bottom: 30 }, xAxis: { type: 'value', min: 0, max: 100, name: 'aceitação', nameLocation: 'middle', nameGap: 26, nameTextStyle: { color: css('--muted') } }, yAxis: { type: 'value', axisLabel: { formatter: pctAxis(0) } }, series: sc });
      if (scc) scc.on('click', function (p) { if (p.data && p.data.id) { state.termFund = p.data.id; drawDet(); } });
      var cm = Object.keys(T.cat_med_ac).sort(function (a, b) { return T.cat_med_ac[b] - T.cat_med_ac[a]; });
      mk('t-cat-ch', { grid: { left: 8, right: 30, top: 8 }, xAxis: { type: 'value', min: 0, max: 100 }, yAxis: { type: 'category', data: cm.slice().reverse() }, tooltip: { trigger: 'item' }, series: [{ type: 'bar', data: cm.slice().reverse().map(function (c) { return { value: T.cat_med_ac[c], itemStyle: { color: catColor(c) } }; }), label: { show: true, position: 'right', color: css('--muted') }, markLine: { symbol: 'none', data: [{ xAxis: 50 }], lineStyle: { color: css('--muted'), type: 'dashed' }, label: { show: false } } }] });
      function drawDet() {
        var el = document.getElementById('t-det');
        var l = T.linhas.find(function (x) { return x.id === state.termFund; }) || L.find(function (x) { return x.ac != null; }) || L[0];
        if (!l) { el.innerHTML = ''; return; }
        state.termFund = l.id;
        var f = fById(idx, l.id) || l, s = T.series[l.id] || {};
        state.charts = state.charts.filter(function (c) { if (c._tdet) { c.dispose(); return false; } return true; });
        el.innerHTML = '<div class="head"><div><h3>' + esc(fundName(f)) + '</h3><p>' + esc(l.cat) + ' · <a href="#fundo-' + l.id + '">abrir o fundo</a></p></div><div style="display:flex;gap:16px"><div><span class="small muted">Aceitação</span><br>' + gauge(l.ac) + '</div><div><span class="small muted">Atenção</span><br>' + gauge(l.at) + '</div></div></div>' +
          '<div class="dl">' + Object.keys(TCOMP).filter(function (k) { return l.raw[k] != null; }).map(function (k) { return '<dt>' + esc(TCOMP[k][0]) + '</dt><dd>' + tval(k, l.raw[k]) + ' · percentil ' + Math.round(l.pct[k]) + '</dd>'; }).join('') + '</div>' +
          '<div class="grid2">' + (s.cot ? '<div class="chart short" id="td-cot"></div>' : '') + (s.fl ? '<div class="chart short" id="td-fl"></div>' : '') + (s.vol ? '<div class="chart short" id="td-vol"></div>' : '') + (s.busca ? '<div class="chart short" id="td-bus"></div>' : '') + '</div>';
        var cs = [];
        if (s.cot) cs.push(mk('td-cot', { title: { text: 'Cotistas', textStyle: { fontSize: 13, color: css('--ink') } }, grid: { top: 36 }, xAxis: { type: 'category', data: s.m.map(mlabel) }, yAxis: { type: 'value', scale: true }, tooltip: { valueFormatter: num }, series: [{ type: 'line', symbol: 'none', color: css('--accent'), areaStyle: { opacity: .15 }, data: s.cot }] }));
        if (s.fl) cs.push(mk('td-fl', { title: { text: 'Captação líquida por mês', textStyle: { fontSize: 13, color: css('--ink') } }, grid: { top: 36 }, xAxis: { type: 'category', data: s.fl_m.map(mlabel) }, yAxis: { type: 'value', axisLabel: { formatter: brlAxis } }, tooltip: { valueFormatter: brl }, series: [{ type: 'bar', data: s.fl.map(function (v) { return { value: v, itemStyle: { color: v >= 0 ? css('--pos') : css('--neg') } }; }) }] }));
        if (s.vol) cs.push(mk('td-vol', { title: { text: 'Volume diário médio em bolsa', textStyle: { fontSize: 13, color: css('--ink') } }, grid: { top: 36 }, xAxis: { type: 'category', data: s.vol_m.map(mlabel) }, yAxis: { type: 'value', axisLabel: { formatter: brlAxis } }, tooltip: { valueFormatter: brl }, series: [{ type: 'bar', color: css('--c2'), data: s.vol }] }));
        if (s.busca) cs.push(mk('td-bus', { title: { text: 'Interesse de busca (Google Trends)', textStyle: { fontSize: 13, color: css('--ink') } }, grid: { top: 36 }, xAxis: { type: 'category', data: s.busca_d.map(dbr) }, yAxis: { type: 'value' }, series: [{ type: 'line', symbol: 'none', color: css('--c4'), data: s.busca }] }));
        cs.forEach(function (c) { if (c) c._tdet = true; });
      }
      drawDet();
    }).catch(function (e) { app.innerHTML = '<div class="card"><h3>Não consegui carregar o termômetro</h3><p class="muted">' + esc(e.message) + '</p></div>'; });
  }

  route();
})();
