import type { Pool, PoolClient, QueryResultRow } from "pg";

export type Db = Pool;
export type Tx = PoolClient;

export async function inTransaction<T>(pool: Pool, work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL TIME ZONE 'UTC'");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function one<T extends QueryResultRow>(
  client: Pick<Pool | PoolClient, "query">,
  sql: string,
  params: unknown[] = [],
): Promise<T | undefined> {
  const result = await client.query<T>(sql, params);
  return result.rows[0];
}
