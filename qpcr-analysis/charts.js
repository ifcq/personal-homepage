(function () {
  'use strict';
  const palette = ['#8280ee', '#60baa9', '#e2a46d', '#75a7e5', '#d18bc9', '#bed27c', '#e6878e', '#95a0c8'];
  const backgrounds = { bg: '#17181c', grid: '#2b2d35', label: '#a0a3af', text: '#e5e5ed' };
  const indexColor = index => palette[index % palette.length];
  const nice = value => {
    if (!Number.isFinite(value)) return '—';
    if (value === 0) return '0';
    if (Math.abs(value) < .001 || Math.abs(value) >= 1000000) return value.toExponential(1);
    return Number(value.toPrecision(4)).toLocaleString('en-US', { maximumFractionDigits: 5 });
  };

  function setup(canvas) {
    const width = Math.max(240, canvas.clientWidth), height = Math.max(200, canvas.clientHeight);
    const ratio = Math.min(3, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.fillStyle = backgrounds.bg;
    ctx.fillRect(0, 0, width, height);
    ctx.lineWidth = 1;
    ctx.font = '11px Inter, Microsoft YaHei UI, sans-serif';
    return { ctx, width, height };
  }

  function ticks(min, max, count = 5) {
    const raw = (max - min) / count || 1;
    const magnitude = 10 ** Math.floor(Math.log10(Math.abs(raw)));
    const step = [1, 2, 2.5, 5, 10].find(n => n * magnitude >= raw) * magnitude;
    const low = Math.floor(min / step) * step, high = Math.ceil(max / step) * step;
    const marks = [];
    for (let i = 0; i <= Math.round((high - low) / step); i++) marks.push(low + i * step);
    return { low, high: high === low ? low + step : high, marks };
  }

  function axes(ctx, box, yTicks, yLabel) {
    const y = value => box.bottom - (value - yTicks.low) / (yTicks.high - yTicks.low) * (box.bottom - box.top);
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (const value of yTicks.marks) {
      const loc = y(value);
      ctx.strokeStyle = backgrounds.grid;
      ctx.beginPath(); ctx.moveTo(box.left, loc); ctx.lineTo(box.right, loc); ctx.stroke();
      ctx.fillStyle = backgrounds.label;
      ctx.fillText(nice(Math.abs(value) < 1e-10 ? 0 : value), box.left - 9, loc);
    }
    ctx.textAlign = 'left'; ctx.textBaseline = 'bottom'; ctx.fillStyle = backgrounds.label;
    ctx.fillText(yLabel, box.left, box.top - 7);
    return y;
  }

  function hover(canvas, hits) {
    canvas.onmousemove = event => {
      const tooltip = canvas.parentElement.querySelector('.chart-tooltip');
      if (!tooltip) return;
      const rect = canvas.getBoundingClientRect(), x = event.clientX - rect.left, y = event.clientY - rect.top;
      const hit = hits.find(p => x >= p.left && x <= p.right && y >= p.top && y <= p.bottom);
      if (!hit) { tooltip.style.display = 'none'; return; }
      tooltip.textContent = hit.text;
      tooltip.style.display = 'block';
      tooltip.style.left = `${Math.max(6, Math.min(canvas.parentElement.clientWidth - tooltip.offsetWidth - 8, x + 20))}px`;
      tooltip.style.top = `${Math.max(4, y - tooltip.offsetHeight - 1)}px`;
    };
    canvas.onmouseleave = () => { const tooltip = canvas.parentElement.querySelector('.chart-tooltip'); if (tooltip) tooltip.style.display = 'none'; };
  }

  function groupData(group, metric, errorType) {
    const isFold = metric === 'fold';
    const values = group.rows.map(row => metric === 'ct' ? row.target?.mean : row[metric]).filter(Number.isFinite);
    const center = metric === 'ct' ? QPCR.mean(values) : group[metric];
    const logSpread = isFold ? group.ddSD : QPCR.sd(values);
    const error = logSpread === null || errorType === 'none' ? 0 : logSpread / (errorType === 'sem' ? Math.sqrt(values.length) : 1);
    return { ...group, center, values, error, low: center === null ? null : isFold ? 2 ** -(group.dd + error) : center - error, high: center === null ? null : isFold ? 2 ** -(group.dd - error) : center + error };
  }

  function groupChart(canvas, groups, metric, errorType) {
    const { ctx, width, height } = setup(canvas);
    const data = groups.map(group => groupData(group, metric, errorType)).filter(group => Number.isFinite(group.center));
    if (!data.length) { hover(canvas, []); return; }
    const box = { left: 61, right: width - 15, top: 29, bottom: height - 54 };
    const minimum = Math.min(0, ...data.flatMap(group => [group.low, ...group.values]));
    const maximum = Math.max(metric === 'fold' ? 1 : 0, ...data.flatMap(group => [group.high, ...group.values]));
    const range = maximum - minimum || 1;
    const scale = ticks(minimum < 0 ? minimum - range * .05 : 0, maximum + range * .09);
    const y = axes(ctx, box, scale, metric === 'fold' ? '相对表达量（2⁻ΔΔCt）' : metric === 'delta' ? 'ΔCt' : '平均 Ct');
    const step = (box.right - box.left) / data.length, barWidth = Math.max(5, Math.min(61, step * .44));
    const baseline = y(0), hits = [];
    if (metric === 'fold') {
      ctx.save(); ctx.setLineDash([5, 5]); ctx.strokeStyle = '#9c9cae'; ctx.beginPath(); ctx.moveTo(box.left, y(1)); ctx.lineTo(box.right, y(1)); ctx.stroke(); ctx.restore();
    }
    data.forEach((group, i) => {
      const x = box.left + step * (i + .5), color = indexColor(i), top = y(group.center);
      ctx.globalAlpha = .84; ctx.fillStyle = color;
      ctx.fillRect(x - barWidth / 2, Math.min(top, baseline), barWidth, Math.max(1, Math.abs(baseline - top)));
      ctx.globalAlpha = 1;
      if (errorType !== 'none' && group.values.length > 1) {
        ctx.strokeStyle = '#dcdce7'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(x, y(group.low)); ctx.lineTo(x, y(group.high)); ctx.moveTo(x - 6, y(group.low)); ctx.lineTo(x + 6, y(group.low)); ctx.moveTo(x - 6, y(group.high)); ctx.lineTo(x + 6, y(group.high)); ctx.stroke();
        ctx.lineWidth = 1;
      }
      for (let j = 0; j < group.values.length; j++) {
        const dotX = x + ((j % 7) - 3) * Math.min(5, barWidth / 10), dotY = y(group.values[j]);
        ctx.fillStyle = '#f2f2fa'; ctx.strokeStyle = '#282a34'; ctx.beginPath(); ctx.arc(dotX, dotY, 3.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
      const labelY = box.bottom + 10, maxLength = Math.max(4, Math.floor(step / 7));
      const label = group.group.length > maxLength ? group.group.slice(0, maxLength - 1) + '…' : group.group;
      ctx.fillStyle = backgrounds.text; ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillText(label, x, labelY);
      ctx.fillStyle = backgrounds.label; ctx.fillText(group.stratum === '全部' ? `n=${group.values.length}` : `${group.stratum} · n=${group.values.length}`, x, labelY + 18, Math.max(18, step - 4));
      hits.push({ left: x - step * .45, right: x + step * .45, top: box.top, bottom: box.bottom + 40, text: `${group.stratum === '全部' ? '' : group.stratum + ' / '}${group.group}\n${group.gene} · n=${group.values.length}\n${metric === 'fold' ? '相对表达量' : metric === 'ct' ? '平均 Ct' : '平均 ΔCt'} ${nice(group.center)}${group.error ? `\n误差区间 ${nice(group.low)} – ${nice(group.high)}` : ''}` });
    });
    hover(canvas, hits);
  }

  function curveChart(canvas, series, type, scaleMode) {
    const { ctx, width, height } = setup(canvas);
    const clean = series.filter(item => item.visible !== false).map(item => ({ ...item, points: item.points.filter(point => scaleMode !== 'log' || point[1] > 0).map(([x, y]) => [x, scaleMode === 'log' ? Math.log10(y) : y]) })).filter(item => item.points.length);
    if (!clean.length) { hover(canvas, []); return; }
    let xMin = Infinity, xMax = -Infinity, yMin = Infinity, yMax = -Infinity;
    for (const item of clean) for (const [x, y] of item.points) { xMin = Math.min(xMin, x); xMax = Math.max(xMax, x); yMin = Math.min(yMin, y); yMax = Math.max(yMax, y); }
    const xTicks = ticks(xMin, xMax, 7), yTicks = ticks(yMin, yMax, 5);
    const box = { left: 78, right: width - 26, top: 29, bottom: height - 38 };
    const signal = type === 'amp' ? 'ΔRn' : 'Derivative';
    const y = axes(ctx, box, yTicks, scaleMode === 'log' ? `log₁₀(${signal})` : signal);
    const x = value => box.left + (value - xTicks.low) / (xTicks.high - xTicks.low) * (box.right - box.left);
    ctx.fillStyle = backgrounds.label; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    for (const tick of xTicks.marks) ctx.fillText(nice(tick), x(tick), box.bottom + 7);
    ctx.fillText(type === 'amp' ? '循环数（Cycle）' : '温度（°C）', (box.left + box.right) / 2, box.bottom + 22);
    const hits = [];
    ctx.save(); ctx.beginPath(); ctx.rect(box.left, box.top, box.right - box.left, box.bottom - box.top); ctx.clip();
    for (const item of clean) {
      ctx.strokeStyle = item.color; ctx.globalAlpha = item.excluded ? .4 : .9; ctx.lineWidth = 1.6;
      ctx.beginPath();
      item.points.forEach(([a, b], i) => { if (i) ctx.lineTo(x(a), y(b)); else ctx.moveTo(x(a), y(b)); });
      ctx.stroke();
      item.points.forEach(([a, b]) => { hits.push({ left: x(a) - 4, right: x(a) + 4, top: y(b) - 4, bottom: y(b) + 4, text: `${item.label}\n${type === 'amp' ? 'Cycle' : '°C'} ${nice(a)} · ${nice(scaleMode === 'log' ? 10 ** b : b)}${item.excluded ? '\n已排除分析' : ''}` }); });
    }
    ctx.restore(); ctx.globalAlpha = 1; hover(canvas, hits);
  }

  function download(canvas, filename) {
    const link = document.createElement('a');
    link.download = filename;
    link.href = canvas.toDataURL('image/png');
    link.click();
  }

  window.Charts = { indexColor, nice, groupChart, curveChart, download };
})();
