/**
 * Copy shared by the landing page and the tool.
 *
 * Kept in one module deliberately: the moment these are copy-pasted into two
 * routes, the landing starts promising something the app no longer does.
 */

export const STEPS = [
  {
    title: "Describe it once",
    body: "Topic, language, tone, who it's for. Two sentences is enough.",
  },
  {
    title: "Approve the outline",
    body: "Rewrite headings, reorder sections, cut what you don't want. The article is written against this, not around it.",
  },
  {
    title: "Watch it get written",
    body: "Streamed section by section. Rewrite any single section without touching the rest.",
  },
] as const;

export const FEATURES = [
  {
    title: "Vietnamese and English",
    body: "Full articles in either, not a translation layer bolted on afterwards.",
  },
  {
    title: "Outline you control",
    body: "Edit headings, reorder sections, delete what you don't want — before anything is written.",
  },
  {
    title: "Rewrite one section",
    body: "Unhappy with part three? Regenerate part three. The rest stays exactly as it was.",
  },
  {
    title: "SEO metadata",
    body: "Meta title, description, slug and keywords generated from the finished article.",
  },
  {
    title: "Markdown or HTML",
    body: "Copy it, download it as .md, or export a styled .html file. No lock-in.",
  },
  {
    title: "Saved drafts",
    body: "Come back to anything you've written. Sign in and they follow you across devices.",
  },
] as const;

export const PERSONAS = [
  {
    title: "Solo founders",
    body: "You know your product better than any writer would. You just don't have three hours for a blog post.",
  },
  {
    title: "Agencies",
    body: "First drafts for ten clients in the time one used to take, each in the client's own structure.",
  },
  {
    title: "In-house marketers",
    body: "A content calendar you can actually keep up with, and outlines your editor can approve before work starts.",
  },
] as const;

export const FAQ = [
  {
    question: "Which model writes the article?",
    answer:
      "Whichever the deployment is configured for — OpenAI or Anthropic. Outlines and metadata run on a smaller, faster model; the prose runs on the better one. That split is why it's free to try.",
  },
  {
    question: "Is my content used for training?",
    answer:
      "No. Your topic and article are sent to the model provider to generate the response and nothing else. Nothing is used to train anything here.",
  },
  {
    question: "Can I publish what it writes?",
    answer:
      "Yes, it's yours. Read it first — it's a strong first draft, not a finished piece, and anything factual needs checking.",
  },
  {
    question: "What does it cost?",
    answer:
      "Free while in beta. Anonymous visitors get a few articles a day; signing in raises the limit and saves your drafts.",
  },
  {
    question: "What happens to my drafts?",
    answer:
      "Anonymous drafts stay in your own browser. If you sign in, they move to your account and only you can read them.",
  },
] as const;
