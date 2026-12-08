import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Gift, Mail } from "lucide-react";

import { CONTACT_CARDS, CONTACT_CONFIG, buildMailtoHref } from "@/lib/contact";

export const Route = createFileRoute("/contact")({
  component: ContactPage,
  head: () => ({
    meta: [
      { title: "Contact · GiftLink" },
      {
        name: "description",
        content: "Reach out on X or by email to report a bug, request a feature, or say hi.",
      },
    ],
  }),
});

function XIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

const focusRingClass =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

function ContactPage() {
  const xLabel =
    CONTACT_CONFIG.xHandle === "TODO" ? "Message on X" : `@${CONTACT_CONFIG.xHandle} on X`;

  return (
    <main className="min-h-dvh">
      <nav className="mx-auto flex max-w-6xl items-center justify-between px-6 py-6">
        <Link
          to="/"
          className={`inline-flex items-center gap-2 rounded-full border border-border bg-card/90 px-4 py-2 text-sm font-medium text-foreground shadow-soft transition-colors hover:bg-secondary motion-reduce:transition-none ${focusRingClass}`}
        >
          <ArrowLeft className="h-4 w-4 text-primary" aria-hidden="true" />
          <span>Back to home</span>
        </Link>

        <Link
          to="/"
          className={`flex items-center gap-2 rounded-full px-2 py-1 font-display text-xl font-semibold text-foreground ${focusRingClass}`}
        >
          <Gift className="h-6 w-6 text-primary" aria-hidden="true" />
          <span>GiftLink</span>
        </Link>
      </nav>

      <section className="mx-auto max-w-4xl px-6 pt-8 pb-24 sm:pt-14">
        <h1 className="font-display text-5xl font-semibold tracking-tight text-foreground sm:text-6xl">
          Contact
        </h1>
        <p className="mt-4 max-w-xl text-base text-muted-foreground sm:text-lg">
          The fastest way to reach me is on X or by email.
        </p>

        <hr className="my-8 border-border" />

        <div className="flex flex-wrap items-center gap-3">
          <a
            href={`https://x.com/${CONTACT_CONFIG.xHandle}`}
            target="_blank"
            rel="noopener noreferrer"
            className={`inline-flex items-center justify-center gap-2 rounded-full bg-gradient-warm px-6 py-3 text-sm font-medium text-primary-foreground shadow-soft transition-transform hover:scale-[1.02] motion-reduce:transition-none motion-reduce:hover:scale-100 ${focusRingClass}`}
          >
            <XIcon className="h-4 w-4 shrink-0" />
            <span>{xLabel}</span>
          </a>

          <a
            href={buildMailtoHref()}
            className={`inline-flex items-center justify-center gap-2 rounded-full border border-border bg-card px-6 py-3 text-sm font-medium text-foreground shadow-soft transition-colors hover:bg-secondary motion-reduce:transition-none ${focusRingClass}`}
          >
            <Mail className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <span>{CONTACT_CONFIG.email}</span>
          </a>
        </div>

        <div className="mt-8 grid gap-5 sm:grid-cols-3">
          {CONTACT_CARDS.map(({ title, description, subject, icon: Icon }) => (
            <div
              key={title}
              className="flex flex-col justify-between rounded-3xl border border-border bg-card p-6 shadow-soft"
            >
              <div>
                <div className="mb-4 inline-flex h-10 w-10 items-center justify-center rounded-full bg-secondary text-primary">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <h2 className="font-display text-lg font-semibold text-foreground">{title}</h2>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                  {description}
                </p>
              </div>

              <a
                href={buildMailtoHref(subject)}
                className="mt-5 inline-flex w-fit items-center rounded-md text-sm font-medium text-primary transition-colors hover:text-primary/80 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card motion-reduce:transition-none"
              >
                Email me →
              </a>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
