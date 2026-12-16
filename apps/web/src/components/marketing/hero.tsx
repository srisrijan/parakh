import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { ThemeToggle } from '@/components/theme-toggle';
import { WordsPullUp } from './words-pull-up';

// The background video from the 21st.dev "Prisma hero" sample, used as-is.
const HERO_VIDEO =
  'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260405_170732_8a9ccda6-5cff-4628-b164-059c500a2b41.mp4';

const NAV = [
  { href: '#bank', label: 'Question bank' },
  { href: '#exams', label: 'Exams' },
  { href: '#results', label: 'Results' },
];

/**
 * Landing hero. Layout adapted from the 21st.dev "Prisma hero": a framed panel,
 * a nav tab notched into its top edge, and an oversized display word at the
 * bottom-left with the pitch beside it, over the sample's background video.
 * Text on the video uses the night tokens in both themes (`.on-media`), since
 * the footage is dark.
 */
export function Hero({ account }: { account: { href: string } | null }) {
  return (
    <section className="p-2 sm:p-3">
      <div className="relative isolate flex min-h-[calc(100dvh-1rem)] flex-col justify-end overflow-hidden rounded-2xl bg-muted [contain:paint] sm:min-h-[calc(100dvh-1.5rem)] md:rounded-[2rem]">
        <video
          autoPlay
          loop
          muted
          playsInline
          preload="auto"
          aria-hidden
          className="absolute inset-0 -z-10 h-full w-full object-cover"
          src={HERO_VIDEO}
        />
        <div className="hero-grain pointer-events-none absolute inset-0 -z-10 opacity-70 mix-blend-overlay" aria-hidden />
        <div className="on-media pointer-events-none absolute inset-0 -z-10 bg-gradient-to-b from-background/30 via-transparent to-background/60" aria-hidden />

        {/* The tab takes the page colour, so it reads as cut out of the panel. */}
        <nav aria-label="Primary" className="absolute top-0 left-1/2 z-20 -translate-x-1/2">
          <div className="flex items-center gap-1 rounded-b-2xl bg-background px-2 pb-1.5 sm:gap-2 md:rounded-b-3xl md:px-4">
            {NAV.map((item) => (
              <a key={item.href} href={item.href} className="hidden rounded-md px-2.5 py-2 text-sm whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground sm:block md:px-4">
                {item.label}
              </a>
            ))}
            <Link
              href={account ? account.href : '/login'}
              className="rounded-md px-2.5 py-2 text-sm font-medium whitespace-nowrap transition-colors hover:bg-accent md:px-4"
            >
              {account ? 'Open Parakh' : 'Sign in'}
            </Link>
          </div>
        </nav>

        <ThemeToggle className="absolute top-3 right-3 z-20 bg-background/70 backdrop-blur sm:top-4 sm:right-4" />

        <div className="on-media grid grid-cols-12 items-end gap-x-4 gap-y-6 px-4 pt-24 pb-6 sm:px-6 md:px-10 lg:pb-10">
          <p className="font-display col-span-12 -mb-[0.06em] text-[25vw] leading-[0.8] font-normal tracking-[-0.06em] lg:col-span-8 lg:text-[17vw]">
            <WordsPullUp text="Parakh" footnote="*" />
          </p>

          <div className="col-span-12 flex max-w-md flex-col gap-5 lg:col-span-4 lg:pb-3">
            <h1 className="pull-up font-display text-3xl leading-[1.05] font-normal tracking-tight sm:text-4xl" style={{ animationDelay: '0.35s' }}>
              Stop writing question papers at 11pm.
            </h1>
            <p className="pull-up text-[15px] leading-snug text-muted-foreground sm:text-base" style={{ animationDelay: '0.5s' }}>
              Keep your questions in one bank, assemble a paper in minutes, and run it as a real exam — a timer the server
              holds, answers saved as students go, and objective questions marked on submit.
            </p>
            <div className="pull-up flex flex-wrap items-center gap-x-5 gap-y-3" style={{ animationDelay: '0.65s' }}>
              <Link
                href="/signup?role=teacher"
                className="group inline-flex h-12 items-center gap-3 rounded-full bg-primary pr-1.5 pl-6 text-base font-medium text-primary-foreground transition-[gap] hover:gap-4"
              >
                I teach
                <span className="grid size-9 place-items-center rounded-full bg-primary-foreground text-primary transition-transform group-hover:scale-110">
                  <ArrowRight className="size-4" aria-hidden />
                </span>
              </Link>
              <Link href="/signup" className="rounded-md py-2 text-base font-medium underline-offset-4 hover:underline">
                I&rsquo;m a student
              </Link>
            </div>
            <p className="pull-up text-sm text-muted-foreground" style={{ animationDelay: '0.8s' }}>
              * <span lang="hi">परख</span> — to assess, to appraise
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
