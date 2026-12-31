import { DataSource } from 'typeorm';
import { databaseOptions } from './database.options.js';

/** Cria o banco do componente, se preciso, e aplica as migrations pendentes. */
export async function migrate(): Promise<string[]> {
  const options = databaseOptions();
  await createDatabaseIfMissing(options);

  const dataSource = await new DataSource(options).initialize();
  try {
    const applied = await dataSource.runMigrations();
    return applied.map((migration) => migration.name);
  } finally {
    await dataSource.destroy();
  }
}

async function createDatabaseIfMissing(options: ReturnType<typeof databaseOptions>) {
  const name = options.database;
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error(`Nome de banco inválido: ${name}`);

  const server = await new DataSource({ ...options, database: 'postgres', migrations: [], entities: [] }).initialize();
  try {
    const found = await server.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
    if (found.length === 0) await server.query(`CREATE DATABASE "${name}"`);
  } finally {
    await server.destroy();
  }
}
