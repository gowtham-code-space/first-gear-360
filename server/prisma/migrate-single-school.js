import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import mariadb from 'mariadb';
import { databaseOptions } from '../src/config/database.js';
import { env } from '../src/config/env.js';

const live = 'firstgear360';
const staging = 'firstgear360_next';
const backup = 'firstgear360_legacy_backup';
const mode = process.argv[2];
const root = new URL('./', import.meta.url);
const dump = await readFile(new URL('../../database/firstgear360.dump', root), 'utf8');
const supplement = await readFile(new URL('./backend.sql', root), 'utf8');
const statements = (dump + '\n' + supplement).replace(/^--[^\r\n]*$/gm, '').split(/;\s*(?:\r?\n|$)/)
  .map((statement) => statement.trim()).filter(Boolean);
const ddl = statements.filter((statement) => /^CREATE (?:TABLE|SQL SECURITY INVOKER VIEW)/i.test(statement));
const tables = ddl.filter((statement) => statement.startsWith('CREATE TABLE'))
  .map((statement) => statement.match(/^CREATE TABLE `(\w+)`/)[1]);
const views = ddl.filter((statement) => statement.startsWith('CREATE SQL SECURITY INVOKER VIEW'));

const quote = (name) => {
  if (!/^[a-z_][a-z0-9_]*$/i.test(name)) throw new Error('Unexpected schema or table name');
  return '`' + name + '`';
};
const table = (schema, name) => `${quote(schema)}.${quote(name)}`;
const settingsFields = new Map([
  ['school_name', 'name'], ['city', 'city'], ['timezone', 'timezone'], ['currency', 'currency'], ['is_demo', 'is_demo'],
]);

function runPrisma(schema) {
  const url = new URL(env.DATABASE_URL);
  url.pathname = `/${schema}`;
  execFileSync(process.execPath, [fileURLToPath(new URL('../node_modules/prisma/build/index.js', root)),
    'db', 'execute', '--stdin'], {
    cwd: fileURLToPath(new URL('../', root)),
    env: { ...process.env, DATABASE_URL: url.toString() },
    input: ddl.join(';\n') + ';\n',
    stdio: ['pipe', 'inherit', 'inherit'],
  });
}

function inventory(db, schema) {
  return db.query('SELECT TABLE_NAME AS name, TABLE_TYPE AS type FROM information_schema.TABLES WHERE TABLE_SCHEMA = ?', [schema]);
}

async function countTables(db, schema, names) {
  const rows = await db.query(names.map((name) =>
    `SELECT '${name}' AS name, COUNT(*) AS count FROM ${table(schema, name)}`).join(' UNION ALL '));
  return new Map(rows.map(({ name, count }) => [name, String(count)]));
}

async function validateCopy(db, source, destination) {
  const [original, copy] = await Promise.all([countTables(db, source, tables), countTables(db, destination, tables)]);
  for (const name of tables) {
    if (original.get(name) !== copy.get(name)) throw new Error(`Row count changed for ${name}`);
  }
  const [columns] = await db.query(`SELECT COUNT(*) AS count FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = ? AND COLUMN_NAME = 'tenant_id'`, [destination]);
  const [foreignKeys] = await db.query(`SELECT COUNT(*) AS count FROM information_schema.KEY_COLUMN_USAGE
    WHERE TABLE_SCHEMA = ? AND REFERENCED_TABLE_SCHEMA IS NOT NULL AND REFERENCED_TABLE_SCHEMA <> ?`, [destination, destination]);
  if (Number(columns.count) || Number(foreignKeys.count)) throw new Error('Destination has legacy columns or external foreign keys');
}

async function copyData(db) {
  const columns = await db.query(`SELECT TABLE_NAME AS name, COLUMN_NAME AS columnName FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = ? AND EXTRA NOT LIKE '%VIRTUAL GENERATED%' AND EXTRA NOT LIKE '%STORED GENERATED%'
    ORDER BY ORDINAL_POSITION`, [staging]);
  await db.beginTransaction();
  try {
    for (const name of tables) {
      const fields = columns.filter((column) => column.name === name).map((column) => column.columnName);
      const select = fields.map((field) => name === 'school_settings' && settingsFields.has(field)
        ? `t.${quote(settingsFields.get(field))}` : `s.${quote(field)}`).join(', ');
      const settings = name === 'school_settings' ? ' JOIN firstgear360.tenants t ON t.id = s.tenant_id' : '';
      await db.query(`INSERT INTO ${table(staging, name)} (${fields.map(quote).join(', ')})
        SELECT ${select} FROM ${table(live, name)} s${settings}`);
    }
    await db.commit();
  } catch (error) {
    await db.rollback();
    throw error;
  }
}

