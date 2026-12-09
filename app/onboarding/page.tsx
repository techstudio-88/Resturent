"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, LoaderCircle, RefreshCw, UtensilsCrossed } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

type BillingContext = {
  memberships?: { subscription_active?: boolean }[];
  is_platform_admin?: boolean;
};

// PostgREST errors are plain objects, not always native Error instances.
function readableRpcError(cause: unknown, fallback: string) {
  if (cause && typeof cause === "object") {
    const value = cause as { message?: unknown; code?: unknown };
    const message = typeof value.message === "string" ? value.message.trim() : "";
    const code = typeof value.code === "string" ? value.code.trim() : "";
    if (message) return code ? `${message} (Code: ${code})` : message;
  }
  if (cause instanceof Error && cause.message) return cause.message;
  return fallback;
}

export default function OnboardingPage() {
  const router = useRouter();
  const [restaurant, setRestaurant] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [canCreate, setCanCreate] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;

    async function checkWorkspace() {
      setLoading(true);
      setCanCreate(false);
      setError("");

      const supabase = getSupabaseBrowserClient();
      if (!supabase) {
        router.replace("/login");
        return;
      }

      try {
        const { data: sessionData, error: sessionError } =
          await supabase.auth.getSession();

        if (sessionError) throw sessionError;
        if (!sessionData.session) {
          router.replace("/login");
          return;
        }

        const { data, error: contextError } = await supabase.rpc(
          "get_my_billing_context"
        );
        if (contextError) throw contextError;
        if (!active) return;

        const context = (data ?? {}) as BillingContext;
        if (context.is_platform_admin) {
          router.replace("/platform");
          return;
        }

        if (context.memberships?.length) {
          router.replace(
            context.memberships[0].subscription_active ? "/workspace" : "/billing"
          );
          return;
        }

        setCanCreate(true);
      } catch (cause) {
        if (!active) return;
        setError(
          cause instanceof Error
            ? cause.message
            : "We could not verify your workspace. Please try again."
        );
      } finally {
        if (active) setLoading(false);
      }
    }

    void checkWorkspace();
    return () => {
      active = false;
    };
  }, [router, attempt]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = restaurant.trim();
    const supabase = getSupabaseBrowserClient();

    if (!supabase || !canCreate || saving || name.length < 2) return;

    setSaving(true);
    setError("");

    try {
      const { data, error: rpcError } = await supabase.rpc(
        "create_restaurant_workspace",
        { p_name: name }
      );
      if (rpcError) throw rpcError;

      const result = (data ?? {}) as {
        ok?: boolean;
        message?: string;
        error?: string;
        code?: string;
      };
      if (!result.ok) {
        const reason = result.message || result.error;
        throw new Error(
          reason
            ? `${reason}${result.code ? ` (Code: ${result.code})` : ""}`
            : "The workspace service returned an unsuccessful response. Please try again or contact TapMenu support."
        );
      }

      router.replace("/workspace");
      router.refresh();
    } catch (cause) {
      setError(
        readableRpcError(
          cause,
          "Workspace could not be created. Please try again. If this continues, contact TapMenu support with the time of the attempt."
        )
      );
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <main className="auth-loading">
        <div className="auth-loading-mark">t.</div>
        <span>Preparing your workspace…</span>
      </main>
    );
  }

  return (
    <main className="saas-page">
      <header className="saas-topbar">
        <div className="saas-brand">
          <span className="saas-brand-mark">
            <UtensilsCrossed size={16} />
          </span>
          tapmenu<span className="period">.</span>
        </div>
      </header>

      <section className="saas-auth-card">
        <div className="saas-eyebrow">STEP 01 / RESTAURANT SETUP</div>
        <h1>Let’s set up your restaurant.</h1>
        <p>
          Your restaurant gets a separate workspace and data boundary. You can
          add branches, staff and tables after setup.
        </p>

        {error && <div className="saas-alert error">{error}</div>}

        {canCreate ? (
          <form className="saas-form" onSubmit={submit}>
            <label>
              Restaurant / business name
              <input
                required
                minLength={2}
                maxLength={160}
                value={restaurant}
                onChange={(event) => setRestaurant(event.target.value)}
                placeholder="e.g. The Saffron Table"
              />
            </label>
            <div className="saas-alert success">
              3-day trial · No payment details required at setup.
            </div>
            <button className="saas-button" disabled={saving}>
              {saving ? (
                <>
                  <LoaderCircle size={14} /> Creating…
                </>
              ) : (
                <>
                  Create restaurant workspace <ArrowRight size={15} />
                </>
              )}
            </button>
          </form>
        ) : (
          <button
            className="saas-button secondary"
            onClick={() => setAttempt((value) => value + 1)}
          >
            <RefreshCw size={14} /> Check again
          </button>
        )}
      </section>
    </main>
  );
}
