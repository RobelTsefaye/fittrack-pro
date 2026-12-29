import pg from "pg";

/** No byte from the database for this long while a query is running: the connection is dead. */
const SILENT_MS = 8_000;
/** Longest wait for a free or new connection before the request fails. */
const CONNECT_MS = 8_000;

type Internals = { connection: { stream: import("node:net").Socket } };

/**
 * Connection pool that survives sleep and network changes (self-hosted Mac).
 *
 * After such a change the old sockets are dead without anyone telling us: a query on them
 * waits forever and keeps its place in the pool. Ten of those and every request hangs until
 * the service is restarted. So a connection that stays silent during a query is destroyed,
 * which fails that query and frees the place. This works on the socket, not with
 * `query_timeout`: that one hands the dead connection back to the pool after a transaction.
 */
export function createDbPool(
  connectionString: string,
  { silentMs = SILENT_MS, connectMs = CONNECT_MS }: { silentMs?: number; connectMs?: number } = {}
): pg.Pool {
  const pool = new pg.Pool({
    connectionString,
    connectionTimeoutMillis: connectMs,
    // pg default is 10 s: every request after a short pause (rest between
    // sets) reopened the Neon connection (TCP+TLS+auth). Keep it 60 s.
    idleTimeoutMillis: 60_000,
    keepAlive: true,
  });

  const inUse = new Set<pg.PoolClient>();
  pool.on("acquire", (client) => inUse.add(client));
  pool.on("release", (_err, client) => inUse.delete(client));
  pool.on("remove", (client) => inUse.delete(client));
  pool.on("connect", (client) => {
    const { stream } = (client as unknown as Internals).connection;
    stream.setTimeout(silentMs);
    stream.on("timeout", () => {
      if (inUse.has(client)) stream.destroy(new Error("Database connection went silent"));
      // Idle in the pool is fine: `idleTimeoutMillis` takes care of that.
      else stream.setTimeout(silentMs);
    });
  });
  // Without a listener an error on an idle connection would end the process.
  pool.on("error", (err) => console.error("[db] idle connection lost:", err.message));
  return pool;
}