function createViews(db, schema, definitions) {
  return definitions.reduce(async (previous, [name, select]) => {
    await previous;
    await db.query(`CREATE OR REPLACE SQL SECURITY INVOKER VIEW ${table(schema, name)} AS ${select}`);
  }, Promise.resolve());
}

async function switchSchemas(db, liveTables) {
  const nextViews = views.map((view) => {
    const [, name, select] = view.match(/^CREATE SQL SECURITY INVOKER VIEW (\w+) AS\s+([\s\S]+)$/);
    return [name, select];
  });
  const previousViews = [];
  for (const [name] of nextViews) {
    const [row] = await db.query(`SHOW CREATE VIEW ${table(live, name)}`);
    const select = row['Create View'].match(/\bAS\s+(select[\s\S]+)$/i)?.[1];
    if (!select) throw new Error(`Could not recover the definition of ${name}`);
    previousViews.push([name, select]);
  }
  const retire = liveTables.map((name) => `${table(live, name)} TO ${table(backup, name)}`);
  const activate = tables.map((name) => `${table(staging, name)} TO ${table(live, name)}`);
  let switched = false;
  try {
    await db.query(`RENAME TABLE ${[...retire, ...activate].join(', ')}`);
    switched = true;
    await createViews(db, live, nextViews);
    await db.query(`USE ${quote(backup)}`);
    await createViews(db, backup, previousViews.map(([name, select]) =>
      [name, select.replaceAll(`${quote(live)}.`, `${quote(backup)}.`)]));
    await db.query(`USE ${quote(live)}`);
    await validateCopy(db, backup, live);
  } catch (error) {
    if (switched) {
      const undo = tables.map((name) => `${table(live, name)} TO ${table(staging, name)}`);
      const restore = liveTables.map((name) => `${table(backup, name)} TO ${table(live, name)}`);
      await db.query(`RENAME TABLE ${[...undo, ...restore].join(', ')}`);
      await db.query(`USE ${quote(live)}`);
      await createViews(db, live, previousViews);
    }
    throw error;
  }
}

const options = databaseOptions();
if (options.database !== live || !['--stage', '--apply'].includes(mode)) {
  throw new Error('Select firstgear360 and pass --stage or --apply');
}
const db = await mariadb.createConnection(options);
try {
  const current = await inventory(db, live);
  const liveTables = current.filter(({ type }) => type === 'BASE TABLE').map(({ name }) => name);
  if (!liveTables.includes('tenants') || liveTables.length !== tables.length + 1 ||
      tables.some((name) => !liveTables.includes(name))) throw new Error('Live database does not match the expected legacy inventory');
  const [settings] = await db.query(`SELECT (SELECT COUNT(*) FROM tenants) AS schools,
    (SELECT COUNT(*) FROM school_settings) AS settings, (SELECT MIN(id) FROM school_settings) AS settingsId`);
  if (Number(settings.schools) !== 1 || Number(settings.settings) !== 1 || Number(settings.settingsId) !== 1) {
    throw new Error('A single school and singleton settings row are required');
  }

  if (mode === '--stage') {
    await db.query(`CREATE DATABASE IF NOT EXISTS ${quote(staging)} CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`);
    const existing = await inventory(db, staging);
    if (existing.length) throw new Error('Staging database is already populated');
    runPrisma(staging);
    await copyData(db);
    await validateCopy(db, live, staging);
    console.log(`Prisma staged ${tables.length} tables and ${views.length} views with the live row counts`);
  } else {
    if (!process.argv.includes('--writes-paused')) throw new Error('Pause application writes before the live cutover');
    await validateCopy(db, live, staging);
    await db.query(`CREATE DATABASE IF NOT EXISTS ${quote(backup)} CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`);
    if ((await inventory(db, backup)).length) throw new Error('The backup database is already populated');
    await switchSchemas(db, liveTables);
    console.log(`Switched firstgear360 to single-school tables. The original tables are in ${backup}`);
  }
} catch (error) {
  console.error(error.sqlMessage ?? error.message);
  process.exitCode = 1;
} finally {
  await db.end();
}
