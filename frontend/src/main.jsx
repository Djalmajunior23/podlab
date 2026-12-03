import React, { useEffect, useRef, useState, createContext, useContext } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowDown, ArrowDownToLine, ArrowLeft, ArrowRight, ArrowUpRight, AudioLines, BookOpen, Check, ChevronLeft, ChevronRight,
  Clock3, FileText, Headphones, Heart, ListMusic, LogIn, Menu, Mic2, Moon, Play, QrCode, Radio, Search, Share2, SlidersHorizontal,
  Sun, UserRound, X } from 'lucide-react';
import { api } from './api';
import Admin from './admin';
import '@fontsource-variable/inter/wght.css';
import './styles.css';
import './style.css';

const Context = createContext(null);
export const useApp = () => useContext(Context);

export function useResource(path) {
  const [result, setResult] = useState({ path: null, data: null, error: '' });
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    api(path, 'GET', undefined, { signal: controller.signal })
      .then((data) => setResult({ path, data, error: '' }))
      .catch((error) => { if (!controller.signal.aborted) setResult({ path, data: null, error: error.message }); });
    return () => controller.abort();
  }, [path]);
  return result.path === path ? result : { data: null, error: '' };
}

const dateFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium', timeZone: 'America/Sao_Paulo' });
export const dateLabel = (value) => value ? dateFormat.format(new Date(value)) : '';
const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
const durationLabel = (seconds) => seconds >= 60 ? `${Math.floor(seconds / 60)} min ${seconds % 60 ? (seconds % 60) + ' s' : ''}`.trim() : `${seconds} s`;

function Layout() {
  const { config } = useApp();
  const [theme, setTheme] = useState(() => localStorage.getItem('podlab-theme') || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  const [menu, setMenu] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => { setMenu(false); window.scrollTo(0, 0); }, [pathname]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('podlab-theme', theme);
  }, [theme]);
  return <>
    <a className="skip" href="#conteudo">Ir para o conteúdo</a>
    <header className="header site-header">
      <div className="wrap container header__inner header-inner">
        <Link to="/" className="brand logo"><span className="brand-icon"><AudioLines size={22} /></span><span>{config.siteName}</span></Link>
        <nav className={menu ? 'nav open' : 'nav'} aria-label="Navegação principal">
          <NavLink className={({ isActive }) => isActive ? "is-active" : ""} to="/" end>Início</NavLink><NavLink className={({ isActive }) => isActive ? "is-active" : ""} to="/catalogo">Catálogo</NavLink><NavLink className={({ isActive }) => isActive ? "is-active" : ""} to="/trilhas">Trilhas</NavLink>
          {config.user && <NavLink className={({ isActive }) => isActive ? "is-active" : ""} to="/favoritos">Favoritos</NavLink>}
          {config.user?.role === 'admin' && <NavLink className={({ isActive }) => isActive ? "is-active" : ""} to="/admin">Painel</NavLink>}
        </nav>
        <div className="header-actions">
          <button className="icon-button theme-toggle" title={theme === 'light' ? 'Modo escuro' : 'Modo claro'} aria-label={theme === 'light' ? 'Ativar modo escuro' : 'Ativar modo claro'} onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}>{theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}</button>
          <Link to={config.user ? '/conta' : '/login'} className="button btn btn--ghost header-login"><UserRound size={17}/><span>{config.user ? 'Minha conta' : 'Entrar'}</span></Link>
          <button className="icon-button menu-toggle" aria-label="Menu" aria-expanded={menu} onClick={() => setMenu(!menu)}>{menu ? <X/> : <Menu/>}</button>
        </div>
      </div>
    </header>
    <main className="wrap container main-content" id="conteudo">
      <Routes>
        <Route path="/" element={<Protected><Home /></Protected>} />
        <Route path="/catalogo" element={<Protected><Catalog /></Protected>} />
        <Route path="/favoritos" element={<Protected login><Catalog favorites /></Protected>} />
        <Route path="/podcasts/:id" element={<Protected><Podcast /></Protected>} />
        <Route path="/trilhas" element={<Protected><Playlists /></Protected>} />
        <Route path="/trilhas/:id" element={<Protected><Playlist /></Protected>} />
        <Route path="/admin" element={<Protected login admin><Admin /></Protected>} />
        <Route path="/login" element={<Login />} />
        <Route path="/conta" element={<Protected login><Account /></Protected>} />
        <Route path="*" element={<Notice title="Página não encontrada"><Link className="button btn btn--primary" to="/">Voltar ao início</Link></Notice>} />
      </Routes>
    </main>
    <footer className="footer"><div className="wrap footer-inner">
      <Link to="/" className="brand logo"><span className="brand-icon"><AudioLines size={20}/></span>{config.siteName}</Link>
      <span>Aprendizado que você pode ouvir.</span>
      <Link to="/catalogo">Explorar catálogo <ArrowUpRight size={15}/></Link>
    </div></footer>
  </>;
}

