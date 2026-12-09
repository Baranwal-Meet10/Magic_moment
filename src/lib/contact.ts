import { Bug, Heart, Lightbulb } from "lucide-react";

const LINKEDIN_URL = "https://www.linkedin.com/in/meet-barnwal-153aba315/";

export const CONTACT_CONFIG = {
  linkedinUrl: LINKEDIN_URL,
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
      "Tell me which part, what you did, and what happened. Please don't send private files; describe them instead.",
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
