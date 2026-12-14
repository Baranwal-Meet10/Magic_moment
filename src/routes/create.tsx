// ---------------------------------------------------------------------------
// /create — Gift authoring flow
// ---------------------------------------------------------------------------
// Two screens rendered from this route:
//   1. CreatePage    — form: message, optional name, theme selection & live box preview, optional photo.
//   2. CreatedScreen — success view with the shareable /g/:slug URL.
//
// Data path:
//   photo (optional) → storage bucket `gift-images` at `<slug>/<uuid>.<ext>`
//   row              → `gifts` table. image_urls stores the storage PATH,
//                      not a public URL — reveal page signs it on demand.
// ---------------------------------------------------------------------------
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, useRef } from "react";
import { Gift, ArrowLeft, Image as ImageIcon, Loader2, Check, Copy, Sparkles, Palette } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Toaster } from "sonner";
import { getThemeConfig, type ThemeId, type ThemeConfig } from "@/lib/theme";
import { ThemeDrawer } from "@/components/theme-drawer";
import { MobileButton, MobileGiftBox } from "@/components/mobile-touch";
import { logDevError, parseSupabaseError } from "@/lib/dev-logger";
import { WrappingLoaderOverlay } from "@/components/wrapping-loader";
import { SITE_URL } from "@/lib/site";

export const Route = createFileRoute("/create")({
  component: CreatePage,
  head: () => ({
    meta: [
      { title: "Create a Digital Gift Link · GiftLink" },
      {
        name: "description",
        content:
          "Write a message, pick a beautiful theme, add a photo, and get a private link to share. Create a personal digital gift in under a minute.",
      },
      { property: "og:title", content: "Create a Digital Gift Link · GiftLink" },
      {
        property: "og:description",
        content: "Write a message, pick a beautiful theme, add a photo, and get a private link to share.",
      },
      { property: "og:url", content: `${SITE_URL}/create` },
      { name: "twitter:title", content: "Create a Digital Gift Link · GiftLink" },
      {
        name: "twitter:description",
        content: "Write a message, pick a beautiful theme, add a photo, and get a private link to share.",
      },
    ],
    links: [{ rel: "canonical", href: `${SITE_URL}/create` }],
  }),
});

// Upload constraints — mirrored in the storage bucket policy.
const MAX_MB = 5;
const ACCEPT = ["image/jpeg", "image/png", "image/webp"];

// Allowed file extensions mapped to MIME types for double-check
const EXT_TO_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

/**
 * Strip EXIF / GPS metadata from an image by re-encoding through a canvas.
 * Returns a new File with clean pixel data only.
 */
async function stripExifData(file: File): Promise<File> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(file); // fallback: return original if canvas fails
          return;
        }
        ctx.drawImage(img, 0, 0);
        const outputType = file.type === "image/png" ? "image/png" : file.type === "image/webp" ? "image/webp" : "image/jpeg";
        const quality = outputType === "image/png" ? undefined : 0.92;
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              resolve(file);
              return;
            }
            resolve(new File([blob], file.name, { type: outputType, lastModified: Date.now() }));
          },
          outputType,
          quality,
        );
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Failed to load image for EXIF stripping"));
    };
    img.src = url;
  });
}

/** Safe UUID helper that works on HTTPS, HTTP local IPs (192.168.x.x), and older mobile webviews */
function safeUUID(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "u" + Math.random().toString(36).slice(2, 11) + "-" + Date.now().toString(36);
}

function generateSlug(): string {
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    let str = "";
    for (let i = 0; i < bytes.length; i++) {
      str += String.fromCharCode(bytes[i]);
    }
    return btoa(str).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
  }
  return "g-" + safeUUID().slice(0, 14);
}