function Protected({ children, login = false, admin = false }) {
  const { config } = useApp();
  const location = useLocation();
  if ((!config.publicAccess || login) && !config.user) return <Login destination={location.pathname + location.search}/>;
  if (admin && config.user?.role !== 'admin') return <Notice title="Acesso restrito ao professor." />;
  return children;
}

function Notice({ title, children }) {
  return <div className="notice"><Headphones size={26}/><h2>{title}</h2>{children}</div>;
}
function Load({ result, children }) {
  if (result.error) return <Notice title={result.error}/>;
  if (!result.data) return <p role="status" className="loading">Carregando…</p>;
  return children(result.data);
}

function Home() {
  const navigate = useNavigate();
  const [term, setTerm] = useState('');
  const recent = useResource('/podcasts?limit=3');
  const playlists = useResource('/playlists');
  const featured = recent.data?.items[0];
  return <>
    <section className="hero">
      <div className="hero-content">
        <div className="eyebrow"><span className="signal-dot"/> BIBLIOTECA DIGITAL</div>
        <h1>Aprenda no<br/> seu <em>ritmo.</em></h1>
        <p>Podcasts de apoio às aulas, organizados por curso e tema. Coloque os fones e descubra novas formas de aprender.</p>
        <a className="button btn btn--primary" href="#episodios">Explorar podcasts <ArrowDown size={18}/></a>
      </div>
      <div className="hero-image"><img src={featured?.cover || '/covers/demo-0.webp'} alt=""/><div className="hero-image-caption"><span><Headphones size={16}/> EM DESTAQUE</span>{featured && <Link to={'/podcasts/' + featured.id} title={featured.title} aria-label={'Ouvir ' + featured.title}><ArrowUpRight size={23}/></Link>}</div></div>
    </section>
    <form className="search-bar search home-search" role="search" onSubmit={(event) => { event.preventDefault(); navigate('/catalogo?' + new URLSearchParams({ q: term.trim() })); }}>
      <Search className="search__icon" size={21}/><input aria-label="Buscar podcasts" placeholder="Busque por título, tema ou transcrição…" value={term} onChange={(event) => setTerm(event.target.value)}/><button className="button btn">Buscar <ArrowRight size={17}/></button>
    </form>
    <section className="section" id="episodios">
      <div className="section-heading"><div><div className="eyebrow"><Radio size={15}/> NO CATÁLOGO</div><h2>Últimos episódios</h2></div><Link to="/catalogo" className="text-link">Ver todos <ArrowUpRight size={17}/></Link></div>
      <Load result={recent}>{({ items }) => items.length ? <Cards items={items}/> : <Notice title="Os episódios publicados aparecem aqui."/>}</Load>
    </section>
    <section className="section">
      <div className="section-heading"><div><div className="eyebrow"><ListMusic size={16}/> TRILHAS</div><h2>Ouça em sequência</h2></div><Link className="text-link" to="/trilhas">Ver trilhas <ArrowUpRight size={17}/></Link></div>
      <Load result={playlists}>{(items) => <PlaylistCards items={items}/>}</Load>
    </section>
  </>;
}

function Cover({ item, card = false }) {
  return <div className={'cover cover-' + (item.id % 3) + (card ? ' card__cover' : ' detail__cover')}>{item.cover ? <img src={item.cover} alt="" loading="lazy"/> : <AudioLines size={58} strokeWidth={1}/>}</div>;
}

