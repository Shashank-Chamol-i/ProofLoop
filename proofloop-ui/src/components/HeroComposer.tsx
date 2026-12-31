import {
  ArrowRight,
  CheckCircle2,
  Command,
  Loader2,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  XCircle,
  Zap,
} from 'lucide-react';

interface PresetScenario {
  id: string;
  tag: string;
  title: string;
  expected: string;
  tone: 'emerald' | 'rose' | 'cyan' | 'amber';
  text: string;
}

const SCENARIOS: PresetScenario[] = [
  {
    id: 'crypto-cve',
    tag: 'MARKETS + SECURITY',
    title: 'Bitcoin + Log4j 2.14.1 CVE',
    expected: 'CoinGecko + OSV + Quirks',
    tone: 'emerald',
    text: 'Bitcoin is trading above $10,000, and org.apache.logging.log4j:log4j-core version 2.14.1 on Maven has known security vulnerabilities.',
  },
  {
    id: 'false-test',
    tag: 'CONTRADICTION TEST',
    title: 'Deliberately False Claim',
    expected: 'Triggers REFUTED Stamp',
    tone: 'rose',
    text: 'Bitcoin trades below $1,000, and org.apache.logging.log4j:log4j-core version 2.14.1 on Maven has zero known security vulnerabilities.',
  },
  {
    id: 'dev-npm',
    tag: 'DEV + OPEN SOURCE',
    title: 'Spring Boot + Lodash 4.17.15',
    expected: 'GitHub + OSV Advisory Check',
    tone: 'cyan',
    text: 'The spring-projects/spring-boot GitHub repository is actively maintained, and npm package lodash version 4.17.15 has known security vulnerabilities.',
  },
  {
    id: 'vague-guard',
    tag: 'HALLUCINATION GUARD',
    title: 'Vague Unnamed Startup Rumor',
    expected: 'Refuses Fake Citations',
    tone: 'amber',
    text: 'Please investigate this company. I heard it raised $50 million, its stock increased 20%, and its software has no security vulnerabilities.',
  },
];

function toneClasses(tone: PresetScenario['tone']): string {
  switch (tone) {
    case 'emerald':
      return 'border-emerald-500/25 hover:border-emerald-400/60 hover:bg-emerald-500/[0.06]';
    case 'rose':
      return 'border-rose-500/25 hover:border-rose-400/60 hover:bg-rose-500/[0.06]';
    case 'cyan':
      return 'border-cyan-500/25 hover:border-cyan-400/60 hover:bg-cyan-500/[0.06]';
    case 'amber':
      return 'border-amber-500/25 hover:border-amber-400/60 hover:bg-amber-500/[0.06]';
  }
}

function ToneIcon({ tone }: { tone: PresetScenario['tone'] }) {
  switch (tone) {
    case 'emerald':
      return <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />;
    case 'rose':
      return <XCircle className="h-3.5 w-3.5 text-rose-400" />;
    case 'cyan':
      return <Zap className="h-3.5 w-3.5 text-cyan-400" />;
    case 'amber':
      return <ShieldAlert className="h-3.5 w-3.5 text-amber-400" />;
  }
}

interface HeroComposerProps {
  claimInput: string;
  onChangeClaim: (val: string) => void;
  onSubmit: (claimOverride?: string) => void;
  isStreaming: boolean;
  isCompact: boolean;
}

