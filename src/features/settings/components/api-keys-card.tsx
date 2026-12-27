"use client";

import { useCallback, useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { Button } from "@/components/ui/button";
import { splitTone, toneVars } from "@/lib/split-hue";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/lib/i18n-provider";
import { storeBackgroundSyncToken } from "@/lib/native/sync-token";

type TokenRow = {
  id: string;
  name: string | null;
  tokenPrefix: string;
  createdAt: string;
  lastUsedAt: string | null;
};

export function ApiTokensCard() {
  const { t } = useI18n();
  const [rows, setRows] = useState<TokenRow[] | null>(null);
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const [newSecret, setNewSecret] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [syncTokenStored, setSyncTokenStored] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/tokens", { credentials: "include", cache: "no-store" });
    const json = (await res.json().catch(() => ({}))) as {
      data?: TokenRow[];
      error?: string;
      detail?: string;
      hint?: string;
    };
    if (!res.ok) {
      setRows([]);
      if (res.status === 401) {
        setLoadError(t("settings.apiTokensErrSession"));
      } else {
        const parts = [json.detail || json.error, json.hint].filter(Boolean);
        setLoadError(parts.length ? parts.join(" — ") : t("settings.apiTokensErrLoad", { code: res.status }));
      }
      return;
    }
    setLoadError(null);
    setRows(json.data ?? []);
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  async function createToken() {
    setCreating(true);
    setCreateError(null);
    setNewSecret(null);
    try {
      const res = await fetch("/api/tokens", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim() || undefined,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        data?: TokenRow & { token?: string };
        error?: string;
        detail?: string;
        hint?: string;
      };
      if (!res.ok) {
        if (res.status === 401) {
          setCreateError(t("settings.apiTokensErrSession"));
        } else {
          const parts = [json.detail || json.error, json.hint].filter(Boolean);
          setCreateError(
            parts.length ? parts.join(" — ") : t("settings.apiTokensErrCreateHttp", { code: res.status })
          );
        }
        return;
      }
      const secret = json.data?.token;
      if (!secret) {
        setCreateError(t("settings.apiTokensErrNoSecret"));
        return;
      }
      setNewSecret(secret);
      setName("");
      void load();
    } finally {
      setCreating(false);
    }
  }

  async function revoke(id: string) {
    setBusyId(id);
    const res = await fetch(`/api/tokens/${id}`, { method: "DELETE" });
    setBusyId(null);
    if (!res.ok) return;
    void load();
  }

  async function copySecret() {
    if (!newSecret) return;
    await navigator.clipboard.writeText(newSecret);
  }

  // Deliberately NOT named `use…` — the `use` prefix makes the rules-of-hooks
  // lint treat this plain helper as a React hook and reject calling it from
  // the button's onClick callback.
  async function enableBackgroundSync() {
    if (!newSecret) return;
    const ok = await storeBackgroundSyncToken(newSecret);
    setSyncTokenStored(ok);
  }

  return (
    <div className="space-y-6">
        <p className="max-w-[60ch] text-ink2">{t("settings.apiTokensClaudeHint")}</p>

        {loadError ? (
          <p className="rounded-[18px] bg-destructive/12 px-4 py-3 font-medium text-destructive">
            {loadError}
          </p>
        ) : null}

        {createError ? (
          <p className="rounded-[18px] bg-destructive/12 px-4 py-3 font-medium text-destructive">
            {createError}
          </p>
        ) : null}

        {newSecret ? (
          <div className="field space-y-4 p-5" style={toneVars(splitTone("legs"))}>
            <p className="text-lg font-bold leading-snug">
              {t("settings.apiTokensNewOnce")}
            </p>
            <code className="block break-all rounded-[14px] bg-[#0b0c0f] px-4 py-3 text-sm text-white">{newSecret}</code>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="field-btn" data-solid onClick={() => void copySecret()}>
                {t("settings.apiTokensCopy")}
              </button>
              {Capacitor.isNativePlatform() && (
                <button
                  type="button"
                  className="field-btn"
                  disabled={syncTokenStored}
                  onClick={() => void enableBackgroundSync()}
                >
                  {syncTokenStored
                    ? t("settings.apiTokensSyncActive")
                    : t("settings.apiTokensSyncUse")}
                </button>
              )}
            </div>
          </div>
        ) : null}

        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:[&>button]:h-13">
          <div className="flex-1 space-y-2">
            <Label htmlFor="api-token-name">{t("settings.apiTokensNameLabel")}</Label>
            <Input
              id="api-token-name"
              placeholder={t("settings.apiTokensNamePlaceholder")}
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
            />
          </div>
          <Button type="button" onClick={() => void createToken()} disabled={creating}>
            {creating ? t("common.loading") : t("settings.apiTokensCreate")}
          </Button>
        </div>

        <div className="space-y-4">
          <h2 className="section-title">{t("settings.apiTokensListLabel")}</h2>
          {rows === null ? (
            <p className="text-ink2">{t("common.loading")}</p>
          ) : rows.length === 0 ? (
            <p className="text-ink2">{t("settings.apiTokensEmpty")}</p>
          ) : (
            <ul className="ios-group">
              {rows.map((r) => (
                <li
                  key={r.id}
                  className="ios-row"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{r.name || r.tokenPrefix}</p>
                    {r.name ? <p className="text-sm text-ink2">{r.tokenPrefix}</p> : null}
                    <div className="text-sm text-ink2">
                      {r.lastUsedAt
                        ? t("settings.apiTokensLastUsed", {
                            date: new Date(r.lastUsedAt).toLocaleString(),
                          })
                        : t("settings.apiTokensNeverUsed")}
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="destructive"
                    className="shrink-0"
                    disabled={busyId === r.id}
                    onClick={() => void revoke(r.id)}
                  >
                    {t("settings.apiTokensRevoke")}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
    </div>
  );
}
