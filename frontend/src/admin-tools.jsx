import React, { useEffect, useState } from 'react';
import { BarChart3, UploadCloud } from 'lucide-react';
import { api, uploadPodcast } from './api';

const reportDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', dateStyle: 'short' });
const percent = (value, total) => total ? Math.round(100 * value / total) + '%' : '—';

export function ActivityReport() {
  const [to, setTo] = useState(() => reportDay.format(new Date()));
  const [from, setFrom] = useState(() => reportDay.format(new Date(Date.now() - 29 * 86400000)));
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    setResult(null);
    setError('');
    if (!from || !to) return;
    if (from > to) { setError('A data inicial precisa ser anterior ou igual à data final.'); return; }
    const controller = new AbortController();
    api('/admin/stats?' + new URLSearchParams({ from, to }), 'GET', undefined, { signal: controller.signal })
      .then(({ items }) => setResult(items))
      .catch((failure) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [from, to]);
  const totals = (result || []).reduce((sum, item) => ({
    plays: sum.plays + item.plays, downloads: sum.downloads + item.downloads, completed: sum.completed + item.completed,
  }), { plays: 0, downloads: 0, completed: 0 });
  return <section className="panel admin-panel">
    <h2><BarChart3 size={22}/> Atividade por período</h2>
    <div className="filters"><label>De<input type="date" required value={from} max={to} onChange={(event) => setFrom(event.target.value)}/></label>
      <label>Até<input type="date" required value={to} min={from} onChange={(event) => setTo(event.target.value)}/></label></div>
    {error && <p className="error" role="alert">{error}</p>}
    {!result && !error && from && to && <p role="status">Carregando atividade…</p>}
    {result && <>
      <div className="stats">
        {Object.entries({ Reproduções: totals.plays, Downloads: totals.downloads, Conclusão: percent(totals.completed, totals.plays) })
          .map(([label, value]) => <div className="stat" key={label}><strong className="stat__value">{value}</strong><div className="stat__label">{label}</div></div>)}
      </div>
      <p className="report-note">Conclusão é a reprodução de pelo menos 90% do áudio. Este relatório usa dados coletados após a atualização.</p>
      {result.length ? <div className="table-wrap"><table className="table"><thead><tr>
        <th scope="col">Episódio</th><th scope="col">Reproduções</th><th scope="col">Downloads</th><th scope="col">Conclusão</th>
      </tr></thead><tbody>{result.map((item) => <tr key={item.id}><th scope="row">{item.title}</th><td>{item.plays}</td><td>{item.downloads}</td><td>{percent(item.completed, item.plays)}</td></tr>)}</tbody></table></div>
        : <p>Nenhuma atividade no período.</p>}
    </>}
  </section>;
}

function readDuration(file) {
  return new Promise((resolve) => {
    const audio = document.createElement('audio');
    const url = URL.createObjectURL(file);
    const timeout = setTimeout(() => finish(''), 5000);
    function finish(duration) {
      clearTimeout(timeout);
      audio.onloadedmetadata = null;
      audio.onerror = null;
      audio.removeAttribute('src');
      audio.load();
      URL.revokeObjectURL(url);
      resolve(duration);
    }
    audio.onloadedmetadata = () => finish(Number.isFinite(audio.duration) ? Math.ceil(audio.duration) : '');
    audio.onerror = () => finish('');
    audio.preload = 'metadata';
    audio.src = url;
  });
}

const batchLimit = 20;

