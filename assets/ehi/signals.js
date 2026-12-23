const fingers = ['Thumb', 'Index', 'Middle', 'Ring', 'Little'];
export const fingerName = (base) => fingers[(base - 1) / 4];
export const jointName = (base) => (base === 1 ? 'MCP' : 'PIP');
const names = ['Displacement', 'Surface gap', 'Contact', 'Response'];
const symbols = ['P', 'S', 'C', 'R'];
const format = [
  (n) => n.toFixed(1) + ' mm',
  (n) => n.toFixed(1) + ' mm',
  (n) => (n ? 'On' : 'Off'),
  (n) => n.toFixed(2),
];

function plot(row, points, index, pose) {
  const bend = pose && index === 0;
  const series = points.map((sample) => sample[index]);
  const max = index < 2 ? Math.max(10, Math.ceil(Math.max(...series) / 10) * 10) : 1;
  let line = '';
  series.forEach((value, i) => {
    const x = ((i * 1000) / (points.length - 1)).toFixed(2);
    const y = (23 - (18 * value) / max).toFixed(2);
    if (index === 2 && i) line += 'H' + x + 'V' + y;
    else line += (i ? 'L' : 'M') + x + ' ' + y;
  });
  row.querySelector('.trace-line').setAttribute('d', line);
  row.querySelector('.trace-fill').setAttribute('d', line + 'V23H0Z');
  const label = bend ? 'Joint bend' : names[index];
  row.querySelector('b').textContent = label;
  row.title = label + ' · 0–' + max + (bend ? '°' : index < 2 ? ' mm' : '');
  return max;
}

export function bindSignals(section, classes) {
  const find = (selector) => section.querySelector(selector);
  const stage = find('.ehi-stage');
  const lens = find('.ehi-lens');
  const vertex = find('.ehi-vertex');
  const start = find('.gap-start');
  const end = find('.gap-end');
  const arrow = find('.gap-arrow');
  const readout = find('.ehi-readout strong');
  const explanation = find('.ehi-readout p');
  const leader = find('.ehi-leader path');
  const graph = find('.ehi-traces');
  const rows = names.map((label, index) => {
    const row = document.createElement('div');
    row.className = 'ehi-trace ' + classes[index];
    row.innerHTML = `
      <span><i>${symbols[index]}</i><b>${label}</b></span>
      <svg viewBox="0 0 1000 28" preserveAspectRatio="none" aria-hidden="true">
        <path class="trace-fill"/><path class="trace-line" vector-effect="non-scaling-stroke"/>
      </svg>
      <i class="trace-dot"></i>
      <strong></strong>`;
    graph.append(row);
    return row;
  });
  let points;
  let scales;
  const relativeCenter = (box, origin) => box.left - origin.left + box.width / 2;
  return (probe, position, focus, x, y, inside, visible) => {
    if (points !== probe.values) {
      points = probe.values;
      scales = rows.map((row, i) => plot(row, points, i, probe.pose));
      const fingertip = probe.h === 1 && probe.i === 350;
      vertex.textContent = probe.pose
        ? fingerName(probe.base) + ' · ' + jointName(probe.base) + (fingertip ? '' : ' ↺')
        : fingertip
          ? 'Index tip · V350'
          : 'Vertex ' + probe.i + ' ↺';
      vertex.disabled = fingertip;
    }
    const values = probe.current;
    graph.style.setProperty('--cursor', position * 100 + '%');
    rows.forEach((row, i) => {
      row.querySelector('strong').textContent =
        probe.pose && !i ? probe.bend.toFixed(1) + '°' : format[i](values[i]);
      row.style.setProperty('--level', ((23 - (values[i] * 18) / scales[i]) / 28) * 100 + '%');
      row.classList.toggle('is-muted', focus !== -1 && i !== focus);
    });
    if (!probe.pose) {
      const distance = probe.gapFraction * 100;
      const a = 100 - distance;
      const b = 100 + distance;
      start.setAttribute('cy', a);
      end.setAttribute('cy', b);
      arrow.setAttribute('d', distance > 5 ? 'M100 ' + a + 'V' + b + 'm-5 -8 5 8 5 -8' : '');
    }
    // In a composite view, report only a field that is actually enabled.
    const fields = values[2] ? [3, 2, 1] : [1, 2, 3];
    const field = focus === -1 ? fields.find((i) => visible[i]) : focus;
    readout.hidden = explanation.hidden = field === undefined;
    readout.className = classes[field];
    readout.textContent = [
      values[0].toFixed(1) + '° bend',
      format[1](values[1]) + ' gap',
      'Contact ' + format[2](values[2]).toLowerCase(),
      format[3](values[3]) + ' response',
    ][field];
    explanation.textContent = [
      'Angle between bone segments',
      'Hand anchor → nearest surface',
      'Contact below a 2 mm gap',
      'Relative intensity · 0–1',
    ][field];
    const box = lens.getBoundingClientRect();
    const origin = stage.getBoundingClientRect();
    const tx = relativeCenter(box, origin);
    const ty = box.top - origin.top + box.height / 2;
    const delta = Math.hypot(x - tx, y - ty);
    const radius = box.width / 2;
    if (!inside || delta <= radius + 4) {
      leader.removeAttribute('d');
    } else {
      const toX = tx + ((x - tx) * radius) / delta;
      const toY = ty + ((y - ty) * radius) / delta;
      leader.setAttribute('d', `M${x} ${y}L${toX} ${toY}`);
    }
  };
}
