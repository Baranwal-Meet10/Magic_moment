import { Bug, Heart, Lightbulb } from "lucide-react";

// TODO: Replace "TODO" with your real X (Twitter) handle (without the @).
const X_HANDLE = "TODO";

export const CONTACT_CONFIG = {
  xHandle: X_HANDLE,
  email: "barnwalmeet2@gmail.com",
} as const;

export function buildMailtoHref(subject?: string): string {
  const base = `mailto:${CONTACT_CONFIG.email}`;
  return subject ? `${base}?subject=${encodeURIComponent(subject)}` : base;
}

export const CONTACT_CARDS = [
  {
    title: "Report a bug",
    description:
      "Tell me which page, what you did, and what happened. Please don't send private files; describe them instead.",
    subject: "Bug report",
    icon: Bug,
  },
  {
    title: "Request a feature",
    description: "Missing something you need? Describe it and I'll see what I can do.",
    subject: "Feature request",
    icon: Lightbulb,
  },
  {
    title: "Say hi",
    description: "Feedback, ideas, or just a hello. All welcome.",
    subject: "Hello",
    icon: Heart,
  },
] as const;