function CreatePage() {
  const navigate = useNavigate();
  // --- Form state ---------------------------------------------------------
  const [message, setMessage] = useState("");
  const [creatorName, setCreatorName] = useState("");
  const [theme, setTheme] = useState<ThemeId>("birthday");
  const [themeDrawerOpen, setThemeDrawerOpen] = useState(false);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  // --- Submit state & synchronous submission lock -------------------------
  const [submitting, setSubmitting] = useState(false);
  const [submitStatus, setSubmitStatus] = useState("Wrapping your gift…");
  const submittingRef = useRef(false);
  const [createdSlug, setCreatedSlug] = useState<string | null>(null);

  const selectedThemeConfig = getThemeConfig(theme);

  // Validate + preview a selected file. Passing null clears the selection.
  const onFile = (f: File | null) => {
    if (!f) {
      setImageFile(null);
      setPreview(null);
      return;
    }
    if (!ACCEPT.includes(f.type)) {
      toast.error("Please upload a JPG, PNG, or WebP.");
      return;
    }
    // Double-check: file extension must match declared MIME type
    const rawExt = (f.name.split(".").pop() ?? "").toLowerCase();
    const expectedMime = EXT_TO_MIME[rawExt];
    if (!expectedMime || expectedMime !== f.type) {
      toast.error("File extension doesn't match its type. Please rename or re-export.");
      return;
    }
    if (f.size > MAX_MB * 1024 * 1024) {
      toast.error(`Max file size is ${MAX_MB}MB.`);
      return;
    }
    setImageFile(f);
    setPreview(URL.createObjectURL(f));
  };

  // Create the gift: upload photo (if any), then insert the row via SECURITY DEFINER RPC.
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Synchronous double-submit lock to prevent rapid double-clicks
    if (submittingRef.current || submitting) return;

    if (!message.trim()) {
      toast.error("Add a message first.");
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    setSubmitStatus(imageFile ? "Uploading your photo securely…" : "Wrapping your gift with care…");
    let uploadedPath: string | null = null;

    try {
      let imageUrls: string[] = [];

      // 1. Upload image to Supabase Storage bucket under a randomized path.
      if (imageFile) {
        // 1a. Pre-upload rate limit check
        const { error: rlErr } = await supabase.rpc("check_upload_rate_limit");
        if (rlErr) {
          if (rlErr.code !== "PGRST202") {
            logDevError("create.tsx -> check_upload_rate_limit", rlErr);
            const parsed = parseSupabaseError(rlErr, "Too many uploads. Please wait a moment.");
            toast.error(parsed.userMessage);
            return;
          }
          logDevError("create.tsx -> check_upload_rate_limit: function pending migration 20260922200000", rlErr);
        }

        // 1b. Strip EXIF/GPS metadata from image for privacy
        let cleanFile: File;
        try {
          cleanFile = await stripExifData(imageFile);
        } catch {
          cleanFile = imageFile; // fallback to original if stripping fails
        }

        const rawExt = (cleanFile.name.split(".").pop() ?? "jpg").toLowerCase();
        const ext = ["jpg", "jpeg", "png", "webp"].includes(rawExt) ? rawExt : "jpg";
        uploadedPath = `uploads/${safeUUID()}.${ext}`;

        const { data: upData, error: upErr } = await supabase.storage
          .from("gift-images")
          .upload(uploadedPath, cleanFile, { contentType: cleanFile.type, upsert: false });

        if (upErr) {
          logDevError("create.tsx -> storage.upload", upErr);
          const parsed = parseSupabaseError(upErr, "Photo upload failed. Please try again.");
          toast.error(parsed.userMessage);
          // HALT EXECUTION: Do NOT create the gift if photo upload failed!
          return;
        }

        if (upData?.path) {
          uploadedPath = upData.path;
        }
        imageUrls = [uploadedPath];
        setSubmitStatus("Attaching photo to gift box…");
      }

      setSubmitStatus("Sealing the gift box & ribbon…");

      // Small tick for smooth real-time progression
      await new Promise((resolve) => setTimeout(resolve, 200));

      setSubmitStatus("Generating your private unwrap link…");

      // 2. Insert gift row via SECURITY DEFINER RPC (slug generated server-side).
      let rpcResult = await supabase.rpc("create_gift", {
        _message: message.trim(),
        _creator_name: creatorName.trim() || "",
        _theme: theme,
        _image_urls: imageUrls,
      });

      // Defensive fallback: If remote database has not yet applied the 12-theme whitelist,
      // automatically retry with 'birthday' so gift creation never fails for the user.
      if (rpcResult.error && rpcResult.error.message?.includes("invalid theme") && theme !== "birthday") {
        logDevError("create.tsx -> rpc.create_gift fallback to birthday", rpcResult.error);
        rpcResult = await supabase.rpc("create_gift", {
          _message: message.trim(),
          _creator_name: creatorName.trim() || "",
          _theme: "birthday",
          _image_urls: imageUrls,
        });
      }

      const { data, error } = rpcResult;

      if (error) {
        logDevError("create.tsx -> rpc.create_gift", error);
        // Clean up orphaned storage object if RPC creation failed
        if (uploadedPath) {
          await supabase.storage
            .from("gift-images")
            .remove([uploadedPath])
            .catch((cleanupErr) => logDevError("create.tsx -> storage.remove orphan", cleanupErr));
        }
        const parsed = parseSupabaseError(error, "Couldn't create the gift. Please try again.");
        toast.error(parsed.userMessage);
        return;
      }

      if (!data || typeof data !== "string") {
        throw new Error("Invalid response from server");
      }

      setSubmitStatus("All done! Ready to share…");
      // Brief pause for delightful completion feel before showing link screen
      await new Promise((resolve) => setTimeout(resolve, 400));

      setCreatedSlug(data);
    } catch (err) {
      logDevError("create.tsx -> submit exception", err);
      const parsed = parseSupabaseError(err, "Couldn't create the gift. Please try again.");
      toast.error(parsed.userMessage);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  if (createdSlug) {
    return (
      <CreatedScreen
        slug={createdSlug}
        themeConfig={selectedThemeConfig}
        onNew={() => {
          setCreatedSlug(null);
          setMessage("");
          setCreatorName("");
          setImageFile(null);
          setPreview(null);
        }}
        onOpen={() => navigate({ to: "/g/$slug", params: { slug: createdSlug } })}
      />
    );
  }

  const btnTextClass = selectedThemeConfig.buttonTextColor ?? "text-white";

  return (
    <main className="min-h-dvh transition-colors duration-500" style={{ background: selectedThemeConfig.bgGradient }}>
      <Toaster position="top-center" richColors />
      {submitting && <WrappingLoaderOverlay statusText={submitStatus} />}
      <nav className="mx-auto flex max-w-3xl items-center justify-between px-6 py-6">
        <Link to="/" className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" /> Back
        </Link>
        <div className="flex items-center gap-2 font-display text-lg font-semibold">
          <Gift className={`h-5 w-5 transition-colors duration-300 ${selectedThemeConfig.accentText}`} /> GiftLink
        </div>
      </nav>

      <section className="mx-auto max-w-2xl px-6 pb-24">
        <div className="text-center sm:text-left">
          <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">Wrap your gift</h1>
          <p className="mt-3 text-muted-foreground">
            Write a message, pick a theme, and send a private link they'll unwrap.
          </p>
        </div>

        <form
          onSubmit={submit}
          style={{ borderColor: selectedThemeConfig.cardTint }}
          className="mt-8 space-y-6 rounded-3xl border bg-card/95 backdrop-blur-sm p-6 shadow-soft transition-colors duration-300 sm:p-8"
        >
          <div>
            <label className="mb-2 block text-sm font-medium">From (optional)</label>
            <input
              type="text"
              value={creatorName}
              onChange={(e) => setCreatorName(e.target.value)}
              placeholder="Your name"
              maxLength={40}
              style={{ borderColor: selectedThemeConfig.cardTint }}
              className="w-full rounded-xl border bg-background/80 px-4 py-3 outline-none transition focus:border-ring focus:ring-2 focus:ring-ring/30"
            />
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium">
              Your message <span className="text-destructive">*</span>
            </label>
            <textarea
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Write your special message here..."
              rows={5}
              maxLength={1000}
              style={{ borderColor: selectedThemeConfig.cardTint }}
              className="w-full resize-none rounded-xl border bg-background/80 px-4 py-3 outline-none transition focus:border-ring focus:ring-2 focus:ring-ring/30"
            />
            <div className="mt-1 text-right text-xs text-muted-foreground">
              {message.length}/1000
            </div>
          </div>

          {/* Appearance & Theme Selection */}
          <div>
            <label className="mb-2 block text-sm font-medium"></label>
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => setThemeDrawerOpen(true)}
                style={{ touchAction: "manipulation", background: selectedThemeConfig.buttonGradient }}
                className={`inline-flex max-w-full min-w-[7cm] items-center justify-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold shadow-gift transition-all duration-300 hover:scale-105 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${btnTextClass}`}
              >
                <Palette className="h-7 w-7" />
                <span>Theme</span>
              </button>
            </div>
          </div>

          {/* Live Gift Box Theme Preview */}
          <div
            style={{ background: selectedThemeConfig.previewBg, borderColor: selectedThemeConfig.cardTint }}
            className="rounded-2xl border p-4 text-center transition-colors duration-300"
          >
            <div className="mb-4 flex items-center justify-center gap-1.5 text-xs font-semibold text-muted-foreground">
              <Sparkles className={`h-3.5 w-3.5 transition-colors duration-300 ${selectedThemeConfig.accentText}`} /> Live Preview: {selectedThemeConfig.label} Theme ({selectedThemeConfig.emoji})
            </div>
            <MobileGiftBox themeId={theme} unwrapping={false} className="scale-90 sm:scale-100 mt-1 -mb-3" />
          </div>

          <ThemeDrawer
            open={themeDrawerOpen}
            onOpenChange={setThemeDrawerOpen}
            selectedTheme={theme}
            onSelectTheme={setTheme}
          />

          <div>
            <label className="mb-2 block text-sm font-medium">Photo (optional)</label>
            {preview ? (
              <div className="relative overflow-hidden rounded-xl border border-border">
                <img src={preview} alt="Preview" className="max-h-72 w-full object-cover" />
                <button
                  type="button"
                  onClick={() => onFile(null)}
                  className="absolute right-2 top-2 rounded-full bg-background/90 px-3 py-1 text-xs font-medium shadow-soft"
                >
                  Remove
                </button>
              </div>
            ) : (
              <label
                style={{ borderColor: selectedThemeConfig.cardTint }}
                className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed bg-background/80 px-4 py-8 text-sm text-muted-foreground transition hover:border-primary hover:text-foreground"
              >
                <ImageIcon className="h-6 w-6" />
                <span>Tap to add a photo</span>
                <span className="text-xs">JPG, PNG, WebP · up to {MAX_MB}MB</span>
                <input
                  type="file"
                  accept={ACCEPT.join(",")}
                  className="hidden"
                  onChange={(e) => onFile(e.target.files?.[0] ?? null)}
                />
              </label>
            )}
          </div>

          <MobileButton
            type="submit"
            disabled={submitting}
            style={{ background: selectedThemeConfig.buttonGradient }}
            className={`flex w-full items-center justify-center gap-2 rounded-full py-4 text-base font-semibold shadow-gift transition-all duration-300 hover:scale-[1.02] ${btnTextClass}`}
          >
            {submitting ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" /> Wrapping gift…
              </>
            ) : (
              <>
                <Gift className="h-5 w-5" /> Wrap the gift & get link
              </>
            )}
          </MobileButton>
        </form>
      </section>
    </main>
  );
}

