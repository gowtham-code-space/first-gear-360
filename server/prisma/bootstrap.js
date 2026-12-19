import { readFile } from 'node:fs/promises';
import mariadb from 'mariadb';
import { databaseOptions } from '../src/config/database.js';

const dump = await readFile(new URL('../../database/firstgear360.dump', import.meta.url), 'utf8');
const additions = await readFile(new URL('./backend.sql', import.meta.url), 'utf8');
const split = (sql) => sql.replace(/^--[^\r\n]*$/gm, '').split(/;\s*(?:\r?\n|$)/)
  .map((statement) => statement.trim()).filter(Boolean);
const statements = split(dump);
const schema = statements.filter((statement) => /^CREATE (?:TABLE|SQL SECURITY INVOKER VIEW)/i.test(statement));
const fixtures = statements.filter((statement) => /^INSERT INTO/i.test(statement));
const options = databaseOptions();
const createDatabase = process.argv.includes('--create-database');
if (createDatabase && options.database !== 'firstgear360') {
  throw new Error('This command provisions only the firstgear360 database');
}
const connection = await mariadb.createConnection(createDatabase ? { ...options, database: undefined } : options);

try {
  if (createDatabase) {
    await connection.query('CREATE DATABASE IF NOT EXISTS firstgear360 CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci');
    await connection.query('USE firstgear360');
  }
  const [target] = await connection.query('SELECT DATABASE() AS name, VERSION() AS version');
  const tables = await connection.query('SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()');
  console.log(`Connected to ${target.name} (${target.version}), ${tables.length} schema objects`);
  if (process.argv.includes('--inventory')) {
    console.log(tables.map(({ name }) => name).sort().join('\n'));
  }
  if (target.version.includes('TiDB')) {
    const [settings] = await connection.query('SELECT @@tidb_enable_check_constraint AS checks_enabled, @@foreign_key_checks AS foreign_keys_enabled');
    console.log(`TiDB checks enabled: ${settings.checks_enabled}, foreign keys enabled: ${settings.foreign_keys_enabled}`);
  }

  if (process.argv.includes('--apply')) {
    const known = new Set([...schema, ...split(additions)].map((statement) => {
      return statement.match(/(?:TABLE|VIEW) (?:IF NOT EXISTS )?`?(\w+)/i)?.[1];
    }));
    if (tables.some(({ name }) => !known.has(name) && name !== '_prisma_migrations')) {
      throw new Error('Target contains tables outside the FirstGear schema');
    }
    await connection.query("SET time_zone = '+00:00'");
    const existing = new Set(tables.map(({ name }) => name));
    const requiredTables = schema.filter((statement) => statement.startsWith('CREATE TABLE'));
    const columns = await connection.query('SELECT TABLE_NAME AS tableName, COLUMN_NAME AS columnName FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()');
    const existingColumns = new Set(columns.map(({ tableName, columnName }) => `${tableName}.${columnName}`));
    for (const statement of requiredTables) {
      const [, name] = statement.match(/^CREATE TABLE `(\w+)`/);
      if (!existing.has(name)) continue;
      for (const [, column] of statement.matchAll(/^\s+`(\w+)` \w+/gm)) {
        if (!existingColumns.has(`${name}.${column}`)) throw new Error(`Incompatible table: ${name}.${column} is missing`);
      }
    }
    if (target.version.includes('TiDB')) {
      const [checks] = await connection.query('SELECT @@tidb_enable_check_constraint AS enabled');
      if (!Number(checks.enabled) && requiredTables.some((statement) => !existing.has(statement.match(/^CREATE TABLE `(\w+)`/)[1]))) {
        throw new Error('Enable tidb_enable_check_constraint on this cluster before creating an empty baseline');
      }
    }
    for (const statement of [...schema, ...split(additions)]) {
      const name = statement.match(/(?:TABLE|VIEW) (?:IF NOT EXISTS )?`?(\w+)/i)?.[1];
      if (!tables.some((table) => table.name === name)) {
        await connection.query(statement);
      }
    }
    await connection.beginTransaction();
    try {
      const [school] = await connection.query('SELECT id FROM school_settings WHERE id = 1 FOR UPDATE');
      if (!school) {
        for (const statement of fixtures) await connection.query(statement);
      }
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    }
    console.log('FirstGear schema and demo fixtures are present');
  }
} catch (error) {
  console.error(error.code ?? error.name, error.sqlMessage ?? error.message);
  process.exitCode = 1;
} finally {
  await connection.end();
}
