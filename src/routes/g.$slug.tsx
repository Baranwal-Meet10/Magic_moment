// ---------------------------------------------------------------------------
// /g/:slug — Gift reveal page
// ---------------------------------------------------------------------------
// Phase 2 reveal choreography:
//   Idle box (subtle shake + warm glow halo) → tap → lid pops, ribbon &
//   bow fly upward, sparkle burst radiates, confetti falls, then the
//   message rises with a staggered blur-in. All animations respect
//   `prefers-reduced-motion` (see styles.css).
//
// Errors:
//   • Loader failure → errorComponent (retry via router.invalidate).
//   • RPC open failure → inline toast + Retry button. Safe non-leaking message.
//   • Image sign failure → photo skipped gracefully.
// ---------------------------------------------------------------------------
import { createFileRoute, Link, notFound, useRouter } from "@tanstack/react-router";
import { useState, useEffect, useMemo, useRef } from "react";
import { Gift, Lock, Sparkles, AlertTriangle, RefreshCw, Loader2 } from "lucide-react";
import { toast, Toaster } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { getGiftImageUrls } from "@/lib/gift-images.functions";
import { getThemeConfig } from "@/lib/theme";
import { MobileGiftBox, MobileButton } from "@/components/mobile-touch";
import { logDevError, parseSupabaseError } from "@/lib/dev-logger";
import { SITE_URL } from "@/lib/site";

type GiftMeta = {
  slug: string;
  creator_name: string | null;
  theme: string;
  is_opened: boolean;
  opened_at: string | null;
  created_at: string;
  has_images: boolean;
};

export const Route = createFileRoute("/g/$slug")({
  component: RevealPage,
  loader: async ({ params }) => {
    // SECURITY DEFINER RPC. Returns metadata only — never the message.
    const { data, error } = await supabase.rpc("get_gift_by_slug", {
      _slug: params.slug,
    });
    if (error) {
      logDevError("g.$slug.tsx -> loader get_gift_by_slug", error);
      throw error;
    }
    const row = Array.isArray(data) ? data[0] : data;
    if (!row) throw notFound();
    return { gift: row as unknown as GiftMeta };
  },

  head: ({ loaderData, params }) => {
    // Escape HTML entities to prevent meta-tag injection via creator_name
    const escapeHtml = (str: string) =>
      str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const safeName = loaderData?.gift?.creator_name
      ? escapeHtml(loaderData.gift.creator_name)
      : null;
    const pageTitle = safeName
      ? `A gift from ${safeName} · GiftLink`
      : "You have a gift · GiftLink";

    return {
      meta: loaderData?.gift
        ? [
            { title: pageTitle },
            { name: "description", content: "Tap to unwrap your GiftLink." },
            { property: "og:title", content: pageTitle },
            { property: "og:description", content: "Tap to unwrap your GiftLink." },
            { property: "og:image", content: `${SITE_URL}/og-image.jpg?v=1` },
            { property: "og:url", content: `${SITE_URL}/g/${params.slug}` },
            { name: "twitter:card", content: "summary_large_image" },
            { name: "robots", content: "noindex" },
          ]
        : [],
    };
  },
  notFoundComponent: () => (
    <div className="flex min-h-dvh items-center justify-center px-4">
      <div className="max-w-md text-center">
        <h1 className="font-display text-4xl font-semibold">This gift doesn't exist.</h1>
        <p className="mt-3 text-muted-foreground">
          The link may be mistyped or the gift was never created.
        </p>
        <Link
          to="/create"
          className="mt-6 inline-flex rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground shadow-soft"
        >
          Send your own gift
        </Link>
      </div>
    </div>
  ),
  errorComponent: LoaderError,
});

