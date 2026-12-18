import { Link, Navigate } from 'react-router-dom';
import { ShieldCheck, Search, Layers, ArrowRight, GraduationCap } from 'lucide-react';
import { useSession } from '@/lib/store';
import { ButtonLink, Badge } from '@/components/ui';

/**
 * Public landing page.
 *
 * Deliberately short: no fabricated statistics, no decorative panels, no long
 * welcome banner. It explains what the site does and gets out of the way.
 */
export function LandingPage() {
  const user = useSession((s) => s.user);
  if (user) return <Navigate to="/dashboard" replace />;

  return (
    <div className="min-h-full bg-surface">
      <header className="border-b border-line">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4 sm:px-6">
          <span className="flex items-center gap-2 font-semibold tracking-tight text-ink">
            <GraduationCap className="h-5 w-5 text-accent" aria-hidden="true" />
            StudySphere
          </span>
          <nav className="flex items-center gap-2" aria-label="Account">
            <Link to="/login" className="rounded-md px-3 py-2 text-sm font-medium text-ink-muted hover:text-ink">Sign in</Link>
            <ButtonLink to="/register" size="sm">Create account</ButtonLink>
          </nav>
        </div>
      </header>

      <main>
        <section className="mx-auto max-w-5xl px-4 py-14 sm:px-6 sm:py-20">
          <div className="max-w-2xl">
            <h1 className="text-3xl font-semibold leading-tight tracking-tight text-ink sm:text-4xl">
              Find the unit you need, before the exam.
            </h1>
            <p className="mt-4 text-lg leading-relaxed text-ink-muted">
              Notes, short notes, previous year questions and solved questions, filed by
              year, branch, semester, subject and unit. Reviewed material carries a
              Senior Verified mark.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <ButtonLink to="/register" size="lg">
                Get started
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </ButtonLink>
              <ButtonLink to="/login" size="lg" variant="secondary">Sign in</ButtonLink>
            </div>
          </div>
        </section>

        <section className="border-y border-line bg-surface">
          <div className="mx-auto grid max-w-5xl gap-px bg-line sm:grid-cols-3">
            <Feature
              Icon={Layers}
              title="Every unit exists already"
              body="Subjects and their units are set up from the syllabus, so Unit 4 has a page whether or not anyone has uploaded to it yet."
            />
            <Feature
              Icon={Search}
              title="Search the way you talk"
              body="“DSA Unit 4” and “OS short notes” both work. Abbreviations, unit numbers and category words are understood."
            />
            <Feature
              Icon={ShieldCheck}
              title="Reviewed, not just uploaded"
              body="A Senior Verifier checks a submission before it carries a badge. Change the file afterwards and the badge is withdrawn."
              verified
            />
          </div>
        </section>

        <section className="mx-auto max-w-5xl px-4 py-16 sm:px-6">
          <h2 className="text-xl font-semibold tracking-tight text-ink">How a submission works</h2>
          <ol className="mt-6 space-y-4">
            {[
              ['Upload', 'Pick your year, branch, semester, subject, unit and one of four categories, then attach a PDF, Word or PowerPoint file.'],
              ['Review', 'A Senior Verifier opens the document and either verifies it, asks for changes, or rejects it with a reason.'],
              ['Published', 'Verified material shows the badge, with the reviewer and date. Anything you change afterwards goes back for a fresh look.'],
            ].map(([title, body], index) => (
              <li key={title} className="flex gap-4">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent-soft text-sm font-semibold text-accent">
                  {index + 1}
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-ink">{title}</p>
                  <p className="mt-0.5 text-sm text-ink-muted">{body}</p>
                </div>
              </li>
            ))}
          </ol>

          <div className="mt-10 rounded-lg border-1.5 border-line bg-surface-sunken p-5">
            <p className="text-sm font-medium text-ink">Are you a Senior Verifier?</p>
            <p className="mt-1 text-sm text-ink-muted">
              Senior accounts are created by an administrator and cannot be requested here.
              If you have one, use the separate portal.
            </p>
            <ButtonLink to="/senior/login" variant="secondary" size="sm" className="mt-3">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              Senior Verifier sign-in
            </ButtonLink>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto max-w-5xl px-4 py-6 text-xs text-ink-faint sm:px-6">
          <p>Uploading does not grant a badge. Automated checks cover completeness only, never academic accuracy.</p>
        </div>
      </footer>
    </div>
  );
}

function Feature({ Icon, title, body, verified }: { Icon: typeof Search; title: string; body: string; verified?: boolean }) {
  return (
    <div className="bg-surface p-6">
      <span className={verified ? 'text-verified' : 'text-accent'} aria-hidden="true">
        <Icon className="h-5 w-5" />
      </span>
      <h3 className="mt-3 text-sm font-semibold text-ink">{title}</h3>
      <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{body}</p>
      {verified && (
        <p className="mt-3">
          <Badge tone="verified">emerald means verified, nothing else</Badge>
        </p>
      )}
    </div>
  );
}
