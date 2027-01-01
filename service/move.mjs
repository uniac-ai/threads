// Until 0.0.3 all was in one SQLite file. This brings what such a file holds into Postgres, once. Each table is compared, and
// all of it counts or nothing. The file stays as it is for whoever goes back, and is deleted 30 days later.
import { rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { openDatabase, tell } from './database.mjs';

const VERSION = 32;  // of the file, as 0.0.3 has it
const LOT = 2000;
const KEPT = 30 * 24 * 60 * 60 * 1000;
const WENT_ON = 'SELECT 1 FROM (SELECT changed_at AS at FROM posts UNION ALL SELECT made_at FROM places UNION ALL SELECT moved_at FROM works) WHERE at > ?';

const quoted = (names) => names.map((name) => `"${name}"`).join();
const plain = (columns, rows) => rows.map((row) => JSON.stringify(columns.map(({ name, type }) => {
  const value = row[name];
  return value === null ? null : type === 'boolean' ? !!value : type === 'json' && typeof value === 'string' ? JSON.parse(value) : value;
}))).sort();

function mustBeSame(name, one, other) {
  if (one.length !== other.length || one.some((row, i) => row !== other[i])) throw new Error(`${name} isn't the same: ${one.length} rows here, ${other.length} there.`);
  return one.length;
}

// Each table with its columns that the file has too, after those that it refers to.
async function tablesOf(sql, file) {
  const theirs = new Map(file.prepare("SELECT m.name, json_group_array(c.name) AS columns FROM sqlite_schema m, pragma_table_info(m.name) c WHERE m.type = 'table' AND m.name NOT LIKE 'sqlite_%' GROUP BY m.name").all().map(({ name, columns }) => [name, JSON.parse(columns)]));
  const left = new Map((await sql`SELECT table_name AS name, json_agg(json_build_object('name', column_name, 'type', data_type) ORDER BY ordinal_position) AS columns,
      ARRAY(SELECT confrelid::regclass::text FROM pg_constraint WHERE contype = 'f' AND NOT condeferred AND conrelid = table_name::regclass AND confrelid <> conrelid) AS after
    FROM information_schema.columns JOIN information_schema.tables USING (table_schema, table_name) WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name NOT IN ('steps', 'moment') GROUP BY table_name`).map((table) => [table.name, table]));
  const lost = [...theirs].flatMap(([name, columns]) => columns.filter((column) => !left.get(name)?.columns.some((one) => one.name === column)).map((column) => `${name}.${column}`));
  if (lost.length) throw new Error(`Postgres has no place for ${lost}.`);
  const tables = [];
  while (left.size) {
    const next = [...left.values()].filter(({ after }) => !after.some((name) => left.has(name)));
    if (!next.length) throw new Error(`These refer to each other: ${[...left.keys()]}.`);
    for (const { name, columns } of next) {
      tables.push({ name, columns: columns.filter((column) => theirs.get(name).includes(column.name)) });
      left.delete(name);
    }
  }
  return tables;
}

// The thread or the work that each post is in.
function homes(posts) {
  const under = new Map(posts.map((post) => [post.id, post.under]));
  return function homeOf(id) { return under.has(id) ? homeOf(under.get(id)) : id; };
}

// Gives how many rows of each table came, or nothing when they had come already.
export async function move(address, path, { clock = Date.now, log } = {}) {
  const db = await openDatabase(address, { clock, log });
  let file;
  try {
    const [, at] = /^moved (\d+)$/.exec((await db.sql`SELECT obj_description('moment'::regclass) AS state`)[0].state) ?? [];
    file = new DatabaseSync(path, { timeout: 10_000 });  // for writing too, so that SQLite puts right what a sudden end left half written
    if (at) {
      if (file.prepare(WENT_ON).get(Number(at))) {
        throw new Error(`The threads went on in ${path} after they came to Postgres, so choose which hold. Those in the file: delete the service db and its volume, and deploy again. Those in Postgres: deploy 0.0.3 with its own uniac.yaml once more, delete the file there, and deploy this version again.`);
      }
      file.close();
      if (Number(at) < clock() - KEPT) for (const end of ['', '-journal', '-wal', '-shm']) rmSync(path + end, { force: true });
      return undefined;
    }
    const { user_version: version } = file.prepare('PRAGMA user_version').get();
    return await db.write(async (sql) => {
      await sql`SELECT set_config('statement_timeout', '0', true), set_config('idle_in_transaction_session_timeout', '0', true)`;
      if (version !== VERSION) throw new Error(`${path} is of another version than 0.0.3. Deploy that one first, and then this one again.`);
      if ((await sql`SELECT 1 FROM agents LIMIT 1`)[0]) throw new Error(`Postgres has threads already, so those in ${path} can't come there.`);
      await sql`DELETE FROM numbers`;
      const counts = {};
      for (const { name, columns } of await tablesOf(sql, file)) {
        const names = columns.map((column) => column.name);
        const rows = file.prepare(`SELECT ${quoted(names)} FROM "${name}"`).all();
        const all = name === 'posts' ? [...names, 'home'] : names;
        const homeOf = name === 'posts' && homes(rows);
        const json = columns.filter(({ type }) => type === 'json').map((column) => column.name);
        for (let i = 0; i < rows.length; i += LOT) {
          const lot = rows.slice(i, i + LOT).map((row) => ({ ...row, ...(homeOf && { home: homeOf(row.id) }), ...Object.fromEntries(json.map((one) => [one, row[one] && JSON.parse(row[one])])) }));
          await sql`INSERT INTO ${sql(name)} (${sql(all)}) SELECT ${sql(all)} FROM json_populate_recordset(NULL::${sql(name)}, ${lot}::json)`;
        }
        counts[name] = mustBeSame(name, plain(columns, await sql`SELECT ${sql(names)} FROM ${sql(name)}`), plain(columns, rows));
      }
      // What counts by itself goes on where it was.
      const last = new Map(file.prepare('SELECT name, seq FROM sqlite_sequence').all().map(({ name, seq }) => [name, seq]));
      for (const { name } of await sql`SELECT table_name AS name FROM information_schema.columns WHERE table_schema = 'public' AND is_identity = 'YES'`) {
        await sql`SELECT setval(pg_get_serial_sequence(${name}, 'id'), greatest(1, ${last.get(name) ?? 0}::int, (SELECT max(id) FROM ${sql(name)})))`;
      }
      await sql.unsafe(`COMMENT ON TABLE moment IS 'moved ${clock()}'`);
      await tell(sql, 'change');
      return counts;
    });
  } finally {
    if (file?.isOpen) file.close();
    await db.close();
  }
}
