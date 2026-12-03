(() => {
  'use strict';
  const KEY = 'libreta-maestra';
  const ATTENDANCE_KEY = 'libreta-maestra-asistencia';
  const RANGES_KEY = 'libreta-maestra-trimestres';
  const CONFIG_KEY = 'libreta-maestra-config';
  const BACKUP_KEY = 'libreta-maestra-ultima-copia';
  const CHANGE_KEY = 'libreta-maestra-ultimo-cambio';
  const SNOOZE_KEY = 'libreta-maestra-posponer-copia';
  const COPIA_OPCIONES = [7, 14, 30];
  const TERMS = ['t1', 't2', 't3'];
  const TERM_NAMES = { t1: '1.er trimestre', t2: '2.º trimestre', t3: '3.er trimestre' };
  const TERM_SHORT = { t1: '1.er trim.', t2: '2.º trim.', t3: '3.er trim.' };
  const CONCEPTS = [
    { k: 'E', n: 'Excelente', v: 5, num: 10 },
    { k: 'MB', n: 'Muy bueno', v: 4, num: 8 },
    { k: 'B', n: 'Bueno', v: 3, num: 7 },
    { k: 'R', n: 'Regular', v: 2, num: 5 },
    { k: 'I', n: 'Insuficiente', v: 1, num: 3 }
  ];
  const CONCEPT = Object.fromEntries(CONCEPTS.map((c) => [c.k, c]));
  // Estados del pase de lista. "ausente" se mantiene como clave para no romper los datos ya guardados.
  const STATUS = {
    presente: { label: 'Presente', short: 'Presente', icon: '✓' },
    tarde: { label: 'Llegó tarde', short: 'Tarde', icon: '◷' },
    ausente: { label: 'Faltó', short: 'Faltó', icon: '✕' },
    justificada: { label: 'Falta justificada', short: 'Justificada', icon: '✎' }
  };
  const TARDE_OPCIONES = [0, 0.25, 0.5, 1];
  const DEFAULT_SUBJECTS = ['Lengua', 'Matemática', 'Ciencias Sociales', 'Ciencias Naturales', 'Educación Física', 'Educación Artística'];
  const $ = (selector) => document.querySelector(selector);
  let config = readConfig();
  let students = readStudents();
  let attendance = readAttendance();
  let ranges = readRanges();
  let editingId = null;
  let toastTimer;
  migrateLegacyGrades();

  /* ---------- Datos ---------- */
  function str(value) { return String(value ?? '').trim(); }
  function readConfig() {
    let value = {};
    try { value = JSON.parse(localStorage.getItem(CONFIG_KEY) || '{}') || {}; } catch { value = {}; }
    const subjects = Array.isArray(value.materias)
      ? value.materias.filter((m) => m && m.id && str(m.nombre)).map((m) => ({ id: String(m.id), nombre: str(m.nombre).slice(0, 60) }))
      : DEFAULT_SUBJECTS.map((nombre, i) => ({ id: `m${i + 1}`, nombre }));
    const pass = Number(value.aprobado);
    const late = Number(value.tardeVale);
    return {
      tardeVale: TARDE_OPCIONES.includes(late) ? late : 0.5,
      escuela: str(value.escuela), docente: str(value.docente), anio: str(value.anio) || String(new Date().getFullYear()), turno: str(value.turno),
      tipoNota: value.tipoNota === 'conceptual' ? 'conceptual' : 'numerica',
      aprobado: Number.isFinite(pass) && pass > 0 && pass <= 10 ? pass : 6,
      copiaCada: COPIA_OPCIONES.includes(Number(value.copiaCada)) ? Number(value.copiaCada) : 7,
      materias: subjects
    };
  }
  function markChange() { try { localStorage.setItem(CHANGE_KEY, String(Date.now())); } catch { /* sin espacio */ } }
  function saveConfig() { try { localStorage.setItem(CONFIG_KEY, JSON.stringify(config)); markChange(); return true; } catch { toast('No se pudo guardar la configuración.'); return false; } }
  function readStudents() {
    try {
      const value = JSON.parse(localStorage.getItem(KEY) || '[]');
      return Array.isArray(value) ? value.map(normalizeStudent).filter((student) => student.name) : [];
    } catch { return []; }
  }
  function cleanDni(value) { return String(value ?? '').replace(/\D/g, ''); }
  function cleanValue(value) {
    if (typeof value === 'string' && CONCEPT[value.trim().toUpperCase()]) return value.trim().toUpperCase();
    if (value === '' || value == null) return null;
    const n = Number(String(value).replace(',', '.'));
    return Number.isFinite(n) && n >= 0 && n <= 10 ? n : null;
  }
  function normalizeStudent(item) {
    const student = {
      id: String(item.id || createId()), name: str(item.name || item.nombre),
      dni: cleanDni(item.dni || item.documento),
      number: Number.isInteger(Number(item.number ?? item.numero)) ? Number(item.number ?? item.numero) : 0,
      grade: str(item.grade || item.grado), phone: str(item.phone || item.telefono),
      contact: str(item.contact || item.contacto), notes: str(item.notes || item.observaciones)
    };
    for (const term of TERMS) {
      const old = item[term] || {};
      const notas = {};
      if (old.notas && typeof old.notas === 'object') for (const [subject, value] of Object.entries(old.notas)) { const clean = cleanValue(value); if (clean !== null) notas[subject] = clean; }
      else { const legacy = cleanValue(old.grade ?? old.nota); if (typeof legacy === 'number') notas.general = legacy; }
      const absences = old.absences ?? old.faltas;
      student[term] = {
        notas,
        absences: absences === '' || absences == null || !Number.isInteger(Number(absences)) || Number(absences) < 0 ? null : Number(absences),
        comentario: String(old.comentario || '').slice(0, 1500)
      };
    }
    return student;
  }
  function migrateLegacyGrades() {
    // Las notas únicas de versiones anteriores quedan en una materia "Nota general".
    const hasLegacy = students.some((s) => TERMS.some((t) => s[t].notas.general != null));
    if (hasLegacy && !config.materias.some((m) => m.id === 'general')) { config.materias.unshift({ id: 'general', nombre: 'Nota general' }); saveConfig(); }
  }
  function readAttendance() {
    try { const value = JSON.parse(localStorage.getItem(ATTENDANCE_KEY) || '{}'); return value && typeof value === 'object' && !Array.isArray(value) ? value : {}; }
    catch { return {}; }
  }
  function defaultRanges() {
    const y = new Date().getFullYear();
    return { t1: { desde: `${y}-03-01`, hasta: `${y}-05-31` }, t2: { desde: `${y}-06-01`, hasta: `${y}-08-31` }, t3: { desde: `${y}-09-01`, hasta: `${y}-12-31` } };
  }
  function readRanges() {
    const result = defaultRanges();
    try {
      const value = JSON.parse(localStorage.getItem(RANGES_KEY) || 'null');
      if (value && typeof value === 'object') for (const term of TERMS) if (/^\d{4}-\d{2}-\d{2}$/.test(value[term]?.desde) && /^\d{4}-\d{2}-\d{2}$/.test(value[term]?.hasta)) result[term] = { desde: value[term].desde, hasta: value[term].hasta };
    } catch { /* se usan los valores por defecto */ }
    return result;
  }
  function saveStudents() { try { localStorage.setItem(KEY, JSON.stringify(students)); markChange(); return true; } catch { toast('No se pudo guardar. Revisá el espacio del navegador.'); return false; } }
  function saveAttendance() { try { localStorage.setItem(ATTENDANCE_KEY, JSON.stringify(attendance)); markChange(); return true; } catch { toast('No se pudo guardar la asistencia.'); return false; } }
  function saveRanges() { try { localStorage.setItem(RANGES_KEY, JSON.stringify(ranges)); markChange(); } catch { toast('No se pudieron guardar las fechas.'); } }

  /* ---------- Utilidades ---------- */
  function createId() { return crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`; }
  function safe(value) { return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]); }
  function formatDni(dni) { return dni ? dni.replace(/\B(?=(\d{3})+(?!\d))/g, '.') : ''; }
  function dniCell(student) { return student.dni ? `<td class="dni-celda">${safe(formatDni(student.dni))}</td>` : '<td class="dni-celda falta-dni" title="Falta cargar el DNI">Sin DNI</td>'; }
  function idCells(student) { return `<td class="numero-celda"><span class="numero-pill">${safe(student.number)}</span></td><td class="nombre-celda">${safe(student.name)}</td>${dniCell(student)}<td><span class="grado-chip">${safe(student.grade)}</span></td>`; }
  function sorted(list) { return [...list].sort((a, b) => a.number - b.number || a.name.localeCompare(b.name, 'es', { sensitivity: 'base' })); }
  function prettyDate(iso) { const [year, month, day] = iso.split('-').map(Number); return new Date(year, month - 1, day).toLocaleDateString('es-AR'); }
  function shortDate(iso) { const [year, month, day] = iso.split('-').map(Number); return new Date(year, month - 1, day).toLocaleDateString('es-AR', { day: 'numeric', month: 'short' }); }
  function plural(n, one, many) { return `${n} ${n === 1 ? one : many}`; }
  function toast(message) { const node = $('#aviso'); if (!node) return; node.textContent = message; node.classList.add('visible'); clearTimeout(toastTimer); toastTimer = setTimeout(() => node.classList.remove('visible'), 3000); }
  function optionsFor(select) {
    if (!select) return;
    const value = select.value;
    const label = select.options[0]?.textContent || 'Todos';
    select.replaceChildren(new Option(label, ''));
    [...new Set(students.map((student) => student.grade).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es', { numeric: true })).forEach((grade) => select.add(new Option(grade, grade)));
    if ([...select.options].some((option) => option.value === value)) select.value = value;
  }
  function filtered(select, search) {
    const term = (search?.value || '').trim().toLocaleLowerCase('es');
    const digits = cleanDni(term);
    return sorted(students.filter((student) => (!select?.value || student.grade === select.value) && (!term || `${student.name} ${student.number} ${student.grade}`.toLocaleLowerCase('es').includes(term) || (digits.length >= 3 && student.dni.includes(digits)))));
  }
  function download(filename, content, mime) {
    const url = URL.createObjectURL(new Blob([content], { type: `${mime};charset=utf-8` }));
    const link = document.createElement('a'); link.href = url; link.download = filename; document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function csvCell(value) { let text = String(value ?? ''); if (/^[=+@\-\t\r]/.test(text)) text = `'${text}`; return `"${text.replace(/"/g, '""')}"`; }
  function csv(headers, rows) { return '﻿' + [headers, ...rows].map((row) => row.map(csvCell).join(';')).join('\r\n'); }
  function wordTable(title, headings, rows, description) {
    const header = headings.map((item) => `<th>${safe(item)}</th>`).join('');
    const body = rows.map((row) => `<tr>${row.map((item) => `<td>${safe(item === '' || item == null ? '—' : item)}</td>`).join('')}</tr>`).join('');
    const school = [config.escuela, config.docente && `Docente: ${config.docente}`].filter(Boolean).join(' · ');
    return `<!doctype html><html><head><meta charset="utf-8"><style>body{font:11pt Calibri,Arial;color:#1f2a30;margin:32px}h1{color:#1f2a30;font-family:Georgia,serif;margin-bottom:4px}p{color:#5d666c;margin-top:0}table{border-collapse:collapse;width:100%;font-size:10pt}th{background:#efe7d6;text-align:left}td,th{border:1px solid #d5d0c5;padding:6px 8px}</style></head><body>${school ? `<p><b>${safe(school)}</b></p>` : ''}<h1>${safe(title)}</h1><p>${safe(description)}</p><table><thead><tr>${header}</tr></thead><tbody>${body}</tbody></table></body></html>`;
  }
  function dateStamp() { return new Date().toISOString().slice(0, 10); }
  function localDate() { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`; }

  /* ---------- Notas ---------- */
  const isConceptual = () => config.tipoNota === 'conceptual';
  function valueFor(student, term, subject) {
    const value = student[term].notas[subject];
    if (value == null) return null;
    return isConceptual() ? (typeof value === 'string' ? value : null) : (typeof value === 'number' ? value : null);
  }
  function scoreOf(value) { return typeof value === 'string' ? CONCEPT[value].v : value; }
  function mean(list) { const values = list.filter((v) => v != null); return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null; }
  function subjectScore(student, subject) { return mean(TERMS.map((term) => { const v = valueFor(student, term, subject); return v == null ? null : scoreOf(v); })); }
  function termScore(student, term) { return mean(config.materias.map((m) => { const v = valueFor(student, term, m.id); return v == null ? null : scoreOf(v); })); }
  function generalScore(student) { return mean(config.materias.map((m) => subjectScore(student, m.id))); }
  function conceptFromScore(score) { return CONCEPTS.find((c) => c.v === Math.min(5, Math.max(1, Math.round(score)))); }
  function scoreText(score) {
    if (score == null) return '';
    return isConceptual() ? conceptFromScore(score).k : score.toFixed(2).replace('.', ',');
  }
  function isLow(score) { return score != null && (isConceptual() ? Math.round(score) <= 1 : score < config.aprobado); }
  function scoreHtml(score) {
    if (score == null) return '<span class="sin-promedio">—</span>';
    const title = isConceptual() ? ` title="${safe(conceptFromScore(score).n)}"` : '';
    return `<span class="promedio ${isLow(score) ? 'bajo' : ''}"${title}>${safe(scoreText(score))}</span>`;
  }
  function valueText(value) { return value == null ? '' : typeof value === 'number' ? String(value).replace('.', ',') : value; }
  function numberToConcept(n) { return n >= 9 ? 'E' : n >= 8 ? 'MB' : n >= 6 ? 'B' : n >= 4 ? 'R' : 'I'; }
  function scaleText() { return isConceptual() ? CONCEPTS.map((c) => `${c.k}: ${c.n}`).join(' · ') : `Escala numérica de 0 a 10. Nota mínima de aprobación: ${String(config.aprobado).replace('.', ',')}.`; }

  /* ---------- Faltas por trimestre ---------- */
  function fmtNum(n) { return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100).replace('.', ','); }
  // Fechas de cada tipo (faltó, justificada, tarde) dentro del trimestre.
  function termRecord(studentId, term) {
    const { desde, hasta } = ranges[term];
    const record = { ausente: [], justificada: [], tarde: [] };
    for (const date of Object.keys(attendance).sort()) {
      if (date < desde || date > hasta) continue;
      const status = attendance[date]?.[studentId];
      if (record[status]) record[status].push(date);
    }
    return record;
  }
  function yearRecord(studentId) {
    const record = { ausente: [], justificada: [], tarde: [] };
    for (const term of TERMS) { const r = termRecord(studentId, term); for (const k of Object.keys(record)) record[k].push(...r[k]); }
    return record;
  }
  // Las faltas justificadas también son inasistencias; las llegadas tarde suman según Configuración.
  function recordTotal(record) { return record.ausente.length + record.justificada.length + record.tarde.length * config.tardeVale; }
  function termAbsences(student, term) { return student[term].absences ?? recordTotal(termRecord(student.id, term)); }
  function yearAbsences(student) { return TERMS.reduce((sum, term) => sum + termAbsences(student, term), 0); }
  function dateChips(record) {
    const all = [...record.ausente.map((d) => [d, 'ausente']), ...record.justificada.map((d) => [d, 'justificada']), ...record.tarde.map((d) => [d, 'tarde'])].sort((a, b) => a[0].localeCompare(b[0]));
    return all.length ? all.map(([d, kind]) => `<span class="fecha-chip chip-${kind}" title="${safe(`${prettyDate(d)} · ${STATUS[kind].label}`)}">${kind === 'tarde' ? '◷ ' : kind === 'justificada' ? 'J ' : ''}${safe(shortDate(d))}</span>`).join('') : '<span class="sin-promedio">—</span>';
  }
  function lateRule() { return config.tardeVale ? `cada llegada tarde suma ${fmtNum(config.tardeVale)} de falta` : 'las llegadas tarde no suman faltas'; }

  /* ---------- Página Alumnos ---------- */
  function initStudentsPage() {
    const form = $('#form-alumno'); if (!form) return;
    const filter = $('#filtro-grado'); const search = $('#buscar-alumno'); const tbody = $('#filas-alumnos');
    const render = () => {
      optionsFor(filter);
      const list = filtered(filter, search);
      tbody.innerHTML = list.map((student) => `<tr>${idCells(student)}<td>${safe(student.contact || '—')}</td><td>${safe(student.phone || '—')}</td><td><div class="acciones-fila"><a class="accion-icono" href="boletin.html#${encodeURIComponent(student.id)}" aria-label="Boletín de ${safe(student.name)}" title="Ver boletín">▤</a><button class="accion-icono" data-action="edit" data-id="${safe(student.id)}" aria-label="Editar ${safe(student.name)}" title="Editar">✎</button><button class="accion-icono eliminar" data-action="delete" data-id="${safe(student.id)}" aria-label="Eliminar ${safe(student.name)}" title="Eliminar">✕</button></div></td></tr>`).join('');
      $('#estado-vacio').hidden = list.length > 0;
      const missing = students.filter((student) => !student.dni).length;
      $('#resumen-alumnos').textContent = `${plural(list.length, 'alumno/a', 'alumnos/as')}${missing ? ` · ${missing} sin DNI cargado` : ''}`;
    };
    function resetForm() { editingId = null; form.reset(); $('#titulo-alumno').textContent = 'Agregar alumno o alumna'; $('#guardar-alumno').textContent = 'Agregar alumno'; $('#cancelar-edicion').hidden = true; $('#mensaje-form').textContent = ''; $('.datos-extra').open = false; }
    $('#dni').addEventListener('input', (event) => { const digits = cleanDni(event.target.value).slice(0, 8); event.target.value = formatDni(digits); });
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const name = $('#nombre').value.trim(); const numberText = $('#numero').value; const number = Number(numberText); const grade = $('#grado').value.trim();
      const dni = cleanDni($('#dni').value);
      if (!name || !grade || numberText === '' || !Number.isInteger(number) || number < 0) { $('#mensaje-form').textContent = 'Completá nombre, DNI, número entero y grado.'; return; }
      if (!/^\d{7,8}$/.test(dni)) { $('#mensaje-form').textContent = 'El DNI debe tener 7 u 8 números.'; $('#dni').focus(); return; }
      const sameDni = students.find((item) => item.dni === dni && item.id !== editingId);
      if (sameDni) { $('#mensaje-form').textContent = `Ese DNI ya está cargado para ${sameDni.name}.`; return; }
      if (students.some((item) => item.number === number && item.grade.toLocaleLowerCase() === grade.toLocaleLowerCase() && item.id !== editingId)) { $('#mensaje-form').textContent = 'Ese número ya está usado en ese grado.'; return; }
      const details = { name, dni, number, grade, phone: $('#telefono').value.trim(), contact: $('#contacto').value.trim(), notes: $('#observaciones').value.trim() };
      const wasEditing = Boolean(editingId);
      if (editingId) Object.assign(students.find((item) => item.id === editingId), details);
      else students.push(normalizeStudent({ id: createId(), ...details }));
      saveStudents(); resetForm(); render(); toast(wasEditing ? 'Datos actualizados.' : 'Alumno/a agregado/a.');
    });
    $('#cancelar-edicion').addEventListener('click', resetForm);
    filter.addEventListener('change', render); search.addEventListener('input', render);
    tbody.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-action]'); if (!button) return;
      const student = students.find((item) => item.id === button.dataset.id); if (!student) return;
      if (button.dataset.action === 'edit') {
        editingId = student.id; $('#nombre').value = student.name; $('#dni').value = formatDni(student.dni); $('#numero').value = student.number; $('#grado').value = student.grade;
        $('#telefono').value = student.phone; $('#contacto').value = student.contact; $('#observaciones').value = student.notes;
        $('.datos-extra').open = Boolean(student.phone || student.contact || student.notes); $('#titulo-alumno').textContent = 'Editar alumno o alumna'; $('#guardar-alumno').textContent = 'Guardar cambios'; $('#cancelar-edicion').hidden = false; $('#mensaje-form').textContent = '';
        form.scrollIntoView({ behavior: 'smooth', block: 'center' }); $(student.dni ? '#nombre' : '#dni').focus({ preventScroll: true });
      } else if (confirm(`¿Eliminar a ${student.name} y sus datos?`)) {
        students = students.filter((item) => item.id !== student.id);
        Object.values(attendance).forEach((day) => { if (day && typeof day === 'object') delete day[student.id]; });
        saveStudents(); saveAttendance(); render(); toast('Alumno/a eliminado/a.');
      }
    });
    $('#descargar-excel').addEventListener('click', () => {
      const headers = ['Número', 'Nombre', 'DNI', 'Grado', ...config.materias.map((m) => `${m.nombre} (final)`), 'Promedio general', 'Faltas T1', 'Faltas T2', 'Faltas T3', 'Total faltas', 'Teléfono', 'Responsable', 'Observaciones'];
      const rows = sorted(students).map((s) => [s.number, s.name, formatDni(s.dni), s.grade, ...config.materias.map((m) => scoreText(subjectScore(s, m.id))), scoreText(generalScore(s)), fmtNum(termAbsences(s, 't1')), fmtNum(termAbsences(s, 't2')), fmtNum(termAbsences(s, 't3')), fmtNum(yearAbsences(s)), s.phone, s.contact, s.notes]);
      download(`libreta-${dateStamp()}.csv`, csv(headers, rows), 'text/csv'); toast('Planilla descargada.');
    });
    $('#descargar-word').addEventListener('click', () => {
      const rows = sorted(students).map((student) => [student.number, student.name, formatDni(student.dni), student.grade, student.phone, student.contact]);
      download(`alumnos-${dateStamp()}.doc`, wordTable('Padrón de alumnos', ['N.º', 'Nombre', 'DNI', 'Grado', 'Teléfono', 'Responsable'], rows, `${new Date().toLocaleDateString('es-AR')} · ${plural(students.length, 'alumno/a', 'alumnos/as')}`), 'application/msword'); toast('Informe para Word descargado.');
    });
    $('#exportar').addEventListener('click', exportBackup);
    $('#archivo-json').addEventListener('change', (event) => restoreBackup(event.target));
    render();
  }

  /* ---------- Página Notas e inasistencias ---------- */
  function initGradesPage() {
    const tbody = $('#filas-notas'); if (!tbody) return;
    const filter = $('#filtro-grado'); const search = $('#buscar-alumno');
    const gradeHead = $('#cabecera-notas'); const subjectTabs = $('#pestanas-materias');
    const absTbody = $('#filas-faltas'); const absHead = $('#cabecera-faltas');
    const tabs = [...document.querySelectorAll('.pestana[data-term]')];
    const rangeBox = $('#rango-trimestre'); const from = $('#trim-desde'); const to = $('#trim-hasta');
    const savedTab = localStorage.getItem('libreta-maestra-pestana');
    let currentTerm = TERMS.includes(savedTab) || savedTab === 'total' ? savedTab : 't1';
    let currentSubject = localStorage.getItem('libreta-maestra-materia') || config.materias[0]?.id || 'resumen';
    if (currentSubject !== 'resumen' && !config.materias.some((m) => m.id === currentSubject)) currentSubject = config.materias[0]?.id || 'resumen';

    $('#instruccion-notas').innerHTML = isConceptual()
      ? 'Elegí la nota conceptual de cada trimestre: <b>E</b> Excelente · <b>MB</b> Muy bueno · <b>B</b> Bueno · <b>R</b> Regular · <b>I</b> Insuficiente. La nota final se calcula sola.'
      : `Las notas van de 0 a 10 (podés usar coma, por ejemplo 7,5). Con <kbd>Enter</kbd> pasás al siguiente alumno. En rojo, las notas finales menores a ${String(config.aprobado).replace('.', ',')}.`;

    const gradeInput = (student, term, subject) => {
      const label = `${TERM_NAMES[term]} de ${student.name}`;
      const value = valueFor(student, term, subject);
      if (isConceptual()) return `<select class="nota-select" aria-label="Nota ${safe(label)}" data-id="${safe(student.id)}" data-term="${term}" data-subject="${safe(subject)}"><option value="">—</option>${CONCEPTS.map((c) => `<option value="${c.k}" ${value === c.k ? 'selected' : ''}>${c.k} · ${c.n}</option>`).join('')}</select>`;
      return `<input class="nota-input" type="text" inputmode="decimal" value="${safe(valueText(value))}" placeholder="—" aria-label="Nota ${safe(label)}" data-id="${safe(student.id)}" data-term="${term}" data-subject="${safe(subject)}" data-field="nota">`;
    };

    const renderGrades = (list) => {
      const chips = [...config.materias.map((m) => ({ id: m.id, nombre: m.nombre })), { id: 'resumen', nombre: 'Resumen de todas' }];
      subjectTabs.innerHTML = chips.map((c) => `<button type="button" class="pestana ${c.id === 'resumen' ? 'pestana-total' : ''} ${c.id === currentSubject ? 'activa' : ''}" role="tab" aria-selected="${c.id === currentSubject}" data-subject="${safe(c.id)}">${safe(c.nombre)}</button>`).join('');
      $('#sin-materias').hidden = config.materias.length > 0;
      if (currentSubject === 'resumen') {
        $('#titulo-notas').textContent = 'Resumen de todas las materias';
        gradeHead.innerHTML = `<tr><th>N.º</th><th>Nombre</th><th>DNI</th><th>Grado</th>${config.materias.map((m) => `<th class="centro">${safe(m.nombre)}</th>`).join('')}<th class="centro">Promedio general</th></tr>`;
        tbody.innerHTML = list.map((s) => `<tr>${idCells(s)}${config.materias.map((m) => `<td class="centro">${scoreHtml(subjectScore(s, m.id))}</td>`).join('')}<td class="centro">${scoreHtml(generalScore(s))}</td></tr>`).join('');
      } else {
        const subject = config.materias.find((m) => m.id === currentSubject);
        $('#titulo-notas').textContent = subject ? subject.nombre : 'Notas por trimestre';
        gradeHead.innerHTML = `<tr><th>N.º</th><th>Nombre</th><th>DNI</th><th>Grado</th>${TERMS.map((t) => `<th class="centro">${TERM_NAMES[t]}</th>`).join('')}<th class="centro">Nota final</th></tr>`;
        tbody.innerHTML = list.map((s) => `<tr>${idCells(s)}${TERMS.map((t) => `<td class="celda-nota centro">${gradeInput(s, t, currentSubject)}</td>`).join('')}<td class="celda-promedio centro">${scoreHtml(subjectScore(s, currentSubject))}</td></tr>`).join('');
      }
      $('#estado-vacio').hidden = list.length > 0;
      $('#resumen-alumnos').textContent = plural(list.length, 'alumno/a', 'alumnos/as');
    };

    const renderAbsences = (list) => {
      tabs.forEach((tab) => { const active = tab.dataset.term === currentTerm; tab.classList.toggle('activa', active); tab.setAttribute('aria-selected', String(active)); tab.tabIndex = active ? 0 : -1; });
      if (currentTerm === 'total') {
        rangeBox.hidden = true;
        absHead.innerHTML = '<tr><th>N.º</th><th>Nombre</th><th>DNI</th><th>Grado</th><th class="centro">1.er trim.</th><th class="centro">2.º trim.</th><th class="centro">3.er trim.</th><th class="centro">Total del año</th><th class="centro">Justificadas</th><th class="centro">Llegadas tarde</th></tr>';
        absTbody.innerHTML = list.map((student) => {
          const year = yearRecord(student.id);
          return `<tr>${idCells(student)}${TERMS.map((term) => { const n = termAbsences(student, term); return `<td class="centro"><span class="conteo-individual ${n ? '' : 'sin-faltas'}">${fmtNum(n)}</span></td>`; }).join('')}<td class="centro"><span class="conteo-total">${fmtNum(yearAbsences(student))}</span></td><td class="centro"><span class="conteo-chico conteo-just">${year.justificada.length}</span></td><td class="centro"><span class="conteo-chico conteo-tarde">${year.tarde.length}</span></td></tr>`;
        }).join('');
        const total = list.reduce((sum, student) => sum + yearAbsences(student), 0);
        $('#resumen-faltas').textContent = `${fmtNum(total)} ${total === 1 ? 'falta' : 'faltas'} en el año`;
      } else {
        rangeBox.hidden = false; from.value = ranges[currentTerm].desde; to.value = ranges[currentTerm].hasta;
        $('#nombre-trimestre').textContent = TERM_NAMES[currentTerm];
        absHead.innerHTML = '<tr><th>N.º</th><th>Nombre</th><th>DNI</th><th>Grado</th><th class="centro">Total del trimestre</th><th class="centro">Faltó</th><th class="centro">Justificadas</th><th class="centro">Llegó tarde</th><th>Fechas</th></tr>';
        absTbody.innerHTML = list.map((student) => {
          const record = termRecord(student.id, currentTerm);
          const auto = recordTotal(record);
          const manual = student[currentTerm].absences;
          return `<tr>${idCells(student)}<td class="centro celda-faltas"><input class="falta-input ${manual === null ? 'es-auto' : ''}" type="text" inputmode="decimal" value="${manual === null ? '' : fmtNum(manual)}" placeholder="${fmtNum(auto)}" title="${manual === null ? 'Se calcula con lo marcado en Asistencia. Escribí un número para reemplazarlo.' : 'Valor cargado a mano. Borralo para usar lo de Asistencia.'}" aria-label="Faltas del ${TERM_NAMES[currentTerm]} de ${safe(student.name)}" data-id="${safe(student.id)}" data-term="${currentTerm}" data-field="absences"></td><td class="centro"><span class="conteo-individual ${record.ausente.length ? '' : 'sin-faltas'}">${record.ausente.length}</span></td><td class="centro"><span class="conteo-chico conteo-just">${record.justificada.length}</span></td><td class="centro"><span class="conteo-chico conteo-tarde">${record.tarde.length}</span></td><td class="fechas-falta">${dateChips(record)}</td></tr>`;
        }).join('');
        const total = list.reduce((sum, student) => sum + termAbsences(student, currentTerm), 0);
        $('#resumen-faltas').textContent = `${fmtNum(total)} ${total === 1 ? 'falta' : 'faltas'} en el ${TERM_NAMES[currentTerm]}`;
      }
      $('#regla-tarde').textContent = `Las faltas justificadas también cuentan como inasistencias y ${lateRule()}.`;
      $('#vacio-faltas').hidden = list.length > 0;
    };

    const render = () => { optionsFor(filter); const list = filtered(filter, search); renderGrades(list); renderAbsences(list); };

    filter.addEventListener('change', render); search.addEventListener('input', render);
    subjectTabs.addEventListener('click', (event) => {
      const chip = event.target.closest('[data-subject]'); if (!chip) return;
      currentSubject = chip.dataset.subject; localStorage.setItem('libreta-maestra-materia', currentSubject); renderGrades(filtered(filter, search));
    });
    tabs.forEach((tab) => tab.addEventListener('click', () => { currentTerm = tab.dataset.term; localStorage.setItem('libreta-maestra-pestana', currentTerm); renderAbsences(filtered(filter, search)); }));
    $('#pestanas-trimestres').addEventListener('keydown', (event) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
      const index = tabs.findIndex((tab) => tab.dataset.term === currentTerm);
      const next = tabs[(index + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
      next.click(); next.focus();
    });
    const onRange = () => {
      if (!from.value || !to.value) return;
      if (from.value > to.value) { toast('La fecha de inicio debe ser anterior a la de fin.'); from.value = ranges[currentTerm].desde; to.value = ranges[currentTerm].hasta; return; }
      ranges[currentTerm] = { desde: from.value, hasta: to.value }; saveRanges(); renderAbsences(filtered(filter, search)); toast('Fechas del trimestre guardadas.');
    };
    from.addEventListener('change', onRange); to.addEventListener('change', onRange);

    tbody.addEventListener('change', (event) => {
      const field = event.target.closest('[data-subject]'); if (!field) return;
      const student = students.find((item) => item.id === field.dataset.id); if (!student) return;
      const { term, subject } = field.dataset; const raw = field.value.trim();
      let value = null;
      if (raw !== '') {
        if (isConceptual()) value = CONCEPT[raw] ? raw : null;
        else {
          value = Number(raw.replace(',', '.'));
          if (!Number.isFinite(value) || value < 0 || value > 10) { toast('La nota tiene que ser de 0 a 10.'); field.value = valueText(valueFor(student, term, subject)); return; }
        }
      }
      if (value === null) delete student[term].notas[subject]; else student[term].notas[subject] = value;
      saveStudents();
      field.closest('tr').querySelector('.celda-promedio').innerHTML = scoreHtml(subjectScore(student, subject));
      if (field.tagName === 'INPUT') field.value = valueText(value);
      toast('Nota guardada.');
    });
    absTbody.addEventListener('change', (event) => {
      const input = event.target.closest('input[data-id]'); if (!input) return;
      const student = students.find((item) => item.id === input.dataset.id); if (!student) return;
      const term = input.dataset.term; const raw = input.value.trim(); let value = null;
      if (raw !== '') {
        value = Number(raw.replace(',', '.'));
        if (!Number.isFinite(value) || value < 0 || !Number.isInteger(value * 4)) { toast('Usá un número desde 0. Se permiten medias faltas, por ejemplo 2,5.'); input.value = student[term].absences === null ? '' : fmtNum(student[term].absences); return; }
      }
      student[term].absences = value; saveStudents();
      input.classList.toggle('es-auto', value === null);
      if (value !== null) input.value = fmtNum(value);
      const total = filtered(filter, search).reduce((sum, s) => sum + termAbsences(s, term), 0);
      $('#resumen-faltas').textContent = `${fmtNum(total)} ${total === 1 ? 'falta' : 'faltas'} en el ${TERM_NAMES[term]}`;
      toast('Dato guardado.');
    });
    [tbody, absTbody].forEach((body) => body.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || !event.target.matches('input')) return;
      event.preventDefault();
      const inputs = [...body.querySelectorAll(`input[data-term="${event.target.dataset.term}"]`)];
      const next = inputs[inputs.indexOf(event.target) + 1]; if (next) { next.focus(); next.select(); } else event.target.blur();
    }));

    const exportRows = () => sorted(filter.value ? students.filter((s) => s.grade === filter.value) : students);
    $('#descargar-excel').addEventListener('click', () => {
      const headers = ['Número', 'Nombre', 'DNI', 'Grado'];
      for (const m of config.materias) headers.push(...TERMS.map((t) => `${m.nombre} ${t.toUpperCase()}`), `${m.nombre} final`);
      headers.push('Promedio general', 'Faltas T1', 'Faltas T2', 'Faltas T3', 'Total faltas', 'Justificadas (año)', 'Llegadas tarde (año)');
      const rows = exportRows().map((s) => {
        const row = [s.number, s.name, formatDni(s.dni), s.grade];
        for (const m of config.materias) row.push(...TERMS.map((t) => valueText(valueFor(s, t, m.id))), scoreText(subjectScore(s, m.id)));
        const year = yearRecord(s.id);
        row.push(scoreText(generalScore(s)), fmtNum(termAbsences(s, 't1')), fmtNum(termAbsences(s, 't2')), fmtNum(termAbsences(s, 't3')), fmtNum(yearAbsences(s)), year.justificada.length, year.tarde.length);
        return row;
      });
      download(`notas-y-faltas-${dateStamp()}.csv`, csv(headers, rows), 'text/csv'); toast('Planilla descargada.');
    });
    $('#descargar-word').addEventListener('click', () => {
      const list = exportRows(); const description = `${new Date().toLocaleDateString('es-AR')}${filter.value ? ` · ${filter.value}` : ''} · ${plural(list.length, 'alumno/a', 'alumnos/as')}`;
      if (currentSubject === 'resumen') {
        const rows = list.map((s) => [s.number, s.name, formatDni(s.dni), s.grade, ...config.materias.map((m) => scoreText(subjectScore(s, m.id))), scoreText(generalScore(s))]);
        download(`notas-resumen-${dateStamp()}.doc`, wordTable('Notas finales por materia', ['N.º', 'Nombre', 'DNI', 'Grado', ...config.materias.map((m) => m.nombre), 'Promedio'], rows, description), 'application/msword');
      } else {
        const subject = config.materias.find((m) => m.id === currentSubject);
        const rows = list.map((s) => [s.number, s.name, formatDni(s.dni), s.grade, ...TERMS.map((t) => valueText(valueFor(s, t, currentSubject))), scoreText(subjectScore(s, currentSubject))]);
        download(`notas-${dateStamp()}.doc`, wordTable(`Notas de ${subject?.nombre || 'la materia'}`, ['N.º', 'Nombre', 'DNI', 'Grado', '1.er trim.', '2.º trim.', '3.er trim.', 'Final'], rows, description), 'application/msword');
      }
      toast('Informe para Word descargado.');
    });
    $('#faltas-word').addEventListener('click', () => {
      const list = exportRows();
      const rows = list.map((s) => [s.number, s.name, formatDni(s.dni), s.grade, fmtNum(termAbsences(s, 't1')), fmtNum(termAbsences(s, 't2')), fmtNum(termAbsences(s, 't3')), fmtNum(yearAbsences(s))]);
      download(`inasistencias-${dateStamp()}.doc`, wordTable('Inasistencias por trimestre', ['N.º', 'Nombre', 'DNI', 'Grado', '1.er trim.', '2.º trim.', '3.er trim.', 'Total'], rows, `${new Date().toLocaleDateString('es-AR')}${filter.value ? ` · ${filter.value}` : ''} · ${plural(list.length, 'alumno/a', 'alumnos/as')}`), 'application/msword'); toast('Informe de inasistencias descargado.');
    });
    render();
  }

  /* ---------- Página Boletines ---------- */
  function initReportPage() {
    const container = $('#boletines'); if (!container) return;
    const filter = $('#filtro-grado'); const picker = $('#alumno-boletin');
    let printingAll = false;

    const absenceTable = (s) => {
      const records = Object.fromEntries(TERMS.map((t) => [t, termRecord(s.id, t)]));
      const year = yearRecord(s.id);
      const row = (label, kind) => `<tr><th scope="row">${label}</th>${TERMS.map((t) => `<td>${records[t][kind].length}</td>`).join('')}<td>${year[kind].length}</td></tr>`;
      const manual = TERMS.some((t) => s[t].absences !== null);
      return `<table class="b-tabla b-faltas"><thead><tr><th></th>${TERMS.map((t) => `<th>${TERM_SHORT[t]}</th>`).join('')}<th>Año</th></tr></thead><tbody>${row('Faltas injustificadas', 'ausente')}${row('Faltas justificadas', 'justificada')}${row('Llegadas tarde', 'tarde')}</tbody><tfoot><tr><th scope="row">Total de inasistencias${manual ? ' *' : ''}</th>${TERMS.map((t) => `<td>${fmtNum(termAbsences(s, t))}</td>`).join('')}<td class="b-final">${fmtNum(yearAbsences(s))}</td></tr></tfoot></table><p class="b-escala">${config.tardeVale ? `Cada llegada tarde equivale a ${fmtNum(config.tardeVale)} inasistencia.` : 'Las llegadas tarde no suman inasistencias.'}${manual ? ' * Incluye valores cargados a mano por la docente.' : ''}</p>`;
    };
    const reportHtml = (s, editable) => {
      const headerBits = [`Ciclo lectivo ${config.anio}`, config.turno && `Turno ${config.turno.toLocaleLowerCase('es')}`].filter(Boolean).join(' · ');
      const subjectRows = config.materias.map((m) => `<tr><th scope="row">${safe(m.nombre)}</th>${TERMS.map((t) => { const v = valueFor(s, t, m.id); return `<td>${v == null ? '<span class="b-vacio">—</span>' : safe(valueText(v))}</td>`; }).join('')}<td class="b-final ${isLow(subjectScore(s, m.id)) ? 'b-bajo' : ''}">${safe(scoreText(subjectScore(s, m.id)) || '—')}</td></tr>`).join('');
      const general = generalScore(s);
      const comments = TERMS.map((t) => {
        const text = s[t].comentario;
        return `<div class="b-comentario"><h4>${TERM_NAMES[t]}</h4>${editable ? `<textarea data-id="${safe(s.id)}" data-term="${t}" rows="3" maxlength="1500" placeholder="Escribí una observación sobre el desempeño del alumno/a en este trimestre…">${safe(text)}</textarea>` : ''}<p class="b-texto">${text ? safe(text) : '<span class="b-vacio">Sin observaciones.</span>'}</p></div>`;
      }).join('');
      return `<article class="boletin ${editable ? 'editable' : ''}">
        <header class="b-cabecera"><div><p class="b-escuela">${safe(config.escuela || 'Nombre de la escuela')}</p><h2>Boletín de calificaciones</h2><p class="b-sub">${safe(headerBits)}</p></div><div class="b-sello" aria-hidden="true">✎</div></header>
        <dl class="b-datos"><div class="b-ancho"><dt>Alumno/a</dt><dd>${safe(s.name)}</dd></div><div><dt>DNI</dt><dd>${safe(formatDni(s.dni) || '—')}</dd></div><div><dt>Grado</dt><dd>${safe(s.grade)}</dd></div><div><dt>N.º</dt><dd>${safe(s.number)}</dd></div><div class="b-ancho"><dt>Docente</dt><dd>${safe(config.docente || '—')}</dd></div></dl>
        <h3>Calificaciones</h3>
        ${config.materias.length ? `<table class="b-tabla"><thead><tr><th>Área</th>${TERMS.map((t) => `<th>${TERM_SHORT[t]}</th>`).join('')}<th>Final</th></tr></thead><tbody>${subjectRows}</tbody><tfoot><tr><th scope="row">Promedio general</th>${TERMS.map((t) => `<td>${safe(scoreText(termScore(s, t)) || '—')}</td>`).join('')}<td class="b-final ${isLow(general) ? 'b-bajo' : ''}">${safe(scoreText(general) || '—')}</td></tr></tfoot></table>` : '<p class="b-vacio">No hay materias cargadas. Agregalas en Configuración.</p>'}
        <p class="b-escala">${safe(scaleText())}</p>
        <h3>Inasistencias</h3>
        ${absenceTable(s)}
        <h3>Observaciones</h3>
        <div class="b-comentarios">${comments}</div>
        <footer class="b-firmas"><div>Firma del/la docente</div><div>Firma del equipo directivo</div><div>Firma de la familia</div></footer>
      </article>`;
    };

    const fillPicker = () => {
      optionsFor(filter);
      const list = sorted(students.filter((s) => !filter.value || s.grade === filter.value));
      const current = picker.value || decodeURIComponent(location.hash.slice(1));
      picker.replaceChildren(...list.map((s) => new Option(`${s.number}. ${s.name}${filter.value ? '' : ` (${s.grade})`}`, s.id)));
      if (list.some((s) => s.id === current)) picker.value = current;
      return list;
    };
    const render = () => {
      const list = fillPicker();
      $('#vacio-boletin').hidden = list.length > 0;
      $('#acciones-boletin').hidden = list.length === 0;
      if (printingAll) { container.innerHTML = list.map((s) => reportHtml(s, false)).join(''); return; }
      const student = students.find((s) => s.id === picker.value);
      container.innerHTML = student ? reportHtml(student, true) : '';
      const index = list.findIndex((s) => s.id === picker.value);
      $('#anterior').disabled = index <= 0; $('#siguiente').disabled = index < 0 || index >= list.length - 1;
      $('#posicion').textContent = index >= 0 ? `${index + 1} de ${list.length}` : '';
    };
    const move = (step) => { const options = [...picker.options]; const i = options.findIndex((o) => o.value === picker.value); const next = options[i + step]; if (next) { picker.value = next.value; history.replaceState(null, '', `#${encodeURIComponent(next.value)}`); render(); } };
    filter.addEventListener('change', () => { picker.value = ''; render(); });
    picker.addEventListener('change', () => { history.replaceState(null, '', `#${encodeURIComponent(picker.value)}`); render(); });
    $('#anterior').addEventListener('click', () => move(-1)); $('#siguiente').addEventListener('click', () => move(1));
    container.addEventListener('input', (event) => {
      const area = event.target.closest('textarea[data-id]'); if (!area) return;
      const student = students.find((s) => s.id === area.dataset.id); if (!student) return;
      student[area.dataset.term].comentario = area.value; saveStudents();
      area.nextElementSibling.textContent = area.value;
    });
    container.addEventListener('change', (event) => { if (event.target.matches('textarea')) toast('Observación guardada.'); });
    $('#imprimir-uno').addEventListener('click', () => window.print());
    $('#imprimir-todos').addEventListener('click', () => {
      printingAll = true; render();
      setTimeout(() => { window.print(); printingAll = false; render(); }, 50);
    });
    render();
  }

  /* ---------- Página Configuración ---------- */
  function initConfigPage() {
    const form = $('#form-escuela'); if (!form) return;
    const fields = { escuela: $('#cfg-escuela'), docente: $('#cfg-docente'), anio: $('#cfg-anio'), turno: $('#cfg-turno') };
    for (const [key, input] of Object.entries(fields)) {
      input.value = config[key];
      input.addEventListener('change', () => { config[key] = input.value.trim(); saveConfig(); toast('Datos guardados.'); });
    }
    form.addEventListener('submit', (event) => event.preventDefault());

    const renderType = () => {
      document.querySelectorAll('input[name="tipo-nota"]').forEach((radio) => { radio.checked = radio.value === config.tipoNota; radio.closest('.opcion-tipo').classList.toggle('elegida', radio.checked); });
      $('#bloque-aprobado').hidden = isConceptual();
      $('#cfg-aprobado').value = String(config.aprobado).replace('.', ',');
    };
    document.querySelectorAll('input[name="tipo-nota"]').forEach((radio) => radio.addEventListener('change', () => {
      if (radio.value === config.tipoNota) return;
      const toConceptual = radio.value === 'conceptual';
      const loaded = students.some((s) => TERMS.some((t) => Object.keys(s[t].notas).length));
      if (loaded && !confirm(toConceptual
        ? 'Las notas numéricas ya cargadas se van a convertir así:\n9 a 10 → E · 8 → MB · 6 a 7 → B · 4 a 5 → R · menos de 4 → I\n\n¿Continuar?'
        : 'Las notas conceptuales ya cargadas se van a convertir así:\nE → 10 · MB → 8 · B → 7 · R → 5 · I → 3\n\n¿Continuar?')) { renderType(); return; }
      for (const s of students) for (const t of TERMS) for (const [k, v] of Object.entries(s[t].notas)) {
        if (toConceptual && typeof v === 'number') s[t].notas[k] = numberToConcept(v);
        if (!toConceptual && typeof v === 'string') s[t].notas[k] = CONCEPT[v].num;
      }
      config.tipoNota = radio.value; saveConfig(); saveStudents(); renderType(); toast(toConceptual ? 'Ahora las notas son conceptuales.' : 'Ahora las notas son numéricas.');
    }));
    $('#cfg-aprobado').addEventListener('change', (event) => {
      const n = Number(event.target.value.replace(',', '.'));
      if (!Number.isFinite(n) || n <= 0 || n > 10) { toast('Escribí un número entre 1 y 10.'); renderType(); return; }
      config.aprobado = n; saveConfig(); toast('Nota de aprobación guardada.');
    });

    const list = $('#lista-materias');
    const notesCount = (id) => students.reduce((sum, s) => sum + TERMS.filter((t) => s[t].notas[id] != null).length, 0);
    const renderSubjects = () => {
      list.innerHTML = config.materias.map((m, i) => `<li class="materia-fila" data-id="${safe(m.id)}"><span class="materia-orden">${i + 1}</span><input type="text" maxlength="60" value="${safe(m.nombre)}" aria-label="Nombre de la materia ${i + 1}"><span class="materia-notas">${plural(notesCount(m.id), 'nota', 'notas')}</span><div class="acciones-fila"><button type="button" class="accion-icono" data-mover="-1" ${i === 0 ? 'disabled' : ''} aria-label="Subir ${safe(m.nombre)}" title="Subir">↑</button><button type="button" class="accion-icono" data-mover="1" ${i === config.materias.length - 1 ? 'disabled' : ''} aria-label="Bajar ${safe(m.nombre)}" title="Bajar">↓</button><button type="button" class="accion-icono eliminar" data-borrar aria-label="Eliminar ${safe(m.nombre)}" title="Eliminar">✕</button></div></li>`).join('');
      $('#vacio-materias').hidden = config.materias.length > 0;
    };
    list.addEventListener('change', (event) => {
      const input = event.target.closest('input'); if (!input) return;
      const subject = config.materias.find((m) => m.id === input.closest('li').dataset.id);
      const name = input.value.trim();
      if (!name) { input.value = subject.nombre; toast('La materia necesita un nombre.'); return; }
      subject.nombre = name; saveConfig(); toast('Materia renombrada.');
    });
    list.addEventListener('click', (event) => {
      const button = event.target.closest('button'); if (!button) return;
      const id = button.closest('li').dataset.id; const index = config.materias.findIndex((m) => m.id === id);
      if (button.dataset.mover) {
        const target = index + Number(button.dataset.mover);
        [config.materias[index], config.materias[target]] = [config.materias[target], config.materias[index]];
        saveConfig(); renderSubjects(); list.querySelector(`li[data-id="${CSS.escape(id)}"] [data-mover="${button.dataset.mover}"]`)?.focus();
      } else if (button.hasAttribute('data-borrar')) {
        const subject = config.materias[index]; const count = notesCount(id);
        if (!confirm(count ? `¿Eliminar ${subject.nombre}? Se van a borrar ${plural(count, 'nota cargada', 'notas cargadas')} en esta materia.` : `¿Eliminar ${subject.nombre}?`)) return;
        config.materias.splice(index, 1);
        for (const s of students) for (const t of TERMS) delete s[t].notas[id];
        saveConfig(); saveStudents(); renderSubjects(); toast('Materia eliminada.');
      }
    });
    $('#form-materia').addEventListener('submit', (event) => {
      event.preventDefault();
      const input = $('#nueva-materia'); const name = input.value.trim();
      if (!name) return;
      if (config.materias.some((m) => m.nombre.toLocaleLowerCase('es') === name.toLocaleLowerCase('es'))) { toast('Esa materia ya está en la lista.'); return; }
      config.materias.push({ id: `m${Date.now().toString(36)}`, nombre: name }); saveConfig(); renderSubjects(); input.value = ''; input.focus(); toast('Materia agregada.');
    });
    const every = $('#cfg-copia');
    const renderBackup = () => {
      const backup = lastBackup(); const change = lastChange();
      $('#estado-copia-texto').innerHTML = backup
        ? `Última copia: <strong>${whenText(backup)}</strong> (${new Date(backup).toLocaleDateString('es-AR')}).${change && change > backup ? ' Hubo cambios después de esa copia.' : ' No hubo cambios desde entonces.'}`
        : '<strong>Todavía no guardaste ninguna copia.</strong> Te recomendamos hacer una ahora.';
    };
    every.value = String(config.copiaCada);
    every.addEventListener('change', () => { config.copiaCada = Number(every.value); saveConfig(); updateBackupUi(); toast('Recordatorio actualizado.'); });
    $('#cfg-guardar-copia').addEventListener('click', () => { exportBackup(); renderBackup(); });
    $('#cfg-archivo-copia').addEventListener('change', (event) => restoreBackup(event.target));
    renderBackup();
    const late = $('#cfg-tarde');
    late.value = String(config.tardeVale);
    late.addEventListener('change', () => { config.tardeVale = Number(late.value); saveConfig(); toast('Regla de llegadas tarde guardada.'); });
    renderType(); renderSubjects();
  }

  /* ---------- Página Asistencia ---------- */
  function initAttendancePage() {
    const roster = $('#lista-asistencia'); if (!roster) return;
    const date = $('#fecha-asistencia'); const filter = $('#filtro-asistencia');
    const monthPicker = $('#mes-resumen');
    date.value = localDate(); monthPicker.value = date.value.slice(0, 7);
    const termOf = (iso) => TERMS.find((term) => iso >= ranges[term].desde && iso <= ranges[term].hasta);
    const group = () => sorted(students.filter((student) => !filter.value || student.grade === filter.value));
    const statusOf = (day, id) => (STATUS[day[id]] ? day[id] : 'presente');
    const countBy = (day, list) => { const c = { presente: 0, tarde: 0, ausente: 0, justificada: 0 }; for (const s of list) c[statusOf(day, s.id)]++; return c; };
    const renderMonth = () => {
      const month = monthPicker.value;
      const recordedDates = Object.keys(attendance).filter((dayDate) => {
        const day = attendance[dayDate];
        if (!dayDate.startsWith(month) || !day || typeof day !== 'object') return false;
        return day._registrado === true || Object.values(day).some((status) => STATUS[status]);
      }).sort();
      const reports = group().map((student) => {
        const record = { ausente: [], justificada: [], tarde: [] };
        for (const d of recordedDates) { const st = attendance[d][student.id]; if (record[st]) record[st].push(d); }
        const missed = record.ausente.length + record.justificada.length;
        return { student, record, total: recordedDates.length, present: recordedDates.length - missed };
      });
      $('#filas-mes').innerHTML = recordedDates.length ? reports.map(({ student, record, total, present }) => `<tr>${idCells(student)}<td>${total}</td><td>${present}</td><td><span class="conteo-chico conteo-tarde">${record.tarde.length}</span></td><td><span class="conteo-individual ${record.ausente.length ? '' : 'sin-faltas'}">${record.ausente.length}</span></td><td><span class="conteo-chico conteo-just">${record.justificada.length}</span></td><td class="fechas-falta">${dateChips(record)}</td></tr>`).join('') : '';
      $('#vacio-mes').hidden = recordedDates.length > 0;
      const sum = (k) => reports.reduce((n, r) => n + r.record[k].length, 0);
      $('#totales-mes').textContent = recordedDates.length ? `${plural(recordedDates.length, 'día registrado', 'días registrados')} · ${plural(sum('ausente'), 'falta', 'faltas')} · ${plural(sum('justificada'), 'justificada', 'justificadas')} · ${plural(sum('tarde'), 'llegada tarde', 'llegadas tarde')}${filter.value ? ` · ${filter.value}` : ''}` : 'Sin días registrados en este mes';
    };
    const render = () => {
      optionsFor(filter); const day = attendance[date.value] || {}; const list = group();
      roster.innerHTML = list.map((student) => {
        const current = statusOf(day, student.id);
        const buttons = Object.entries(STATUS).map(([key, st]) => `<button type="button" class="marca marca-${key} ${current === key ? 'seleccionada' : ''}" aria-pressed="${current === key}" data-id="${safe(student.id)}" data-status="${key}" title="${st.label}"><span aria-hidden="true">${st.icon}</span> ${st.short}</button>`).join('');
        return `<article class="asistencia-fila es-${current}"><div class="identidad"><span class="numero-pill">${safe(student.number)}</span><div><strong>${safe(student.name)}</strong><small>${safe(student.grade)}${student.dni ? ` · DNI ${safe(formatDni(student.dni))}` : ''}</small></div></div><div class="marcas" role="group" aria-label="Asistencia de ${safe(student.name)}">${buttons}</div></article>`;
      }).join('');
      const c = countBy(day, list);
      $('#resumen-asistencia').innerHTML = `<span class="chip chip-verde">${plural(c.presente, 'presente', 'presentes')}</span>${c.tarde ? `<span class="chip chip-oro">${c.tarde} tarde</span>` : ''}<span class="chip chip-rojo">${plural(c.ausente, 'ausente', 'ausentes')}</span>${c.justificada ? `<span class="chip chip-azul">${plural(c.justificada, 'justificada', 'justificadas')}</span>` : ''}`;
      const term = termOf(date.value);
      $('#trimestre-fecha').textContent = term ? `Cuenta para el ${TERM_NAMES[term]}` : 'Fuera de los trimestres';
      $('#vacio-asistencia').hidden = list.length > 0;
      renderMonth();
    };
    date.addEventListener('change', () => { monthPicker.value = date.value.slice(0, 7); render(); }); filter.addEventListener('change', render); monthPicker.addEventListener('change', renderMonth);
    roster.addEventListener('click', (event) => { const button = event.target.closest('button[data-id]'); if (!button) return; attendance[date.value] ||= {}; attendance[date.value]._registrado = true; attendance[date.value][button.dataset.id] = button.dataset.status; saveAttendance(); render(); roster.querySelector(`button[data-id="${CSS.escape(button.dataset.id)}"][data-status="${button.dataset.status}"]`)?.focus(); });
    $('#marcar-presentes').addEventListener('click', () => {
      const list = group();
      if (!list.length) { toast('No hay alumnos en este grupo.'); return; }
      attendance[date.value] ||= {}; attendance[date.value]._registrado = true;
      for (const student of list) attendance[date.value][student.id] = 'presente';
      saveAttendance(); render(); toast(`${list.length} ${list.length === 1 ? 'alumno marcado' : 'alumnos marcados'} como presentes.`);
    });
    $('#limpiar-asistencia').addEventListener('click', () => { if (!confirm(`¿Limpiar las marcas del ${prettyDate(date.value)}?`)) return; delete attendance[date.value]; saveAttendance(); render(); toast('Marcas de este día borradas.'); });
    $('#resumen-copiar').addEventListener('click', async () => {
      const day = attendance[date.value] || {}; const list = group(); const c = countBy(day, list);
      const names = (key) => { const l = list.filter((s) => statusOf(day, s.id) === key); return l.length ? l.map((s) => `${s.number}. ${s.name}`).join(', ') : 'Ninguno'; };
      const text = `Asistencia ${prettyDate(date.value)}${filter.value ? ` · ${filter.value}` : ''}\nPresentes: ${c.presente + c.tarde}\nLlegaron tarde: ${names('tarde')}\nAusentes: ${names('ausente')}\nFaltas justificadas: ${names('justificada')}`;
      try { await navigator.clipboard.writeText(text); toast('Resumen copiado.'); } catch { toast('No se pudo copiar el resumen.'); }
    });
    $('#asistencia-excel').addEventListener('click', () => {
      const day = attendance[date.value] || {}; const list = group();
      const rows = list.map((student) => [date.value, student.number, student.name, formatDni(student.dni), student.grade, STATUS[statusOf(day, student.id)].label]);
      download(`asistencia-${date.value}.csv`, csv(['Fecha', 'Número', 'Nombre', 'DNI', 'Grado', 'Estado'], rows), 'text/csv'); toast('Planilla descargada.');
    });
    $('#asistencia-word').addEventListener('click', () => {
      const day = attendance[date.value] || {}; const list = group(); const c = countBy(day, list);
      const rows = list.map((student) => [student.number, student.name, formatDni(student.dni), student.grade, STATUS[statusOf(day, student.id)].label]);
      download(`asistencia-${date.value}.doc`, wordTable('Asistencia diaria', ['N.º', 'Nombre', 'DNI', 'Grado', 'Estado'], rows, `${prettyDate(date.value)}${filter.value ? ` · ${filter.value}` : ''} · ${c.ausente} ausentes · ${c.justificada} justificadas · ${c.tarde} tarde`), 'application/msword'); toast('Lista para Word descargada.');
    });
    render();
  }
  /* ---------- Copias de seguridad ---------- */
  const DAY = 86400000;
  function lastBackup() { const n = Number(localStorage.getItem(BACKUP_KEY)); return n > 0 ? n : null; }
  function lastChange() { const n = Number(localStorage.getItem(CHANGE_KEY)); return n > 0 ? n : null; }
  function daysSince(time) { return Math.floor((Date.now() - time) / DAY); }
  function whenText(time) {
    const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(time).setHours(0, 0, 0, 0)) / DAY);
    return days <= 0 ? 'hoy' : days === 1 ? 'ayer' : `hace ${days} días`;
  }
  function hasData() { return students.length > 0 || Object.keys(attendance).length > 0; }
  function needsBackup() {
    if (!hasData()) return false;
    const backup = lastBackup(); const change = lastChange();
    if (backup && change && change <= backup) return false; // no hubo cambios desde la última copia
    if (backup && daysSince(backup) < config.copiaCada) return false;
    return Number(localStorage.getItem(SNOOZE_KEY) || 0) <= Date.now();
  }
  function exportBackup() {
    download(`copia-libreta-${dateStamp()}.json`, JSON.stringify({ aplicacion: 'Libreta maestra', version: 6, exportado: new Date().toISOString(), configuracion: config, alumnos: students, asistencia: attendance, trimestres: ranges }, null, 2), 'application/json');
    try { localStorage.setItem(BACKUP_KEY, String(Date.now())); localStorage.removeItem(SNOOZE_KEY); } catch { /* sin espacio */ }
    updateBackupUi();
    toast('Copia guardada. Pasala a un pendrive o mandátela por mail.');
  }
  async function restoreBackup(input) {
    const file = input.files?.[0]; if (!file) return;
    try {
      const data = JSON.parse(await file.text()); const list = Array.isArray(data) ? data : data.alumnos;
      if (!Array.isArray(list)) throw new Error('El archivo no tiene una lista de alumnos.');
      const restored = list.map(normalizeStudent); if (restored.some((student) => !student.name || !student.grade)) throw new Error('Falta nombre o grado en algún alumno.');
      const unique = new Set(); for (const student of restored) { const key = `${student.grade.toLocaleLowerCase()}|${student.number}`; if (unique.has(key)) throw new Error('Hay números repetidos en un grado.'); unique.add(key); }
      const when = data.exportado ? ` guardada el ${new Date(data.exportado).toLocaleDateString('es-AR')}` : '';
      if (!confirm(`Se va a reemplazar todo lo que hay ahora por la copia${when} (${plural(restored.length, 'alumno/a', 'alumnos/as')}). ¿Continuar?`)) return;
      localStorage.setItem(KEY, JSON.stringify(restored));
      if (data.asistencia && typeof data.asistencia === 'object') localStorage.setItem(ATTENDANCE_KEY, JSON.stringify(data.asistencia));
      if (data.trimestres && typeof data.trimestres === 'object') localStorage.setItem(RANGES_KEY, JSON.stringify(data.trimestres));
      if (data.configuracion && typeof data.configuracion === 'object') localStorage.setItem(CONFIG_KEY, JSON.stringify(data.configuracion));
      // Lo restaurado ya está en un archivo, así que cuenta como copia hecha.
      const now = Date.now(); localStorage.setItem(CHANGE_KEY, String(now - 1)); localStorage.setItem(BACKUP_KEY, String(now));
      sessionStorage.setItem('libreta-maestra-aviso', 'Copia restaurada.');
      location.reload();
    } catch (error) { toast(`No se pudo abrir la copia: ${error.message}`); }
    finally { input.value = ''; }
  }
  function updateBackupUi() {
    const backup = lastBackup();
    const pie = $('.lateral-pie');
    if (pie) {
      const late = needsBackup();
      pie.innerHTML = `<span class="estado-copia ${late ? 'alerta' : backup ? 'ok' : ''}" aria-hidden="true">●</span> ${backup ? `Última copia de seguridad: ${whenText(backup)}.` : 'Todavía no guardaste ninguna copia de seguridad.'} <a href="configuracion.html#copias">Copias</a>`;
    }
    const existing = $('#aviso-copia');
    if (!needsBackup()) { existing?.remove(); return; }
    const title = backup ? `Hace ${daysSince(backup)} días que no guardás una copia de seguridad` : 'Todavía no guardaste una copia de seguridad';
    const html = `<div class="aviso-copia-icono" aria-hidden="true">!</div><div class="aviso-copia-texto"><strong>${title}</strong><p>Todo lo que cargás queda solo en este navegador. Si se borra el historial o se rompe la computadora, se pierde. Guardá una copia y pasala a un pendrive, al mail o a Google Drive.</p></div><div class="aviso-copia-acciones"><button class="boton boton-principal" type="button" data-copia="guardar">Guardar copia ahora</button><button class="boton boton-secundario" type="button" data-copia="posponer">Recordarme mañana</button></div>`;
    if (existing) { existing.innerHTML = html; return; }
    const banner = document.createElement('section');
    banner.id = 'aviso-copia'; banner.className = 'aviso-copia'; banner.setAttribute('aria-label', 'Recordatorio de copia de seguridad'); banner.innerHTML = html;
    const header = $('.contenedor > .encabezado');
    if (header) header.after(banner); else $('.contenedor')?.prepend(banner);
    banner.addEventListener('click', (event) => {
      const button = event.target.closest('[data-copia]'); if (!button) return;
      if (button.dataset.copia === 'guardar') exportBackup();
      else { const tomorrow = new Date(); tomorrow.setHours(24, 0, 0, 0); localStorage.setItem(SNOOZE_KEY, String(tomorrow.getTime())); updateBackupUi(); toast('Te lo recuerdo mañana.'); }
    });
  }
  function initBackup() {
    // Le pide al navegador que no borre estos datos solo para liberar espacio.
    navigator.storage?.persist?.().catch(() => {});
    const flash = sessionStorage.getItem('libreta-maestra-aviso');
    if (flash) { sessionStorage.removeItem('libreta-maestra-aviso'); setTimeout(() => toast(flash), 100); }
    updateBackupUi();
    // Si cambian datos en esta página, el aviso se revisa de nuevo.
    window.addEventListener('storage', updateBackupUi);
  }

  /* ---------- Instalar como app ---------- */
  const PUBLIC_URL = 'https://teonilopereira.github.io/GestionPrimaria/';
  let installPrompt = null;
  function isStandalone() { return matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; }
  function renderInstall() {
    const box = $('#instalar-app'); if (!box) return;
    if (isStandalone()) { box.hidden = true; return; }
    box.hidden = false;
    const ua = navigator.userAgent;
    const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const android = /Android/.test(ua);
    const published = location.protocol === 'https:';
    const dataNote = '<p class="instalar-nota">Los datos del celular y los de la computadora se guardan por separado. Para pasar tu grupo al celular, guardá una copia en la compu (Configuración → Copias de seguridad), mandátela y restaurala desde el celular.</p>';
    let body;
    if (installPrompt) {
      body = `<p>Queda un ícono en la pantalla de inicio, se abre como una app y <strong>funciona sin internet</strong>.</p><div class="instalar-acciones"><button class="boton boton-principal" type="button" data-instalar="ya">Instalar la app</button></div>${dataNote}`;
    } else if (ios) {
      const notSafari = /CriOS|FxiOS|EdgiOS/.test(ua);
      body = notSafari
        ? `<p>En iPhone y iPad la app se instala desde <strong>Safari</strong>. Copiá este link y abrilo en Safari:</p><div class="instalar-acciones"><button class="boton boton-secundario" type="button" data-instalar="copiar">Copiar link</button></div>`
        : `<ol class="instalar-pasos"><li>Tocá el botón <strong>Compartir</strong> <span class="icono-paso" aria-hidden="true">⬆</span> de Safari (abajo o arriba de la pantalla).</li><li>Bajá y elegí <strong>“Agregar a inicio”</strong>.</li><li>Tocá <strong>Agregar</strong>. Va a aparecer el ícono de la libreta en tu pantalla.</li></ol>`;
      body += dataNote;
    } else if (android) {
      body = `<ol class="instalar-pasos"><li>Tocá el menú <strong>⋮</strong> de Chrome (arriba a la derecha).</li><li>Elegí <strong>“Instalar app”</strong> o <strong>“Agregar a pantalla principal”</strong>.</li><li>Confirmá. Va a aparecer el ícono de la libreta en tu pantalla.</li></ol>${dataNote}`;
    } else {
      const text = encodeURIComponent(`Libreta maestra: ${PUBLIC_URL}`);
      body = `<p>Abrí esta dirección en el navegador del celular y vas a ver el botón para instalarla:</p><p class="instalar-link"><a href="${PUBLIC_URL}" target="_blank" rel="noopener">${PUBLIC_URL.replace('https://', '')}</a></p><div class="instalar-acciones"><button class="boton boton-secundario" type="button" data-instalar="copiar">Copiar link</button><a class="boton boton-office" href="https://wa.me/?text=${text}" target="_blank" rel="noopener">Mandármelo por WhatsApp</a><a class="boton boton-office" href="mailto:?subject=${encodeURIComponent('Libreta maestra')}&body=${text}">Mandármelo por mail</a></div>${published ? '' : '<p class="instalar-nota">Estás usando la versión guardada en esta computadora. La del link es la misma libreta publicada en internet.</p>'}${dataNote}`;
    }
    box.querySelector('.instalar-cuerpo').innerHTML = body;
  }
  function initInstall() {
    const canUseWorker = 'serviceWorker' in navigator && (location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname));
    if (canUseWorker) navigator.serviceWorker.register('sw.js').catch(() => {});
    window.addEventListener('beforeinstallprompt', (event) => { event.preventDefault(); installPrompt = event; renderInstall(); });
    window.addEventListener('appinstalled', () => { installPrompt = null; renderInstall(); toast('¡Listo! La libreta quedó instalada.'); });
    $('#instalar-app')?.addEventListener('click', async (event) => {
      const action = event.target.closest('[data-instalar]')?.dataset.instalar; if (!action) return;
      if (action === 'ya' && installPrompt) {
        installPrompt.prompt();
        const choice = await installPrompt.userChoice.catch(() => null);
        installPrompt = null; renderInstall();
        if (choice?.outcome === 'dismissed') toast('Podés instalarla cuando quieras desde esta página.');
      } else if (action === 'copiar') {
        try { await navigator.clipboard.writeText(PUBLIC_URL); toast('Link copiado.'); } catch { toast(PUBLIC_URL); }
      }
    });
    renderInstall();
  }

  initStudentsPage(); initGradesPage(); initReportPage(); initConfigPage(); initAttendancePage(); initBackup(); initInstall();
})();
