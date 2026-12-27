import { beforeEach, describe, expect, it, vi } from "vitest";

/** POST /api/workouts/[id]/complete: nur Auth-Charakterisierung; belegte Findings als todo (FT-TEST-01). */

const prisma = vi.hoisted(() => ({
  workout: { findFirst: vi.fn(), update: vi.fn() },
  set: { findFirst: vi.fn(), findMany: vi.fn(), updateMany: vi.fn() },
  workoutExercise: { findMany: vi.fn() },
  personalRecord: {
    findMany: vi.fn(),
    createMany: vi.fn(),
    updateMany: vi.fn(),
    deleteMany: vi.fn(),
  },
}));
vi.mock("next/cache", () => ({ revalidateTag: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma }));

const resolveUserId = vi.hoisted(() => vi.fn<() => Promise<string | null>>());
vi.mock("@/lib/api-auth", () => ({ resolveUserIdForDataApi: () => resolveUserId() }));

const { POST } = await import("@/app/api/workouts/[id]/complete/route");

beforeEach(() => {
  vi.resetAllMocks();
});

describe("POST /api/workouts/[id]/complete", () => {
  it("ohne Session/Token: 401 und kein DB-Zugriff", async () => {
    resolveUserId.mockResolvedValue(null);
    const res = await POST(
      new Request("http://x/api/workouts/w1/complete", { method: "POST" }) as never,
      { params: Promise.resolve({ id: "w1" }) } as never
    );
    expect(res.status).toBe(401);
    expect(prisma.workout.findFirst).not.toHaveBeenCalled();
  });

  it("FT-PERF-01: Rekord-Queries hängen an der Zahl der Übungen, nicht der Sätze; Meldung je Übung nur der beste", async () => {
    resolveUserId.mockResolvedValue("u1");
    const now = Date.now();
    const startedAt = new Date(now - 70 * 60_000);
    const finishedAt = new Date(now - 5 * 60_000);
    prisma.workout.findFirst.mockResolvedValueOnce({ id: "w1", startedAt, planSessionId: "ps1" });
    prisma.workout.findFirst.mockResolvedValueOnce(null);
    prisma.workout.update.mockResolvedValue({ id: "w1" });
    prisma.set.findFirst.mockResolvedValue({ completedAt: new Date(now - 10 * 60_000) });
    prisma.workoutExercise.findMany.mockResolvedValue(
      ["e0", "e1", "e2"].map((id) => ({ exerciseId: id, exercise: { name: id } }))
    );
    const row = (id: string, workoutId: string, at: Date, setNumber: number, weight: number) => ({
      id,
      weight,
      reps: 5,
      setNumber,
      completedAt: at,
      workoutExercise: { order: 1, workout: { id: workoutId, startedAt: at } },
    });
    // Je Übung ein älterer Satz und heute eine Rampe aus acht Sätzen.
    prisma.set.findMany.mockImplementation(
      async (args: { where: { workoutExercise: { exerciseId?: string } } }) => {
        const ex = args.where.workoutExercise.exerciseId;
        if (!ex) return [];
        return [
          row(`${ex}-old`, "w0", new Date("2026-01-01T10:00:00Z"), 1, 40),
          ...Array.from({ length: 8 }, (_, i) =>
            row(`${ex}-${i}`, "w1", startedAt, i + 1, 42 + i * 2)
          ),
        ];
      }
    );
    prisma.personalRecord.findMany.mockResolvedValue([]);
    prisma.personalRecord.createMany.mockResolvedValue({ count: 9 });

    const res = await POST(
      new Request("http://x/api/workouts/w1/complete", {
        method: "POST",
        body: JSON.stringify({ completedAt: finishedAt.toISOString() }),
      }) as never,
      { params: Promise.resolve({ id: "w1" }) } as never
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.newPersonalRecords).toBe(3);
    expect(json.records[0]).toMatchObject({ weight: 56, reps: 5 });
    expect(prisma.personalRecord.createMany).toHaveBeenCalledTimes(3);
    // Nachgesendetes Ende vom Gerät zählt, nicht die Ankunft am Server.
    expect(prisma.workout.update.mock.calls[0]![0].data).toMatchObject({
      completedAt: finishedAt,
      durationSeconds: 65 * 60,
    });
  });
  it.todo(
    "FT-PERF-05: bis zu 7 sequentielle Queries je Satz-PATCH (Query-Anzahl festschreiben, bevor optimiert wird)"
  );
});