function Cards({ items }) {
  return <div className="card-grid grid">{items.map((item) => <article className="card" key={item.id}>
    <Link className="card-image-link" to={'/podcasts/' + item.id} aria-label={item.title}><Cover item={item} card/><span className="card__play" aria-hidden="true"><span><Play size={22} fill="currentColor"/></span></span><span className="card__duration">{durationLabel(item.duration)}</span></Link>
    <div className="card-body card__body">
      <div className="card-meta"><span className="card__course">{item.course}</span></div>
      <h3 className="card__title"><Link to={'/podcasts/' + item.id}>{item.title}</Link></h3>
      <p className="unit"><BookOpen size={15}/>{item.unit}</p>
      <p className="card-description card__desc">{item.description}</p>
      {item.match && <Link className="transcript-match" to={'/podcasts/' + item.id + (item.match.time === null ? '#transcricao' : '?t=' + item.match.time + '#transcricao')}>
        <span><FileText size={14}/> Transcrição {item.match.time !== null && '· ' + clock(item.match.time)}</span>
        <span>{item.match.text}</span>
      </Link>}
      <div className="card-foot"><span>{dateLabel(item.published_at)}</span><div>
        <a className="icon-button download" href={'/api/podcasts/' + item.id + '/download'} title="Baixar áudio" aria-label={'Baixar ' + item.title}><ArrowDownToLine size={18}/></a>
        <Link className="button btn btn--primary listen" to={'/podcasts/' + item.id}><Play size={14} fill="currentColor"/> Ouvir</Link>
      </div></div>
    </div>
  </article>)}</div>;
}