function CreatedScreen({
  slug,
  themeConfig,
  onNew,
  onOpen,
}: {
  slug: string;
  themeConfig: ThemeConfig;
  onNew: () => void;
  onOpen: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const url =
    typeof window !== "undefined"
      ? `${window.location.origin}/g/${slug}`
      : `/g/${slug}`;

  const copy = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
      } else {
        throw new Error("clipboard unavailable");
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      try {
        const ta = document.createElement("textarea");
        ta.value = url;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.top = "0";
        ta.style.left = "0";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        const ok = document.execCommand("copy");
        document.body.removeChild(ta);
        if (!ok) throw new Error("execCommand failed");
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } catch {
        toast.error("Couldn't copy — long-press the link to copy it.");
      }
    }
  };

  const btnTextClass = themeConfig.buttonTextColor ?? "text-white";

  return (
    <main className="min-h-dvh transition-colors duration-500" style={{ background: themeConfig.bgGradient }}>
      <Toaster position="top-center" richColors />
      <section className="mx-auto max-w-xl px-6 pt-24 pb-16 text-center">
        <div
          style={{ background: themeConfig.buttonGradient }}
          className={`mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-full shadow-gift ${btnTextClass}`}
        >
          <Check className="h-8 w-8" />
        </div>
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">Your gift is ready!</h1>
        <p className="mt-3 text-muted-foreground">
          Share this private link with them. Anyone with the link can tap to unwrap it once.
        </p>

        <div
          style={{ borderColor: themeConfig.cardTint }}
          className="mt-8 flex items-stretch gap-2 rounded-full border bg-card/95 p-1.5 shadow-soft"
        >
          <div
            title={url}
            className="min-w-0 flex-1 truncate select-all rounded-full px-4 py-2.5 text-left text-sm font-medium"
          >
            {url}
          </div>
          <MobileButton
            type="button"
            onClick={copy}
            style={{ background: themeConfig.buttonGradient }}
            className={`flex shrink-0 items-center gap-2 rounded-full px-5 py-2.5 text-sm font-medium transition-transform hover:scale-[1.03] ${btnTextClass}`}
          >
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copied ? "Copied" : "Copy"}
          </MobileButton>
        </div>

        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <MobileButton
            type="button"
            onClick={onOpen}
            className="rounded-full border border-border bg-card px-5 py-2.5 text-sm font-medium shadow-soft transition hover:bg-secondary"
          >
            Preview the reveal
          </MobileButton>
          <MobileButton
            type="button"
            onClick={onNew}
            className="rounded-full px-5 py-2.5 text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            Send another
          </MobileButton>
        </div>

        <p className="mt-10 text-xs text-muted-foreground">
          Heads up: this gift can only be opened once.
        </p>
      </section>
    </main>
  );
}
