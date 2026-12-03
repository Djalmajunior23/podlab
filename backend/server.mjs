import express from 'express';
import helmet from 'helmet';
import multer from 'multer';
import { rateLimit } from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { existsSync, openSync, readSync, closeSync, renameSync, statSync, unlinkSync } from 'node:fs';
import { join, resolve, extname } from 'node:path';
import { parseCaptions, searchKey, transcriptMatch } from './transcripts.mjs';
import { db, one, query, run, transaction, uploadDir } from './db.mjs';

const app = express();
const port = Number(process.env.PORT || 3000);
const publicAccess = process.env.ACESSO_PUBLICO !== 'false';
const secureCookie = process.env.COOKIE_SECURE === 'true';
const uploadLimit = Number(process.env.MAX_UPLOAD_MB || 200);
const siteName = process.env.SITE_NAME || 'Biblioteca de Podcasts';
if (process.env.TRUST_PROXY === 'true') app.set('trust proxy', 1);
app.use(helmet({
  crossOriginEmbedderPolicy: false,
  contentSecurityPolicy: { directives: { upgradeInsecureRequests: null, mediaSrc: ["'self'", 'blob:'], imgSrc: ["'self'", 'blob:', 'data:'] } },
}));
app.use(express.json({ limit: '2mb' }));
const api = express.Router();
app.use('/api', api);
api.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const requireRow = (row) => row || fail(404, 'Registro não encontrado.');
const hash = (value) => createHash('sha256').update(value).digest('hex');
const cookieName = 'podlab_session';
const lifetime = 7 * 24 * 60 * 60 * 1000;
const cookieOptions = { httpOnly: true, sameSite: 'strict', secure: secureCookie, path: '/' };
const dummyPassword = bcrypt.hashSync(randomBytes(24).toString('hex'), 12);

api.use((req, _res, next) => {
  // O cabeçalho personalizado impede formulários de outras origens de enviar mutações autenticadas.
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
      (req.get('X-PodLab-Request') !== '1' || req.get('Sec-Fetch-Site') === 'cross-site')) fail(403, 'Origem da ação inválida.');
  const token = (req.headers.cookie || '').match(/(?:^|;\s*)podlab_session=([a-f0-9]{64})(?:;|$)/)?.[1];
  if (token) {
    req.session = hash(token);
    req.user = one(`SELECT u.id,u.name,u.email,u.role FROM users u JOIN sessions s ON s.user_id=u.id
      WHERE s.token=? AND s.expires>?`, req.session, Date.now());
  }
  next();
});
function authenticated(req, _res, next) {
  if (!req.user) fail(401, 'Entre para continuar.');
  next();
}
function admin(req, _res, next) {
  if (!req.user) fail(401, 'Entre para continuar.');
  if (req.user.role !== 'admin') fail(403, 'Acesso restrito à administração.');
  next();
}
function catalogAccess(req, _res, next) {
  if (!publicAccess && !req.user) fail(401, 'Entre para acessar a biblioteca.');
  next();
}
api.get('/config', (req, res) => res.json({ siteName, publicAccess, uploadLimit, user: req.user || null }));
const loginLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 12, standardHeaders: 'draft-8', legacyHeaders: false,
  message: { error: 'Muitas tentativas. Aguarde alguns minutos.' } });
