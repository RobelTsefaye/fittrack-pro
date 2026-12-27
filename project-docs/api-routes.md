# API Routes

All routes prefixed with `/api`. All routes except auth require authentication.

## Conventions (`src/lib/api/route-handler.ts`)
Data routes are written as

```ts
export const GET = withApi(async function GET(req: NextRequest) {
  const userId = await requireUserId(); // cookie session or `Bearer ftp_…`
  ...
});
```

- `requireUserId()` → `401 { error: "Unauthorized" }` when neither a session nor an API token resolves.
- `throw new ApiError(status, message)` anywhere inside the handler → `{ error: message }` with that status.
- Read bodies with `await readJsonBody(req)` → malformed JSON becomes `400 { error: "Invalid JSON body" }` (previously a 500).
- Invalid `YYYY-MM-DD` dates (`parseDateOnlyUtc` throws `InvalidDateError`, including overflow like `2024-02-30`) → `400`.
- Any other error is rethrown unchanged (500).

## Auth
| Method | Route | Description |
|--------|-------|-------------|
| — | *(server action)* | Registration via `registerUser` in `src/features/auth/actions/register.ts` (no `/api/auth/register` route) |
| POST | `/api/auth/[...nextauth]` | NextAuth.js handler (login, logout, session) |

## Exercises
| Method | Route | Description |
|--------|-------|-------------|
| GET | `/api/exercises` | List all exercises (system + user custom) |
| POST | `/api/exercises` | Create custom exercise |
| GET | `/api/exercises/:id` | Get one exercise (system or user’s custom) |
| PATCH | `/api/exercises/:id` | Update exercise |
| DELETE | `/api/exercises/:id` | Delete custom exercise |
| GET | `/api/exercises/:id/history` | History + progress: completed sets, `progressBySession` (best Epley 1RM per workout), `bestPersonalRecord` |

## Workouts
| Method | Route | Description |
|--------|-------|-------------|
| GET | `/api/workouts` | List workouts (paginated, filterable) |
| POST | `/api/workouts` | Start new workout |
| GET | `/api/workouts/:id` | Get workout with exercises and sets; also `cardioAfter` (from the plan day) and `restTimerDefaultSeconds` |
| PATCH | `/api/workouts/:id` | Update workout (`name` nullable, `notes`) |
| DELETE | `/api/workouts/:id` | Delete workout |
| POST | `/api/workouts/:id/complete` | Mark workout complete. Optional body `{ completedAt }` for offline replays |
| POST | `/api/workouts/:id/exercises` | Add exercise to workout |
| PATCH | `/api/workouts/:id/exercises/:weId` | Set `supersetGroup` with `{ "supersetGroup": number \| null }` for an active workout |
| DELETE | `/api/workouts/:id/exercises/:weId` | Remove exercise from workout |
| POST | `/api/workouts/:id/exercises/:weId/sets` | Add set |
| PATCH | `/api/workouts/:id/sets/:setId` | Update set (reps, weight, complete); verifies set belongs to workout; may create `PersonalRecord` when first completing a working set with weight + reps (beats prior best Epley 1RM) |
| DELETE | `/api/workouts/:id/sets/:setId` | Delete set (removes linked `PersonalRecord` if any) |

## Plans
| Method | Route | Description |
|--------|-------|-------------|
| GET | `/api/plans` | Plans with day names and weekdays |
| GET | `/api/plans/:planId` | Plan with all days (incl. `weekdays`, `cardioAfter`) and exercises — also pushed to the Watch as its catalog |
| PATCH | `/api/plan-sessions/:sessionId` | Update a day: `name`, `notes`, `order`, `weekdays`, `cardioAfter` (offer cardio after this day), `planId` (move) |
| POST | `/api/plan-sessions/:sessionId/start` | Start a workout from this day. Optional body `{ resume, startedAt }`: `resume` reopens a running workout of this day, `startedAt` is for offline replays |

## Body Weight
| Method | Route | Description |
|--------|-------|-------------|
| GET | `/api/body-weight` | Get body weight entries (date range) |
| POST | `/api/body-weight` | Log body weight (`date` `YYYY-MM-DD`); **upserts** same user + calendar day |
| PATCH | `/api/body-weight/:id` | Update entry |
| DELETE | `/api/body-weight/:id` | Delete entry |

## Nutrition Plan
| Method | Route | Description |
|--------|-------|-------------|
| GET | `/api/nutrition-plan` | Returns `{ active, history }` — the open plan row (`endDate: null`, or null) and all past rows |
| POST | `/api/nutrition-plan` | Start a new phase; closes the currently open row (`endDate = new startDate`) in a transaction, then creates the new row |
| PATCH | `/api/nutrition-plan/:id` | In-place correction of the current row's numeric fields only — rejects `phase`/`startDate` (start a new plan instead of rewriting history) |
| GET | `/api/nutrition-plan/current-target` | This week's computed calorie/macro target from the active plan + latest body weight, or the static `nutrition-config.ts` defaults when no plan exists |
| GET | `/api/nutrition-plan/weight-trend` | 7-day rolling weight average, this-week-vs-last-week rate, and a calorie-adjustment `suggestion` (or null). **Never mutates** — accepting a suggestion always goes through `POST /api/nutrition-plan` |

