import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

export function localStore(path, schema) {
  if (path !== ':memory:') mkdirSync(dirname(resolve(path)), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000;');
  db.exec(schema);
  return { prepare: sql => db.prepare(sql), close: () => db.close() };
}

export function libsqlStore(client) {
  let pending;
  return {
    ensure(schema) {
      pending ??= client.batch(schema.split(';').map(s => s.trim()).filter(Boolean), 'write')
        .catch(error => { pending = undefined; throw error; });
      return pending;
    },
    prepare(sql) {
      const execute = (...args) => client.execute({ sql, args });
      return {
        get: async (...args) => (await execute(...args)).rows[0],
        all: async (...args) => (await execute(...args)).rows,
        run: async (...args) => ({ changes: (await execute(...args)).rowsAffected }),
      };
    },
    close: () => client.close(),
  };
}