api.post('/login', loginLimit, async (req, res) => {
  const { email, password } = req.body || {};
  if (typeof email !== 'string' || typeof password !== 'string' || email.length > 254 || password.length > 128) fail(400, 'Preencha e-mail e senha.');
  const user = one('SELECT * FROM users WHERE email=?', email.trim().toLowerCase());
  if (!(await bcrypt.compare(password, user?.password || dummyPassword)) || !user) fail(401, 'E-mail ou senha incorretos.');
  const token = randomBytes(32).toString('hex');
  transaction(() => {
    run('DELETE FROM sessions WHERE expires<=? OR token=?', Date.now(), req.session || '');
    run('INSERT INTO sessions VALUES (?,?,?)', hash(token), user.id, Date.now() + lifetime);
  });
  res.cookie(cookieName, token, { ...cookieOptions, maxAge: lifetime });
  res.json({ id: user.id, name: user.name, email: user.email, role: user.role });
});
api.post('/logout', (req, res) => {
  if (req.session) run('DELETE FROM sessions WHERE token=?', req.session);
  res.clearCookie(cookieName, cookieOptions).json({ ok: true });
});
api.post('/password', authenticated, async (req, res) => {
  const current = req.body?.current;
  const replacement = passwordValue(req.body?.password);
  const previous = one('SELECT password FROM users WHERE id=?', req.user.id).password;
  if (typeof current !== 'string' || current.length > 128 || !(await bcrypt.compare(current, previous))) fail(400, 'Senha atual incorreta.');
  const password = await bcrypt.hash(replacement, 12);
  transaction(() => {
    if (!run('UPDATE users SET password=? WHERE id=? AND password=?', password, req.user.id, previous).changes) fail(409, 'A senha já foi alterada.');
    run('DELETE FROM sessions WHERE user_id=? AND token<>?', req.user.id, req.session);
  });
  res.json({ ok: true });
});

const publicSQL = "p.status='publicado' AND p.published_at<=?";
const podcastSQL = `SELECT p.*,u.name AS unit,c.id AS course_id,c.name AS course
 FROM podcasts p JOIN units u ON u.id=p.unit_id JOIN courses c ON c.id=u.course_id`;
const now = () => new Date().toISOString();
const getPublic = (id) => requireRow(one(`${podcastSQL} WHERE p.id=? AND ${publicSQL}`, id, now()));
function podcastPayload(row, detail = false) {
  const { audio, audio_name, audio_type, cover, transcript, ...fields } = row;
  const coverUrl = cover?.startsWith('demo-') ? '/covers/' + cover + '.webp' : cover && `/api/podcasts/${row.id}/cover`;
  const result = { ...fields, cover: coverUrl, tags: query('SELECT t.id,t.name FROM tags t JOIN podcast_tags pt ON pt.tag_id=t.id WHERE pt.podcast_id=? ORDER BY t.name', row.id) };
  if (detail) {
    result.transcript = transcript;
    result.caption_count = one('SELECT json_array_length(cues) AS count FROM captions WHERE podcast_id=?', row.id)?.count || 0;
    result.audio_name = audio_name;
    result.materials = query('SELECT id,title,kind,location FROM materials WHERE podcast_id=? ORDER BY id', row.id)
      .map(({ location, ...material }) => ({ ...material, url: material.kind === 'link' ? location : `/api/materials/${material.id}` }));
  }
  return result;
}

