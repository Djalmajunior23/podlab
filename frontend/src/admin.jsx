import React, { useEffect, useState } from 'react';
import { ArrowDownToLine, ArrowDown, ArrowUp, BarChart3, Headphones, LayoutDashboard, Mic2, Pencil, Plus, Trash2, X } from 'lucide-react';
import { api, uploadPodcast } from './api';
import { dateLabel, useApp } from './main';
import { ActivityReport, BatchImporter } from './admin-tools';

const sections = {
  dashboard: 'Visão geral', podcasts: 'Podcasts', courses: 'Cursos', units: 'Unidades curriculares',
  tags: 'Tags', playlists: 'Trilhas', users: 'Usuários',
};
const singular = { podcasts: 'podcast', courses: 'curso', units: 'unidade curricular', tags: 'tag', playlists: 'trilha', users: 'usuário' };

function statusLabel(item) {
  if (item.status === 'publicado' && new Date(item.published_at) > new Date()) return 'Agendado';
  return { publicado: 'Publicado', oculto: 'Oculto', rascunho: 'Rascunho' }[item.status];
}
export default function Admin() {
  const { config } = useApp();
  const [batch, setBatch] = useState(false);
  const [section, setSection] = useState('dashboard');
  const [data, setData] = useState(null);
  const [editor, setEditor] = useState(null);
  const [removal, setRemoval] = useState(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  async function refresh() { setData(await api('/admin')); }
  useEffect(() => { refresh().catch((failure) => setError(failure.message)); }, []);
  async function remove() {
    setBusy(true); setError('');
    try {
      await api(`/admin/${section}/${removal.id}`, 'DELETE');
      setRemoval(null);
      setStatus('Registro excluído.');
      await refresh();
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  async function saved() { setEditor(null); setStatus('Alterações salvas.'); await refresh(); }
  const podcasts = data?.podcasts || [];
  const ranked = [...podcasts].sort((first, second) => second.plays - first.plays || second.downloads - first.downloads).slice(0, 5);
  return <>
    <div className="page-title"><div className="eyebrow"><LayoutDashboard size={16}/> PROFESSOR</div><h1>Painel administrativo</h1></div>
    <nav className="admin-tabs" aria-label="Seções administrativas">{Object.entries(sections).map(([key, name]) => <button key={key} className={'button btn ' + (section === key ? 'btn--primary' : 'btn--ghost')} aria-pressed={section === key} disabled={busy} onClick={() => {
      setSection(key); setBatch(false); setEditor(null); setRemoval(null); setStatus(''); setError('');
    }}>{name}</button>)}</nav>
    {error && <p role="alert" className="error">{error}</p>}
    {status && <p role="status" className="success">{status}</p>}
    {!data && !error && <p role="status" className="loading">Carregando painel…</p>}
    {data && section === 'dashboard' && <>
      <ActivityReport/>
      <div className="stats">
        <div className="panel"><Mic2 size={22}/><strong>{podcasts.length}</strong><span>Podcasts</span></div>
        <div className="panel"><Headphones size={22}/><strong>{podcasts.reduce((sum, item) => sum + item.plays, 0)}</strong><span>Reproduções</span></div>
        <div className="panel"><ArrowDownToLine size={22}/><strong>{podcasts.reduce((sum, item) => sum + item.downloads, 0)}</strong><span>Downloads</span></div>
      </div>
      <section className="panel admin-panel"><h2><BarChart3 size={23}/> Episódios mais acessados</h2><RecordList section="podcasts" items={ranked}/></section>
    </>}
    {data && section !== 'dashboard' && <>
      {section === 'podcasts' && batch && <BatchImporter data={data} onBusy={setBusy} refresh={refresh} close={() => setBatch(false)} uploadLimit={config.uploadLimit}/>}
      {editor && (section === 'podcasts'
        ? <PodcastEditor key={editor.id || 'new'} item={editor} data={data} close={() => setEditor(null)} saved={saved} onBusy={setBusy}/>
        : <EntityEditor key={section + (editor.id || 'new')} item={editor} section={section} data={data} close={() => setEditor(null)} saved={saved} onBusy={setBusy}/>)}
      {removal && <div className="panel admin-panel" role="alert">
        <p>Excluir “{removal.title || removal.name}” permanentemente?</p>
        <div className="actions"><button className="button btn btn--danger" disabled={busy} onClick={remove}>Confirmar exclusão</button><button className="button btn btn--ghost" disabled={busy} onClick={() => { setRemoval(null); setError(''); }}>Cancelar</button></div>
      </div>}
      <section className="panel admin-panel">
        <div className="section-heading"><h2>{sections[section]}</h2><div className="actions">
          {section === 'podcasts' && <button className="button btn btn--ghost" disabled={busy} onClick={() => {
            setBatch(true); setEditor(null); setRemoval(null); setStatus(''); window.scrollTo({ top: 0 });
          }}>Importar em lote</button>}
          <button className="button btn btn--primary" disabled={busy} onClick={() => { setEditor({}); setBatch(false); setRemoval(null); setStatus(''); }}><Plus size={17}/> Adicionar {singular[section]}</button></div></div>
        <RecordList section={section} items={data[section]} edit={(item) => { setEditor(item); setBatch(false); setRemoval(null); setStatus(''); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
          remove={(item) => { setRemoval(item); setBatch(false); setEditor(null); setStatus(''); setError(''); window.scrollTo({ top: 0, behavior: 'smooth' }); }} busy={busy}/>
      </section>
    </>}
  </>;
}
function RecordList({ section, items, edit, remove, busy }) {
  if (!items.length) return <p>Nenhum registro cadastrado.</p>;
  return <ul className="record-list">{items.map((item) => <li key={item.id}>
    <div><strong>{item.title || item.name}</strong>
      {section === 'podcasts' && <small>{statusLabel(item)} · {item.unit} · {item.plays} reproduções · {item.downloads} downloads {item.published_at && '· ' + dateLabel(item.published_at)}</small>}
      {section === 'users' && <small>{item.email} · {item.role === 'admin' ? 'Professor' : 'Aluno'}</small>}
      {section === 'playlists' && <small>{item.podcast_ids.length} episódios</small>}
    </div>
    {edit && <div className="actions"><button className="icon-button" disabled={busy} onClick={() => edit(item)} aria-label={'Editar ' + (item.title || item.name)}><Pencil size={17}/></button>
      <button className="icon-button" disabled={busy} onClick={() => remove(item)} aria-label={'Excluir ' + (item.title || item.name)}><Trash2 size={17}/></button></div>}
  </li>)}</ul>;
}
function EditorFrame({ title, close, submit, busy, error, children, progress }) {
  return <section className="panel admin-panel">
    <div className="section-heading"><h2>{title}</h2><button className="icon-button" disabled={busy} onClick={close} aria-label="Fechar editor"><X size={20}/></button></div>
    <form className="form" onSubmit={submit}>
      {children}
      {error && <p className="error" role="alert">{error}</p>}
      {progress !== null && progress !== undefined && <label>Envio de arquivos ({progress}%)<progress value={progress} max="100"/></label>}
      <div className="actions"><button className="button btn btn--primary" disabled={busy}>{busy ? 'Salvando…' : 'Salvar'}</button><button type="button" className="button btn btn--ghost" disabled={busy} onClick={close}>Cancelar</button></div>
    </form>
  </section>;
}
function useSubmit(onBusy, saved) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function execute(work) {
    setBusy(true); onBusy(true); setError('');
    try { await work(); await saved(); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); onBusy(false); }
  }
  return { busy, error, execute };
}

function EntityEditor({ section, item, data, close, saved, onBusy }) {
  const [sequence, setSequence] = useState(item.podcast_ids || []);
  const { busy, error, execute } = useSubmit(onBusy, saved);
  function move(index, step) {
    const next = [...sequence];
    [next[index], next[index + step]] = [next[index + step], next[index]];
    setSequence(next);
  }
  return <EditorFrame title={(item.id ? 'Editar ' : 'Adicionar ') + singular[section]} close={close} busy={busy} error={error}
    submit={(event) => {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(event.currentTarget));
      if (section === 'playlists') values.podcast_ids = sequence;
      execute(() => api('/admin/' + section + (item.id ? '/' + item.id : ''), item.id ? 'PUT' : 'POST', values));
    }}>
    <label>Nome<input name="name" defaultValue={item.name} maxLength="160" required/></label>
    {['courses', 'units', 'playlists'].includes(section) && <label>Descrição<textarea name="description" defaultValue={item.description} maxLength="5000"/></label>}
    {section === 'units' && <label>Curso<select name="course_id" defaultValue={item.course_id || ''} required><option value="">Selecione</option>{data.courses.map((course) => <option value={course.id} key={course.id}>{course.name}</option>)}</select></label>}
    {section === 'users' && <>
      <label>E-mail<input name="email" type="email" defaultValue={item.email} required/></label>
      <label>Perfil<select name="role" defaultValue={item.role || 'aluno'}><option value="aluno">Aluno</option><option value="admin">Professor / administrador</option></select></label>
      <label>{item.id ? 'Nova senha (opcional)' : 'Senha inicial'}<input name="password" type="password" autoComplete="new-password" minLength="12" required={!item.id}/></label>
    </>}
    {section === 'playlists' && <>
      <label>Adicionar episódio<select value="" onChange={(event) => { if (event.target.value) setSequence([...sequence, Number(event.target.value)]); }}>
        <option value="">Selecione um episódio</option>{data.podcasts.filter((podcast) => !sequence.includes(podcast.id)).map((podcast) => <option key={podcast.id} value={podcast.id}>{podcast.title}</option>)}
      </select></label>
      <ol className="record-list ordered">{sequence.map((id, index) => <li key={id}>
        <strong>{index + 1}. {data.podcasts.find((podcast) => podcast.id === id)?.title}</strong>
        <div className="actions"><button className="icon-button" type="button" aria-label="Mover para cima" disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp size={17}/></button>
        <button className="icon-button" type="button" aria-label="Mover para baixo" disabled={index === sequence.length - 1} onClick={() => move(index, 1)}><ArrowDown size={17}/></button>
        <button className="icon-button" type="button" aria-label="Remover da trilha" onClick={() => setSequence(sequence.filter((itemId) => itemId !== id))}><X size={17}/></button></div>
      </li>)}</ol>
    </>}
  </EditorFrame>;
}

function localDate(value) {
  if (!value) return '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
function usePreview(file) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    if (!file) { setUrl(null); return; }
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return url;
}

function PodcastEditor({ item, data, close, saved, onBusy }) {
  const { config } = useApp();
  const [files, setFiles] = useState({ audio: null, cover: null, attachments: [] });
  const [duration, setDuration] = useState(item.duration || '');
  const [progress, setProgress] = useState(null);
  const [links, setLinks] = useState([]);
  const { busy, error, execute } = useSubmit(onBusy, saved);
  const audio = usePreview(files.audio);
  const cover = usePreview(files.cover);
  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const values = Object.fromEntries(form);
    values.tag_ids = form.getAll('tag_ids');
    values.remove_material_ids = form.getAll('remove_material_ids');
    values.remove_cover = form.has('remove_cover');
    values.published_at = values.published_at ? new Date(values.published_at).toISOString() : '';
    values.links = links;
    const captionFile = form.get('captions');
    delete values.captions;
    values.remove_captions = form.has('remove_captions');
    setProgress(0);
    execute(async () => {
      try {
        if (captionFile?.name) {
          if (captionFile.size > 1000000 || !/\.(vtt|srt)$/i.test(captionFile.name)) throw new Error('Use uma legenda VTT ou SRT de até 1 MB.');
          values.captions = await captionFile.text();
        }
        await uploadPodcast(item.id, values, files, setProgress);
      }
      finally { setProgress(null); }
    });
  }
  return <EditorFrame title={item.id ? 'Editar podcast' : 'Adicionar podcast'} close={close} submit={submit} busy={busy} error={error} progress={progress}>
    <label>Título<input name="title" defaultValue={item.title} maxLength="160" required/></label>
    <div className="form-grid">
      <label>Unidade curricular<select name="unit_id" defaultValue={item.unit_id || ''} required><option value="">Selecione</option>{data.units.map((unit) => <option value={unit.id} key={unit.id}>{data.courses.find((course) => course.id === unit.course_id)?.name} · {unit.name}</option>)}</select></label>
      <label>Duração em segundos<input name="duration" type="number" min="1" max="86400" required value={duration} onChange={(event) => setDuration(event.target.value)}/></label>
      <label>Status<select name="status" defaultValue={item.status || 'rascunho'}><option value="rascunho">Rascunho</option><option value="publicado">Publicado</option><option value="oculto">Oculto</option></select></label>
      <label>Data e hora da publicação (horário local)<input type="datetime-local" name="published_at" defaultValue={localDate(item.published_at)}/></label>
    </div>
    <label>Descrição<textarea name="description" defaultValue={item.description} maxLength="6000" required/></label>
    <label>Transcrição ou resumo<textarea name="transcript" defaultValue={item.transcript} maxLength="250000" rows="6"/></label>
    <label>Legenda com marcações de tempo (VTT ou SRT)<input type="file" name="captions" accept=".vtt,.srt"/></label>
    {item.caption_count > 0 && <label className="check"><input type="checkbox" name="remove_captions"/> Remover legenda atual ({item.caption_count} trechos)</label>}
    <fieldset><legend>Tags</legend><div className="checks">{data.tags.map((tag) => <label key={tag.id}><input type="checkbox" name="tag_ids" value={tag.id} defaultChecked={item.tags?.some((entry) => entry.id === tag.id)}/>{tag.name}</label>)}</div></fieldset>
    <label>Áudio (MP3, M4A, WAV ou OGG, até {config.uploadLimit} MB)
      <input type="file" accept=".mp3,.m4a,.wav,.ogg" required={!item.id} onChange={(event) => setFiles({ ...files, audio: event.target.files[0] || null })}/>
    </label>
    {(audio || item.id) && <audio key={audio || item.id} controls preload="metadata" aria-label="Prévia do áudio" src={audio || '/api/podcasts/' + item.id + '/audio'} onLoadedMetadata={(event) => {
      if (audio && Number.isFinite(event.currentTarget.duration)) setDuration(Math.ceil(event.currentTarget.duration));
    }}/>}
    <label>Capa (PNG, JPEG ou WebP)<input type="file" accept=".png,.jpg,.jpeg,.webp" onChange={(event) => setFiles({ ...files, cover: event.target.files[0] || null })}/></label>
    {(cover || item.cover) && <img className="preview-cover" src={cover || item.cover} alt="Prévia da capa"/>}
    {item.cover && <label className="check"><input type="checkbox" name="remove_cover"/> Remover capa atual</label>}
    <label>Materiais complementares (PDF, PPT ou PPTX)<input type="file" multiple accept=".pdf,.ppt,.pptx" onChange={(event) => setFiles({ ...files, attachments: Array.from(event.target.files) })}/></label>
    {item.materials?.map((material) => <label className="check" key={material.id}><input type="checkbox" name="remove_material_ids" value={material.id}/> Remover {material.title}</label>)}
    <fieldset><legend>Links complementares</legend>
      {links.map((entry, index) => <div className="link-fields" key={entry.key}>
        <label>Título<input required value={entry.title} onChange={(event) => setLinks(links.map((link, i) => i === index ? { ...link, title: event.target.value } : link))}/></label>
        <label>URL<input type="url" required value={entry.url} onChange={(event) => setLinks(links.map((link, i) => i === index ? { ...link, url: event.target.value } : link))}/></label>
        <button type="button" className="icon-button" aria-label="Remover link" onClick={() => setLinks(links.filter((_, i) => index !== i))}><X size={17}/></button>
      </div>)}
      <button type="button" className="button btn btn--ghost" onClick={() => setLinks([...links, { key: window.crypto.randomUUID(), title: '', url: '' }])}><Plus size={16}/> Adicionar link</button>
    </fieldset>
  </EditorFrame>;
}
