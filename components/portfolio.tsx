import Image from "next/image";
import { Playground } from "@/components/playground";
import { ThemeToggle } from "@/components/theme-toggle";
import { Section, TypedSequence } from "@/components/typed";
import {
  connections,
  ghostTyper,
  interests,
  journey,
  profile,
  projects,
  projectsIntro,
  stackblitz,
  type Entry,
  type LinkItem,
} from "@/lib/content";

const linkClass =
  "text-term-link underline-offset-4 transition-colors hover:text-term-accent hover:underline";

function ExternalLink({ label, href }: LinkItem) {
  const external = href.startsWith("http");
  return (
    <a
      href={href}
      className={linkClass}
      {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
    >
      {label}
    </a>
  );
}

function EntryBlock({ entry }: { entry: Entry }) {
  return (
    <div>
      <h3 className="text-term-accent">▶ {entry.title}</h3>
      {entry.paragraphs.map((paragraph) => (
        <p key={paragraph} className="mt-2 leading-relaxed">
          {paragraph}
        </p>
      ))}
      {entry.points && (
        <ul className="mt-3 space-y-2">
          {entry.points.map((point) => (
            <li key={point.label} className="flex gap-2 leading-relaxed">
              <span className="text-term-faint" aria-hidden="true">
                -
              </span>
              <span>
                <span className="text-term-strong">{point.label}:</span> {point.text}
              </span>
            </li>
          ))}
        </ul>
      )}
      {entry.closing && <p className="mt-3 leading-relaxed">{entry.closing}</p>}
      {entry.links && (
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
          {entry.links.map((link) => (
            <ExternalLink key={link.href} {...link} />
          ))}
        </div>
      )}
    </div>
  );
}

function EntryList({ entries }: { entries: Entry[] }) {
  return (
    <div className="space-y-4 border-l-2 border-term-border pl-2 sm:pl-4">
      {entries.map((entry, i) => (
        <div key={entry.title} className="space-y-4">
          {i > 0 && (
            <div className="text-term-border" aria-hidden="true">
              --------------------
            </div>
          )}
          <EntryBlock entry={entry} />
        </div>
      ))}
    </div>
  );
}

const SECTION_COUNT = 10;

export function Portfolio() {
  return (
    <div className="min-h-screen px-2 pb-4 text-sm sm:px-4 sm:text-base">
      <div className="mx-auto max-w-4xl">
        <header className="sticky top-0 z-10 flex items-center gap-2 rounded-b-none border border-term-border bg-term-chrome p-3 sm:rounded-t-lg">
          <div className="flex gap-2" aria-hidden="true">
            <div className="h-3 w-3 rounded-full bg-[#ff5f56]" />
            <div className="h-3 w-3 rounded-full bg-[#ffbd2e]" />
            <div className="h-3 w-3 rounded-full bg-[#27c93f]" />
          </div>
          <span className="ml-2 hidden text-sm text-term-muted sm:inline">thomas@portfolio:~$</span>
          <ThemeToggle />
        </header>

        <main className="rounded-b-lg border-x border-b border-term-border bg-term-bg p-3 sm:p-6">
          <TypedSequence count={SECTION_COUNT}>
            <Section index={0} command="whoami">
              <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-center">
                <Image
                  src={profile.avatar}
                  alt={profile.name}
                  width={96}
                  height={96}
                  preload
                  className="h-20 w-20 rounded-md border border-term-border object-cover sm:h-24 sm:w-24"
                />
                <div className="space-y-2">
                  <h1>
                    <span className="text-term-accent">NAME:</span> {profile.name}
                  </h1>
                  <div>
                    <span className="text-term-accent">ROLE:</span> {profile.role}
                  </div>
                  <div>
                    <span className="text-term-accent">FOCUS:</span> {profile.focus}
                  </div>
                  <div>
                    <span className="text-term-accent">STATUS:</span> {profile.status}
                  </div>
                </div>
              </div>
            </Section>

            <Section index={1} command="cat README.md">
              <p className="leading-relaxed">{profile.intro}</p>
            </Section>

            <Section index={2} command="ls connections/">
              <div className="space-y-1">
                {connections.map((link) => (
                  <div key={link.href}>
                    <ExternalLink {...link} />
                  </div>
                ))}
              </div>
            </Section>

            <Section index={3} command="pwd">
              <div className="text-term-accent">/home/thomas/location</div>
              <div className="mt-1">{profile.location}</div>
            </Section>

            <Section index={4} command="cat work/stackblitz.md">
              <EntryList entries={stackblitz} />
            </Section>

            <Section index={5} command="cat projects/ghost-typer.md">
              <EntryList entries={[ghostTyper]} />
            </Section>

            <Section index={6} command="cat life/journey.txt">
              <EntryList entries={journey} />
            </Section>

            <Section index={7} command="ls projects/">
              <p className="leading-relaxed">{projectsIntro}</p>
              <div className="mt-2 space-y-1">
                {projects.map(({ name, description, href }) => (
                  <div key={name}>
                    <ExternalLink
                      label={`${name}/`}
                      href={href ?? `https://github.com/tmickleydoyle/${name}`}
                    />
                    <span className="text-term-muted"> - {description}</span>
                  </div>
                ))}
              </div>
            </Section>

            <Section index={8} command="cat life/interests.txt">
              <EntryList entries={interests} />
            </Section>

            <Section index={9} command="./ghost-typer">
              {/* Set at build time: the analyst answers only when a key is configured.
                  Only this yes/no reaches the browser, never the keys. */}
              <Playground
                agentEnabled={Boolean(process.env.OLLAMA_API_KEY || process.env.DEEPSEEK_API_KEY)}
              />
            </Section>
          </TypedSequence>
        </main>
      </div>
    </div>
  );
}