db.function('search_key', { deterministic: true }, searchKey);
const readCues = (id) => JSON.parse(one('SELECT cues FROM captions WHERE podcast_id=?', id)?.cues || '[]');
const reportDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', dateStyle: 'short' });
function addActivity(id, day, plays, completed, downloads) {
  run(`INSERT INTO podcast_activity VALUES (?,?,?,?,?)
    ON CONFLICT(podcast_id,day) DO UPDATE SET plays=plays+excluded.plays,
    completed=completed+excluded.completed,downloads=downloads+excluded.downloads`, id, day, plays, completed, downloads);
}
function metadata() {
  return { courses: query('SELECT * FROM courses ORDER BY name'), units: query('SELECT * FROM units ORDER BY name'), tags: query('SELECT * FROM tags ORDER BY name') };
}
api.get('/catalog/filters', catalogAccess, (_req, res) => res.json(metadata()));
api.get('/podcasts', catalogAccess, (req, res) => {
  const clauses = [publicSQL];
  const args = [now()];
  for (const [key, expression] of Object.entries({ course: 'u.course_id=?', unit: 'p.unit_id=?', tag: 'EXISTS (SELECT 1 FROM podcast_tags WHERE podcast_id=p.id AND tag_id=?)' })) {
    if (req.query[key]) { clauses.push(expression); args.push(idValue(req.query[key])); }
  }
  for (const [key, operator] of Object.entries({ from: '>=', to: '<=' })) {
    const date = req.query[key];
    if (date) {
      if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) fail(400, 'Data inválida.');
      clauses.push(`substr(p.published_at,1,10)${operator}?`);
      args.push(date);
    }
  }
  const term = searchKey(req.query.q).trim().slice(0, 150);
  if (term) {
    clauses.push(`(instr(search_key(p.title||' '||p.description||' '||u.name||' '||c.name||' '||
      coalesce((SELECT group_concat(t.name,' ') FROM tags t JOIN podcast_tags pt ON pt.tag_id=t.id WHERE pt.podcast_id=p.id),'')),?)>0
      OR instr(search_key(p.transcript),?)>0
      OR EXISTS (SELECT 1 FROM captions c, json_each(c.cues) cue
        WHERE c.podcast_id=p.id AND instr(search_key(json_extract(cue.value,'$.text')),?)>0))`);
    args.push(term, term, term);
  }
  if (req.query.favorites === '1') {
    if (!req.user) fail(401, 'Entre para ver seus favoritos.');
    clauses.push('EXISTS (SELECT 1 FROM favorites WHERE podcast_id=p.id AND user_id=?)');
    args.push(req.user.id);
  }
  const order = req.query.sort === 'popular' ? 'p.plays DESC,p.published_at DESC' :
    req.query.sort === 'az' ? 'search_key(p.title)' : 'p.published_at DESC';
  const page = Math.min(100000, Math.max(1, parseInt(req.query.page, 10) || 1));
  const size = Math.min(24, Math.max(1, parseInt(req.query.limit, 10) || 9));
  const rows = query(`${podcastSQL} WHERE ${clauses.join(' AND ')} ORDER BY ${order},p.id DESC LIMIT ? OFFSET ?`, ...args, size + 1, (page - 1) * size);
  res.json({ items: rows.slice(0, size).map((row) => ({
    ...podcastPayload(row), ...(term && { match: transcriptMatch(row.transcript, readCues(row.id), term) }),
  })), more: rows.length > size });
});
api.get('/podcasts/:id', catalogAccess, (req, res) => {
  const row = getPublic(req.params.id);
  const favorite = req.user && one('SELECT 1 FROM favorites WHERE user_id=? AND podcast_id=?', req.user.id, row.id);
  const progress = req.user && one('SELECT seconds FROM progress WHERE user_id=? AND podcast_id=?', req.user.id, row.id);
  const related = query(`${podcastSQL} WHERE u.course_id=? AND p.id<>? AND ${publicSQL} ORDER BY p.published_at DESC LIMIT 3`, row.course_id, row.id, now());
  res.json({ ...podcastPayload(row, true), cues: readCues(row.id), favorite: Boolean(favorite), progress: progress?.seconds || 0,
    related: related.map((item) => podcastPayload(item)) });
});
api.post('/podcasts/:id/play', catalogAccess, (req, res) => {
  const row = getPublic(req.params.id);
  const day = reportDay.format(new Date());
  const receipt = randomUUID();
  transaction(() => {
    run('DELETE FROM play_receipts WHERE expires<=?', Date.now());
    run('UPDATE podcasts SET plays=plays+1 WHERE id=?', row.id);
    addActivity(row.id, day, 1, 0, 0);
    run('INSERT INTO play_receipts VALUES (?,?,?,?,?)', receipt, row.id, day, Date.now() + 86400000, row.duration);
  });
  res.json({ receipt });
});
api.post('/podcasts/:id/complete', catalogAccess, (req, res) => {
  const row = getPublic(req.params.id);
  const { receipt, listened } = req.body || {};
  if (typeof receipt !== 'string' || typeof listened !== 'number' || !Number.isFinite(listened)) fail(400, 'Reprodução inválida.');
  transaction(() => {
    const play = one('SELECT day,duration FROM play_receipts WHERE id=? AND podcast_id=? AND expires>?', receipt, row.id, Date.now());
    if (!play || listened < play.duration * 0.9 || listened > play.duration + 2) return;
    run('DELETE FROM play_receipts WHERE id=?', receipt);
    addActivity(row.id, play.day, 0, 1, 0);
  });
  res.json({ ok: true });
});
api.put('/podcasts/:id/favorite', authenticated, (req, res) => {
  const row = getPublic(req.params.id);
  if (req.body?.favorite === true) run('INSERT OR IGNORE INTO favorites VALUES (?,?)', req.user.id, row.id);
  else run('DELETE FROM favorites WHERE user_id=? AND podcast_id=?', req.user.id, row.id);
  res.json({ ok: true });
});
api.put('/podcasts/:id/progress', authenticated, (req, res) => {
  const row = getPublic(req.params.id);
  const seconds = req.body?.seconds;
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0 || seconds > 86400) fail(400, 'Posição inválida.');
  run('INSERT INTO progress VALUES (?,?,?) ON CONFLICT(user_id,podcast_id) DO UPDATE SET seconds=excluded.seconds', req.user.id, row.id, seconds);
  res.json({ ok: true });
});
function assetPodcast(req) {
  return req.user?.role === 'admin' ? requireRow(one('SELECT * FROM podcasts WHERE id=?', req.params.id)) : getPublic(req.params.id);
}
api.get('/podcasts/:id/audio', catalogAccess, (req, res) => {
  const row = assetPodcast(req);
  res.type(row.audio_type).sendFile(row.audio, { root: uploadDir, acceptRanges: true });
});
api.get('/podcasts/:id/download', catalogAccess, (req, res, next) => {
  const row = assetPodcast(req);
  res.type(row.audio_type).download(row.audio, row.audio_name, { root: uploadDir, acceptRanges: true }, (error) => {
    if (error) return next(error);
    if (req.method === 'GET' && !req.get('Range')) transaction(() => {
      if (run('UPDATE podcasts SET downloads=downloads+1 WHERE id=?', row.id).changes) {
        addActivity(row.id, reportDay.format(new Date()), 0, 0, 1);
      }
    });
  });
});
api.get('/podcasts/:id/cover', catalogAccess, (req, res) => {
  const row = assetPodcast(req);
  if (!row.cover || row.cover.startsWith('demo-')) fail(404, 'Capa indisponível.');
  res.sendFile(row.cover, { root: uploadDir });
});
api.get('/materials/:id', catalogAccess, (req, res, next) => {
  const material = requireRow(one("SELECT * FROM materials WHERE id=? AND kind='arquivo'", req.params.id));
  if (req.user?.role !== 'admin') getPublic(material.podcast_id);
  res.download(material.location, material.title + extname(material.location), { root: uploadDir }, next);
});

