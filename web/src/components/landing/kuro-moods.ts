export type KuroMoodKey = "sleepy" | "focused" | "alert" | "cheering" | "panic" | "worried";

export interface KuroMoodConfig {
  key: KuroMoodKey;
  label: string;
  rim: string;
  glow: string;
  wallpaperCenter: string;
  wallpaperEdge: string;
  notchText: string;
  captionTitle: string;
  captionDetail: string;
  timerText: string;
  assertionState: string;
  bannerTitle: string;
  bannerDetail: string;
  bannerAction: string;
  pmsetBit: 0 | 1;
  activityLevel: number;
}

export const HERO_MOOD_ORDER: KuroMoodKey[] = ["sleepy", "focused", "alert", "cheering", "panic"];

export const KURO_MOODS: Record<KuroMoodKey, KuroMoodConfig> = {
  sleepy: {
    key: "sleepy",
    label: "Sleepy",
    rim: "#8A94A6",
    glow: "rgba(138, 148, 166, 0.14)",
    wallpaperCenter: "#161920",
    wallpaperEdge: "#0A0C10",
    notchText: "Idle · Mac can sleep",
    captionTitle: "No active jobs",
    captionDetail: "0 power assertions held",
    timerText: "Idle",
    assertionState: "Sleep allowed",
    bannerTitle: "0 active power assertions",
    bannerDetail: "Idle sleep permitted · kqueue quiet",
    bannerAction: "Idle",
    pmsetBit: 0,
    activityLevel: 0.12,
  },
  focused: {
    key: "focused",
    label: "Focused",
    rim: "#5AB9FC",
    glow: "rgba(90, 185, 252, 0.18)",
    wallpaperCenter: "#111A26",
    wallpaperEdge: "#080B10",
    notchText: "xcodebuild · 14:22",
    captionTitle: "Watching 2 active jobs",
    captionDetail: "PreventUserIdleSystemSleep = 1",
    timerText: "14:22",
    assertionState: "Awake for work",
    bannerTitle: "PreventUserIdleSystemSleep = 1",
    bannerDetail: "xcodebuild + claude · pid scoped",
    bannerAction: "Active",
    pmsetBit: 1,
    activityLevel: 0.85,
  },
  alert: {
    key: "alert",
    label: "Alert",
    rim: "#E5A93C",
    glow: "rgba(229, 169, 60, 0.16)",
    wallpaperCenter: "#1F1910",
    wallpaperEdge: "#0B0A08",
    notchText: "Claude needs input",
    captionTitle: "Agent paused for review",
    captionDetail: "Notification hook · waiting",
    timerText: "Wait",
    assertionState: "Holding until reply",
    bannerTitle: "Claude Code confirmation",
    bannerDetail: "Waiting for terminal reply",
    bannerAction: "Focus",
    pmsetBit: 1,
    activityLevel: 0.56,
  },
  cheering: {
    key: "cheering",
    label: "Cheering",
    rim: "#3ECF8E",
    glow: "rgba(62, 207, 142, 0.18)",
    wallpaperCenter: "#101E19",
    wallpaperEdge: "#080C0B",
    notchText: "Done in 4m 12s",
    captionTitle: "Build finished cleanly",
    captionDetail: "Releasing lock after 30s grace",
    timerText: "04:12",
    assertionState: "Returning to sleep",
    bannerTitle: "Archive exported in 4m 12s",
    bannerDetail: "30s grace window completed",
    bannerAction: "Done",
    pmsetBit: 0,
    activityLevel: 0.92,
  },
  panic: {
    key: "panic",
    label: "Panic",
    rim: "#E5484D",
    glow: "rgba(229, 72, 77, 0.18)",
    wallpaperCenter: "#211113",
    wallpaperEdge: "#0C0809",
    notchText: "2 jobs failed · exit 1",
    captionTitle: "Stacked banners waiting",
    captionDetail: "Individual Dismiss per failed job",
    timerText: "Exit 1",
    assertionState: "Attention needed",
    bannerTitle: "cargo build · exit 1",
    bannerDetail: "Failed after 02:41 · lock released",
    bannerAction: "Dismiss",
    pmsetBit: 0,
    activityLevel: 1.0,
  },
  worried: {
    key: "worried",
    label: "Worried",
    rim: "#E5A93C",
    glow: "rgba(229, 169, 60, 0.16)",
    wallpaperCenter: "#21180E",
    wallpaperEdge: "#0B0907",
    notchText: "Battery 18% · Guarded",
    captionTitle: "Low battery guard active",
    captionDetail: "Sleep lock released below 20%",
    timerText: "18%",
    assertionState: "Battery protected",
    bannerTitle: "Battery guard active (18%)",
    bannerDetail: "Sleep lock released below 20%",
    bannerAction: "Plug in",
    pmsetBit: 0,
    activityLevel: 0.4,
  },
};