## Dashboard / Analytics
| Method | Route | Description |
|--------|-------|-------------|
| GET | `/api/dashboard/summary` | Overview: total completed workouts, this week/month counts, PR count, workout streak (consecutive days with a completed workout from last session day backward) |
| GET | `/api/dashboard/prs` | Recent PR rows with exercise; `?limit=` (default 10, max 50) |
| GET | `/api/dashboard/volume` | Volume buckets: `?period=week` (default, ~10 Mon-start weeks) or `?period=month` (~6 months); volume = Σ(weight× reps) working sets |
| GET | `/api/dashboard/progress/:exerciseId` | Per-workout best Epley 1RM series for one exercise (same bucketing as exercise history) |
| GET | `/api/dashboard/consistency` | Completed workouts per Mon-start week (~10 weeks) |
| GET | `/api/dashboard/body-weight-trend` | Last entries for charts; `?limit=` (default 14, max 60) |

*The dashboard page loads data via `getDashboardClientPayload` (Prisma) in one server round-trip; the routes above mirror the same logic for API consumers.*

## API tokens (session only to manage)
| Method | Route | Description |
|--------|-------|-------------|
| GET | `/api/tokens` | List your tokens (prefix + metadata only). Requires logged-in session. |
| POST | `/api/tokens` | Create token; response includes full secret once. Body: `{ "name"?: string }`. |
| DELETE | `/api/tokens/[id]` | Revoke a token. |

## Calendar
| Method | Route | Description |
|---|---|---|
| GET | `/api/calendar/schedule?today=YYYY-MM-DD&horizonDays=28` | Returns separately enabled `training` and `cardio` calendars with final per-event time and duration. |
| GET | `/api/calendar/plan?kind=training|cardio&today=YYYY-MM-DD` | Returns base calendar slots and their stored override state for the editor. |
| PUT | `/api/calendar/overrides` | Upserts a skip, move, time, or duration override for an original slot date. |
| DELETE | `/api/calendar/overrides?kind=…&date=YYYY-MM-DD` | Resets one slot to its global defaults. |

## AI / structured context
| Method | Route | Description |
|--------|-------|-------------|
| GET | `/api/ai/coach-context` | LLM-oriented snapshot: latest body weight, active workouts, plan rotation / suggested next session, recent completions. See `project-docs/ai-api.md`. |
| GET | `/api/ai/training-summary` | Structured training snapshot for LLMs: `?weeks=` (default 8, max 24). See `project-docs/ai-api.md`. |
| GET | `/api/ai/progress-report` | Progress report + analysis: `?weeks=` (default 12, max 52); embedded summary capped at 24 weeks. |
| GET | `/api/ai/recommendations` | Heuristic suggestions (`source: heuristic`); not a substitute for medical advice. |
| GET | `/api/export` | Export all user data as JSON (full backup shape). |
| GET | `/api/export/csv` | Workouts / sets CSV export. |

## Query Parameters (Common)
- `?page=1&limit=20` — Pagination
- `?from=2026-01-01&to=2026-04-01` — Date range
- `?muscleGroup=CHEST` — Filter by muscle group
- `?sort=date&order=desc` — Sorting

## Response Format
All responses follow this structure:
```json
{
  "data": { ... },
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 150
  }
}
```

Error responses:
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Human-readable message",
    "details": { ... }
  }
}
```

## Remote-MCP OAuth (`/api/mcp/oauth/*`)

Flow: `register` (RFC 7591) -> `authorize` (Browser, FitTrack-Login) -> `token`.

- `register` verlangt 1-10 `redirect_uris` (https, oder http nur auf `localhost`/`127.0.0.1`/`[::1]`; kein Fragment, keine Userinfo), sonst 400 `invalid_redirect_uri`. Die `client_id` ist zustandslos und signiert (`mcp_<payload>.<hmac>`, `src/lib/oauth-crypto.ts`) und enthält die registrierten URIs; es wird nichts gespeichert.
- `authorize` prüft zuerst die Signatur der `client_id` und vergleicht `redirect_uri` exakt mit den gebundenen URIs. Fehler: 400 JSON, nie ein Redirect (auch nicht vor dem Login).
- PKCE ist Pflicht und nur `S256` (`code_challenge`, `code_challenge_method=S256`); `plain` oder fehlendes PKCE: 400. Metadaten (`.well-known/oauth-authorization-server`) bewerben nur `S256`.
- `token` verlangt dieselbe `redirect_uri` wie bei `authorize` (und, falls gesendet, dieselbe `client_id`) und prüft den `code_verifier` immer.
- Ältere Clients mit `plain` oder ohne PKCE funktionieren nicht mehr; bestehende Connector-Einrichtungen müssen neu autorisiert werden (neue Registrierung).
- Noch offen (Schema/UI nötig, FT-SEC-02/-05): Einmal-Code, Token-Ablauf und Scopes (`expires_in` wird deshalb nicht gesendet), Zustimmungsseite.