function listPlaylists(adminView = false) {
  const playlists = query('SELECT * FROM playlists ORDER BY name');
  return playlists.map((playlist) => {
    const ids = adminView
      ? query('SELECT podcast_id FROM playlist_items WHERE playlist_id=? ORDER BY position', playlist.id)
      : query(`SELECT pi.podcast_id FROM playlist_items pi JOIN podcasts p ON p.id=pi.podcast_id
          WHERE pi.playlist_id=? AND ${publicSQL} ORDER BY pi.position`, playlist.id, now());
    return { ...playlist, podcast_ids: ids.map((item) => item.podcast_id) };
  });
}
api.get('/playlists', catalogAccess, (_req, res) => res.json(listPlaylists()));
api.get('/playlists/:id', catalogAccess, (req, res) => {
  const playlist = requireRow(listPlaylists().find((item) => item.id === Number(req.params.id)));
  const rows = query(`${podcastSQL} JOIN playlist_items pi ON pi.podcast_id=p.id WHERE pi.playlist_id=? AND ${publicSQL} ORDER BY pi.position`, playlist.id, now());
  res.json({ ...playlist, items: rows.map((row) => podcastPayload(row)) });
});

function field(value, label, max, required = false) {
  if (value == null) value = '';
  if (typeof value !== 'string') fail(400, `${label} inválido.`);
  const result = value.trim().replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '');
  if (result.length > max || (required && !result)) fail(400, `Confira o campo “${label}” (até ${max} caracteres).`);
  return result;
}
function idValue(value) {
  if (!/^\d+$/.test(String(value)) || !Number.isSafeInteger(Number(value)) || Number(value) < 1) fail(400, 'Identificador inválido.');
  return Number(value);
}
function idList(value) {
  if (!Array.isArray(value) || value.length > 200) fail(400, 'Lista inválida.');
  return [...new Set(value.map(idValue))];
}
function passwordValue(value) {
  if (typeof value !== 'string' || value.length < 12 || Buffer.byteLength(value) > 72) fail(400, 'Use uma senha de 12 a 72 bytes.');
  return value;
}
function urlValue(value) {
  try {
    const url = new URL(field(value, 'URL', 2000, true));
    if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) return url.href;
  } catch {}
  fail(400, 'Use um link HTTP ou HTTPS válido.');
}
function unlink(file) {
  if (!file || file.startsWith('demo-')) return;
  try { unlinkSync(join(uploadDir, file)); } catch (error) { if (error.code !== 'ENOENT') console.error(error.code); }
}
const upload = multer({
  storage: multer.diskStorage({ destination: uploadDir, filename: (_req, _file, cb) => cb(null, randomUUID()) }),
  limits: { fileSize: uploadLimit * 1024 * 1024, files: 10, fields: 1, fieldSize: 2 * 1024 * 1024 },
}).fields([{ name: 'audio', maxCount: 1 }, { name: 'cover', maxCount: 1 }, { name: 'attachments', maxCount: 8 }]);