function LoaderError() {
  const router = useRouter();
  return (
    <div className="flex min-h-dvh items-center justify-center px-4 text-center">
      <div className="max-w-md rounded-3xl border border-border bg-card p-10 shadow-soft">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-secondary text-primary">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <h1 className="font-display text-3xl font-semibold">We couldn't reach this gift.</h1>
        <p className="mt-3 text-muted-foreground">
          Check your connection and try again — nothing has been opened.
        </p>
        <MobileButton
          onClick={() => router.invalidate()}
          className="mt-6 inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground shadow-soft"
        >
          <RefreshCw className="h-4 w-4" /> Try again
        </MobileButton>
      </div>
    </div>
  );
}

/** Helper to normalize raw image_urls data into string array */
function parseImagePaths(raw: unknown): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.map(String).filter(Boolean);
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (trimmed.startsWith("data:")) return [trimmed];
    if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
      return trimmed
        .slice(1, -1)
        .split(",")
        .map((s) => s.replace(/^"/, "").replace(/"$/, "").trim())
        .filter(Boolean);
    }
    if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) return parsed.map(String).filter(Boolean);
      } catch {
        // ignore
      }
    }
    if (trimmed.length > 0) return [trimmed];
  }
  return [];
}

/**
 * Safely resolves gift image paths to displayable URLs with multi-tier fallback:
 * 1. If path is already a Data URL, Blob URL, or HTTP(S) URL, return directly.
 * 2. Attempt server-side signed URL issuance via getGiftImageUrls server function.
 * 3. Fallback to client-side Supabase storage signed URL / public URL.
 */
async function resolveGiftImageUrls(slug: string, rawPaths: unknown): Promise<string[]> {
  const paths = parseImagePaths(rawPaths);
  if (paths.length === 0) return [];

  const resolved: string[] = [];

  for (const path of paths) {
    if (!path) continue;

    if (
      path.startsWith("data:") ||
      path.startsWith("blob:") ||
      path.startsWith("http://") ||
      path.startsWith("https://")
    ) {
      resolved.push(path);
      continue;
    }

    try {
      const res = await getGiftImageUrls({ data: { slug } });
      if (res?.urls && res.urls.length > 0) {
        resolved.push(...res.urls);
        continue;
      }
    } catch (err) {
      logDevError("resolveGiftImageUrls -> server getGiftImageUrls failed", err);
    }

    try {
      const { data, error } = await supabase.storage.from("gift-images").createSignedUrl(path, 60 * 60);
      if (!error && data?.signedUrl) {
        resolved.push(data.signedUrl);
        continue;
      }
    } catch (err) {
      logDevError("resolveGiftImageUrls -> client storage.createSignedUrl exception", err);
    }

    const { data: pubData } = supabase.storage.from("gift-images").getPublicUrl(path);
    if (pubData?.publicUrl) {
      resolved.push(pubData.publicUrl);
    }
  }

  return resolved;
}