export function drawKuroOnCanvas(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  u: number,
  mood: KuroMoodKey,
  phase = 0,
): void {
  const cfg = KURO_MOODS[mood];
  const rim = cfg.rim;
  const rx = u * 0.34;
  const ry = u * 0.28;
  const strokeW = Math.max(1.8, u * 0.055);
  const panicJitter = mood === "panic" && phase > 0 ? Math.sin(phase * 26) * u * 0.012 : 0;
  const kcx = cx + panicJitter;
  const kcy = cy + (phase > 0 ? Math.sin(phase * 2.4) * u * 0.012 : 0);

  const traceEar = (sign: number) => {
    ctx.beginPath();
    ctx.moveTo(kcx + sign * rx * 0.8, kcy - ry * 0.16);
    ctx.quadraticCurveTo(kcx + sign * rx * 0.9, kcy - ry * 1.16, kcx + sign * rx * 0.74, kcy - ry * 1.44);
    ctx.quadraticCurveTo(kcx + sign * rx * 0.44, kcy - ry * 1.26, kcx + sign * rx * 0.2, kcy - ry * 0.56);
    ctx.closePath();
  };

  const traceDome = () => {
    const x = kcx - rx;
    const y = kcy - ry;
    const w = rx * 2;
    const h = ry * 2;
    const r = Math.min(rx, ry) * 0.9;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  };

  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  // Seamless rim outline
  ctx.strokeStyle = rim;
  ctx.lineWidth = strokeW * 2;
  traceEar(-1);
  ctx.stroke();
  traceEar(1);
  ctx.stroke();
  traceDome();
  ctx.stroke();

  // Body gradient fill
  const grad = ctx.createLinearGradient(kcx, kcy - ry * 1.2, kcx, kcy + ry);
  grad.addColorStop(0, "#30385C");
  grad.addColorStop(1, "#191E38");
  ctx.fillStyle = grad;
  traceEar(-1);
  ctx.fill();
  traceEar(1);
  ctx.fill();
  traceDome();
  ctx.fill();

  // Inner ear tint
  ctx.fillStyle = rim;
  ctx.globalAlpha = 0.34;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(kcx + s * rx * 0.66, kcy - ry * 0.56);
    ctx.lineTo(kcx + s * rx * 0.68, kcy - ry * 1.22);
    ctx.lineTo(kcx + s * rx * 0.34, kcy - ry * 0.72);
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Blush
  const eyeDX = rx * 0.44;
  const eyeY = kcy - ry * 0.06;
  if (mood === "cheering" || mood === "focused" || mood === "alert" || mood === "sleepy") {
    ctx.fillStyle = mood === "cheering" ? "rgba(250, 132, 163, 0.55)" : "rgba(250, 132, 163, 0.35)";
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(kcx + s * eyeDX * 1.24, eyeY + ry * 0.34, u * 0.044, u * 0.026, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const ink = "#F0F5FF";
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  ctx.lineWidth = Math.max(1.8, u * 0.06);

  if (mood === "sleepy") {
    for (const s of [-1, 1]) {
      const ex = kcx + s * eyeDX;
      ctx.beginPath();
      ctx.moveTo(ex - rx * 0.24, eyeY);
      ctx.quadraticCurveTo(ex, eyeY + ry * 0.26, ex + rx * 0.24, eyeY);
      ctx.stroke();
    }
    ctx.lineWidth = Math.max(1.5, u * 0.045);
    ctx.beginPath();
    ctx.moveTo(kcx - rx * 0.18, kcy + ry * 0.34);
    ctx.quadraticCurveTo(kcx, kcy + ry * 0.4, kcx + rx * 0.18, kcy + ry * 0.34);
    ctx.stroke();

    // Z accent with gentle float
    const zFloat = phase > 0 ? Math.sin(phase * 2.2) * u * 0.025 : 0;
    ctx.save();
    ctx.globalAlpha = phase > 0 ? 0.65 + 0.35 * Math.sin(phase * 2.2) : 1;
    ctx.strokeStyle = rim;
    ctx.lineWidth = Math.max(1.4, u * 0.045);
    const zx = kcx + u * 0.32;
    const zy = kcy - u * 0.29 - zFloat;
    const zs = u * 0.08;
    ctx.beginPath();
    ctx.moveTo(zx - zs, zy - zs);
    ctx.lineTo(zx + zs, zy - zs);
    ctx.lineTo(zx - zs, zy + zs);
    ctx.lineTo(zx + zs, zy + zs);
    ctx.stroke();
    ctx.restore();
  } else if (mood === "focused" || mood === "alert") {
    const ew = u * 0.06;
    const eh = u * 0.075 * (mood === "alert" ? 1.12 : 1);
    const lookX = mood === "alert" ? u * 0.015 : phase > 0 ? Math.sin(phase * 1.4) * u * 0.008 : 0;
    for (const s of [-1, 1]) {
      const ex = kcx + s * eyeDX;
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.ellipse(ex, eyeY, ew, eh, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = rim;
      ctx.beginPath();
      ctx.ellipse(ex + lookX, eyeY + eh * 0.05, ew * 0.52, eh * 0.54, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#FFFFFF";
      ctx.beginPath();
      ctx.ellipse(ex - ew * 0.2, eyeY - eh * 0.2, ew * 0.26, eh * 0.26, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    if (mood === "alert") {
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.arc(kcx, kcy + ry * 0.34, u * 0.036, 0, Math.PI * 2);
      ctx.fill();

      // Waving paw
      const pawWave = phase > 0 ? Math.sin(phase * 6.5) * u * 0.038 : 0;
      ctx.fillStyle = "#38426B";
      ctx.strokeStyle = rim;
      ctx.lineWidth = Math.max(1.4, u * 0.04);
      ctx.beginPath();
      ctx.ellipse(kcx + u * 0.36, kcy - u * 0.02 + pawWave, u * 0.065, u * 0.08, pawWave * 1.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.lineWidth = Math.max(1.4, u * 0.045);
      ctx.beginPath();
      ctx.moveTo(kcx - rx * 0.22, kcy + ry * 0.32);
      ctx.quadraticCurveTo(kcx, kcy + ry * 0.48, kcx + rx * 0.22, kcy + ry * 0.32);
      ctx.stroke();

      // Pulsing sparkle
      const sx = kcx + u * 0.34;
      const sy = kcy - u * 0.28;
      const sr = u * 0.08 * (phase > 0 ? 0.85 + 0.2 * Math.sin(phase * 3.8) : 1);
      ctx.fillStyle = rim;
      ctx.beginPath();
      ctx.moveTo(sx, sy - sr);
      ctx.lineTo(sx + sr * 0.35, sy - sr * 0.35);
      ctx.lineTo(sx + sr, sy);
      ctx.lineTo(sx + sr * 0.35, sy + sr * 0.35);
      ctx.lineTo(sx, sy + sr);
      ctx.lineTo(sx - sr * 0.35, sy + sr * 0.35);
      ctx.lineTo(sx - sr, sy);
      ctx.lineTo(sx - sr * 0.35, sy - sr * 0.35);
      ctx.closePath();
      ctx.fill();
    }
  } else if (mood === "cheering") {
    for (const s of [-1, 1]) {
      const ex = kcx + s * eyeDX;
      ctx.beginPath();
      ctx.moveTo(ex - rx * 0.22, eyeY + ry * 0.08);
      ctx.quadraticCurveTo(ex, eyeY - ry * 0.24, ex + rx * 0.22, eyeY + ry * 0.08);
      ctx.stroke();
    }
    ctx.fillStyle = "#FF7A9E";
    ctx.beginPath();
    ctx.moveTo(kcx - rx * 0.28, kcy + ry * 0.22);
    ctx.lineTo(kcx + rx * 0.28, kcy + ry * 0.22);
    ctx.quadraticCurveTo(kcx, kcy + ry * 0.65, kcx - rx * 0.28, kcy + ry * 0.22);
    ctx.fill();

    // Dual sparkles twinkling out of phase
    const drawStar = (sx: number, sy: number, sr: number, col: string) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(sx, sy - sr);
      ctx.lineTo(sx + sr * 0.34, sy - sr * 0.34);
      ctx.lineTo(sx + sr, sy);
      ctx.lineTo(sx + sr * 0.34, sy + sr * 0.34);
      ctx.lineTo(sx, sy + sr);
      ctx.lineTo(sx - sr * 0.34, sy + sr * 0.34);
      ctx.lineTo(sx - sr, sy);
      ctx.lineTo(sx - sr * 0.34, sy - sr * 0.34);
      ctx.closePath();
      ctx.fill();
    };
    const pulseA = phase > 0 ? 0.8 + 0.26 * Math.sin(phase * 4.5) : 1;
    const pulseB = phase > 0 ? 0.8 + 0.26 * Math.cos(phase * 4.5) : 1;
    drawStar(kcx - u * 0.34, kcy - u * 0.28, u * 0.08 * pulseA, "#FCE047");
    drawStar(kcx + u * 0.34, kcy - u * 0.25, u * 0.09 * pulseB, rim);
  } else if (mood === "panic") {
    for (const s of [-1, 1]) {
      const ex = kcx + s * eyeDX;
      ctx.fillStyle = "#FFFFFF";
      ctx.beginPath();
      ctx.arc(ex, eyeY, u * 0.068, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#14192E";
      ctx.beginPath();
      ctx.arc(ex, eyeY, u * 0.034, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1.6, u * 0.05);
    ctx.beginPath();
    ctx.moveTo(kcx - rx * 0.28, kcy + ry * 0.34);
    ctx.quadraticCurveTo(kcx - rx * 0.14, kcy + ry * 0.22, kcx, kcy + ry * 0.34);
    ctx.quadraticCurveTo(kcx + rx * 0.14, kcy + ry * 0.46, kcx + rx * 0.28, kcy + ry * 0.34);
    ctx.stroke();

    // Animated sweat drop
    const dropSlide = phase > 0 ? ((phase * 0.9) % 1) * u * 0.06 : 0;
    ctx.fillStyle = "#5CD6FF";
    const dx = kcx + u * 0.31;
    const dy = kcy - u * 0.14 + dropSlide;
    const ds = u * 0.08;
    ctx.beginPath();
    ctx.moveTo(dx, dy - ds);
    ctx.quadraticCurveTo(dx + ds * 0.85, dy + ds * 0.3, dx, dy + ds * 0.8);
    ctx.quadraticCurveTo(dx - ds * 0.85, dy + ds * 0.3, dx, dy - ds);
    ctx.fill();
  } else {
    // worried
    for (const s of [-1, 1]) {
      const ex = kcx + s * eyeDX;
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.ellipse(ex, eyeY + u * 0.01, u * 0.055, u * 0.065, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#1F2642";
      ctx.beginPath();
      ctx.arc(ex, eyeY + u * 0.02, u * 0.03, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.moveTo(kcx - rx * 0.22, kcy + ry * 0.42);
    ctx.quadraticCurveTo(kcx, kcy + ry * 0.28, kcx + rx * 0.22, kcy + ry * 0.42);
    ctx.stroke();
  }

  ctx.restore();
}
