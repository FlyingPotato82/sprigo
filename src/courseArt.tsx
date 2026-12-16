// Course picker illustrations: the flag in the back, a well-known landmark in front. Hand-drawn SVG, 160×90.
import type { ReactNode } from "react";

const v3 = (a: string, b: string, c: string) => <><rect width="54" height="90" fill={a} /><rect x="54" width="52" height="90" fill={b} /><rect x="106" width="54" height="90" fill={c} /></>;
const h3 = (a: string, b: string, c: string) => <><rect width="160" height="30" fill={a} /><rect y="30" width="160" height="30" fill={b} /><rect y="60" width="160" height="30" fill={c} /></>;

const FLAGS: Record<string, ReactNode> = {
  de: h3("#2b2b2b", "#d64541", "#f2c230"),
  fr: v3("#2a4d8f", "#ece5d8", "#d64541"),
  it: v3("#3f9a5a", "#ece5d8", "#d64541"),
  ro: v3("#2a4d8f", "#f2c230", "#d64541"),
  nl: h3("#c8342b", "#ece5d8", "#2a4d8f"),
  hu: h3("#c8342b", "#ece5d8", "#3f9a5a"),
  ru: h3("#ece5d8", "#2a4d8f", "#d64541"),
  // fa: the takbir bands are hinted with dashes, the emblem is a simple red tulip-like mark
  fa: <>{h3("#3f9a5a", "#ece5d8", "#d64541")}<path d="M0 29H160M0 61H160" stroke="#ece5d8" strokeWidth="2" strokeDasharray="4 3" /><path d="M80 36C74 40 73 48 78 53M80 36C86 40 87 48 82 53M80 36V55M74 55H86" fill="none" stroke="#d64541" strokeWidth="2.5" strokeLinecap="round" /></>,
  // es: simplified coat of arms on the hoist side, as on the real flag
  es: <><rect width="160" height="90" fill="#c8342b" /><rect y="22" width="160" height="46" fill="#f2c230" /><path d="M34 34H50V50Q42 58 34 50Z" fill="#c8342b" stroke="#a0281f" strokeWidth="1.5" /><rect x="36" y="30" width="12" height="4" rx="1" fill="#e0a000" /><rect x="28" y="34" width="3" height="20" fill="#ece5d8" /><rect x="53" y="34" width="3" height="20" fill="#ece5d8" /></>,
  // pt: armillary sphere (yellow ring) with the red/white shield
  pt: <><rect width="160" height="90" fill="#d64541" /><rect width="64" height="90" fill="#3f9a5a" /><circle cx="64" cy="45" r="15" fill="none" stroke="#f2c230" strokeWidth="4" /><path d="M64 45m-15 0h30" stroke="#f2c230" strokeWidth="2" /><path d="M56 36H72V50Q64 58 56 50Z" fill="#d64541" stroke="#ece5d8" strokeWidth="2.5" /><path d="M60 41H68M60 46H68" stroke="#ece5d8" strokeWidth="2" /></>,
  // tr: crescent and star (TS 2.3 proportions scaled to a 90px height)
  tr: <><rect width="160" height="90" fill="#d64541" /><circle cx="45" cy="45" r="22.5" fill="#ece5d8" /><circle cx="50.6" cy="45" r="18" fill="#d64541" /><path d="M65 45L72.6 42.5L72.6 34.5L77.3 41L84.9 38.5L80.2 45L84.9 51.5L77.3 49L72.6 55.5L72.6 47.5Z" fill="#ece5d8" /></>,
  en: <><rect width="160" height="90" fill="#2a4d8f" /><path d="M0 0L160 90M160 0L0 90" stroke="#ece5d8" strokeWidth="16" /><path d="M0 0L160 90M160 0L0 90" stroke="#d64541" strokeWidth="5" /><path d="M80 0V90M0 45H160" stroke="#ece5d8" strokeWidth="24" /><path d="M80 0V90M0 45H160" stroke="#d64541" strokeWidth="13" /></>,
};

