(function (root) {
  'use strict';

  const clean = value => String(value ?? '').trim();
  const key = value => clean(value).toLowerCase().replace(/[\s_-]+/g, '');
  const number = value => clean(value) !== '' && Number.isFinite(Number(value)) ? Number(value) : null;
  const mean = values => values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
  function sd(values) {
    if (values.length < 2) return null;
    const average = mean(values);
    return Math.sqrt(values.reduce((sum, value) => sum + (value - average) ** 2, 0) / (values.length - 1));
  }
  const unique = values => [...new Set(values)];
  const pair = (a, b) => JSON.stringify([a, b]);
  const isBlank = row => /^(blank|ntc|no[\s_-]*template|negative[\s_-]*control|空白|阴性对照)(?:\d+)?$/i.test(row.sample) || /^(ntc|negative|blank)$/i.test(row.task);

  function readTable(book, XLSX, sheetName, columns) {
    const names = sheetName ? book.SheetNames.filter(name => key(name) === key(sheetName)) : book.SheetNames;
    for (const name of names) {
      const rows = XLSX.utils.sheet_to_json(book.Sheets[name], { header: 1, defval: '', raw: true });
      const header = rows.findIndex(row => columns.every(column => row.some(cell => key(cell) === key(column))));
      if (header < 0) continue;
      const headings = rows[header].map(key);
      return { rows, header, data: rows.slice(header + 1).map(row => Object.fromEntries(headings.map((heading, i) => [heading, row[i] ?? '']))) };
    }
    return null;
  }

  function parseWorkbook(book, XLSX, file) {
    const required = ['Sample Name', 'Target Name', 'CT'];
    const table = readTable(book, XLSX, 'Results', required);
    if (!table) throw new Error('找不到符合 QuantStudio™ 5 导出格式的 Results 工作表（需包含 Sample Name、Target Name、CT 列）');
    const metadata = new Map(table.rows.slice(0, table.header).map(row => [key(row[0]), clean(row[1])]));
    const instrument = metadata.get('instrumenttype') || '';
    const block = metadata.get('blocktype') || '';
    const normalize = value => value.toLowerCase().replace(/[™®\s-]/g, '');
    if (!['quantstudio5system', 'quantstudio5realtimepcrsystem'].includes(normalize(instrument))) {
      throw new Error(`仪器型号不符合要求（${instrument || '缺少 Instrument Type'}），仅支持 QuantStudio™ 5`);
    }
    if (normalize(block) !== '96well0.2mlblock') {
      throw new Error(`反应模块不符合要求（${block || '缺少 Block Type'}），仅支持 96-Well 0.2 mL Block`);
    }
    const setup = readTable(book, XLSX, 'Sample Setup', ['Sample Name', 'Target Name']);
    const groups = new Map();
    for (const row of setup?.data || []) {
      if (clean(row.samplename) && clean(row.biogroupname)) groups.set(clean(row.samplename), clean(row.biogroupname));
    }
    const reference = table.rows.find(row => key(row[0]) === 'endogenouscontrol')?.[1];
    const wells = [];
    for (const row of table.data) {
      const sample = clean(row.samplename), gene = clean(row.targetname);
      const well = clean(row.wellposition || row.well);
      if (!sample && !gene) continue;
      if (!sample && !well) continue;
      const ct = number(row.ct);
      const flags = ['cqconf', 'highsd', 'mtp', 'outlierrg', 'expfail'].filter(flag => /^(y|yes|true|1)$/i.test(clean(row[flag]))).map(flag => flag.toUpperCase());
      wells.push({ id: `${file.id}:${wells.length}`, fileId: file.id, file: file.name, well: well || String(wells.length + 1), sample, gene, task: clean(row.task), ct: ct !== null && ct > 0 ? ct : null, rawCt: clean(row.ct), omitted: /^(y|yes|true|1)$/i.test(clean(row.omit)), status: clean(row.ampstatus), tm: number(row.tm1), flags, group: clean(row.biogroupname) || groups.get(sample) || '' });
    }
    if (!wells.length) throw new Error('结果工作表中没有有效的样本行');
    const curves = {};
    const curveTypes = [
      ['amp', 'Amplification Data', 'Cycle', 'Delta Rn'],
      ['melt', 'Melt Curve Raw Data', 'Temperature', 'Derivative']
    ];
    for (const [type, name, xColumn, yColumn] of curveTypes) {
      const points = readTable(book, XLSX, name, [xColumn, yColumn, 'Well Position']);
      curves[type] = new Map();
      for (const row of points?.data || []) {
        const x = number(row[key(xColumn)]), y = number(row[key(yColumn)]);
        const well = clean(row.wellposition), gene = clean(row.targetname);
        if (x === null || y === null || !well) continue;
        const seriesKey = pair(well, gene);
        if (!curves[type].has(seriesKey)) curves[type].set(seriesKey, []);
        curves[type].get(seriesKey).push([x, y]);
      }
      for (const series of curves[type].values()) series.sort((a, b) => a[0] - b[0]);
    }
    return { ...file, reference: clean(reference), wells, curves };
  }

  function exclusion(row, settings) {
    if (settings.excluded.has(row.id)) return '手动排除';
    if (row.omitted) return '仪器 Omit';
    if (isBlank(row)) return '空白/阴性对照';
    if (!row.sample || !row.gene) return '缺少样本或基因';
    if (row.ct === null) return 'Ct 无效';
    if (/^(no amp|no amplification)$/i.test(row.status)) return 'No Amp';
    if (settings.excludeInconclusive && /inconclusive/i.test(row.status)) return 'Inconclusive';
    if (settings.maxCt !== null && row.ct > settings.maxCt) return '超过 Ct 上限';
    return '';
  }

  function compute(files, settings) {
    const wells = files.flatMap(file => file.wells);
    const samples = unique(wells.filter(row => row.sample && row.gene && !isBlank(row)).map(row => row.sample));
    const genes = unique(wells.filter(row => row.gene && !isBlank(row)).map(row => row.gene));
    const targets = genes.filter(gene => gene !== settings.reference);
    const batches = new Map();
    const exclusions = new Map();
    for (const row of wells) {
      const reason = exclusion(row, settings);
      exclusions.set(row.id, reason);
      if (reason) continue;
      const batchKey = pair(row.sample, row.gene);
      if (!batches.has(batchKey)) batches.set(batchKey, []);
      batches.get(batchKey).push(row);
    }
    const stats = new Map();
    for (const [batchKey, rows] of batches) {
      const cts = rows.map(row => row.ct);
      stats.set(batchKey, { mean: mean(cts), sd: sd(cts), n: cts.length, plates: unique(rows.map(row => row.fileId)).length });
    }
    const rows = [], warnings = [];
    for (const sample of samples) {
      const assignment = settings.assignments.get(sample) || {};
      const group = clean(assignment.group), stratum = clean(assignment.stratum) || '全部';
      const reference = stats.get(pair(sample, settings.reference));
      for (const gene of targets) {
        const target = stats.get(pair(sample, gene));
        const delta = target && reference ? target.mean - reference.mean : null;
        const notes = [];
        if (!target) notes.push('缺目标 Ct');
        if (!reference) notes.push('缺内参 Ct');
        if (target?.n === 1 || reference?.n === 1) notes.push('单个有效技术孔');
        if ((target?.sd ?? 0) > settings.sdLimit || (reference?.sd ?? 0) > settings.sdLimit) notes.push('技术复孔 SD 偏高');
        if (target?.plates > 1 || reference?.plates > 1) notes.push('同名样本跨板合并');
        rows.push({ sample, group, stratum, gene, target, reference, delta, notes });
      }
    }
    const calibrators = new Map();
    for (const row of rows) {
      const calibration = settings.calibrators.get(settings.mode === 'global' ? '*' : row.stratum);
      const groupKey = settings.mode === 'global' ? pair(row.stratum, row.group) : row.group;
      if (!row.group || !calibration || groupKey !== calibration || row.delta === null) continue;
      const calKey = pair(settings.mode === 'global' ? '*' : row.stratum, row.gene);
      if (!calibrators.has(calKey)) calibrators.set(calKey, []);
      calibrators.get(calKey).push(row.delta);
    }
    const summaries = new Map();
    for (const row of rows) {
      const calKey = pair(settings.mode === 'global' ? '*' : row.stratum, row.gene);
      const values = calibrators.get(calKey) || [];
      row.calibration = mean(values);
      row.calibrationN = values.length;
      row.dd = row.group && row.delta !== null && row.calibration !== null ? row.delta - row.calibration : null;
      row.fold = row.dd !== null ? 2 ** -row.dd : null;
      if (!row.group) row.notes.push('尚未分组');
      else if (row.calibration === null) row.notes.push('缺有效校准组');
      if (row.group && row.delta !== null) {
        const id = JSON.stringify([row.stratum, row.group, row.gene]);
        if (!summaries.has(id)) summaries.set(id, { stratum: row.stratum, group: row.group, gene: row.gene, rows: [] });
        summaries.get(id).rows.push(row);
      }
    }
    const groups = [...summaries.values()].map(group => {
      const deltas = group.rows.map(row => row.delta), dds = group.rows.map(row => row.dd).filter(value => value !== null);
      const dd = mean(dds), spread = sd(dds);
      return { ...group, n: deltas.length, delta: mean(deltas), deltaSD: sd(deltas), dd, ddSD: spread, fold: dd === null ? null : 2 ** -dd };
    });
    const inconclusive = wells.filter(row => /inconclusive/i.test(row.status)).length;
    const flagged = wells.filter(row => row.flags.length).length;
    const unassigned = samples.filter(sample => !clean(settings.assignments.get(sample)?.group)).length;
    const highSD = [...stats.values()].filter(stat => (stat.sd ?? 0) > settings.sdLimit).length;
    const crossPlate = [...stats.values()].filter(stat => stat.plates > 1).length;
    if (unassigned) warnings.push(`${unassigned} 个样本尚未分组，请在样本分组中设置。`);
    if (inconclusive) warnings.push(`${inconclusive} 个孔标记为 Inconclusive；当前${settings.excludeInconclusive ? '排除' : '保留符合其他条件的有效 Ct'}。`);
    if (flagged) warnings.push(`${flagged} 个孔包含仪器质控标记，详情见原始孔位。`);
    if (highSD) warnings.push(`${highSD} 组技术复孔的 Ct SD > ${settings.sdLimit}。`);
    if (crossPlate) warnings.push(`${crossPlate} 组同名样本/基因跨板合并，计算未应用板间校正。`);
    if (rows.some(row => row.group && row.delta !== null && row.calibration === null)) warnings.push('部分分层或基因尚无有效校准值。');
    return { wells, samples, genes, targets, stats, rows, groups, exclusions, warnings, inconclusive, flagged, unassigned, highSD, used: wells.filter(row => !exclusions.get(row.id)).length };
  }

  function defaults() {
    return { reference: '', mode: 'stratum', assignments: new Map(), calibrators: new Map(), excluded: new Set(), excludeInconclusive: false, maxCt: null, sdLimit: 0.5 };
  }

  function demo() {
    const file = { id: 'demo-1', name: '示例_96well.xlsx', reference: 'B-actin', wells: [], curves: { amp: new Map(), melt: new Map() } };
    const settings = defaults();
    settings.reference = 'B-actin';
    settings.calibrators.set('全部', 'Control');
    const groups = ['Control', 'Treatment A', 'Treatment B'];
    const genes = ['B-actin', 'Sgk1', 'Atf3'];
    groups.forEach((group, gi) => {
      for (let s = 0; s < 3; s++) {
        const sample = ['CON', 'TR-A', 'TR-B'][gi] + '-' + (s + 1);
        settings.assignments.set(sample, { group, stratum: '全部' });
        genes.forEach((gene, j) => {
          for (let r = 0; r < 3; r++) {
            const i = file.wells.length;
            const ct = +(16 + s * 0.15 + [0, 5.6, 8.2][j] + (j ? [[0, 0, 0], [0, -1.28, -0.88], [0, 0.55, -1.6]][gi][j] : 0) + (s - 1) * (j * 0.19 + gi * 0.12) + (r - 1) * 0.12 + Math.sin(i * 2) * 0.04).toFixed(3);
            const well = `${String.fromCharCode(65 + Math.floor(i / 12))}${i % 12 + 1}`;
            file.wells.push({ id: `${file.id}:${i}`, fileId: file.id, file: file.name, well, sample, gene, ct, rawCt: String(ct), omitted: false, task: 'UNKNOWN', status: i === 44 || i === 66 ? 'Inconclusive' : 'Amp', tm: 81 + j * 1.6, flags: [], group });
            file.curves.amp.set(pair(well, gene), Array.from({ length: 40 }, (_, k) => [k + 1, Math.round(90000 / (1 + Math.exp(-(k + 1 - ct - 4) / 2.2)) - 550)]));
            file.curves.melt.set(pair(well, gene), Array.from({ length: 100 }, (_, k) => [60 + k * 0.33, Math.round(85000 * Math.exp(-((60 + k * 0.33 - 81 - j * 1.6) ** 2) / 1.5))]));
          }
        });
      }
    });
    return { files: [file], settings };
  }

  const api = { parseWorkbook, compute, defaults, demo, mean, sd, pair, unique, isBlank, clean };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.QPCR = api;
})(typeof window !== 'undefined' ? window : globalThis);