function Catalog({ favorites }) {
  const [params, setParams] = useSearchParams();
  const [term, setTerm] = useState(params.get('q') || '');
  const [dates, setDates] = useState(Boolean(params.get('from') || params.get('to')));
  const filters = useResource('/catalog/filters');
  const filterSignature = params.toString();
  const query = new URLSearchParams(params);
  if (favorites) query.set('favorites', '1');
  const results = useResource('/podcasts?' + query);
  const page = Number(params.get('page') || 1);
  useEffect(() => { setTerm(params.get('q') || ''); }, [params]);
  useEffect(() => {
    if ((params.get('q') || '') === term.trim()) return;
    const timer = setTimeout(() => {
      const next = new URLSearchParams(filterSignature);
      next.delete('page');
      if (term.trim()) next.set('q', term.trim());
      else next.delete('q');
      setParams(next, { replace: true });
    }, 250);
    return () => clearTimeout(timer);
  }, [term, filterSignature, params, setParams]);
  function change(key, value) {
    const next = new URLSearchParams(params);
    if (term.trim()) next.set('q', term.trim());
    else next.delete('q');
    if (key !== 'page') next.delete('page');
    if (key === 'course') next.delete('unit');
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next);
  }
  return <>
    <div className="page-title"><div className="eyebrow">{favorites ? <Heart size={16}/> : <AudioLines size={16}/>} BIBLIOTECA</div><h1>{favorites ? 'Meus favoritos' : 'Catálogo de podcasts'}</h1></div>
    <form className="search-bar search" role="search" onSubmit={(event) => { event.preventDefault(); change('q', term.trim()); }}><Search className="search__icon" size={21}/><input aria-label="Buscar podcasts" value={term} placeholder="Busque por título, tema ou transcrição…" onChange={(event) => setTerm(event.target.value)}/><button className="button btn">Buscar</button></form>
    <Load result={filters}>{({ courses, units, tags }) => <div className="filters">
      <Filter label="Curso" input="course" choices={courses} params={params} change={change}/>
      <Filter label="Unidade curricular" input="unit" choices={units.filter((unit) => !params.get('course') || unit.course_id === Number(params.get('course')))} params={params} change={change}/>
      <Filter label="Tag" input="tag" choices={tags} params={params} change={change}/>
      <label>Ordenar por<select value={params.get('sort') || ''} onChange={(event) => change('sort', event.target.value)}><option value="">Mais recentes</option><option value="popular">Mais ouvidos</option><option value="az">Ordem alfabética</option></select></label>
      <button className="button btn btn--ghost filter-button" aria-expanded={dates} onClick={() => setDates(!dates)}><SlidersHorizontal size={16}/> Datas</button>
      {dates && <><label>De<input type="date" value={params.get('from') || ''} onChange={(event) => change('from', event.target.value)}/></label><label>Até<input type="date" value={params.get('to') || ''} onChange={(event) => change('to', event.target.value)}/></label></>}
      {params.size > 0 && <button className="button btn btn--ghost filter-button" onClick={() => { setTerm(''); setParams({}); }}>Limpar filtros</button>}
    </div>}</Load>
    <Load result={results}>{({ items, more }) => <>
      {items.length ? <Cards items={items}/> : <Notice title={favorites && !params.size ? 'Você ainda não salvou favoritos.' : 'Nenhum episódio encontrado.'}/>}
      {(more || page > 1) && <nav className="pagination" aria-label="Páginas do catálogo"><button className="button btn btn--ghost" disabled={page <= 1} onClick={() => change('page', page - 1)}><ChevronLeft size={16}/> Anterior</button><span>Página {page}</span><button className="button btn btn--ghost" disabled={!more} onClick={() => change('page', page + 1)}>Próxima <ChevronRight size={16}/></button></nav>}
    </>}</Load>
  </>;
}
function Filter({ label, input, choices, params, change }) {
  return <label>{label}<select value={params.get(input) || ''} onChange={(event) => change(input, event.target.value)}><option value="">Todos</option>{choices.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label>;
}

function Share() {
  const [status, setStatus] = useState('');
  const [qr, setQr] = useState(null);
  const [busy, setBusy] = useState(false);
  const location = useLocation();
  const url = new URL(location.pathname, window.location.origin).href;
  return <>
    <button className="button btn btn--ghost" onClick={async () => {
      try { await navigator.clipboard.writeText(url); setStatus('Link copiado'); }
      catch { setStatus(url); }
    }}>{status === 'Link copiado' ? <Check size={17}/> : <Share2 size={17}/>} Compartilhar</button>
    <button className="button btn btn--ghost" aria-expanded={Boolean(qr)} disabled={busy} onClick={async () => {
      if (qr) { setQr(null); return; }
      setBusy(true);
      try {
        const { default: QRCode } = await import('qrcode');
        setQr(await QRCode.toDataURL(url, { width: 320, margin: 4, errorCorrectionLevel: 'M' }));
      } catch {
        setStatus('Não foi possível gerar o QR Code.');
      } finally { setBusy(false); }
    }}><QrCode size={17}/> QR Code</button>
    {status && <span className="share-status" role="status">{status}</span>}
    {qr && <div className="qr-panel panel"><img src={qr} width="180" height="180" alt="QR Code do link de compartilhamento"/>
      <a className="button btn btn--ghost" href={qr} download="podlab-qr.png"><ArrowDownToLine size={17}/> Baixar QR Code</a>
    </div>}
  </>;
}

function Podcast() {
  const { id } = useParams();
  const result = useResource('/podcasts/' + id);
  return <Load result={result}>{(item) => <PodcastContent key={item.id} item={item}/>}</Load>;
}
function PodcastContent({ item }) {
  const { config } = useApp();
  const [params] = useSearchParams();
  const [seekRequest, setSeekRequest] = useState(null);
  const linkedTime = params.has('t') ? Number(params.get('t')) : NaN;
  const startAt = Number.isFinite(linkedTime) && linkedTime >= 0 ? linkedTime : item.progress;
  const transcript = useRef(null);
  const { hash } = useLocation();
  useEffect(() => {
    if (hash === '#transcricao') transcript.current?.scrollIntoView({ block: 'nearest' });
  }, [hash]);
  const [favorite, setFavorite] = useState(item.favorite);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return <>
    <Link className="text-link back" to="/catalogo"><ArrowLeft size={17}/> Catálogo</Link>
    <div className="detail">
      <Cover item={item}/>
      <div>
        <div className="eyebrow"><Mic2 size={16}/> {item.course} · {item.unit}</div>
        <h1>{item.title}</h1>
        <div className="detail-meta"><span><Clock3 size={16}/> {durationLabel(item.duration)}</span><span>{dateLabel(item.published_at)}</span></div>
        <Player item={item} user={config.user} startAt={startAt} seekRequest={seekRequest}/>
        <div className="actions">
          <a className="button btn btn--primary" href={'/api/podcasts/' + item.id + '/download'}><ArrowDownToLine size={18}/> Baixar áudio</a>
          <Share/>
          {config.user && <button className="button btn btn--ghost" disabled={busy} aria-pressed={favorite} onClick={async () => {
            setBusy(true);
            try { await api(`/podcasts/${item.id}/favorite`, 'PUT', { favorite: !favorite }); setFavorite(!favorite); setError(''); }
            catch (failure) { setError(failure.message); }
            finally { setBusy(false); }
          }}><Heart size={17} fill={favorite ? 'currentColor' : 'none'}/> {favorite ? 'Favoritado' : 'Favoritar'}</button>}
        </div>
        {error && <p className="error" role="alert">{error}</p>}
      </div>
    </div>
    <section className="prose">
      <h2>Sobre o episódio</h2><p>{item.description}</p>
      <div className="actions">{item.tags.map((tag) => <Link key={tag.id} className="pill" to={'/catalogo?tag=' + tag.id}>{tag.name}</Link>)}</div>
      {(item.transcript || item.cues.length > 0) && <details className="transcript" id="transcricao" ref={transcript} open>
        <summary>Transcrição ou resumo</summary><div className="transcript__body">
          {item.transcript && <p>{item.transcript}</p>}
          {item.cues.length > 0 && <ol className="cue-list">{item.cues.map((cue, index) => <li key={index}>
            <button type="button" className="button btn btn--ghost" aria-label={`Ir para ${clock(cue.start)} no áudio`} onClick={() => setSeekRequest({ seconds: cue.start })}>{clock(cue.start)}</button>
            <span>{cue.text}</span>
          </li>)}</ol>}
        </div>
      </details>}
      {item.materials.length > 0 && <><h2>Materiais complementares</h2><ul>{item.materials.map((material) => <li key={material.id}><a href={material.url} target="_blank" rel="noreferrer"><FileText size={17}/> {material.title}</a></li>)}</ul></>}
    </section>
    {item.related.length > 0 && <section className="section"><div className="section-heading"><h2>Episódios relacionados</h2></div><Cards items={item.related}/></section>}
  </>;
}

function Player({ item, user, startAt, seekRequest }) {
  const audio = useRef(null);
  const counted = useRef(false);
  const lastSaved = useRef(0);
  const receipt = useRef(null);
  const completed = useRef(false);
  const pendingSeek = useRef(startAt);
  const [seconds, setSeconds] = useState(startAt);
  const [duration, setDuration] = useState(item.duration);
  const [speed, setSpeed] = useState('1');
  const [error, setError] = useState('');
  const save = (position, force = false) => {
    if (!user || (!force && Math.abs(lastSaved.current - position) < 5)) return;
    lastSaved.current = position;
    api(`/podcasts/${item.id}/progress`, 'PUT', { seconds: position }, { keepalive: true }).catch(() => {});
  };
  useEffect(() => {
    const element = audio.current;
    const flush = () => { if (element.currentTime > 0) save(element.currentTime, true); };
    window.addEventListener('pagehide', flush);
    return () => { window.removeEventListener('pagehide', flush); flush(); };
  }, [item.id, user?.id]);
  function reportCompletion() {
    const ranges = audio.current?.played;
    if (!ranges || !receipt.current || completed.current) return;
    let listened = 0;
    for (let index = 0; index < ranges.length; index++) listened += ranges.end(index) - ranges.start(index);
    if (listened < item.duration * 0.9) return;
    completed.current = true;
    api(`/podcasts/${item.id}/complete`, 'POST', { receipt: receipt.current, listened }, { keepalive: true })
      .catch(() => { completed.current = false; });
  }
  function seek(position) {
    if (!audio.current || !Number.isFinite(audio.current.duration)) return;
    audio.current.currentTime = Math.max(0, Math.min(position, audio.current.duration));
    setSeconds(audio.current.currentTime);
  }
  useEffect(() => {
    pendingSeek.current = seekRequest?.seconds ?? startAt;
    seek(pendingSeek.current);
  }, [seekRequest, startAt]);
  return <div className="inline-player">
    <audio ref={audio} controls preload="metadata" aria-label={'Player de ' + item.title} src={'/api/podcasts/' + item.id + '/audio'}
      onLoadedMetadata={() => { const el = audio.current; if (Number.isFinite(el.duration)) { setDuration(el.duration); seek(pendingSeek.current); } }}
      onPlaying={() => { if (!counted.current) {
        counted.current = true;
        api(`/podcasts/${item.id}/play`, 'POST')
          .then((result) => { receipt.current = result.receipt; reportCompletion(); })
          .catch(() => { counted.current = false; });
      } }}
      onTimeUpdate={() => { const position = audio.current.currentTime; setSeconds(position); save(position); reportCompletion(); }}
      onPause={() => save(audio.current.currentTime, true)}
      onEnded={() => { reportCompletion(); audio.current.currentTime = 0; save(0, true); }}
      onError={() => setError('O áudio não pôde ser carregado.')}/>
    <div className="player-tools">
      <button type="button" className="button btn btn--ghost" aria-label="Voltar 15 segundos" onClick={() => seek(audio.current.currentTime - 15)}>−15 s</button>
      <span aria-label="Tempo de reprodução">{clock(seconds)} / {clock(duration)}</span>
      <button type="button" className="button btn btn--ghost" aria-label="Avançar 15 segundos" onClick={() => seek(audio.current.currentTime + 15)}>+15 s</button>
      <label>Velocidade<select value={speed} onChange={(event) => { setSpeed(event.target.value); audio.current.playbackRate = Number(event.target.value); }}>
        {['0.75', '1', '1.25', '1.5', '1.75', '2'].map((rate) => <option value={rate} key={rate}>{rate.replace('.', ',')}×</option>)}
      </select></label>
    </div>
    {error && <p role="alert" className="error">{error}</p>}
  </div>;
}

function PlaylistCards({ items }) {
  if (!items.length) return <Notice title="Ainda não há trilhas." />;
  return <div className="playlist-grid">{items.map((item) => <Link className="playlist-card" to={'/trilhas/' + item.id} key={item.id}>
    <span className="playlist-icon"><ListMusic size={27}/></span><div><h3>{item.name}</h3><p>{item.description}</p><small>{item.podcast_ids.length} {item.podcast_ids.length === 1 ? 'episódio' : 'episódios'}</small></div><ArrowUpRight size={22}/>
  </Link>)}</div>;
}
function Playlists() {
  const result = useResource('/playlists');
  return <><div className="page-title"><div className="eyebrow"><ListMusic size={17}/> BIBLIOTECA</div><h1>Trilhas de aprendizado</h1></div><Load result={result}>{(items) => <PlaylistCards items={items}/>}</Load></>;
}
function Playlist() {
  const { id } = useParams();
  const result = useResource('/playlists/' + id);
  return <Load result={result}>{(item) => <>
    <Link className="text-link back" to="/trilhas"><ArrowLeft size={17}/> Trilhas</Link>
    <div className="page-title"><div className="eyebrow"><ListMusic size={17}/> TRILHA</div><h1>{item.name}</h1><p>{item.description}</p><div className="actions"><Share/></div></div>
    {item.items.length ? <Cards items={item.items}/> : <Notice title="Esta trilha ainda não tem episódios publicados."/>}
  </>}</Load>;
}

function Login({ destination }) {
  const { setUser } = useApp();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  async function submit(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    try {
      const user = await api('/login', 'POST', values);
      setUser(user);
      navigate(destination || (user.role === 'admin' ? '/admin' : '/'), { replace: true });
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  return <div className="auth panel"><div className="eyebrow"><UserRound size={17}/> MINHA CONTA</div><h1>Entrar</h1>
    <form className="form" onSubmit={submit}>
      <label>E-mail<input type="email" name="email" autoComplete="username" required/></label>
      <label>Senha<input type="password" name="password" autoComplete="current-password" required/></label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="button btn btn--primary" disabled={busy}><LogIn size={18}/> {busy ? 'Entrando…' : 'Entrar'}</button>
    </form></div>;
}
function Account() {
  const { config, setUser } = useApp();
  const navigate = useNavigate();
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return <div className="auth panel"><div className="eyebrow"><UserRound size={17}/> MINHA CONTA</div><h1>{config.user.name}</h1><p>{config.user.email}</p>
    <form className="form" onSubmit={async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      setBusy(true); setError(''); setStatus('');
      try { await api('/password', 'POST', Object.fromEntries(new FormData(form))); form.reset(); setStatus('Senha atualizada.'); }
      catch (failure) { setError(failure.message); }
      finally { setBusy(false); }
    }}>
      <label>Senha atual<input name="current" type="password" autoComplete="current-password" required/></label>
      <label>Nova senha<input name="password" type="password" autoComplete="new-password" minLength="12" required/></label>
      <button className="button btn btn--primary" disabled={busy}>Alterar senha</button>
    </form>
    {error && <p className="error" role="alert">{error}</p>}{status && <p role="status">{status}</p>}
    <button className="button btn btn--ghost" disabled={busy} onClick={async () => {
      try { await api('/logout', 'POST'); setUser(null); navigate('/'); } catch (failure) { setError(failure.message); }
    }}>Sair</button>
  </div>;
}

function App() {
  const { data, error } = useResource('/config');
  const [session, setUser] = useState(undefined);
  useEffect(() => { if (data) document.title = data.siteName; }, [data]);
  if (error) return <main className="wrap container main-content"><Notice title={error}>
    <button className="button btn btn--primary" onClick={() => window.location.reload()}>Tentar novamente</button>
  </Notice></main>;
  if (!data) return <p className="loading" role="status">Carregando biblioteca…</p>;
  const config = { ...data, user: session === undefined ? data.user : session };
  return <Context.Provider value={{ config, setUser }}><BrowserRouter><Layout/></BrowserRouter></Context.Provider>;
}

createRoot(document.getElementById('root')).render(<App/>);