const MARKS: Record<string, ReactNode> = {
  // Brandenburg Gate
  de: <><rect x="44" y="30" width="72" height="10" /><rect x="50" y="22" width="60" height="8" /><rect x="72" y="14" width="16" height="8" /><rect x="48" y="40" width="6" height="36" /><rect x="62" y="40" width="6" height="36" /><rect x="76" y="40" width="8" height="36" /><rect x="92" y="40" width="6" height="36" /><rect x="106" y="40" width="6" height="36" /><rect x="40" y="76" width="80" height="6" /></>,
  // Big Ben
  en: <><rect x="68" y="30" width="24" height="54" /><rect x="66" y="24" width="28" height="8" /><path d="M68 24L80 4L92 24Z" /><circle cx="80" cy="44" r="8" /><path d="M80 44V39M80 44H84M74 60H86M74 70H86" /></>,
  // Sagrada Família
  es: <><path d="M54 84V40L60 14L66 40V84Z" /><path d="M66 84V34L73 6L80 34V84Z" /><path d="M80 84V34L87 6L94 34V84Z" /><path d="M94 84V40L100 14L106 40V84Z" /><path d="M60 84V66Q80 52 100 66V84Z" /><circle cx="73" cy="44" r="2" /><circle cx="87" cy="44" r="2" /></>,
  // Eiffel Tower
  fr: <><path d="M78 6H82L84 30L90 54L100 84H88Q80 66 72 84H60L70 54L76 30Z" /><path d="M72 30H88M66 54H94M80 2V6" /></>,
  // Leaning Tower of Pisa
  it: <g transform="rotate(6 80 84)"><rect x="68" y="14" width="24" height="10" rx="2" /><rect x="66" y="24" width="28" height="12" /><rect x="66" y="36" width="28" height="12" /><rect x="66" y="48" width="28" height="12" /><rect x="66" y="60" width="28" height="12" /><rect x="64" y="72" width="32" height="12" /><path d="M72 30V32M80 30V32M88 30V32M72 42V44M80 42V44M88 42V44M72 54V56M80 54V56M88 54V56M72 66V68M80 66V68M88 66V68" /></g>,
  // Windmill
  nl: <><path d="M70 84L72 40H88L90 84Z" /><path d="M68 40L80 26L92 40Z" /><rect x="76" y="70" width="8" height="14" /><g transform="rotate(20 80 32)"><rect x="78" y="0" width="4" height="64" /><rect x="48" y="30" width="64" height="4" /><rect x="82" y="4" width="10" height="24" /><rect x="68" y="36" width="10" height="24" /><rect x="52" y="20" width="24" height="10" /><rect x="84" y="34" width="24" height="10" /></g><circle cx="80" cy="32" r="3" /></>,
  // Hungarian Parliament
  hu: <><rect x="30" y="52" width="100" height="32" /><path d="M64 52V40Q80 22 96 40V52Z" /><path d="M80 26V12" /><path d="M76 16L80 8L84 16Z" /><path d="M30 52V38L36 30L42 38V52M118 52V38L124 30L130 38V52" /><path d="M40 62V74M52 62V74M64 62V74M96 62V74M108 62V74M120 62V74" /><rect x="74" y="66" width="12" height="18" /></>,
  // Bran Castle
  ro: <><path d="M44 84V50H76V84Z" /><path d="M42 50L60 32L78 50Z" /><path d="M76 84V40H100V84Z" /><path d="M74 40L88 18L102 40Z" /><path d="M100 84V58H118V84Z" /><path d="M98 58L109 46L120 58Z" /><rect x="56" y="58" width="8" height="10" /><rect x="84" y="48" width="8" height="10" /><rect x="84" y="70" width="8" height="14" /><path d="M36 84H126" /></>,
  // Belém Tower
  pt: <><rect x="62" y="58" width="44" height="26" /><rect x="68" y="22" width="28" height="36" /><rect x="72" y="14" width="20" height="8" /><path d="M74 14L82 6L90 14Z" /><path d="M62 58L60 54H108L106 58" /><rect x="77" y="30" width="10" height="12" rx="5" /><rect x="74" y="66" width="20" height="18" rx="10" /></>,
  // Azadi Tower
  fa: <><path d="M48 84Q58 52 72 30L76 14H84L88 30Q102 52 112 84H96Q90 62 80 54Q70 62 64 84Z" /><path d="M72 30H88M76 14V30M84 14V30" /></>,
  // Saint Basil's Cathedral
  ru: <><rect x="64" y="44" width="32" height="40" /><path d="M66 44Q62 32 80 20Q98 32 94 44Z" /><path d="M80 20V10" /><rect x="40" y="58" width="20" height="26" /><path d="M41 58Q36 48 50 40Q64 48 59 58Z" /><rect x="100" y="58" width="20" height="26" /><path d="M101 58Q96 48 110 40Q124 48 119 58Z" /><path d="M70 54H90M70 64H90" /><rect x="74" y="70" width="12" height="14" rx="6" /></>,
  // Galata Tower
  tr: <><path d="M68 84V36H92V84Z" /><path d="M64 36H96V30H64Z" /><path d="M66 30L80 6L94 30Z" /><rect x="72" y="42" width="6" height="8" rx="3" /><rect x="82" y="42" width="6" height="8" rx="3" /><path d="M68 58H92" /><rect x="76" y="70" width="8" height="14" rx="4" /><path d="M54 84H106" /></>,
};

/** The picture at the top of a course card; falls back to the emoji flag for a course without art. */
export function CourseArt({ iso, flag }: { iso: string; flag?: string }) {
  const bg = FLAGS[iso];
  if (!bg) return <div className="course-art course-art-plain" aria-hidden="true">{flag ?? iso.toUpperCase()}</div>;
  return (
    <svg className="course-art" viewBox="0 0 160 90" aria-hidden="true" focusable="false">
      {/* on card hover the flag zooms in, and the veil and landmark fade out (styles.css .course-card:hover) */}
      <g className="course-art-flag">{bg}</g>
      <rect className="course-art-veil" width="160" height="90" fill="#fffdf8" opacity=".28" />
      {/* landmark sits on the right, a bit smaller, so the flag's middle (emblems, crosses) stays visible */}
      <g className="course-art-mark"><g transform="translate(48 17) scale(.8)" fill="#fffdf8" stroke="#2e2a24" strokeWidth="2.5" strokeLinejoin="round">{MARKS[iso]}</g></g>
    </svg>
  );
}
