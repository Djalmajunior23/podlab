import { DatabaseSync } from 'node:sqlite';
import { statSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';

if (!process.argv[2]) throw new Error('Informe o diretório do backup restaurado.');
const directory = resolve(process.argv[2]);
const database = new DatabaseSync(join(directory, 'podlab.sqlite'), { readOnly: true });
try {
  const integrity = database.prepare('PRAGMA integrity_check').all();
  if (integrity.length !== 1 || integrity[0].integrity_check !== 'ok') throw new Error('Falha na verificação de integridade do SQLite.');
  if (database.prepare('PRAGMA foreign_key_check').get()) throw new Error('O banco restaurado contém referências inválidas.');
  const files = database.prepare(`SELECT audio AS name, bytes FROM podcasts
    UNION ALL SELECT cover AS name, NULL FROM podcasts WHERE cover IS NOT NULL AND cover NOT LIKE 'demo-%'
    UNION ALL SELECT location AS name, NULL FROM materials WHERE kind='arquivo'`).all();
  for (const { name, bytes } of files) {
    if (basename(name) !== name) throw new Error('Nome inválido no banco restaurado.');
    const file = statSync(join(directory, 'uploads', name));
    if (!file.isFile() || (bytes !== null && file.size !== bytes)) throw new Error(`Arquivo ausente ou incompleto: ${name}`);
  }
  console.info(`Restauração verificada: integridade do SQLite e ${files.length} arquivos referenciados.`);
} finally {
  database.close();
}
