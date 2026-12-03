import { randomBytes } from 'node:crypto';
import { copyFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { one, run, transaction, uploadDir } from './db.mjs';

export function seed() {
  const email = (process.env.ADMIN_EMAIL || 'professor@escola.com').trim().toLowerCase();
  if (!one("SELECT id FROM users WHERE role = 'admin'")) {
    const password = process.env.ADMIN_PASSWORD || randomBytes(15).toString('base64url');
    if (password.length < 12) throw new Error('ADMIN_PASSWORD precisa ter ao menos 12 caracteres.');
    run('INSERT INTO users(name,email,password,role) VALUES (?,?,?,?)', 'Professor', email, bcrypt.hashSync(password, 12), 'admin');
    if (!process.env.ADMIN_PASSWORD) console.info(`Senha inicial gerada para ${email}: ${password}`);
    else console.info(`Administrador criado: ${email}`);
  }
  if (process.env.DEMO_DATA === 'false' || one('SELECT 1 FROM migrations WHERE name=?', 'demo-v1')) return;
  const subjects = [
    ['Comunicação', 'Produção de Áudio', 'Comunicação'],
    ['Tecnologia', 'Redes de Computadores', 'Tecnologia'],
    ['Design', 'Cultura Visual', 'Design'],
  ];
  const episodes = [
    ['O som que conta histórias', 'Como a voz, a trilha e o silêncio ajudam a construir narrativas que ficam na memória.'],
    ['Como a internet realmente funciona', 'Uma viagem pelos bastidores da rede, dos endereços IP aos pacotes de dados.'],
    ['A linguagem visual do cotidiano', 'Descubra como formas, cores e hierarquia mudam o que você percebe no dia a dia.'],
    ['Da pauta ao primeiro episódio', 'Um roteiro prático para planejar, gravar e editar o seu primeiro podcast.'],
    ['O caminho de um pacote de dados', 'Entenda como roteadores escolhem caminhos entre uma origem e um destino.'],
    ['Tipografia que comunica', 'Conheça os fundamentos da composição tipográfica e da leitura em tela.'],
  ];
  transaction(() => {
    const groups = subjects.map(([course, unit, tag]) => {
      run('INSERT OR IGNORE INTO courses(name) VALUES (?)', course);
      const courseId = one('SELECT id FROM courses WHERE name=?', course).id;
      run('INSERT OR IGNORE INTO units(name,course_id) VALUES (?,?)', unit, courseId);
      run('INSERT OR IGNORE INTO tags(name) VALUES (?)', tag);
      return {
        unitId: one('SELECT id FROM units WHERE name=? AND course_id=?', unit, courseId).id,
        tagId: one('SELECT id FROM tags WHERE name=?', tag).id,
      };
    });
    const ids = episodes.map(([title, description], index) => {
      const audio = `demo-${index}.mp3`;
      const source = new URL(`./demo/${audio}`, import.meta.url);
      copyFileSync(source, resolve(uploadDir, audio));
      const bytes = statSync(source).size;
      const { unitId, tagId } = groups[index % groups.length];
      const date = new Date(Date.UTC(2026, 9, 27 - index * 3, 12)).toISOString();
      const id = run(`INSERT INTO podcasts(title,description,transcript,audio,audio_name,audio_type,bytes,duration,cover,unit_id,status,published_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, title, description, `Resumo do episódio fictício: ${description}\n\nO áudio é uma amostra instrumental de demonstração.`,
      audio, audio, 'audio/mpeg', bytes, 42 + index * 7, `demo-${index % 3}`, unitId, 'publicado', date).lastInsertRowid;
      run('INSERT INTO podcast_tags VALUES (?,?)', id, tagId);
      return id;
    });
    const playlist = run('INSERT INTO playlists(name,description) VALUES (?,?)', 'Fundamentos de redes', 'Do endereço IP ao roteamento de pacotes.').lastInsertRowid;
    [ids[1], ids[4]].forEach((id, index) => run('INSERT INTO playlist_items VALUES (?,?,?)', playlist, id, index));
    run('INSERT INTO migrations VALUES (?)', 'demo-v1');
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) seed();