export function BatchImporter({ data, onBusy, refresh, close, uploadLimit }) {
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState('');
  const [unit, setUnit] = useState('');
  const [tags, setTags] = useState([]);
  const [dragging, setDragging] = useState(false);
  const setRow = (key, update) => setRows((current) => current.map((row) => row.key === key ? { ...row, ...update } : row));
  async function select(fileList) {
    if (busy || reading) return;
    const files = Array.from(fileList);
    if (!files.length) return;
    if (files.length > batchLimit) { setError(`Selecione até ${batchLimit} áudios por lote.`); return; }
    setError('');
    setReading(true);
    try {
      setRows(await Promise.all(files.map(async (file, key) => {
        const error = file.size > uploadLimit * 1024 * 1024 ? `O arquivo excede ${uploadLimit} MB.`
          : !/\.(mp3|m4a|wav|ogg)$/i.test(file.name) ? 'Use MP3, M4A, WAV ou OGG.' : '';
        return { key, file, title: file.name.replace(/\.[^.]+$/, '').slice(0, 160), description: '',
          duration: error ? '' : await readDuration(file), state: error ? 'invalid' : 'pending', error };
      })));
    } finally { setReading(false); }
  }
  async function submit(event) {
    event.preventDefault();
    const pending = rows.filter((row) => ['pending', 'error'].includes(row.state));
    if (!pending.length) return;
    setError('');
    setBusy(true);
    onBusy(true);
    try {
      for (const row of pending) {
        setRow(row.key, { state: 'sending', error: '', progress: 0 });
        try {
          await uploadPodcast(null, {
            unit_id: unit, tag_ids: tags, title: row.title, description: row.description,
            duration: Number(row.duration), status: 'rascunho',
          }, { audio: row.file, attachments: [] }, (progress) => setRow(row.key, { progress }));
          setRow(row.key, { state: 'done' });
        } catch (failure) {
          setRow(row.key, { state: 'error', error: failure.message });
        }
      }
      await refresh();
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); onBusy(false); }
  }
  const remaining = rows.filter((row) => row.state === 'pending' || row.state === 'error').length;
  return <section className="panel admin-panel">
    <div className="section-heading"><h2>Importar áudios em lote</h2><button className="button btn btn--ghost" disabled={busy} onClick={close}>Fechar</button></div>
    <form className="form" onSubmit={submit}>
      <label className={'dropzone' + (dragging ? ' is-dragover' : '')} onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)} onDrop={(event) => { event.preventDefault(); setDragging(false); select(event.dataTransfer.files); }}>
        <UploadCloud size={24}/> Selecione ou arraste até {batchLimit} áudios
        <input className="sr-only" type="file" multiple accept=".mp3,.m4a,.wav,.ogg" disabled={busy || reading} onChange={(event) => {
          select(event.target.files); event.target.value = '';
        }}/>
      </label>
      {reading && <p role="status">Lendo a duração dos áudios…</p>}
      {error && <p role="alert" className="error">{error}</p>}
      {rows.length > 0 && <fieldset className="batch-fields" disabled={busy}>
        <legend>Metadados e revisão</legend>
        <label>Unidade curricular do lote<select value={unit} required onChange={(event) => setUnit(event.target.value)}>
          <option value="">Selecione</option>
          {data.units.map((item) => <option key={item.id} value={item.id}>{data.courses.find((course) => course.id === item.course_id)?.name} · {item.name}</option>)}
        </select></label>
        <fieldset><legend>Tags do lote</legend><div className="checks">{data.tags.map((tag) => <label key={tag.id}>
          <input type="checkbox" checked={tags.includes(tag.id)} onChange={(event) => setTags(event.target.checked ? [...tags, tag.id] : tags.filter((id) => id !== tag.id))}/>{tag.name}
        </label>)}</div></fieldset>
        <ol className="batch-list">{rows.map((row) => <li key={row.key}>
          <div className="section-heading"><strong>{row.file.name}</strong>
            <button className="button btn btn--ghost" type="button" onClick={() => setRows(rows.filter((item) => item.key !== row.key))}>Remover da lista</button></div>
          {row.state === 'done' && <p className="success" role="status">Salvo como rascunho.</p>}
          {row.state === 'sending' && <label>Enviando {row.progress}%<progress max="100" value={row.progress}/></label>}
          {row.error && <p className="error" role="alert">{row.error}</p>}
          {['pending', 'error', 'sending'].includes(row.state) && <>
            <div className="form-grid"><label>Título<input required maxLength="160" value={row.title} onChange={(event) => setRow(row.key, { title: event.target.value })}/></label>
              <label>Duração em segundos<input required type="number" min="1" max="86400" value={row.duration} onChange={(event) => setRow(row.key, { duration: event.target.value })}/></label></div>
            <label>Descrição<textarea required rows="2" maxLength="6000" value={row.description} onChange={(event) => setRow(row.key, { description: event.target.value })}/></label>
          </>}
        </li>)}</ol>
        {remaining > 0 && <button className="button btn btn--primary" disabled={reading}>Importar {remaining} {remaining === 1 ? 'rascunho' : 'rascunhos'}</button>}
      </fieldset>}
    </form>
  </section>;
}