function RevealPage() {
  const { gift } = Route.useLoaderData();
  const themeConfig = useMemo(() => getThemeConfig(gift.theme), [gift.theme]);

  const [opened, setOpened] = useState(gift.is_opened);
  const [unwrapping, setUnwrapping] = useState(false);
  const [signedImages, setSignedImages] = useState<string[]>([]);
  const [openError, setOpenError] = useState(false);

  // Sync lock so multiple taps or network delays can't double-call open_gift.
  const unwrapLock = useRef(false);
  const isFetchingImagesRef = useRef(false);

  const [revealed, setRevealed] = useState<{
    message: string;
    image_urls: string[];
  } | null>(null);

  useEffect(() => {
    if (!opened || !revealed?.image_urls?.length || signedImages.length > 0 || isFetchingImagesRef.current) return;
    let cancelled = false;
    isFetchingImagesRef.current = true;
    (async () => {
      try {
        const urls = await resolveGiftImageUrls(gift.slug, revealed.image_urls);
        if (!cancelled && urls.length > 0) {
          setSignedImages(urls);
        }
      } finally {
        isFetchingImagesRef.current = false;
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [opened, revealed, gift.slug, signedImages.length]);

  const unwrap = async () => {
    if (unwrapLock.current || unwrapping || opened) return;
    unwrapLock.current = true;
    setUnwrapping(true);
    setOpenError(false);

    try {
      // 1. Primary open_gift RPC call
      const { data, error } = await supabase.rpc("open_gift", { _slug: gift.slug });

      if (!error && data) {
        const row = Array.isArray(data) ? data[0] : data;
        if (row?.was_opened && row?.message) {
          const rawImagePaths = parseImagePaths(row.image_urls);
          setRevealed({ message: row.message, image_urls: rawImagePaths });
          setTimeout(() => setOpened(true), 900);
          return;
        }

        // was_opened = false means gift was ALREADY opened before (idempotency guard).
        // Show the already-opened screen by reloading the route.
        if (row && row.was_opened === false) {
          // Gift is already opened — redirect to the already-opened state
          setOpened(true);
          // Force reload to show AlreadyOpened component
          window.location.reload();
          return;
        }
      }

      // Log dev error for primary open_gift call failure
      if (error) {
        logDevError("g.$slug.tsx -> open_gift primary call failed", error);
      }

      // 2. RECOVERY FLOW: Check database state to understand what happened.
      const { data: checkData, error: checkError } = await supabase.rpc("get_gift_by_slug", {
        _slug: gift.slug,
      });

      if (checkError) {
        logDevError("g.$slug.tsx -> get_gift_by_slug recovery check failed", checkError);
      }

      const checkRow = Array.isArray(checkData) ? checkData[0] : checkData;

      if (checkRow && checkRow.is_opened) {
        // The gift was opened (either by us or someone else).
        // With idempotency guard restored, we can't re-read the message via open_gift.
        // Show the already-opened screen.
        window.location.reload();
        return;
      }

      // If DB state shows is_opened = false or recovery failed:
      unwrapLock.current = false;
      setUnwrapping(false);
      setOpenError(true);

      const parsed = parseSupabaseError(error || checkError, "Couldn't open the gift right now. Please try again.");
      toast.error(parsed.userMessage);
    } catch (err) {
      logDevError("g.$slug.tsx -> unwrap unexpected exception", err);

      // Exception recovery: inspect DB state before giving up
      try {
        const { data: checkData } = await supabase.rpc("get_gift_by_slug", { _slug: gift.slug });
        const checkRow = Array.isArray(checkData) ? checkData[0] : checkData;
        if (checkRow && checkRow.is_opened) {
          // Gift was opened but we lost the response. Show already-opened screen.
          window.location.reload();
          return;
        }
      } catch (checkErr) {
        logDevError("g.$slug.tsx -> catch recovery check failed", checkErr);
      }

      unwrapLock.current = false;
      setUnwrapping(false);
      setOpenError(true);
      toast.error("Network issue. Please tap again.");
    }
  };

  if (gift.is_opened && !unwrapping) {
    return <AlreadyOpened gift={gift} themeId={gift.theme} />;
  }

  return (
    <main
      className="relative min-h-dvh overflow-x-hidden transition-colors duration-500"
      style={{ background: themeConfig.bgGradient }}
    >
      <Toaster position="top-center" richColors />
      {opened && (
        <Confetti
          colors={themeConfig.confettiColors}
          emojis={themeConfig.confettiEmojis}
        />
      )}

      <div
        className={`mx-auto flex min-h-dvh max-w-2xl flex-col items-center px-6 py-16 text-center ${opened ? "justify-start sm:justify-center" : "justify-center"
          }`}
      >
        {!opened ? (
          <>
            <p className={`mb-2 text-sm font-semibold uppercase tracking-widest ${themeConfig.accentText}`}>
              {gift.creator_name ? `From ${gift.creator_name}` : "Someone sent you"}
            </p>

            <h1 className="mb-2 font-display text-4xl font-bold tracking-tight sm:text-6xl">
              A gift for you {themeConfig.emoji}
            </h1>

            <p className="mb-10 text-muted-foreground font-medium">
              Tap the gift box below to unwrap it.
            </p>

            {/* Mobile Touch Optimized Interactive Gift Box */}
            <div className="relative">
              <MobileGiftBox
                themeId={gift.theme}
                unwrapping={unwrapping}
                onTap={unwrap}
                disabled={unwrapping}
              />
              {unwrapping && <SparkleBurst colors={themeConfig.confettiColors} />}
            </div>

            {openError ? (
              <div className="mt-8 flex flex-col items-center gap-3 rounded-2xl border border-destructive/30 bg-destructive/5 px-5 py-4">
                <p className="text-sm text-destructive">
                  Something went wrong while unwrapping. Your gift is safe.
                </p>
                <MobileButton
                  onClick={unwrap}
                  className="inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-soft"
                >
                  <RefreshCw className="h-4 w-4" /> Tap to try again
                </MobileButton>
              </div>
            ) : (
              <p className="mt-12 text-xs text-muted-foreground">
                This gift can only be opened once.
              </p>
            )}
          </>
        ) : (
          <div className="w-full animate-reveal-rise">
            <div
              style={{ borderColor: themeConfig.cardTint }}
              className="mb-4 inline-flex items-center gap-2 rounded-full border bg-card/85 backdrop-blur px-4 py-1.5 text-xs font-semibold shadow-soft"
            >
              <Sparkles className={`h-3.5 w-3.5 ${themeConfig.accentText}`} />{" "}
              <span className={themeConfig.accentText}>{themeConfig.badgeText}</span> {themeConfig.emoji}
            </div>

            {gift.creator_name && (
              <p
                className={`mb-2 animate-message-in text-sm font-semibold uppercase tracking-widest ${themeConfig.accentText}`}
                style={{ animationDelay: "0.5s" }}
              >
                From {gift.creator_name}
              </p>
            )}

            <div
              style={{ borderColor: themeConfig.cardTint }}
              className={`rounded-3xl border ${themeConfig.cardAccentBorder} bg-card/95 backdrop-blur-sm p-8 shadow-gift sm:p-12`}
            >
              {signedImages[0] ? (
                <img
                  src={signedImages[0]}
                  alt="Gift photo"
                  onError={(e) => {
                    console.warn("[reveal] image load warning for URL:", signedImages[0]);
                  }}
                  className="mx-auto mb-6 max-h-96 w-full animate-message-in rounded-2xl object-cover shadow-sm"
                  style={{ animationDelay: "0.6s" }}
                />
              ) : (revealed?.image_urls?.length ?? 0) > 0 ? (
                <div
                  className="mx-auto mb-6 flex h-64 w-full animate-pulse items-center justify-center rounded-2xl bg-muted/30"
                  style={{ animationDelay: "0.6s" }}
                >
                  <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                </div>
              ) : null}
              <p
                className="animate-message-in whitespace-pre-wrap font-display text-2xl leading-relaxed text-foreground sm:text-3xl"
                style={{ animationDelay: "0.8s" }}
              >
                {revealed?.message}
              </p>
            </div>

            <Link
              to="/create"
              className={`mt-8 inline-flex animate-message-in items-center gap-2 rounded-full px-6 py-3.5 text-sm font-semibold shadow-gift transition-all duration-300 hover:scale-[1.03] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${themeConfig.buttonTextColor ?? "text-white"}`}
              style={{ animationDelay: "1.1s", background: themeConfig.buttonGradient }}
            >
              <Gift className="h-4 w-4" /> Create & send your own gift
            </Link>
          </div>
        )}
      </div>
    </main>
  );
}

/** Sparkle burst radiating from box center */
function SparkleBurst({ colors }: { colors: string[] }) {
  const sparkles = useMemo(() => {
    const isSmall = typeof window !== "undefined" && window.innerWidth < 640;
    const count = isSmall ? 10 : 16;
    return Array.from({ length: count }).map((_, i) => {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.5;
      const distance = 120 + Math.random() * 60;
      return {
        sx: `${Math.cos(angle) * distance}px`,
        sy: `${Math.sin(angle) * distance}px`,
        delay: `${Math.random() * 0.15}s`,
        size: 6 + Math.floor(Math.random() * 8),
        color: colors[i % colors.length],
      };
    });
  }, [colors]);

  return (
    <div className="pointer-events-none absolute inset-0">
      {sparkles.map((s, i) => (
        <span
          key={i}
          className="absolute left-1/2 top-1/2 rounded-full"
          style={
            {
              width: s.size,
              height: s.size,
              backgroundColor: s.color,
              "--sx": s.sx,
              "--sy": s.sy,
              animation: `sparkle-burst 0.9s ease-out ${s.delay} forwards`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}

/** Confetti particles with dynamic palette, theme emoji support & mobile GPU optimization */
function Confetti({ colors, emojis }: { colors: string[]; emojis?: string[] }) {
  const [done, setDone] = useState(false);

  const pieces = useMemo(() => {
    const isSmall = typeof window !== "undefined" && window.innerWidth < 640;
    const count = isSmall ? 24 : 50;
    const hasEmojis = Array.isArray(emojis) && emojis.length > 0;

    return Array.from({ length: count }).map((_, i) => {
      const shape = i % 3;
      const width = shape === 2 ? 3 : 6 + Math.random() * 8;
      const height = shape === 2 ? 18 + Math.random() * 10 : shape === 1 ? width : 10 + Math.random() * 10;
      return {
        emoji: hasEmojis ? emojis[i % emojis.length] : null,
        left: Math.random() * 100,
        delay: Math.random() * 0.8,
        duration: 2.5 + Math.random() * 2.5,
        color: colors[i % colors.length],
        width,
        height,
        radius: shape === 1 ? "9999px" : "2px",
      };
    });
  }, [colors, emojis]);

  useEffect(() => {
    const t = setTimeout(() => setDone(true), 6000);
    return () => clearTimeout(t);
  }, []);

  if (done) return null;

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {pieces.map((p, i) => (
        <div
          key={i}
          style={{
            left: `${p.left}%`,
            backgroundColor: p.emoji ? undefined : p.color,
            animation: `confetti-fall ${p.duration}s linear ${p.delay}s forwards`,
            width: p.emoji ? "auto" : p.width,
            height: p.emoji ? "auto" : p.height,
            fontSize: p.emoji ? "20px" : undefined,
            lineHeight: p.emoji ? 1 : undefined,
            top: -20,
            borderRadius: p.emoji ? undefined : p.radius,
            willChange: "transform, opacity",
          }}
          className="absolute select-none pointer-events-none"
        >
          {p.emoji}
        </div>
      ))}
    </div>
  );
}

function AlreadyOpened({ gift, themeId }: { gift: GiftMeta; themeId: string }) {
  const themeConfig = getThemeConfig(themeId);
  const btnTextClass = themeConfig.buttonTextColor ?? "text-white";
  return (
    <main
      className="flex min-h-dvh items-center justify-center px-6 transition-colors duration-500"
      style={{ background: themeConfig.bgGradient }}
    >
      <div
        style={{ borderColor: themeConfig.cardTint }}
        className="max-w-md rounded-3xl border bg-card/95 backdrop-blur-sm p-10 text-center shadow-soft"
      >
        <div
          style={{ background: themeConfig.previewBg }}
          className={`mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full ${themeConfig.accentText}`}
        >
          <Lock className="h-6 w-6" />
        </div>
        <h1 className="font-display text-3xl font-semibold">This gift has been opened.</h1>
        <p className="mt-3 text-muted-foreground">
          {gift.creator_name ? `${gift.creator_name}'s` : "This"} gift can only be unwrapped once —
          and that moment already happened
          {gift.opened_at ? ` on ${new Date(gift.opened_at).toLocaleDateString()}` : ""}.
        </p>
        <Link
          to="/create"
          style={{ background: themeConfig.buttonGradient }}
          className={`mt-6 inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold shadow-soft transition-all duration-300 hover:scale-[1.03] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${btnTextClass}`}
        >
          <Gift className="h-4 w-4" /> Send your own gift
        </Link>
      </div>
    </main>
  );
}