export default function HeroComposer({
  claimInput,
  onChangeClaim,
  onSubmit,
  isStreaming,
  isCompact,
}: HeroComposerProps) {
  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !isStreaming && claimInput.trim()) {
      e.preventDefault();
      onSubmit();
    }
  }

  if (isCompact) {
    return (
      <section className="anim-enter surface-glass rounded-2xl p-3 sm:p-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit();
          }}
          className="flex flex-col gap-3 sm:flex-row sm:items-center"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={claimInput}
              onChange={(e) => onChangeClaim(e.target.value)}
              placeholder="Enter another claim, ticker, repo, or package to investigate..."
              className="w-full rounded-xl border border-white/10 bg-black/40 py-2.5 pl-10 pr-4 text-sm text-white placeholder-zinc-500 outline-none transition focus:border-cyan-400/60 focus:ring-2 focus:ring-cyan-400/20"
            />
          </div>
          <button
            type="submit"
            disabled={isStreaming || !claimInput.trim()}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 px-5 py-2.5 text-sm font-semibold text-zinc-950 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isStreaming ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Scanning…
              </>
            ) : (
              <>
                Investigate
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </form>
      </section>
    );
  }

  return (
    <section className="anim-enter mx-auto max-w-4xl py-8 sm:py-14">
      <div className="text-center">
        <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-cyan-400/30 bg-cyan-500/10 px-3.5 py-1 font-mono text-[11px] font-medium text-cyan-200">
          <Sparkles className="h-3.5 w-3.5" />
          Self-Healing API Router · Powered by Produck MCP
        </div>

        <h1 className="mx-auto max-w-3xl text-3xl font-bold leading-[1.12] tracking-tight text-white sm:text-5xl">
          Drop any claim. Watch live APIs{' '}
          <span className="bg-gradient-to-r from-cyan-300 via-emerald-300 to-teal-200 bg-clip-text text-transparent">
            prove or shatter it.
          </span>
        </h1>

        <p className="mx-auto mt-4 max-w-2xl text-sm leading-relaxed text-zinc-400 sm:text-base">
          ProofLoop splits messy rumors into atomic statements, dynamically discovers APIs across
          55+ services, recovers from <span className="font-mono text-zinc-200">4xx</span> quirks
          live, and strips every hallucinated URL before stamping a verdict.
        </p>
      </div>

      {/* Main glowing composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
        className="surface-glass mt-9 rounded-3xl p-4 sm:p-5"
      >
        <textarea
          rows={3}
          value={claimInput}
          onChange={(e) => onChangeClaim(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Example: Bitcoin is trading above $10,000, and log4j-core 2.14.1 on Maven has known CVEs..."
          className="w-full resize-none rounded-2xl border border-white/[0.08] bg-black/50 p-4 text-[15px] leading-relaxed text-white placeholder-zinc-500 outline-none transition focus:border-cyan-400/50 focus:ring-2 focus:ring-cyan-400/15"
        />

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 font-mono text-[11px] text-zinc-500">
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400/80" />
              URL Guard Active
            </span>
            <span className="hidden items-center gap-1 sm:inline-flex">
              <Command className="h-3 w-3" />+ Enter
            </span>
          </div>

          <button
            type="submit"
            disabled={isStreaming || !claimInput.trim()}
            className="group relative inline-flex items-center gap-2 overflow-hidden rounded-2xl bg-gradient-to-r from-cyan-400 via-teal-300 to-emerald-400 px-6 py-3 text-sm font-bold text-zinc-950 shadow-[0_0_32px_rgba(34,211,238,0.28)] transition hover:scale-[1.02] hover:shadow-[0_0_40px_rgba(16,185,129,0.38)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isStreaming ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Launching Pipeline…
              </>
            ) : (
              <>
                Run Live Verification
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </>
            )}
          </button>
        </div>
      </form>

      {/* Interactive Launch Scenarios */}
      <div className="mt-8">
        <p className="mb-3 text-center font-mono text-[11px] uppercase tracking-[0.18em] text-zinc-500">
          One-Click Live Scenarios
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          {SCENARIOS.map((sc) => (
            <button
              key={sc.id}
              type="button"
              disabled={isStreaming}
              onClick={() => {
                onChangeClaim(sc.text);
                onSubmit(sc.text);
              }}
              className={`spotlight-card group rounded-2xl border bg-[#0c1018]/80 p-4 text-left transition duration-200 hover:-translate-y-0.5 disabled:opacity-50 ${toneClasses(
                sc.tone
              )}`}
              onMouseMove={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`);
                e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`);
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold tracking-wider text-zinc-400">
                  <ToneIcon tone={sc.tone} />
                  {sc.tag}
                </span>
                <span className="font-mono text-[10px] text-zinc-500 transition group-hover:text-cyan-300">
                  Run →
                </span>
              </div>
              <p className="mt-1.5 text-sm font-semibold text-white">{sc.title}</p>
              <p className="mt-0.5 text-xs text-zinc-400">{sc.expected}</p>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}