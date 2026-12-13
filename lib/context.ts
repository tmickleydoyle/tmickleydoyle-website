// Builds the chat's context: the page itself, extra background notes, and
// Thomas's recent public GitHub activity.

import { ASSISTANT_NOTES } from "@/lib/assistant-notes";
import { siteContentAsText } from "@/lib/content";

type GitHubRepo = {
  name: string;
  description: string | null;
  language: string | null;
  stargazers_count: number;
  fork: boolean;
  topics?: string[];
};

async function getGitHubContext(username: string): Promise<string> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }

  try {
    // Public repos only. Cached by Next for 10 minutes to stay under rate limits.
    const res = await fetch(
      `https://api.github.com/users/${username}/repos?sort=pushed&per_page=12`,
      { headers, next: { revalidate: 600 } }
    );
    if (!res.ok) throw new Error(`GitHub API ${res.status}`);
    const repos = (await res.json()) as GitHubRepo[];

    const lines = repos
      .filter((r) => !r.fork)
      .slice(0, 8)
      .map((r) => {
        const language = r.language ? ` (${r.language})` : "";
        const stars = r.stargazers_count ? ` ★${r.stargazers_count}` : "";
        const topics = r.topics?.length ? ` [${r.topics.slice(0, 5).join(", ")}]` : "";
        return `- ${r.name}${language}${stars}: ${r.description ?? "no description"}${topics}`;
      });

    return ["RECENTLY ACTIVE PUBLIC REPOS (github.com/tmickleydoyle):", ...lines].join("\n");
  } catch {
    return "RECENTLY ACTIVE PUBLIC REPOS: unavailable right now. Use the project list above.";
  }
}

export async function buildAssistantContext(): Promise<string> {
  return [
    siteContentAsText(),
    ASSISTANT_NOTES,
    await getGitHubContext("tmickleydoyle"),
  ].join("\n\n");
}