function identify(file, category) {
  const fd = openSync(file.path, 'r');
  const header = Buffer.alloc(32);
  try { readSync(fd, header); } finally { closeSync(fd); }
  const has = (value, offset = 0) => header.subarray(offset, offset + value.length).equals(Buffer.from(value));
  const ext = extname(file.originalname).toLowerCase();
  const types = {
    audio: {
      '.mp3': [has('ID3') || (header[0] === 255 && (header[1] & 224) === 224), 'audio/mpeg'],
      '.wav': [has('RIFF') && has('WAVE', 8), 'audio/wav'],
      '.ogg': [has('OggS'), 'audio/ogg'],
      '.m4a': [has('ftyp', 4), 'audio/mp4'],
    },
    cover: {
      '.png': [header.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))],
      '.jpg': [header[0] === 255 && header[1] === 216 && header[2] === 255],
      '.jpeg': [header[0] === 255 && header[1] === 216 && header[2] === 255],
      '.webp': [has('RIFF') && has('WEBP', 8)],
    },
    attachment: {
      '.pdf': [has('%PDF-')],
      '.ppt': [header.subarray(0, 8).equals(Buffer.from('d0cf11e0a1b11ae1', 'hex'))],
      '.pptx': [header.subarray(0, 4).equals(Buffer.from('504b0304', 'hex'))],
    },
  };
  const match = types[category][ext];
  if (!match?.[0]) fail(415, `Formato de ${({ audio: 'áudio', cover: 'capa', attachment: 'material' })[category]} inválido.`);
  const filename = file.filename + ext;
  renameSync(file.path, join(uploadDir, filename));
  file.filename = filename;
  return { filename, type: match[1], name: file.originalname.replace(/[\x00-\x1f\x7f]/g, '').slice(0, 200), size: statSync(join(uploadDir, filename)).size };
}
const management = express.Router();
api.use('/admin', admin, management);
management.get('/', (_req, res) => {
  res.json({ ...metadata(), playlists: listPlaylists(true),
    podcasts: query(`${podcastSQL} ORDER BY p.published_at DESC,p.id DESC`).map((row) => podcastPayload(row, true)),
    users: query('SELECT id,name,email,role FROM users ORDER BY name') });
});
management.get('/stats', (req, res) => {
  const { from, to } = req.query;
  const valid = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && new Date(value).toJSON()?.slice(0, 10) === value;
  if (!valid(from) || !valid(to) || from > to) fail(400, 'Informe um período válido.');
  const items = query(`SELECT p.id,p.title, sum(a.plays) AS plays, sum(a.completed) AS completed, sum(a.downloads) AS downloads
    FROM podcast_activity a JOIN podcasts p ON p.id=a.podcast_id
    WHERE a.day BETWEEN ? AND ? GROUP BY p.id ORDER BY plays DESC, downloads DESC, p.id`, from, to);
  res.json({ items });
});
function savePodcast(req, res) {
  const files = Object.values(req.files || {}).flat();
  const removed = [];
  let id;
  try {
    let body;
    try { body = JSON.parse(req.body?.metadata || '{}'); } catch { fail(400, 'Metadados inválidos.'); }
    if (!body || typeof body !== 'object') fail(400, 'Metadados inválidos.');
    const previous = req.params.id ? requireRow(one('SELECT * FROM podcasts WHERE id=?', req.params.id)) : null;
    const title = field(body.title, 'título', 160, true);
    const description = field(body.description, 'descrição', 6000, true);
    const transcript = field(body.transcript, 'transcrição', 250000);
    let cues;
    if (body.captions) {
      try { cues = parseCaptions(field(body.captions, 'legenda', 250000)); }
      catch (error) { fail(400, error.message); }
    }
    const unit = idValue(body.unit_id);
    const tags = idList(body.tag_ids || []);
    if (!['rascunho', 'publicado', 'oculto'].includes(body.status)) fail(400, 'Status inválido.');
    const duration = Number(body.duration);
    if (!Number.isInteger(duration) || duration < 0 || duration > 86400) fail(400, 'Duração inválida.');
    const date = body.published_at ? new Date(body.published_at) : null;
    if (date && Number.isNaN(date.valueOf())) fail(400, 'Data de publicação inválida.');
    const published = date?.toISOString() || (body.status === 'publicado' ? now() : null);
    const audio = req.files?.audio?.[0] && identify(req.files.audio[0], 'audio');
    if (!audio && !previous) fail(400, 'Envie o arquivo de áudio.');
    const cover = req.files?.cover?.[0] && identify(req.files.cover[0], 'cover');
    const attachments = (req.files?.attachments || []).map((file) => identify(file, 'attachment'));
    const links = body.links || [];
    if (!Array.isArray(links) || links.length > 30) fail(400, 'Limite de links excedido.');
    id = transaction(() => {
      const values = [title, description, transcript, audio?.filename || previous?.audio, audio?.name || previous?.audio_name,
        audio?.type || previous?.audio_type, audio?.size ?? previous?.bytes, duration,
        cover?.filename || (body.remove_cover ? null : previous?.cover ?? null), unit, body.status, published];
      let currentId = previous?.id;
      if (previous) {
        run(`UPDATE podcasts SET title=?,description=?,transcript=?,audio=?,audio_name=?,audio_type=?,bytes=?,duration=?,
          cover=?,unit_id=?,status=?,published_at=? WHERE id=?`, ...values, currentId);
        if (audio) removed.push(previous.audio);
        if (cover || body.remove_cover) removed.push(previous.cover);
      } else {
        currentId = run(`INSERT INTO podcasts(title,description,transcript,audio,audio_name,audio_type,bytes,duration,cover,unit_id,status,published_at)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, ...values).lastInsertRowid;
      }
      run('DELETE FROM podcast_tags WHERE podcast_id=?', currentId);
      tags.forEach((tag) => run('INSERT INTO podcast_tags VALUES (?,?)', currentId, tag));
      for (const materialId of idList(body.remove_material_ids || [])) {
        const material = one('SELECT * FROM materials WHERE id=? AND podcast_id=?', materialId, currentId);
        if (material?.kind === 'arquivo') removed.push(material.location);
        run('DELETE FROM materials WHERE id=? AND podcast_id=?', materialId, currentId);
      }
      for (const file of attachments) run('INSERT INTO materials(podcast_id,title,kind,location) VALUES (?,?,?,?)',
        currentId, file.name.slice(0, -extname(file.name).length) || 'Material', 'arquivo', file.filename);
      for (const link of links) run('INSERT INTO materials(podcast_id,title,kind,location) VALUES (?,?,?,?)',
        currentId, field(link?.title, 'nome do material', 160, true), 'link', urlValue(link?.url));
      if (cues) run('INSERT INTO captions VALUES (?,?) ON CONFLICT(podcast_id) DO UPDATE SET cues=excluded.cues', currentId, JSON.stringify(cues));
      else if (body.remove_captions) run('DELETE FROM captions WHERE podcast_id=?', currentId);
      return currentId;
    });
  } catch (error) {
    files.forEach((file) => unlink(file.filename));
    throw error;
  }
  removed.forEach(unlink);
  res.status(req.params.id ? 200 : 201).json({ id });
}
management.post('/podcasts', upload, savePodcast);
management.put('/podcasts/:id', upload, savePodcast);
management.delete('/podcasts/:id', (req, res) => {
  const row = requireRow(one('SELECT * FROM podcasts WHERE id=?', req.params.id));
  const materials = query("SELECT location FROM materials WHERE podcast_id=? AND kind='arquivo'", row.id);
  run('DELETE FROM podcasts WHERE id=?', row.id);
  [row.audio, row.cover, ...materials.map((item) => item.location)].forEach(unlink);
  res.json({ ok: true });
});

const tables = new Set(['courses', 'units', 'tags', 'playlists', 'users']);
async function saveEntity(req, res) {
  const table = req.params.table;
  if (!tables.has(table)) fail(404, 'Seção inexistente.');
  const id = req.params.id ? idValue(req.params.id) : null;
  const existing = id ? requireRow(one(`SELECT * FROM ${table} WHERE id=?`, id)) : null;
  const body = req.body || {};
  const fields = { name: field(body.name, 'nome', 160, true) };
  if (['courses', 'units', 'playlists'].includes(table)) fields.description = field(body.description, 'descrição', 5000);
  if (table === 'units') fields.course_id = idValue(body.course_id);
  if (table === 'users') {
    fields.email = field(body.email, 'e-mail', 254, true).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email)) fail(400, 'E-mail inválido.');
    if (!['admin', 'aluno'].includes(body.role)) fail(400, 'Perfil inválido.');
    fields.role = body.role;
    if (id === req.user.id && body.role !== 'admin') fail(400, 'Preserve o perfil da conta em uso.');
    if (!id || body.password) fields.password = await bcrypt.hash(passwordValue(body.password), 12);
  }
  const items = table === 'playlists' ? idList(body.podcast_ids || []) : [];
  const columns = Object.keys(fields);
  const values = Object.values(fields);
  const entityId = transaction(() => {
    if (id) run(`UPDATE ${table} SET ${columns.map((column) => column + '=?').join(',')} WHERE id=?`, ...values, id);
    const result = id || run(`INSERT INTO ${table}(${columns.join(',')}) VALUES (${columns.map(() => '?').join(',')})`, ...values).lastInsertRowid;
    if (table === 'playlists') {
      run('DELETE FROM playlist_items WHERE playlist_id=?', result);
      items.forEach((item, index) => run('INSERT INTO playlist_items VALUES (?,?,?)', result, item, index));
    }
    if (existing && table === 'users' && (fields.password || fields.role !== existing.role)) run('DELETE FROM sessions WHERE user_id=?', result);
    return result;
  });
  res.status(id ? 200 : 201).json({ id: entityId });
}
management.post('/:table', saveEntity);
management.put('/:table/:id', saveEntity);
management.delete('/:table/:id', (req, res) => {
  const { table, id } = req.params;
  if (!tables.has(table)) fail(404, 'Seção inexistente.');
  if (table === 'users' && Number(id) === req.user.id) fail(400, 'A conta em uso não pode ser excluída.');
  requireRow(run(`DELETE FROM ${table} WHERE id=?`, id).changes);
  res.json({ ok: true });
});

api.use((_req, _res) => fail(404, 'Rota inexistente.'));
const frontendDir = resolve('frontend/dist');
if (existsSync(frontendDir)) {
  app.use(express.static(frontendDir));
  app.get('/{*page}', (_req, res) => res.sendFile(join(frontendDir, 'index.html')));
}
app.use((error, _req, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof multer.MulterError) {
    const message = error.code === 'LIMIT_FILE_SIZE' ? `Cada arquivo pode ter até ${uploadLimit} MB.` : 'Limite de campos ou arquivos excedido.';
    return res.status(400).json({ error: message });
  }
  if (error.message?.includes('constraint failed')) return res.status(409).json({ error: 'Já existe um registro igual ou há registros vinculados.' });
  const status = error.status || 500;
  if (status >= 500) console.error(error);
  res.status(status).json({ error: status >= 500 ? 'Erro interno ao processar a ação.' : error.message });
});
app.listen(port, '0.0.0.0', () => console.info(`PodLab na porta ${port}`));
