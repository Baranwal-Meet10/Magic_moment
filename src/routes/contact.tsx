import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Gift, Mail } from "lucide-react";

import { CONTACT_CARDS, CONTACT_CONFIG, buildMailtoHref } from "@/lib/contact";
import { SITE_URL } from "@/lib/site";

export const Route = createFileRoute("/contact")({
  component: ContactPage,
  head: () => ({
    meta: [
      { title: "Contact GiftLink — Report a Bug or Say Hi" },
      {
        name: "description",
        content:
          "Reach out to the GiftLink team on LinkedIn or by email to report a bug, request a feature, or just say hello.",
      },
      { property: "og:title", content: "Contact GiftLink — Report a Bug or Say Hi" },
      {
        property: "og:description",
        content:
          "Reach out to the GiftLink team on LinkedIn or by email to report a bug, request a feature, or just say hello.",
      },
      { property: "og:url", content: `${SITE_URL}/contact` },
      { name: "twitter:title", content: "Contact GiftLink — Report a Bug or Say Hi" },
      {
        name: "twitter:description",
        content:
          "Reach out to the GiftLink team on LinkedIn or by email to report a bug, request a feature, or just say hello.",
      },
    ],
    links: [{ rel: "canonical", href: `${SITE_URL}/contact` }],
  }),
});

function LinkedInIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 0 1-2.063-2.065 2.064 2.064 0 1 1 2.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
    </svg>
  );
}

const focusRingClass =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

function ContactPage() {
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
          The fastest way to reach me is on LinkedIn or by email.
        </p>

        <hr className="my-8 border-border" />

        <div className="flex flex-wrap items-center gap-3">
          <a
            href={CONTACT_CONFIG.linkedinUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={`inline-flex items-center justify-center gap-2 rounded-full bg-gradient-warm px-6 py-3 text-sm font-medium text-primary-foreground shadow-soft transition-transform hover:scale-[1.02] motion-reduce:transition-none motion-reduce:hover:scale-100 ${focusRingClass}`}
          >
            <LinkedInIcon className="h-4 w-4 shrink-0" />
            <span>Connect on LinkedIn</span>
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
