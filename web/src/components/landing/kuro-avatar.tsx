"use client";

import { useId } from "react";
import { KURO_MOODS, type KuroMoodKey } from "./kuro-moods";

export function KuroAvatar({
  mood,
  size = 28,
  className = "",
}: {
  mood: KuroMoodKey;
  size?: number;
  className?: string;
}) {
  const gradId = useId();
  const rim = KURO_MOODS[mood].rim;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={`kuro-svg kuro-mood-${mood} ${className}`.trim()}
    >
      <defs>
        <linearGradient id={gradId} x1="32" y1="8" x2="32" y2="54" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#30385C" />
          <stop offset="100%" stopColor="#191E38" />
        </linearGradient>
      </defs>

      {/* Left & Right cat ears + dome outline */}
      <g stroke={rim} strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M16 30C14.2 18 16.5 10.5 19.2 10.5C22.2 10.5 25.5 16.5 27.2 23Z" />
        <path d="M48 30C49.8 18 47.5 10.5 44.8 10.5C41.8 10.5 38.5 16.5 36.8 23Z" />
        <rect x="11" y="19" width="42" height="33" rx="16.5" />
      </g>

      {/* Body fill */}
      <g fill={`url(#${gradId})`}>
        <path d="M16 30C14.2 18 16.5 10.5 19.2 10.5C22.2 10.5 25.5 16.5 27.2 23Z" />
        <path d="M48 30C49.8 18 47.5 10.5 44.8 10.5C41.8 10.5 38.5 16.5 36.8 23Z" />
        <rect x="11" y="19" width="42" height="33" rx="16.5" />
      </g>

      {/* Inner ear tint */}
      <g fill={rim} fillOpacity="0.34">
        <path d="M18 25L19.4 14.5L24.5 22Z" />
        <path d="M46 25L44.6 14.5L39.5 22Z" />
      </g>

      {/* Subtle top highlight */}
      <path d="M20 22.5C24 19.8 40 19.8 44 22.5" stroke="#FFFFFF" strokeOpacity="0.16" strokeWidth="1.6" strokeLinecap="round" />

      {/* Blush */}
      {(mood === "sleepy" || mood === "focused" || mood === "alert" || mood === "cheering") && (
        <g fill="#FA84A3" fillOpacity={mood === "cheering" ? 0.55 : 0.35}>
          <ellipse cx="19" cy="40" rx="3.4" ry="2" />
          <ellipse cx="45" cy="40" rx="3.4" ry="2" />
        </g>
      )}

      {/* Expressions */}
      {mood === "sleepy" && (
        <g stroke="#F0F5FF" strokeLinecap="round">
          <path d="M19 34C21.5 37.5 24.5 37.5 27 34" strokeWidth="2.4" />
          <path d="M37 34C39.5 37.5 42.5 37.5 45 34" strokeWidth="2.4" />
          <path d="M29 42.5C31 43.8 33 43.8 35 42.5" strokeWidth="1.8" />
          <path className="kuro-zzz" d="M49 14H55L49 20H55" stroke={rim} strokeWidth="2" strokeLinejoin="round" />
        </g>
      )}

      {mood === "focused" && (
        <g>
          <ellipse cx="23" cy="34" rx="3.5" ry="4.5" fill="#F0F5FF" />
          <ellipse cx="23" cy="34.4" rx="1.9" ry="2.5" fill={rim} />
          <circle cx="22.1" cy="32.6" r="0.9" fill="#FFFFFF" />
          <ellipse cx="41" cy="34" rx="3.5" ry="4.5" fill="#F0F5FF" />
          <ellipse cx="41" cy="34.4" rx="1.9" ry="2.5" fill={rim} />
          <circle cx="40.1" cy="32.6" r="0.9" fill="#FFFFFF" />
          <path d="M28.5 41.5C31 44 33 44 35.5 41.5" stroke="#F0F5FF" strokeWidth="1.8" strokeLinecap="round" />
          <path className="kuro-sparkle" d="M52 12L53.4 15.6L57 17L53.4 18.4L52 22L50.6 18.4L47 17L50.6 15.6Z" fill={rim} />
        </g>
      )}

      {mood === "alert" && (
        <g>
          <ellipse cx="23" cy="33.5" rx="3.6" ry="5" fill="#F0F5FF" />
          <ellipse cx="23.9" cy="34" rx="1.9" ry="2.6" fill={rim} />
          <circle cx="22.4" cy="31.8" r="0.9" fill="#FFFFFF" />
          <ellipse cx="41" cy="33.5" rx="3.6" ry="5" fill="#F0F5FF" />
          <ellipse cx="41.9" cy="34" rx="1.9" ry="2.6" fill={rim} />
          <circle cx="40.4" cy="31.8" r="0.9" fill="#FFFFFF" />
          <circle cx="32" cy="42.2" r="2.2" fill="#F0F5FF" />
          <g className="kuro-paw">
            <ellipse cx="55.5" cy="34.5" rx="4.2" ry="5.2" fill="#38426B" stroke={rim} strokeWidth="2" />
            <path d="M51 16C54 17 56.5 19.5 57 22.5" stroke={rim} strokeWidth="2.1" strokeLinecap="round" />
          </g>
        </g>
      )}

      {mood === "cheering" && (
        <g>
          <path d="M19 35.5C21.5 31.5 24.5 31.5 27 35.5" stroke="#F0F5FF" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M37 35.5C39.5 31.5 42.5 31.5 45 35.5" stroke="#F0F5FF" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M26.5 40.5H37.5C36 46 28 46 26.5 40.5Z" fill="#FF7A9E" />
          <path className="kuro-sparkle" d="M11 11L12.3 14.3L15.6 15.6L12.3 16.9L11 20.2L9.7 16.9L6.4 15.6L9.7 14.3Z" fill="#FCE047" />
          <path className="kuro-sparkle" d="M53 12L54.4 15.6L58 17L54.4 18.4L53 22L51.6 18.4L48 17L51.6 15.6Z" fill={rim} />
        </g>
      )}

      {mood === "panic" && (
        <g>
          <circle cx="23" cy="34" r="4.4" fill="#FFFFFF" />
          <circle cx="23" cy="34" r="2.2" fill="#14192E" />
          <circle cx="41" cy="34" r="4.4" fill="#FFFFFF" />
          <circle cx="41" cy="34" r="2.2" fill="#14192E" />
          <path d="M26 42.5C28 39.5 30 45.5 32 42.5C34 39.5 36 45.5 38 42.5" stroke="#F0F5FF" strokeWidth="2.2" strokeLinecap="round" />
          <path className="kuro-sweat" d="M51 23C54.5 27.5 54.5 32 51 32C47.5 32 47.5 27.5 51 23Z" fill="#5CD6FF" />
        </g>
      )}

      {mood === "worried" && (
        <g>
          <ellipse cx="23" cy="35" rx="3.4" ry="4" fill="#F0F5FF" />
          <circle cx="23" cy="35.6" r="1.9" fill="#1F2642" />
          <ellipse cx="41" cy="35" rx="3.4" ry="4" fill="#F0F5FF" />
          <circle cx="41" cy="35.6" r="1.9" fill="#1F2642" />
          <path d="M18.5 29.5L26.5 27.5" stroke="#F0F5FF" strokeWidth="2" strokeLinecap="round" />
          <path d="M37.5 27.5L45.5 29.5" stroke="#F0F5FF" strokeWidth="2" strokeLinecap="round" />
          <path d="M27.5 43.5C30.5 40.8 33.5 40.8 36.5 43.5" stroke="#F0F5FF" strokeWidth="1.8" strokeLinecap="round" />
          <rect x="44" y="42" width="12" height="7" rx="1.5" fill="#0B0E17" stroke="#F0F5FF" strokeWidth="1.4" />
          <rect x="46" y="43.8" width="3.2" height="3.4" rx="0.6" fill={rim} />
        </g>
      )}
    </svg>
  );
}
