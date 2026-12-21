import React from "react";

/** Line icons of the scout specialities (SPEC_REPORTS §1.1 block 3): 74 px, one per speciality. */
const dash = { strokeDasharray: "4 4" };
const ICONS: Record<string, React.ReactNode> = {
  Bomber: <><path d="M6 14h62v40M6 14v40M6 27h62M6 40h62M22 14v40M37 14v40M52 14v40" strokeWidth="1" /><circle cx="37" cy="54" r="12" fill="#131312" /><path d="M37 48l5 4-2 6h-6l-2-6z" /></>,
  "Final Pass": <><circle cx="14" cy="58" r="6" /><path d="M20 54C34 40 44 30 60 18" {...dash} /><path d="M50 16l11 1-3 11" /><rect x="50" y="3" width="20" height="9" /></>,
  Crosser: <><path d="M6 6v62h62" /><circle cx="14" cy="60" r="5" /><path d="M16 52C20 18 44 10 62 30" {...dash} /><path d="M62 18v13H49" /></>,
  Shooter: <><rect x="40" y="12" width="28" height="50" /><circle cx="12" cy="37" r="7" /><path d="M22 37h36" {...dash} /><path d="M50 29l9 8-9 8" /></>,
  "Set Piece": <><path d="M12 68V8l28 10-28 11" /><circle cx="48" cy="58" r="9" /><path d="M58 50c8-10 8-22 4-34" {...dash} /></>,
  Metronome: <><path d="M24 8h26l12 58H12z" /><path d="M37 56L56 14M16 48h42" /><circle cx="49" cy="29" r="4" fill="#EDEBE6" /></>,
  Dribbler: <><path d="M8 62c22 0 6-24 28-24s6-24 28-24" {...dash} /><path d="M55 6l10 8-10 8" /><circle cx="24" cy="24" r="6" /><circle cx="50" cy="52" r="6" /></>,
  "Game Changer": <path d="M42 4L14 42h20l-4 28 30-40H40z" />,
  "Arrival Finisher": <><rect x="14" y="6" width="46" height="26" /><path d="M37 68V36" {...dash} /><path d="M28 44l9-10 9 10" /><circle cx="37" cy="18" r="5" /></>,
  "Cross Finisher": <><circle cx="48" cy="18" r="10" /><path d="M8 58c6-26 16-36 28-39" {...dash} /><path d="M36 66l12-22 12 22" /></>,
  "Aerial Balls": <><circle cx="37" cy="16" r="10" /><path d="M20 68V44l-8-14M54 68V44l8-14M20 44h34" /></>,
  Acrobatic: <><path d="M8 66V10h58v56" /><path d="M18 58L50 26M42 24l10 0 0 10" /><circle cx="22" cy="54" r="6" /></>,
  "Field Player": <><rect x="12" y="6" width="50" height="62" /><path d="M24 68V54h26v14M37 54V26" /><path d="M29 34l8-9 8 9" /></>,
  "Penalty Stopper": <><path d="M8 60V14h58v46" /><circle cx="37" cy="58" r="6" /><path d="M24 24l26 26M50 24L24 50" /></>,
  "1v1 Wall": <><circle cx="18" cy="37" r="9" /><circle cx="56" cy="37" r="9" /><path d="M37 8v58" strokeWidth="4" /></>,
  "The Wall": <><rect x="7" y="14" width="60" height="46" /><path d="M7 29h60M7 45h60M27 14v15M47 14v15M17 29v16M37 29v16M57 29v16M27 45v15M47 45v15" /></>,
  Tackling: <><path d="M6 60h62M10 52l30-18 14 6-6 12z" /><circle cx="60" cy="50" r="7" /></>,
  "Defensive Playmaker": <><path d="M37 5l26 9v20c0 17-11 28-26 35C22 62 11 51 11 34V14z" /><path d="M26 44l20-20M36 23h11v11" /></>,
  "Old School Defense": <path d="M37 5l26 9v20c0 17-11 28-26 35C22 62 11 51 11 34V14zM37 5v64M11 32h52" />,
  Positional: <><circle cx="37" cy="37" r="33" /><circle cx="37" cy="37" r="22" strokeDasharray="3 4" /><circle cx="37" cy="37" r="10" /><circle cx="37" cy="37" r="3" fill="#EDEBE6" /><path d="M37 0v14M37 60v14M0 37h14M60 37h14" /></>,
  Regista: <><circle cx="37" cy="58" r="7" /><path d="M32 52L12 18M37 50V12M42 52l20-34" {...dash} /><circle cx="11" cy="14" r="4" /><circle cx="37" cy="8" r="4" /><circle cx="63" cy="14" r="4" /></>,
  "The 10": <><path d="M20 8l-14 12 8 10 6-4v42h34V26l6 4 8-10L54 8c-5 7-29 7-34 0z" /><text x="37" y="52" textAnchor="middle" fontSize="20" fontWeight="700" fill="#EDEBE6" stroke="none">10</text></>,
  Multipositional: <><circle cx="37" cy="37" r="8" /><circle cx="14" cy="14" r="6" /><circle cx="60" cy="14" r="6" /><circle cx="14" cy="60" r="6" /><circle cx="60" cy="60" r="6" /><path d="M31 31L19 19M43 31l12-12M31 43L19 55M43 43l12 12" /></>,
  Flash: <><path d="M34 14h34M24 28h38M34 42h28M20 56h30" {...dash} /><path d="M26 8L8 38h12l-4 24 20-32H22z" /></>,
  Engine: <><circle cx="37" cy="37" r="14" /><circle cx="37" cy="37" r="25" strokeDasharray="10 9.6" strokeWidth="7" /></>,
  "90' Guarantee": <><circle cx="37" cy="40" r="28" /><path d="M37 40V22M37 40l12 8M29 5h16M37 5v7" /></>,
  "Aerial Leader": <><circle cx="37" cy="14" r="9" /><path d="M37 68V32M25 44l12-13 12 13M20 68h34" /></>,
  Electric: <><circle cx="37" cy="37" r="32" /><path d="M41 14L24 41h12l-3 20 17-27H38z" /></>,
};

export const SpecialityIcon = ({ name, size = 74 }: { name: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 74 74" fill="none" stroke="#EDEBE6" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" className="shrink-0" aria-hidden="true">
    {ICONS[name] || <><circle cx="37" cy="37" r="32" /><path d="M37 14l7 15 16 2-12 11 3 16-14-8-14 8 3-16-12-11 16-2z" /></>}
  </svg>
);
