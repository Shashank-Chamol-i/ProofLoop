import type { Verdict } from '../types';

export type BackdropMood = Verdict | 'RUNNING' | 'IDLE';

function moodColors(mood: BackdropMood): { primary: string; secondary: string } {
  switch (mood) {
    case 'VERIFIED':
      return { primary: 'rgba(16, 185, 129, 0.20)', secondary: 'rgba(34, 211, 238, 0.12)' };
    case 'REFUTED':
      return { primary: 'rgba(244, 63, 94, 0.20)', secondary: 'rgba(251, 146, 60, 0.11)' };
    case 'PARTIAL':
      return { primary: 'rgba(245, 158, 11, 0.18)', secondary: 'rgba(56, 189, 248, 0.12)' };
    case 'RUNNING':
      return { primary: 'rgba(34, 211, 238, 0.22)', secondary: 'rgba(99, 102, 241, 0.18)' };
    case 'UNVERIFIED':
      return { primary: 'rgba(148, 163, 184, 0.14)', secondary: 'rgba(56, 189, 248, 0.09)' };
    default:
      return { primary: 'rgba(34, 211, 238, 0.14)', secondary: 'rgba(16, 185, 129, 0.10)' };
  }
}

export default function AmbientBackdrop({ mood }: { mood: BackdropMood }) {
  const { primary, secondary } = moodColors(mood);

  return (
    <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-[#06080d]">
      <div className="bg-grid-dots absolute inset-0 opacity-60 [mask-image:radial-gradient(ellipse_at_top,black_30%,transparent_80%)]" />

      <div
        className="anim-float absolute -left-24 -top-28 h-[520px] w-[520px] rounded-full blur-[120px] transition-colors duration-1000"
        style={{ background: primary }}
      />
      <div
        className="anim-float absolute -right-24 top-20 h-[440px] w-[440px] rounded-full blur-[120px] transition-colors duration-1000"
        style={{ background: secondary, animationDelay: '-4s' }}
      />

      {mood === 'RUNNING' && (
        <div
          className="anim-scan-sweep absolute inset-x-0 h-28"
          style={{
            background:
              'linear-gradient(180deg, transparent 0%, rgba(34,211,238,0.08) 50%, transparent 100%)',
          }}
        />
      )}
    </div>
  );
}