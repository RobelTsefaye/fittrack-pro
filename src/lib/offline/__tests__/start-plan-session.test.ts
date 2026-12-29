import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const startOffline = vi.hoisted(() => vi.fn<(session: unknown) => Promise<string>>());
const queued = vi.hoisted(() => vi.fn(async () => [] as string[]));
const snapshot = vi.hoisted(() => vi.fn());
const caches = vi.hoisted(() => ({ loadPlansCache: vi.fn(), loadPlanDetailCache: vi.fn() }));
vi.mock("../plan-session-offline", () => ({ startPlanSessionOffline: startOffline }));
vi.mock("../workout-offline-store", () => ({
  distinctQueuedWorkoutIds: queued,
  loadWorkoutSnapshot: snapshot,
}));
vi.mock("../screen-caches", () => caches);

const { postStart, startPlanSession } = await import("../start-plan-session");

const fetchMock = vi.fn();
const day = { id: "s1", name: "Push", exercises: [] };
const reply = (status: number, body: unknown = {}) =>
  new Response(JSON.stringify(body), { status });
/** A server that accepts the request and never answers. */
const hang = (_url: string, init: RequestInit) =>
  new Promise((_r, reject) => init.signal!.addEventListener("abort", () => reject(new Error("aborted"))));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", fetchMock);
  startOffline.mockResolvedValue("local-1");
  queued.mockResolvedValue([]);
  caches.loadPlansCache.mockResolvedValue([{ id: "p1", name: "PPL", sessions: [day] }]);
  caches.loadPlanDetailCache.mockResolvedValue({ sessions: [{ ...day, exercises: [{ exerciseId: "e1" }] }] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("startPlanSession", () => {
  it("Server antwortet: Training vom Server, nichts lokal", async () => {
    fetchMock.mockResolvedValue(reply(201, { data: { id: "w1" } }));
    expect(await startPlanSession("s1")).toEqual({ kind: "server", id: "w1" });
    expect(startOffline).not.toHaveBeenCalled();
  });

  it("Server hängt: nach dem Zeitlimit startet das Training auf dem Gerät, mit den Übungen", async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(hang);
    const started = startPlanSession("s1");
    await vi.advanceTimersByTimeAsync(6_000);
    expect(await started).toEqual({ kind: "device" });
    expect(startOffline).toHaveBeenCalledWith(
      expect.objectContaining({ id: "s1", exercises: [{ exerciseId: "e1" }] })
    );
  });

  it.each([500, 502, 503, 401])("Status %i: startet auf dem Gerät", async (status) => {
    fetchMock.mockResolvedValue(reply(status));
    expect(await startPlanSession("s1")).toEqual({ kind: "device" });
  });

  it("ohne gespeicherte Übungen startet der Tag trotzdem, leer", async () => {
    fetchMock.mockRejectedValue(new TypeError("offline"));
    caches.loadPlanDetailCache.mockResolvedValue(null);
    expect(await startPlanSession("s1")).toEqual({ kind: "device" });
    expect(startOffline).toHaveBeenCalledWith({ id: "s1", name: "Push", exercises: [] });
  });

  it("Tag gelöscht (404): kein Geistertraining", async () => {
    fetchMock.mockResolvedValue(reply(404));
    expect(await startPlanSession("s1")).toEqual({ kind: "refused" });
    expect(startOffline).not.toHaveBeenCalled();
  });

  it("läuft der Tag schon auf dem Gerät, wird er fortgesetzt statt doppelt gestartet", async () => {
    queued.mockResolvedValue(["local-1"]);
    snapshot.mockResolvedValue({
      offlineOrigin: true,
      data: { planSessionId: "s1", completedAt: null, startedAt: new Date().toISOString() },
    });
    expect(await startPlanSession("s1")).toEqual({ kind: "device" });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(startOffline).not.toHaveBeenCalled();
  });
});

it("postStart: Antwort ohne id zählt als keine Antwort", async () => {
  fetchMock.mockResolvedValue(reply(200, {}));
  expect(await postStart("/api/workouts", {})).toBeNull();
});
