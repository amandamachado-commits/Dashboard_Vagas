// =============================================================
//  Aba TURNOVER + troca de abas do site.
//  Recebe da API só números agregados (nenhum dado de pessoa).
// =============================================================
(() => {
  const q = (s) => document.querySelector(s);
  const DL = window.ChartDataLabels ? [window.ChartDataLabels] : []; // rótulos nos gráficos
  const fmt = (n, casas = 0) =>
    n == null || !Number.isFinite(n) ? '—'
      : n.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
  const fmtPct = (n) => (n == null ? '—' : fmt(n, 2) + '%');
  const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho',
    'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
  const rotuloMes = (m, mostrarAno) => {
    const nome = MESES[Number(m.slice(5, 7)) - 1].toLowerCase();
    return mostrarAno ? `${nome.slice(0, 3)}/${m.slice(2, 4)}` : nome;
  };

  // Cores da marca
  const COR_TIPO = {
    'Voluntário': '#400FF2', 'Involuntário': '#9884FF', 'Encerramento de contrato': '#04017B',
    'Outro': '#C6C5C9', 'Não informado': '#DBE1F0',
  };
  const PALETA = ['#400FF2', '#04017B', '#9884FF', '#320AC2', '#6E87C6', '#B29EFA',
    '#3D4C6F', '#546BA8', '#D9CDFD', '#92A5D3'];
  const TEXTO_CLARO = new Set(['#400FF2', '#04017B', '#320AC2', '#3D4C6F', '#546BA8', '#6E87C6']);

  let iniciado = false;
  const graficos = {};

  // Times que não existem mais na empresa: somem só da LISTA do filtro.
  // Os dados históricos continuam no banco e as pessoas continuam aparecendo
  // normalmente nos gráficos/tabelas, com o nome do time antigo.
  const TIMES_OCULTOS_NO_FILTRO = [
    'Financeiro & Pagamentos',
    'Desenvolvimento de Negócio',
    'Desenvolvimento de Negócios',
    'Educação',
    'Novos Negócios',
    'Operações e Risco',
    'Operações e Riscos',
    'Pagamentos',
  ];
  const normalizarTime = (s) => String(s || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '') // remove acentos
    .toLowerCase()
    .replace(/&/g, 'e')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/s\b/g, ''); // ignora singular/plural (negócio(s), risco(s)…)
  const TIMES_OCULTOS_NORM = new Set(TIMES_OCULTOS_NO_FILTRO.map(normalizarTime));

  // ---------- abas ----------
  function mostrarAba(nome) {
    document.querySelectorAll('.aba').forEach((b) => {
      const ativa = b.dataset.aba === nome;
      b.classList.toggle('ativa', ativa);
      b.setAttribute('aria-selected', String(ativa));
    });
    q('#conteudo').hidden = nome !== 'vagas';
    q('#turnover').hidden = nome !== 'turnover';
    if (nome === 'turnover' && !iniciado) { iniciado = true; carregar(true); }
    try { history.replaceState(null, '', nome === 'turnover' ? '#turnover' : '#'); } catch {}
  }
  document.querySelectorAll('.aba').forEach((b) => b.addEventListener('click', () => mostrarAba(b.dataset.aba)));

  // ---------- dados ----------
  async function carregar(primeiraVez = false) {
    const params = new URLSearchParams();
    if (!primeiraVez) {
      ['time', 'ano', 'mes'].forEach((c) => { const v = q('#tf-' + c).value; if (v) params.set(c, v); });
    }
    q('#t-atualizado').textContent = 'Carregando…';
    try {
      const r = await fetch('/api/turnover?' + params);
      if (r.status === 401) { location.href = '/login.html'; return; }
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.erro || 'erro ao carregar');

      if (primeiraVez) {
        montarFiltros(j.opcoes);
        // começa no ano mais recente, como no painel de referência
        if (j.opcoes.anos[0]) { q('#tf-ano').value = j.opcoes.anos[0]; return carregar(); }
      }
      q('#t-atualizado').textContent = 'Atualizado em ' + new Date(j.atualizadoEm).toLocaleString('pt-BR');
      render(j);
    } catch (e) {
      const aviso = document.createElement('div');
      aviso.className = 'aviso';
      aviso.textContent = 'Não foi possível carregar o turnover: ' + e.message;
      q('#t-corpo').replaceChildren(aviso);
      q('#t-atualizado').textContent = '';
    }
  }

  function montarFiltros(opcoes) {
    const preencher = (id, itens) => {
      const sel = q(id);
      sel.replaceChildren(new Option('Todos', ''));
      itens.forEach(([valor, texto]) => sel.add(new Option(texto, valor)));
      sel.addEventListener('change', () => carregar());
    };
    const timesVisiveis = opcoes.times.filter((t) => !TIMES_OCULTOS_NORM.has(normalizarTime(t)));
    preencher('#tf-time', timesVisiveis.map((t) => [t, t]));
    preencher('#tf-ano', opcoes.anos.map((a) => [a, a]));
    preencher('#tf-mes', opcoes.meses.map((m, i) => [String(i + 1), m]));
  }

  // ---------- desenho ----------
  function desenhar(id, cfg) {
    graficos[id]?.destroy();
    graficos[id] = new Chart(document.getElementById(id), cfg);
  }

  function kpis(k) {
    const itens = [
      ['Contratações', fmt(k.contratacoes), ''],
      ['Desligamentos', fmt(k.desligamentos), ''],
      ['Turnover geral', fmt(k.turnoverGeral, 2),
        k.headcountMedio ? `headcount médio ${fmt(k.headcountMedio)}` : 'precisa de headcount'],
      ['Retenção', fmt(k.retencao, 2), '100 − turnover voluntário'],
      ['Turnover voluntário', fmt(k.turnoverVoluntario, 2), 'pedidos de desligamento'],
    ];
    const box = q('#t-kpis');
    box.replaceChildren();
    itens.forEach(([rotulo, valor, det]) => {
      const d = document.createElement('div');
      d.className = 'kpi kpi-turnover';
      [['rotulo', rotulo], ['valor', valor], ['det', det]].forEach(([cls, t]) => {
        const e = document.createElement('div'); e.className = cls; e.textContent = t; d.appendChild(e);
      });
      box.appendChild(d);
    });
  }

  function render(j) {
    kpis(j.kpis);
    const vazio = !j.kpis.desligamentos;

    // 1) Tipo de desligamento (rosca)
    desenhar('tg-tipo', {
      type: 'doughnut',
      plugins: DL,
      data: {
        labels: j.porTipo.map((t) => `${t[0]} · ${t[1]} (${fmt(t[2], 1)}%)`),
        datasets: [{ data: j.porTipo.map((t) => t[1]),
          backgroundColor: j.porTipo.map((t) => COR_TIPO[t[0]] || '#C6C5C9'), borderWidth: 2, borderColor: '#fff' }],
      },
      options: {
        maintainAspectRatio: false, cutout: '55%',
        plugins: {
          legend: { display: true, position: 'bottom', labels: { boxWidth: 12 } },
          tooltip: { callbacks: { label: (c) => ` ${c.label}` } },
          datalabels: {
            color: '#fff', font: { weight: 500, size: 13 },
            formatter: (v) => v || '',
            display: (c) => c.dataset.data[c.dataIndex] / (j.kpis.desligamentos || 1) > 0.06,
          },
        },
      },
    });

    // 2) Desligamentos por time, empilhado por tipo (barras horizontais)
    const ORDEM_TIPO = ['Voluntário', 'Involuntário', 'Encerramento de contrato', 'Outro', 'Não informado'];
    const tiposPresentes = ORDEM_TIPO.filter((t) => j.porTime.some((x) => x.tipos[t]));
    desenhar('tg-time', {
      type: 'bar',
      plugins: DL,
      data: {
        labels: j.porTime.map((x) => x.time),
        datasets: tiposPresentes.map((t) => ({
          label: t,
          data: j.porTime.map((x) => x.tipos[t] || 0),
          backgroundColor: COR_TIPO[t] || '#C6C5C9',
          borderRadius: 3, maxBarThickness: 22,
        })),
      },
      options: {
        indexAxis: 'y', maintainAspectRatio: false,
        plugins: {
          legend: { display: true, position: 'bottom', labels: { boxWidth: 12 } },
          tooltip: { callbacks: {
            label: (c) => ` ${c.dataset.label}: ${c.raw} de ${j.porTime[c.dataIndex].total}` +
              ` (${fmt((100 * c.raw) / j.porTime[c.dataIndex].total, 0)}%)`,
          } },
          datalabels: {
            color: (c) => (TEXTO_CLARO.has(c.dataset.backgroundColor) ? '#fff' : '#18233C'),
            font: { weight: 500, size: 11 },
            formatter: (v) => (v ? v : ''),
          },
        },
        scales: {
          x: { stacked: true, beginAtZero: true, ticks: { precision: 0 } },
          y: { stacked: true, grid: { display: false } },
        },
      },
    });

    // 3) Contratações x Desligamentos por mês (barras empilhadas)
    const mostrarAno = !q('#tf-ano').value;
    const temContr = j.porMes.some((m) => m.contratacoes != null);
    const series = [
      ...(temContr ? [{ label: 'Contratações', data: j.porMes.map((m) => m.contratacoes ?? 0), backgroundColor: '#400FF2' }] : []),
      { label: 'Desligamentos', data: j.porMes.map((m) => m.desligamentos), backgroundColor: '#9884FF' },
    ];
    desenhar('tg-mes', {
      type: 'bar',
      plugins: DL,
      data: { labels: j.porMes.map((m) => rotuloMes(m.mes, mostrarAno)),
        datasets: series.map((s) => ({ ...s, borderRadius: 3, maxBarThickness: 44 })) },
      options: {
        maintainAspectRatio: false,
        plugins: {
          legend: { display: true, position: 'top', align: 'start', labels: { boxWidth: 12 } },
          datalabels: { color: '#fff', font: { weight: 500 }, formatter: (v) => (v ? v : '') },
        },
        scales: {
          x: { stacked: true, grid: { display: false } },
          y: { stacked: true, beginAtZero: true, ticks: { precision: 0 } },
        },
      },
    });

    // 4) Motivo do desligamento (mapa de árvore; se o plugin não carregar, vira barras)
    const motivos = j.porMotivo.map(([motivo, n]) => ({ motivo, n }));
    const corMotivo = (i) => PALETA[i % PALETA.length];
    let treemapOk = true;
    try { Chart.registry.getController('treemap'); } catch { treemapOk = false; }
    if (treemapOk && motivos.length) {
      desenhar('tg-motivo', {
        type: 'treemap',
        data: { datasets: [{
          tree: motivos, key: 'n', groups: ['motivo'], spacing: 2, borderWidth: 0,
          backgroundColor: (c) => (c.type === 'data' ? corMotivo(c.dataIndex) : 'transparent'),
          labels: {
            display: true, align: 'left', position: 'top', overflow: 'fit',
            color: (c) => (TEXTO_CLARO.has(corMotivo(c.dataIndex)) ? '#fff' : '#18233C'),
            font: [{ size: 13, weight: 500 }, { size: 12 }],
            formatter: (c) => [c.raw.g, String(c.raw.v)],
          },
        }] },
        options: {
          maintainAspectRatio: false,
          plugins: { legend: { display: false },
            tooltip: { callbacks: { title: (i) => i[0].raw.g, label: (c) => ` ${c.raw.v} desligamentos` } } },
        },
      });
    } else {
      desenhar('tg-motivo', {
        type: 'bar',
        data: { labels: motivos.map((m) => m.motivo),
          datasets: [{ data: motivos.map((m) => m.n), backgroundColor: motivos.map((_, i) => corMotivo(i)), borderRadius: 3 }] },
        options: { indexAxis: 'y', maintainAspectRatio: false, plugins: { legend: { display: false } },
          scales: { x: { beginAtZero: true, ticks: { precision: 0 } }, y: { grid: { display: false } } } },
      });
    }

    // 5) Turnover por área, cada barra dividida por tipo de desligamento.
    //    O tamanho total da barra é a taxa da área; áreas críticas ficam com o
    //    nome em vermelho e um ⚠. Áreas com menos de 5 pessoas não viram críticas
    //    (1 saída numa área de 2 pessoas já daria 50%).
    const COR_CRITICA = '#E5484D';
    const HC_MINIMO = 5;
    const ref = j.areaReferencia || {};
    const comTaxa = ref.taxa != null; // só há taxa (%) com um ano escolhido
    const areas = [...(j.porArea || [])].sort((a, b) =>
      comTaxa ? (b.taxa ?? -1) - (a.taxa ?? -1) : b.desligamentos - a.desligamentos);
    const totalArea = (a) => (comTaxa ? a.taxa : a.desligamentos);
    const critica = (a) => (comTaxa
      ? a.taxa != null && a.taxa > ref.taxa && (a.headcountMedio || 0) >= HC_MINIMO
      : ref.mediaDesligamentos != null && a.desligamentos > ref.mediaDesligamentos);
    // Áreas críticas (⚠) primeiro; dentro de cada grupo, da maior taxa para a menor
    areas.sort((a, b) => Number(critica(b)) - Number(critica(a)));
    const nCriticas = areas.filter(critica).length;
    q('#tg-area-legenda').textContent = comTaxa
      ? `Desligamentos ÷ headcount médio da área, separados por tipo. Turnover da empresa no período: ${fmtPct(ref.taxa)}. ` +
        `⚠ em vermelho: ${nCriticas} áreas acima disso (só áreas com ${HC_MINIMO} pessoas ou mais).`
      : `Número de desligamentos por área, separados por tipo (escolha um ano para ver a taxa em %). ` +
        `⚠ em vermelho: ${nCriticas} áreas acima da média de ${fmt(ref.mediaDesligamentos, 1)} por área.`;
    q('#tg-area-caixa').style.height = Math.max(300, areas.length * 32 + 60) + 'px';

    const ORDEM_TIPOS_AREA = ['Voluntário', 'Involuntário', 'Encerramento de contrato', 'Outro', 'Não informado'];
    const tiposArea = ORDEM_TIPOS_AREA.filter((t) => areas.some((a) => a.tipos && a.tipos[t]));
    // parte de cada tipo dentro da barra: na taxa (%) ou na contagem
    const parte = (a, t) => {
      const n = (a.tipos && a.tipos[t]) || 0;
      if (!comTaxa) return n;
      return a.taxa == null || !a.desligamentos ? 0 : (a.taxa * n) / a.desligamentos;
    };
    // último pedaço com valor de cada barra: é nele que vai o total
    const ultimoTipo = areas.map((a) => {
      let ult = -1;
      tiposArea.forEach((t, i) => { if (parte(a, t) > 0) ult = i; });
      return ult;
    });

    desenhar('tg-area', {
      type: 'bar',
      plugins: DL,
      data: {
        labels: areas.map((a) => (critica(a) ? '⚠ ' : '') + a.area),
        datasets: tiposArea.map((t) => ({
          label: t,
          data: areas.map((a) => parte(a, t)),
          backgroundColor: COR_TIPO[t] || '#C6C5C9',
          borderRadius: 3, maxBarThickness: 22,
        })),
      },
      options: {
        indexAxis: 'y', maintainAspectRatio: false,
        plugins: {
          legend: { display: true, position: 'bottom', labels: { boxWidth: 12 } },
          tooltip: { callbacks: {
            title: (itens) => {
              const a = areas[itens[0].dataIndex];
              return comTaxa
                ? `${a.area} · ${fmtPct(a.taxa)} · headcount médio ${fmt(a.headcountMedio, 1)}`
                : a.area;
            },
            label: (c) => {
              const a = areas[c.dataIndex];
              const n = (a.tipos && a.tipos[c.dataset.label]) || 0;
              return ` ${c.dataset.label}: ${n} de ${a.desligamentos} desligamentos` +
                ` (${fmt((100 * n) / (a.desligamentos || 1), 0)}%)`;
            },
          } },
          datalabels: {
            display: (c) => c.datasetIndex === ultimoTipo[c.dataIndex],
            anchor: 'end', align: 'end', color: '#18233C', font: { weight: 500, size: 11 },
            // no fim da barra vai o número de desligamentos; a taxa (%) fica no mouse
            formatter: (_, c) => {
              const n = areas[c.dataIndex].desligamentos;
              return n === 1 ? '1 saída' : `${n} saídas`;
            },
          },
        },
        layout: { padding: { right: 64 } },
        scales: {
          x: { stacked: true, beginAtZero: true,
            ticks: { precision: 0, callback: (v) => (comTaxa ? v + '%' : v) } },
          y: { stacked: true, grid: { display: false },
            ticks: { color: (c) => (areas[c.index] && critica(areas[c.index]) ? COR_CRITICA : '#3D4C6F'),
              font: (c) => ({ weight: areas[c.index] && critica(areas[c.index]) ? 600 : 400 }) } },
        },
      },
    });

    q('#t-vazio').hidden = !vazio;
  }

  if (location.hash === '#turnover') mostrarAba('turnover');
})();