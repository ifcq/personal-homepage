(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const h = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const fmt = value => value === null || value === undefined || !Number.isFinite(value) ? '—' : Math.abs(value) < 1e-10 ? '0.000' : Math.abs(value) < .001 || Math.abs(value) >= 10000 ? value.toExponential(3) : value.toFixed(3);
  const options = (values, selected, placeholder) => (placeholder ? `<option value="">${h(placeholder)}</option>` : '') + values.map(value => {
    const item = typeof value === 'string' ? { value, label: value } : value;
    return `<option value="${h(item.value)}"${item.value === selected ? ' selected' : ''}>${h(item.label)}</option>`;
  }).join('');
  const select = (id, values, selected, placeholder) => `<select id="${id}" class="control">${options(values, selected, placeholder)}</select>`;
  const input = (id, placeholder, value = '') => `<input id="${id}" class="control search" type="search" placeholder="${h(placeholder)}" value="${h(value)}">`;
  const field = (label, node) => `<label class="field"><span>${h(label)}</span>${node}</label>`;
  const button = (label, action, kind = 'secondary', disabled = false) => `<button class="button ${kind}" data-action="${action}"${disabled ? ' disabled' : ''}>${label}</button>`;
  const empty = (title, description, action = '') => `<div class="empty"><div class="empty-icon">▥</div><strong>${h(title)}</strong><span>${h(description)}</span>${action}</div>`;
  const now = QPCR.demo();
  let files = now.files, settings = now.settings, demo = true, result;
  let tab = 'overview', nextFileId = 1, busy = false, toastTimer;
  let gene = 'Sgk1', metric = 'fold', errorType = 'sd', overviewFilter = '', sampleSearch = '', wellSearch = '', wellFilter = 'all', wellGene = '', plateId = '', selectedWell = '';
  let curveType = 'amp', curveScale = 'linear', curveGene = 'Sgk1', curveWell = '', curveColorMode = 'group', showExcludedCurves = true;
  const curveSelections = { plates: new Set(), groups: new Set(), samples: new Set() };
  let curveLegendOpen = false, curveSampleSearch = '';
  const selectedSamples = new Set(), hiddenCurves = new Set();
  const titles = { overview: '分析概览', samples: '样本分组', wells: '原始孔位', curves: '扩增 & 熔解曲线', settings: '计算设置' };
  const allWells = () => files.flatMap(file => file.wells);
  const groupName = row => row.stratum === '全部' ? row.group : `${row.stratum} / ${row.group}`;
  const assignment = sample => settings.assignments.get(sample) || { group: '', stratum: '全部' };
  const availableGroups = () => QPCR.unique(result.samples.map(sample => assignment(sample)).filter(item => item.group).map(item => QPCR.pair(item.stratum || '全部', item.group))).map(id => { const [stratum, group] = JSON.parse(id); return { id, group, stratum }; });

  function tell(message) {
    $('toast').textContent = message;
    $('toast').classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $('toast').classList.remove('visible'), 5000);
  }

  function refresh() {
    result = QPCR.compute(files, settings);
    for (const sample of selectedSamples) if (!result.samples.includes(sample)) selectedSamples.delete(sample);
    if (!result.targets.includes(gene)) gene = result.targets[0] || '';
    if (!files.some(file => file.id === plateId)) plateId = files[0]?.id || '';
    $('projectName').textContent = demo ? '示例实验' : files.length ? '当前实验' : '新实验';
    $('projectDetail').textContent = `${files.length} 个文件 · ${result.samples.length} 个样本`;
    $('demoBadge').hidden = !demo;
    $('demoBadge').style.display = demo ? '' : 'none';
    $('exportBtn').disabled = !files.length;
    $('fileList').innerHTML = files.length ? files.map(file => `<div class="file-row" title="${h(file.name)}"><span class="file-stamp">X</span><div><strong>${h(file.name)}</strong><small>${file.wells.length} 个记录孔</small></div><button class="file-remove" data-remove="${h(file.id)}" aria-label="移除 ${h(file.name)}" title="移除文件">×</button></div>`).join('') : '<span class="dim" style="padding:8px;font-size:11px">尚未导入文件</span>';
    $('breadcrumb').textContent = titles[tab];
    document.querySelectorAll('.nav-item').forEach(item => item.classList.toggle('active', item.dataset.tab === tab));
    render();
  }

  function go(next) { tab = next; refresh(); window.scrollTo(0, 0); }

  function panel(title, description, body, actions = '') {
    return `<section class="panel"><div class="panel-header"><div><h2 class="panel-title">${title}</h2>${description ? `<p class="panel-description">${description}</p>` : ''}</div>${actions ? `<div class="panel-actions">${actions}</div>` : ''}</div>${body}</section>`;
  }

  function heading(title, description, action = '') {
    return `<div class="page-heading"><div><h1>${title}</h1><p>${description}</p></div>${action}</div>`;
  }

  function settingsPanel() {
    const groups = availableGroups();
    const strata = QPCR.unique(groups.map(group => group.stratum));
    const calField = settings.mode === 'global' ? field('统一校准组', `<select class="control" data-cal="*">${options(groups.map(item => ({ value: item.id, label: groupName(item) })), settings.calibrators.get('*'), '选择校准组')}</select>`) : strata.map(stratum => field(`${stratum} · 校准组`, `<select class="control" data-cal="${h(stratum)}">${options(groups.filter(item => item.stratum === stratum).map(item => item.group), settings.calibrators.get(stratum), '选择校准组')}</select>`)).join('');
    const single = settings.mode === 'global' || strata.length === 1;
    return `<div id="normalizationPanel">${panel('归一化设置', '设置内参、校准方式与参考组，结果将实时重新计算。', `<div class="panel-body"><div class="settings-grid ${single ? 'four' : ''}">${field('内参基因', select('reference', result.genes, settings.reference, '选择内参基因'))}${field('校准方式', select('calMode', [{ value: 'stratum', label: '各分层独立校准' }, { value: 'global', label: '所有样本统一校准' }], settings.mode))}${field('当前图表基因', select('targetGene', result.targets, gene, '选择目标基因'))}${single ? calField : ''}</div>${single ? '' : `<div class="calibration-fields">${calField || '<span class="dim">完成样本分组后即可选择校准组。</span>'}</div>`}<div class="settings-note">ΔCt = Ct(目标) − Ct(内参)；ΔΔCt = 样本 ΔCt − 校准组平均 ΔCt；相对表达量 = 2<sup>−ΔΔCt</sup></div></div>`, button('编辑样本分组 ↗', 'samples', 'ghost'))}</div>`;
  }

  const stat = (label, value, detail, symbol) => `<div class="stat"><div class="stat-label">${label}<span class="stat-icon">${symbol}</span></div><div class="stat-value">${value}</div><div class="stat-sub">${detail}</div></div>`;
  const table = (head, body, footer = '') => `<div class="tables"><table><thead><tr>${head.map(value => `<th>${value}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div>${footer ? `<div class="table-foot">${footer}</div>` : ''}`;
  const segmented = (name, items, current) => `<div class="segmented">${items.map(([value, label]) => `<button data-${name}="${value}" class="${value === current ? 'active' : ''}">${label}</button>`).join('')}</div>`;

  function overview() {
    const groups = result.groups.filter(group => group.gene === gene).sort((a, b) => a.stratum.localeCompare(b.stratum) || Number(isCalibrator(b)) - Number(isCalibrator(a)) || a.group.localeCompare(b.group));
    const valid = result.rows.filter(row => row.fold !== null).length;
    const warnings = result.warnings;
    const warningBox = warnings.length ? `<div class="notice"><span class="notice-icon">◈</span><details ${demo ? '' : 'open'}><summary><strong>数据检查</strong> · ${warnings.length} 项提示</summary><ul>${warnings.map(warning => `<li>${h(warning)}</li>`).join('')}</ul></details>${button('查看孔位', 'wells', 'ghost')}</div>` : '';
    const stats = `<div class="stats">${stat('导入板数', files.length, `${result.wells.length} 个原始孔位`, '▦')}${stat('生物学样本', result.samples.length, `${availableGroups().length} 个已设置分组`, '▤')}${stat('目标基因', result.targets.length, settings.reference ? `内参 · ${h(settings.reference)}` : '尚未选择内参', '⌘')}${stat('有效孔位', result.used, `${result.wells.length - result.used} 个排除 · ${result.inconclusive} 个待复核`, '◉')}</div>`;
    const chartable = groups.some(group => metric === 'ct' ? group.rows.some(row => row.target) : group[metric] !== null);
    const chart = chartable ? '<div class="chart-wrap"><canvas class="chart-canvas" id="groupChart" role="img" aria-label="分组表达量柱状图"></canvas><div class="chart-tooltip"></div></div>' : empty('等待分析数据', !files.length ? '导入仪器导出的 Excel 文件即可开始。' : '请完成样本分组、内参和校准组设置。', button(files.length ? '设置样本分组' : '导入 Excel', files.length ? 'samples' : 'import', 'primary'));
    const chartPanel = panel('相对表达图', `${h(gene || '未选择基因')} · ${groups.length} 个分组 · 生物学重复`, `${chart}<div class="chart-help"><span><i class="marker bar-marker"></i>${metric === 'fold' ? '组平均 ΔΔCt 反变换（几何均值）' : '组均值'}</span><span><i class="marker" style="background:#eee"></i>每个生物学样本</span><span>${metric === 'fold' ? '误差线由 ΔΔCt 尺度反变换' : '误差线在原始尺度计算'}</span></div>`, `${segmented('metric', [['fold', '2⁻ΔΔCt'], ['delta', 'ΔCt'], ['ct', 'Ct']], metric)}${select('errorType', [{ value: 'sd', label: 'SD' }, { value: 'sem', label: 'SEM' }, { value: 'none', label: '无误差线' }], errorType)}${button('↓ PNG', 'png', 'ghost', !chartable)}`);
    const groupBody = groups.map((group, i) => {
      const spread = group.ddSD;
      const error = spread === null || errorType === 'none' ? null : spread / (errorType === 'sem' ? Math.sqrt(group.n) : 1);
      return `<tr><td class="strong"><i class="group-dot" style="background:${Charts.indexColor(i)}"></i>${h(groupName(group))} ${isCalibrator(group) ? '<span class="tag purple">校准</span>' : ''}</td><td class="number">${group.n}</td><td class="number">${fmt(group.delta)}</td><td class="number">${fmt(group.dd)}</td><td class="number" style="color:#c3bfff">${fmt(group.fold)}</td><td class="number">${group.dd === null || error === null ? '—' : `${fmt(2 ** -(group.dd + error))} – ${fmt(2 ** -(group.dd - error))}`}</td></tr>`;
    }).join('');
    const grouped = panel('分组汇总', '各分组的生物学重复数及相对表达量。', groups.length ? table(['分组', 'n', '平均 ΔCt', '平均 ΔΔCt', '2⁻ΔΔCt', errorType === 'none' ? '误差区间' : `${errorType.toUpperCase()} 区间`], groupBody, `${groups.length} 个分组 <span>n = 可计算 ΔCt 的生物学样本数</span>`) : empty('暂无分组结果', '请在样本分组页设置实验组。'));
    const rows = result.rows.filter(row => row.gene === gene && `${row.sample} ${row.group} ${row.stratum}`.toLowerCase().includes(overviewFilter.toLowerCase()));
    const sampleRows = rows.map(row => `<tr><td class="strong">${h(row.sample)}</td><td>${h(row.group ? groupName(row) : '未分组')}</td><td class="number">${fmt(row.target?.mean)} <small class="dim">(${row.target?.n || 0})</small></td><td class="number">${fmt(row.reference?.mean)} <small class="dim">(${row.reference?.n || 0})</small></td><td class="number">${fmt(row.delta)}</td><td class="number">${fmt(row.dd)}</td><td class="number" style="color:#c3bfff">${fmt(row.fold)}</td><td>${row.notes.length ? `<span class="tag warn" title="${h(row.notes.join('；'))}">${h(row.notes.join(' · '))}</span>` : '<span class="tag good">正常</span>'}</td></tr>`).join('');
    const detail = panel('样本明细', '技术复孔先取平均 Ct，随后逐个生物学样本计算。括号内为有效技术孔数。', `${rows.length ? table(['样本', '分组', '目标 Ct', '内参 Ct', 'ΔCt', 'ΔΔCt', '2⁻ΔΔCt', '状态'], sampleRows, `${rows.length} 个样本 <span>${valid} 个样本 × 基因结果已完成校准</span>`) : empty('暂无样本结果', '导入数据后可在此查看计算过程。')}`, input('overviewSearch', '搜索样本或分组', overviewFilter));
    $('content').innerHTML = heading('相对表达分析', '通过 2⁻ΔΔCt 方法计算基因相对表达量，查看生物学重复和数据质量。', `<span class="badge"><i></i> ${files.length ? '计算实时更新' : '等待导入'}</span>`) + stats + settingsPanel() + warningBox + chartPanel + grouped + detail + '<div class="footer-note">2⁻ΔΔCt 适用于目标基因与内参扩增效率相近且接近 100% 的实验。<a href="https://pubmed.ncbi.nlm.nih.gov/11846609/" target="_blank" rel="noopener">Livak &amp; Schmittgen, 2001 ↗</a></div>';
    if ($('groupChart')) Charts.groupChart($('groupChart'), groups, metric, errorType);
  }

  function isCalibrator(group) {
    return settings.mode === 'global' ? settings.calibrators.get('*') === QPCR.pair(group.stratum, group.group) : settings.calibrators.get(group.stratum) === group.group;
  }

  function visibleSamples() { return result.samples.filter(sample => `${sample} ${assignment(sample).group} ${assignment(sample).stratum}`.toLowerCase().includes(sampleSearch.toLowerCase())); }

  function samples() {
    const shown = visibleSamples();
    const rows = shown.map(sample => {
      const item = assignment(sample), wells = result.wells.filter(row => row.sample === sample), used = wells.filter(row => !result.exclusions.get(row.id)).length;
      return `<tr><td><input type="checkbox" data-sample-select="${h(sample)}" aria-label="选择 ${h(sample)}" ${selectedSamples.has(sample) ? 'checked' : ''}></td><td class="strong">${h(sample)}</td><td>${h(QPCR.unique(wells.map(row => row.file)).join(', '))}</td><td>${used} / ${wells.length}</td><td><input class="input-inline" aria-label="${h(sample)} 实验组" data-sample-group="${h(sample)}" value="${h(item.group)}" placeholder="输入组名"></td><td><input class="input-inline" aria-label="${h(sample)} 分层" data-sample-stratum="${h(sample)}" value="${h(item.stratum)}" placeholder="全部"></td><td>${item.group ? '<span class="tag good">已分组</span>' : '<span class="tag warn">待分组</span>'}</td></tr>`;
    }).join('');
    const bulk = `<div class="filterbar">${input('sampleSearch', '搜索样本或组名', sampleSearch)}<span class="muted" id="selectionCount">已选择 ${selectedSamples.size} 个</span><input id="bulkGroup" class="control" placeholder="批量实验组"><input id="bulkStratum" class="control" placeholder="批量分层（可选）">${button('应用分组', 'bulk', 'primary', !selectedSamples.size)}${button('清除选中分组', 'ungroup', 'ghost', !selectedSamples.size)}</div>`;
    $('content').innerHTML = heading('样本分组', '逐一设置样本所属实验组，或多选后批量分配。可按组织、批次等设置独立分层。', button('返回分析概览 ↗', 'overview', 'ghost')) + panel('生物学样本', `<span id="sampleSummary">共 ${result.samples.length} 个样本，${result.unassigned} 个尚未分组。</span> 同名生物学样本使用同一分组。`, bulk + (shown.length ? table(['<input type="checkbox" id="sampleAll" aria-label="选择显示的所有样本" ' + (shown.every(sample => selectedSamples.has(sample)) ? 'checked' : '') + '>', '样本名称', '来源文件', '有效孔 / 总孔', '实验组', '分层', '状态'], rows, `${shown.length} 个可见样本 <span>编辑后离开输入框即应用</span>`) : empty('没有匹配样本', '请导入文件或修改搜索条件。')), button('按名称建议分组', 'suggest', 'ghost', !result.samples.length)) + settingsPanel();
  }

  function wells() {
    const plate = files.find(file => file.id === plateId);
    const plateWells = plate?.wells || [];
    const positions = new Map();
    for (const row of plateWells) { if (!positions.has(row.well)) positions.set(row.well, []); positions.get(row.well).push(row); }
    let grid = '<div class="well-grid"><span></span>' + Array.from({ length: 12 }, (_, i) => `<span class="well-label">${i + 1}</span>`).join('');
    for (const letter of 'ABCDEFGH') {
      grid += `<span class="well-label">${letter}</span>`;
      for (let j = 1; j <= 12; j++) {
        const position = `${letter}${j}`, rows = positions.get(position) || [], first = rows[0];
        const quality = rows.some(row => result.exclusions.get(row.id)) ? 'excluded' : rows.some(row => /inconclusive/i.test(row.status) || row.flags.length) ? 'warn' : rows.length ? 'has-data' : '';
        grid += `<button class="well ${quality}${selectedWell === position ? ' selected' : ''}" data-position="${position}" ${first ? '' : 'disabled'} title="${h(rows.map(row => `${row.well} ${row.sample} ${row.gene}: ${fmt(row.ct)}`).join('\n') || position)}">${first ? h(first.ct === null ? '—' : first.ct.toFixed(1)) : '·'}</button>`;
      }
    }
    grid += '</div>';
    const selectedRows = positions.get(selectedWell) || [];
    const selectedText = selectedRows.length ? `<div class="well-selected">${selectedRows.map(row => `${h(row.well)} · ${h(row.sample)} · ${h(row.gene)} · Ct ${fmt(row.ct)} · ${h(result.exclusions.get(row.id) || row.status || '有效')}`).join('<br>')} &nbsp; ${button('查看该孔曲线 ↗', 'wellCurve', 'ghost')}</div>` : '';
    const platePanel = panel('96 孔板视图', '点击孔位查看详细信息及扩增曲线。单元格显示仪器导出的 Ct。', `<div class="panel-body">${plate ? grid + `<div class="legend"><span><i class="group-dot" style="background:#75a7e5"></i>有效数据</span><span><i class="group-dot" style="background:#e2a46d"></i>待复核</span><span><i class="group-dot" style="background:#e6878e"></i>排除</span><span><i class="group-dot" style="background:#555b69"></i>空孔</span></div>${selectedText}` : empty('等待导入文件', '导入数据后显示板布局。')}</div>`, select('plateId', files.map(file => ({ value: file.id, label: file.name })), plateId));
    const filtered = plateWells.filter(row => {
      const reason = result.exclusions.get(row.id), warning = /inconclusive/i.test(row.status) || row.flags.length;
      return (!wellGene || row.gene === wellGene) && (!selectedWell || row.well === selectedWell) && `${row.sample} ${row.gene} ${row.well} ${row.status}`.toLowerCase().includes(wellSearch.toLowerCase()) && (wellFilter === 'all' || (wellFilter === 'used' && !reason) || (wellFilter === 'excluded' && reason) || (wellFilter === 'warning' && warning));
    });
    const rows = filtered.map(row => {
      const reason = result.exclusions.get(row.id), canChange = !reason || settings.excluded.has(row.id);
      return `<tr><td><input type="checkbox" data-well-include="${h(row.id)}" aria-label="纳入分析 ${h(row.well)} ${h(row.gene)}" ${reason ? '' : 'checked'} ${canChange ? '' : 'disabled'}></td><td class="strong">${h(row.well)}</td><td>${h(row.sample || '—')}</td><td>${h(row.gene || '—')}</td><td class="number">${row.ct === null ? h(row.rawCt || '—') : fmt(row.ct)}</td><td class="number">${fmt(row.tm)}</td><td>${row.status ? `<span class="tag ${/inconclusive/i.test(row.status) ? 'warn' : /no amp/i.test(row.status) ? 'bad' : 'good'}">${h(row.status)}</span>` : '—'}</td><td>${row.flags.map(flag => `<span class="tag warn">${h(flag)}</span>`).join(' ') || '—'}</td><td>${reason ? `<span class="tag bad">${h(reason)}</span>` : '<span class="tag good">纳入</span>'}</td></tr>`;
    }).join('');
    const filters = `<div class="filterbar">${input('wellSearch', '搜索孔位、样本或基因', wellSearch)}${select('wellGene', result.genes, wellGene, '全部基因')}${select('wellFilter', [{ value: 'all', label: '全部状态' }, { value: 'used', label: '纳入分析' }, { value: 'warning', label: '待复核' }, { value: 'excluded', label: '已排除' }], wellFilter)}${selectedWell ? button('清除孔位筛选 ×', 'clearWell', 'ghost') : ''}${button('恢复手动排除孔', 'resetWells', 'ghost', !settings.excluded.size)}</div>`;
    $('content').innerHTML = heading('原始孔位', '核对仪器 Ct、熔解温度与质控标记。可通过复选框手动控制孔位纳入分析。') + platePanel + panel('孔位明细', '保留数值有效的 Inconclusive 孔，除非计算设置中启用了排除。', filters + (filtered.length ? table(['纳入', '孔位', '样本', '目标基因', 'Ct', 'Tm (°C)', '扩增状态', '标记', '分析状态'], rows, `${filtered.length} 个可见孔位 <span>${result.used} 个有效孔（全部文件）</span>`) : empty('没有匹配的孔位', '切换文件或筛选条件。')));
  }

  function curveGroup(row) {
    if (QPCR.isBlank(row)) return { id: 'blank', label: '空白 / 阴性对照' };
    const item = assignment(row.sample);
    return item.group ? { id: QPCR.pair(item.stratum || '全部', item.group), label: groupName(item) } : { id: 'unassigned', label: '未分组' };
  }

  function curveFilterOptions() {
    const groups = new Map(), samples = new Map();
    for (const row of result.wells) {
      const group = curveGroup(row);
      groups.set(group.id, { value: group.id, label: group.label });
      if (row.sample) samples.set(row.sample, { value: row.sample, label: row.sample, detail: group.label });
    }
    const byLabel = (a, b) => a.label.localeCompare(b.label, undefined, { numeric: true });
    return {
      plates: files.map((file, i) => ({ value: file.id, label: file.name, detail: `板 ${i + 1}` })),
      groups: [...groups.values()].sort(byLabel),
      samples: [...samples.values()].sort(byLabel)
    };
  }

  function matchesCurveSelection(kind, value) {
    const selected = curveSelections[kind];
    return !selected.size || selected.has(value);
  }

  function matchesCurveFilters(row) {
    return matchesCurveSelection('plates', row.fileId) && matchesCurveSelection('groups', curveGroup(row).id) && matchesCurveSelection('samples', row.sample) && (!curveGene || row.gene === curveGene) && (!curveWell || row.well === curveWell) && (showExcludedCurves || !result.exclusions.get(row.id));
  }

  function curveBucket(row, plate) {
    const group = curveGroup(row);
    if (curveColorMode === 'sample') return { id: row.sample, label: row.sample || '未命名样本' };
    if (curveColorMode === 'plate') return { id: row.fileId, label: `${plate.label} · ${plate.name}` };
    if (curveColorMode === 'well') return { id: row.id, label: `${plate.label} · ${row.well} · ${row.sample || '—'}` };
    return group;
  }

  function getCurveSeries() {
    const plates = new Map(files.map((file, i) => [file.id, { name: file.name, label: `板 ${i + 1}` }]));
    const colors = new Map();
    const series = [], missingRaw = [];
    let missingWells = 0;
    for (const file of files) {
      const plate = plates.get(file.id);
      const raw = file.curves[curveType];
      let matches = false;
      for (const row of file.wells) {
        const bucket = curveBucket(row, plate);
        if (!colors.has(bucket.id)) {
          const index = colors.size;
          colors.set(bucket.id, index < 8 ? Charts.indexColor(index) : `hsl(${Math.round(index * 137.508) % 360} 66% 67%)`);
        }
        if (!matchesCurveFilters(row)) continue;
        matches = true;
        const points = raw?.get(QPCR.pair(row.well, row.gene)) || [];
        if (!points.length) { missingWells++; continue; }
        const group = curveGroup(row);
        series.push({ id: row.id, fileId: file.id, groupId: group.id, sample: row.sample, gene: row.gene, bucketId: bucket.id, bucketLabel: bucket.label, wellLabel: `${plate.label} · ${row.well} · ${row.sample || '—'} · ${row.gene || '—'}`, label: `${plate.label} · ${file.name}\n${group.label} · ${row.sample || '—'} · ${row.gene || '—'} · ${row.well}`, points, color: colors.get(bucket.id), excluded: Boolean(result.exclusions.get(row.id)), visible: !hiddenCurves.has(row.id) });
      }
      if (matches && !raw?.size) missingRaw.push(`${plate.label} · ${file.name}`);
    }
    return { series, missingRaw, missingWells };
  }

  function curveFilterBox(kind, title, choices) {
    const selection = curveSelections[kind];
    const count = selection.size ? `已选 ${selection.size} / ${choices.length}` : `全部 ${choices.length} 项`;
    const rows = choices.map(item => {
      const label = `${item.label}${item.detail ? ` · ${item.detail}` : ''}`;
      const search = label.toLowerCase();
      return `<label class="curve-choice" data-curve-choice="${h(search)}" title="${h(label)}"${kind === 'samples' && !search.includes(curveSampleSearch.toLowerCase()) ? ' hidden' : ''}><input type="checkbox" data-curve-filter="${kind}" value="${h(item.value)}" ${selection.has(item.value) ? 'checked' : ''}><span class="curve-choice-label"><span>${h(item.label)}</span>${item.detail ? `<small>${h(item.detail)}</small>` : ''}</span></label>`;
    }).join('');
    const chosenNames = choices.filter(item => selection.has(item.value)).map(item => item.label).join('、');
    return `<section class="curve-filter-box"><div class="curve-filter-head"><div><strong>${title}</strong><span title="${h(chosenNames || '包含全部选项')}">${count}</span></div><button class="curve-clear" data-curve-clear="${kind}" ${selection.size ? '' : 'disabled'}>全部</button></div>${kind === 'samples' ? `<div class="curve-filter-search">${input('curveSampleSearch', '搜索样本或实验组', curveSampleSearch)}</div>` : ''}<div class="curve-filter-list" data-curve-list="${kind}">${rows || '<span class="dim">暂无选项</span>'}</div></section>`;
  }

  function curves() {
    const oldScroll = new Map([...document.querySelectorAll('[data-curve-list]')].map(list => [list.dataset.curveList, list.scrollTop]));
    const currentFocus = document.activeElement;
    const filterOptions = curveFilterOptions();
    for (const kind of Object.keys(curveSelections)) {
      const available = new Set(filterOptions[kind].map(item => item.value));
      for (const value of curveSelections[kind]) if (!available.has(value)) curveSelections[kind].delete(value);
    }
    const genes = QPCR.unique(result.wells.map(row => row.gene).filter(Boolean));
    const wells = QPCR.unique(result.wells.map(row => row.well).filter(Boolean)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    if (!genes.includes(curveGene)) curveGene = '';
    if (!wells.includes(curveWell)) curveWell = '';
    const { series: selected, missingRaw, missingWells } = getCurveSeries();
    const visible = selected.filter(item => item.visible).length;
    const filters = `<div class="panel-body"><div class="curve-filter-grid">${curveFilterBox('plates', '实验板', filterOptions.plates)}${curveFilterBox('groups', '实验组', filterOptions.groups)}${curveFilterBox('samples', '样本', filterOptions.samples)}</div><div class="curve-controls curve-extra-controls">${field('目标基因', select('curveGene', genes, curveGene, '全部基因'))}${field('孔位', select('curveWell', wells, curveWell, '全部孔位'))}${field('曲线配色', select('curveColorMode', [{ value: 'group', label: '按实验组' }, { value: 'sample', label: '按样本' }, { value: 'plate', label: '按实验板' }, { value: 'well', label: '按单孔' }], curveColorMode))}${field('纵轴', select('curveScale', [{ value: 'linear', label: '线性坐标' }, { value: 'log', label: 'Log10（仅正值）' }], curveScale))}<label class="check-label curve-include"><input id="showExcludedCurves" type="checkbox" ${showExcludedCurves ? 'checked' : ''}>显示排除孔的曲线</label></div><p class="curve-filter-hint">每类可多选，未勾选时包含该类全部选项；实验板、实验组与样本筛选条件同时生效。</p></div>`;
    const buckets = new Map();
    for (const item of selected) {
      if (!buckets.has(item.bucketId)) buckets.set(item.bucketId, { label: item.bucketLabel, color: item.color, total: 0, visible: 0 });
      const bucket = buckets.get(item.bucketId); bucket.total++; if (item.visible) bucket.visible++;
    }
    const colorLegend = [...buckets].map(([id, bucket]) => `<button data-curve-bucket="${h(id)}" class="${bucket.visible ? '' : 'disabled'}" aria-pressed="${bucket.visible === bucket.total ? 'true' : bucket.visible ? 'mixed' : 'false'}" title="${h(bucket.label)}"><i class="group-dot" style="background:${bucket.color}"></i>${h(bucket.label)} <span class="dim">${bucket.visible}/${bucket.total}</span></button>`).join('');
    const wellLegend = selected.map(item => `<button data-curve-id="${h(item.id)}" title="${h(item.label)}" aria-pressed="${item.visible}" class="${item.visible ? '' : 'disabled'}"><i class="group-dot" style="background:${item.color}"></i>${h(item.wellLabel)}${item.excluded ? ' (排除)' : ''}</button>`).join('');
    const missing = missingWells ? `<div class="curve-data-note">${missingWells} 个匹配孔没有此类原始曲线数据。${missingRaw.length ? `以下实验板缺少${curveType === 'amp' ? '原始扩增' : '原始熔解'}数据：${missingRaw.map(h).join('；')}` : ''}</div>` : '';
    const chart = selected.length ? `${missing}<div class="chart-wrap"><canvas class="chart-canvas" id="curveChart" style="height:390px" role="img" aria-label="${curveType === 'amp' ? '跨板扩增曲线' : '跨板熔解曲线'}"></canvas><div class="chart-tooltip"></div></div><div class="chart-help">曲线为逐孔原始数据 · 悬停查看实验板、分组、样本及孔位${curveScale === 'log' ? ' · 非正值不显示' : ''}</div><div class="curve-legend curve-color-legend">${colorLegend}</div><details class="curve-well-legend" id="curveWellLegend" ${curveLegendOpen ? 'open' : ''}><summary>逐孔图例（${selected.length} 条） · 点击图例切换显示</summary><div class="curve-legend">${wellLegend}</div></details>` : `${missing}${empty('没有匹配的曲线', files.length ? '请调整实验板、实验组、样本或基因筛选。' : '请导入包含原始曲线数据的 Excel 文件。')}`;
    const summary = `${visible}/${selected.length} 条曲线 · ${QPCR.unique(selected.map(item => item.fileId)).length} 块板 · ${QPCR.unique(selected.map(item => item.groupId)).length} 组 · ${QPCR.unique(selected.map(item => item.sample)).length} 个样本 · ${curveType === 'amp' ? 'Cycle / ΔRn' : 'Temperature / Derivative'}`;
    $('content').innerHTML = heading('扩增与熔解曲线', '在同一张图中查看多个实验板、实验组和样本的原始信号。') + panel('跨板曲线筛选', '选择任意组合，比较不同实验组及样本的技术复孔。', filters, button('编辑实验组', 'samples', 'ghost') + button('重置筛选', 'resetCurveFilters', 'ghost')) + panel(curveType === 'amp' ? '扩增曲线' : '熔解曲线', summary, chart, `${segmented('curve-type', [['amp', '扩增曲线'], ['melt', '熔解曲线']], curveType)}${button('显示全部', 'showCurves', 'ghost', selected.every(item => item.visible))}${button('↓ PNG', 'png', 'ghost', !visible)}`);
    if ($('curveChart')) Charts.curveChart($('curveChart'), selected, curveType, curveScale);
    for (const list of document.querySelectorAll('[data-curve-list]')) list.scrollTop = oldScroll.get(list.dataset.curveList) || 0;
    if (currentFocus?.dataset.curveFilter) {
      const replacement = [...document.querySelectorAll('[data-curve-filter]')].find(item => item.dataset.curveFilter === currentFocus.dataset.curveFilter && item.value === currentFocus.value);
      replacement?.focus({ preventScroll: true });
    }
  }

  function config() {
    $('content').innerHTML = heading('计算设置', '设置技术孔质量筛选和相对表达计算参数。') + settingsPanel() + `<div class="split-grid">${panel('质量控制', '筛选条件在每次计算时实时应用。', `<div class="panel-body settings-checks"><label class="check-label"><input id="excludeInconclusive" type="checkbox" ${settings.excludeInconclusive ? 'checked' : ''}> 排除 Inconclusive 孔</label>${field('Ct 上限（留空表示不限制）', `<input id="maxCt" class="control" type="number" min="0.01" step="0.1" value="${settings.maxCt ?? ''}" placeholder="例如 35">`)}${field('技术复孔 SD 提示阈值', `<input id="sdLimit" class="control" type="number" min="0" step="0.1" value="${settings.sdLimit}">`)}<span class="muted">仪器 Omit、空白对照、无效 Ct 和 No Amp 默认排除。SD 超过阈值仅提示，可在原始孔位中手动排除。</span></div>`)}${panel('计算方法', 'Livak 2⁻ΔΔCt 相对定量方法', `<div class="panel-body formula"><div><span>复孔 Ct</span><code>mean(Ct)</code></div><div><span>样本 ΔCt</span><code>Ct(target) − Ct(ref)</code></div><div><span>校准组 ΔCt</span><code>mean(ΔCt control)</code></div><div><span>样本 ΔΔCt</span><code>ΔCt − mean(ΔCt control)</code></div><div><span>相对表达量</span><code>2^(−ΔΔCt)</code></div><p class="muted">分组柱高为 2^(−mean(ΔΔCt))。SD / SEM 在 ΔΔCt 尺度计算后反变换，校准组柱高为 1。每个有效生物学样本计作一个重复，适用于目标基因及内参扩增效率相近且接近 100% 的情况。</p><a class="side-link" href="https://pubmed.ncbi.nlm.nih.gov/11846609/" target="_blank" rel="noopener">原始方法文献 ↗</a></div>`)}</div>`;
  }

  function render() {
    ({ overview, samples, wells, curves, settings: config })[tab]();
  }

  function resetCurveFilters() {
    for (const selection of Object.values(curveSelections)) selection.clear();
    curveGene = ''; curveWell = ''; curveSampleSearch = ''; hiddenCurves.clear();
  }

  function setDemo() {
    const data = QPCR.demo(); files = data.files; settings = data.settings; demo = true;
    selectedSamples.clear(); resetCurveFilters(); gene = 'Sgk1'; curveGene = 'Sgk1'; curveColorMode = 'group'; selectedWell = '';
    go('overview'); tell('已加载虚构的示例实验数据。');
  }

  async function importFiles(list) {
    if (!list.length || busy) return;
    busy = true; $('importBtn').disabled = true; $('importBtn').textContent = '导入中…';
    const imported = [], errors = [];
    for (const item of list) {
      if (!/\.xlsx$/i.test(item.name)) { errors.push(`${item.name}：仅支持指定 QuantStudio™ 5 软件导出的 .xlsx 文件`); continue; }
      if ([...(demo ? [] : files), ...imported].some(file => file.name === item.name && file.size === item.size && file.modified === item.lastModified)) { errors.push(`${item.name}：已导入`); continue; }
      try {
        const book = XLSX.read(await item.arrayBuffer(), { type: 'array' });
        imported.push(QPCR.parseWorkbook(book, XLSX, { id: `plate-${nextFileId++}`, name: item.name, size: item.size, modified: item.lastModified }));
      } catch (error) { errors.push(`${item.name}：${error.message}`); }
    }
    if (imported.length) {
      const fresh = demo || !files.length;
      if (demo) { files = []; settings = QPCR.defaults(); selectedSamples.clear(); hiddenCurves.clear(); }
      demo = false; files.push(...imported);
      for (const row of imported.flatMap(item => item.wells)) {
        if (row.sample && !QPCR.isBlank(row) && !settings.assignments.has(row.sample)) settings.assignments.set(row.sample, { group: row.group, stratum: '全部' });
      }
      if (!settings.reference) {
        const refs = QPCR.unique(files.map(file => file.reference).filter(Boolean));
        if (refs.length === 1 && allWells().some(row => row.gene === refs[0])) settings.reference = refs[0];
      }
      if (fresh) {
        resetCurveFilters();
        curveGene = QPCR.unique(allWells().map(row => row.gene)).find(item => item && item !== settings.reference) || '';
        curveColorMode = 'sample';
      }
      selectedWell = ''; sampleSearch = '';
      go('samples');
    }
    busy = false; $('importBtn').disabled = false; $('importBtn').innerHTML = '<span class="plus">＋</span> 导入数据';
    tell([imported.length ? `成功导入 ${imported.length} 个文件，共 ${imported.reduce((sum, file) => sum + file.wells.length, 0)} 个原始孔位。` : '', ...errors].filter(Boolean).join('\n') || '没有导入文件。');
  }

  function exportWorkbook() {
    const book = XLSX.utils.book_new();
    const add = (title, header, rows) => XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([header, ...rows]), title);
    add('样本结果', ['Sample', 'Stratum', 'Group', 'Target', 'Reference', 'Target Ct Mean', 'Target Ct SD', 'Target n', 'Reference Ct Mean', 'Reference Ct SD', 'Reference n', 'Delta Ct', 'Calibrator Delta Ct', 'Calibrator n', 'Delta Delta Ct', '2^-Delta Delta Ct', 'Notes'], result.rows.map(row => [row.sample, row.stratum, row.group, row.gene, settings.reference, row.target?.mean, row.target?.sd, row.target?.n, row.reference?.mean, row.reference?.sd, row.reference?.n, row.delta, row.calibration, row.calibrationN, row.dd, row.fold, row.notes.join('; ')]));
    add('分组汇总', ['Stratum', 'Group', 'Target', 'n', 'Mean Delta Ct', 'Delta Ct SD', 'Mean Delta Delta Ct', 'Delta Delta Ct SD', 'Relative Expression (geometric mean)', 'SD Lower', 'SD Upper', 'SEM Lower', 'SEM Upper'], result.groups.map(group => {
      const sd = group.ddSD, sem = sd === null ? null : sd / Math.sqrt(group.n);
      const within = (distance, sign) => group.dd === null || distance === null ? null : 2 ** -(group.dd + distance * sign);
      return [group.stratum, group.group, group.gene, group.n, group.delta, group.deltaSD, group.dd, sd, group.fold, within(sd, 1), within(sd, -1), within(sem, 1), within(sem, -1)];
    }));
    add('原始孔位', ['File', 'Well', 'Sample', 'Target', 'CT', 'Raw CT', 'Tm1', 'Instrument Omit', 'Amp Status', 'Flags', 'Included', 'Exclusion', 'Group', 'Stratum'], result.wells.map(row => [row.file, row.well, row.sample, row.gene, row.ct, row.rawCt, row.tm, row.omitted, row.status, row.flags.join(', '), !result.exclusions.get(row.id), result.exclusions.get(row.id), assignment(row.sample).group, assignment(row.sample).stratum]));
    add('计算设置', ['Setting', 'Value'], [['Example', demo], ['Reference gene', settings.reference], ['Calibration mode', settings.mode], ...[...settings.calibrators].map(([id, value]) => [`Calibrator ${id}`, value]), ['Exclude Inconclusive', settings.excludeInconclusive], ['Max Ct', settings.maxCt], ['Technical SD warning threshold', settings.sdLimit], ['Method', '2^(-ΔΔCt), control mean ΔCt; group fold geometric mean'], ...result.warnings.map(message => ['Warning', message])]);
    XLSX.writeFile(book, 'qPCR_相对表达分析.xlsx'); tell('已导出计算结果、分组汇总、原始孔位及设置。');
  }

  function bulk(clear = false) {
    const group = QPCR.clean($('bulkGroup')?.value), stratum = QPCR.clean($('bulkStratum')?.value);
    if (!clear && !group && !stratum) { tell('请输入实验组名称或分层名称。'); return; }
    for (const sample of selectedSamples) {
      const old = assignment(sample);
      settings.assignments.set(sample, { group: clear ? '' : group || old.group, stratum: stratum || old.stratum || '全部' });
    }
    selectedSamples.clear(); refresh();
  }

  function suggest() {
    if (!confirm('按样本名（例如 OB_CON1 → 分层 OB、实验组 CON）为尚未分组的样本生成建议，并可继续手动修改？')) return;
    for (const sample of result.samples) {
      const old = assignment(sample);
      if (old.group) continue;
      const prefix = sample.match(/^([^_]+)_(.+?)[-_]?\d+$/);
      const suffix = sample.match(/^(.+?)[-_]?\d+$/);
      if (prefix) settings.assignments.set(sample, { group: prefix[2], stratum: prefix[1] });
      else if (suffix) settings.assignments.set(sample, { group: suffix[1], stratum: old.stratum || '全部' });
    }
    refresh(); tell('已根据名称生成建议分组，请检查并手动选择校准组。');
  }

  function action(name) {
    if (name in titles) return go(name);
    if (name === 'import') $('fileInput').click();
    if (name === 'png') { const canvas = $('groupChart') || $('curveChart'); if (canvas) Charts.download(canvas, `qPCR_${tab === 'curves' ? curveType : gene + '_' + metric}.png`); }
    if (name === 'bulk') bulk();
    if (name === 'ungroup') bulk(true);
    if (name === 'suggest') suggest();
    if (name === 'clearWell') { selectedWell = ''; refresh(); }
    if (name === 'resetWells') { settings.excluded.clear(); refresh(); }
    if (name === 'showCurves') { hiddenCurves.clear(); refresh(); }
    if (name === 'resetCurveFilters') { resetCurveFilters(); refresh(); }
    if (name === 'wellCurve') { resetCurveFilters(); curveSelections.plates.add(plateId); curveWell = selectedWell; curveType = 'amp'; go('curves'); }
  }

  document.addEventListener('click', event => {
    const target = event.target.closest('button');
    if (!target) return;
    const data = target.dataset;
    if (data.tab) go(data.tab);
    if (data.action) action(data.action);
    if (data.metric) { metric = data.metric; refresh(); }
    if (data.curveType) { curveType = data.curveType; refresh(); }
    if (data.position) { selectedWell = selectedWell === data.position ? '' : data.position; refresh(); }
    if (data.curveId) { hiddenCurves.has(data.curveId) ? hiddenCurves.delete(data.curveId) : hiddenCurves.add(data.curveId); refresh(); }
    if (data.curveClear) { curveSelections[data.curveClear].clear(); refresh(); }
    if (data.curveBucket !== undefined) {
      const items = getCurveSeries().series.filter(item => item.bucketId === data.curveBucket);
      const hide = items.every(item => item.visible);
      for (const item of items) hide ? hiddenCurves.add(item.id) : hiddenCurves.delete(item.id);
      refresh();
    }
    if (data.remove) {
      files = files.filter(file => file.id !== data.remove);
      if (!files.length) { demo = false; settings = QPCR.defaults(); selectedSamples.clear(); }
      refresh();
    }
  });

  $('content').addEventListener('change', event => {
    const target = event.target, data = target.dataset, value = target.value;
    const lookup = { reference: 'reference', calMode: 'mode' };
    if (target.id in lookup) settings[lookup[target.id]] = value;
    else if (target.id === 'targetGene') gene = value;
    else if (target.id === 'errorType') errorType = value;
    else if (data.cal !== undefined) settings.calibrators.set(data.cal, value);
    else if (data.sampleGroup !== undefined || data.sampleStratum !== undefined) {
      const sample = data.sampleGroup ?? data.sampleStratum;
      const item = { ...assignment(sample) };
      if (data.sampleGroup !== undefined) item.group = QPCR.clean(value);
      else item.stratum = QPCR.clean(value) || '全部';
      settings.assignments.set(sample, item);
      target.value = data.sampleGroup !== undefined ? item.group : item.stratum;
      result = QPCR.compute(files, settings);
      target.closest('tr').lastElementChild.innerHTML = item.group ? '<span class="tag good">已分组</span>' : '<span class="tag warn">待分组</span>';
      $('sampleSummary').textContent = `共 ${result.samples.length} 个样本，${result.unassigned} 个尚未分组。`;
      $('normalizationPanel').outerHTML = settingsPanel();
      return;
    }
    else if (data.sampleSelect !== undefined || target.id === 'sampleAll') {
      const items = data.sampleSelect !== undefined ? [data.sampleSelect] : visibleSamples();
      for (const item of items) target.checked ? selectedSamples.add(item) : selectedSamples.delete(item);
      if (target.id === 'sampleAll') document.querySelectorAll('[data-sample-select]').forEach(box => { box.checked = target.checked; });
      else $('sampleAll').checked = visibleSamples().every(sample => selectedSamples.has(sample));
      $('selectionCount').textContent = `已选择 ${selectedSamples.size} 个`;
      document.querySelectorAll('[data-action=bulk],[data-action=ungroup]').forEach(button => { button.disabled = !selectedSamples.size; });
      return;
    }
    else if (data.wellInclude !== undefined) target.checked ? settings.excluded.delete(data.wellInclude) : settings.excluded.add(data.wellInclude);
    else if (target.id === 'plateId') { plateId = value; selectedWell = ''; }
    else if (target.id === 'wellGene') wellGene = value;
    else if (target.id === 'wellFilter') wellFilter = value;
    else if (data.curveFilter) { const selection = curveSelections[data.curveFilter]; target.checked ? selection.add(value) : selection.delete(value); }
    else if (target.id === 'curveGene') curveGene = value;
    else if (target.id === 'curveWell') curveWell = value;
    else if (target.id === 'curveColorMode') curveColorMode = value;
    else if (target.id === 'curveScale') curveScale = value;
    else if (target.id === 'showExcludedCurves') showExcludedCurves = target.checked;
    else if (target.id === 'excludeInconclusive') settings.excludeInconclusive = target.checked;
    else if (target.id === 'maxCt') { if (value && (!Number.isFinite(+value) || +value <= 0)) { tell('Ct 上限需大于 0。'); } else settings.maxCt = value ? +value : null; }
    else if (target.id === 'sdLimit') { if (value && Number.isFinite(+value) && +value >= 0) settings.sdLimit = +value; else tell('请填写有效的 SD 阈值。'); }
    else return;
    refresh();
  });

  $('content').addEventListener('input', event => {
    const id = event.target.id, value = event.target.value;
    if (id === 'sampleSearch') sampleSearch = value;
    else if (id === 'overviewSearch') overviewFilter = value;
    else if (id === 'wellSearch') wellSearch = value;
    else if (id === 'curveSampleSearch') {
      curveSampleSearch = value;
      document.querySelectorAll('[data-curve-list="samples"] [data-curve-choice]').forEach(item => { item.hidden = !item.dataset.curveChoice.includes(value.toLowerCase()); });
      return;
    }
    else return;
    render();
    const replacement = $(id); replacement?.focus(); replacement?.setSelectionRange(value.length, value.length);
  });
  $('content').addEventListener('toggle', event => {
    if (event.target.id === 'curveWellLegend' && event.target.isConnected) curveLegendOpen = event.target.open;
  }, true);
  $('importBtn').onclick = $('sideImport').onclick = $('projectButton').onclick = () => $('fileInput').click();
  $('loadDemo').onclick = () => { if (demo || !files.length || confirm('加载示例将替换当前工作区中的数据，是否继续？')) setDemo(); };
  $('fileInput').onchange = event => { importFiles([...event.target.files]); event.target.value = ''; };
  $('exportBtn').onclick = exportWorkbook;
  let dragCount = 0;
  document.addEventListener('dragenter', event => { if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); dragCount++; $('dropOverlay').classList.add('active'); } });
  document.addEventListener('dragover', event => { if (event.dataTransfer.types.includes('Files')) event.preventDefault(); });
  document.addEventListener('dragleave', () => { if (--dragCount <= 0) { dragCount = 0; $('dropOverlay').classList.remove('active'); } });
  document.addEventListener('drop', event => { event.preventDefault(); dragCount = 0; $('dropOverlay').classList.remove('active'); importFiles([...event.dataTransfer.files]); });
  window.addEventListener('keydown', event => { if (!event.ctrlKey && !event.metaKey && !event.altKey && !/INPUT|SELECT|TEXTAREA/.test(event.target.tagName) && /^[1-5]$/.test(event.key)) go(Object.keys(titles)[Number(event.key) - 1]); });
  let resizeTimer;
  window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { if (tab === 'overview' || tab === 'curves') render(); }, 120); });
  refresh();
})();
