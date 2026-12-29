import net from "node:net";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDbPool } from "../db-pool";

/** Just enough of the Postgres protocol; `silent` plays the network that vanished. */
const msg = (type: string, body: Buffer) => {
  const len = Buffer.alloc(4);
  len.writeInt32BE(body.length + 4);
  return Buffer.concat([Buffer.from(type), len, body]);
};
const READY = msg("Z", Buffer.from("I"));
let silent = false;
let server: net.Server;
let url: string;
let pool: ReturnType<typeof createDbPool>;

beforeEach(async () => {
  silent = false;
  server = net.createServer((socket) => {
    let started = false;
    socket.on("error", () => {});
    socket.on("data", (data) => {
      if (!started) {
        started = true;
        socket.write(Buffer.concat([msg("R", Buffer.alloc(4)), READY]));
      } else if (data[0] === "Q".charCodeAt(0) && !silent) {
        socket.write(Buffer.concat([msg("C", Buffer.from("SELECT 0\0")), READY]));
      }
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  url = `postgresql://u@127.0.0.1:${(server.address() as AddressInfo).port}/db?sslmode=disable`;
  pool = createDbPool(url, { silentMs: 150, connectMs: 1_000 });
});
afterEach(async () => {
  await pool.end();
  server.close();
});

describe("createDbPool", () => {
  it("volle Reihe toter Verbindungen: alle Anfragen scheitern schnell, danach geht es ohne Neustart weiter", async () => {
    await pool.query("select 1");
    silent = true;
    const hung = await Promise.allSettled(Array.from({ length: 10 }, () => pool.query("select 1")));
    expect(hung.every((r) => r.status === "rejected")).toBe(true);
    silent = false;
    await expect(pool.query("select 1")).resolves.toBeDefined();
  });

  it("auch nach einer Transaktion landet keine tote Verbindung wieder im Pool", async () => {
    const client = await pool.connect();
    client.on("error", () => {});
    await client.query("begin");
    silent = true;
    await expect(client.query("select 1")).rejects.toThrow();
    client.release();
    expect(pool.totalCount).toBe(0);
    silent = false;
    await expect(pool.query("select 1")).resolves.toBeDefined();
  });

  it("eine ruhende Verbindung bleibt erhalten und wird wiederverwendet", async () => {
    await pool.query("select 1");
    await new Promise((r) => setTimeout(r, 400));
    expect(pool.totalCount).toBe(1);
    await expect(pool.query("select 1")).resolves.toBeDefined();
    expect(pool.totalCount).toBe(1);
  });
});
