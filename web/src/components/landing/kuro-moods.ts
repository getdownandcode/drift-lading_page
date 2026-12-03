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
}

export const HERO_MOOD_ORDER: KuroMoodKey[] = ["sleepy", "focused", "alert", "cheering", "panic"];

export const KURO_MOODS: Record<KuroMoodKey, KuroMoodConfig> = {
  sleepy: {
    key: "sleepy",
    label: "Sleepy",
    rim: "#94A6FA",
    glow: "rgba(148, 166, 250, 0.22)",
    wallpaperCenter: "#171D36",
    wallpaperEdge: "#080B12",
    notchText: "Resting · Mac can sleep",
    captionTitle: "No active jobs",
    captionDetail: "0 power assertions held",
    timerText: "IDLE",
    assertionState: "Sleep allowed",
  },
  focused: {
    key: "focused",
    label: "Focused",
    rim: "#4EE1B8",
    glow: "rgba(78, 225, 184, 0.26)",
    wallpaperCenter: "#0E2D28",
    wallpaperEdge: "#060B0D",
    notchText: "xcodebuild · 14:22",
    captionTitle: "Watching 2 active jobs",
    captionDetail: "PreventUserIdleSystemSleep = 1",
    timerText: "14:22",
    assertionState: "Awake for work",
  },
  alert: {
    key: "alert",
    label: "Alert",
    rim: "#FFC240",
    glow: "rgba(255, 194, 64, 0.24)",
    wallpaperCenter: "#2A200C",
    wallpaperEdge: "#0A0907",
    notchText: "Claude needs input",
    captionTitle: "Agent paused for review",
    captionDetail: "Notification hook · waiting",
    timerText: "WAIT",
    assertionState: "Holding until reply",
  },
  cheering: {
    key: "cheering",
    label: "Cheering",
    rim: "#59EB8F",
    glow: "rgba(89, 235, 143, 0.28)",
    wallpaperCenter: "#0D2B1D",
    wallpaperEdge: "#060C09",
    notchText: "Done in 4m 12s",
    captionTitle: "Build finished cleanly",
    captionDetail: "Releasing assertion after 30s grace",
    timerText: "04:12",
    assertionState: "Going back to sleep",
  },
  panic: {
    key: "panic",
    label: "Panic",
    rim: "#FF6170",
    glow: "rgba(255, 97, 112, 0.28)",
    wallpaperCenter: "#2E1017",
    wallpaperEdge: "#0B0608",
    notchText: "2 jobs failed · exit 1",
    captionTitle: "Stacked banners waiting",
    captionDetail: "Individual Dismiss per failed job",
    timerText: "ERR",
    assertionState: "Attention needed",
  },
  worried: {
    key: "worried",
    label: "Worried",
    rim: "#FC943D",
    glow: "rgba(252, 148, 61, 0.25)",
    wallpaperCenter: "#2B180B",
    wallpaperEdge: "#0B0806",
    notchText: "Battery 18% · Guarded",
    captionTitle: "Low battery guard active",
    captionDetail: "Sleep lock released below 20%",
    timerText: "18%",
    assertionState: "Battery protected",
  },
};

export function drawKuroOnCanvas(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  u: number,
  mood: KuroMoodKey,
): void {
  const cfg = KURO_MOODS[mood];
  const rim = cfg.rim;
  const rx = u * 0.34;
  const ry = u * 0.28;
  const strokeW = Math.max(1.8, u * 0.055);

  const traceEar = (sign: number) => {
    ctx.beginPath();
    ctx.moveTo(cx + sign * rx * 0.8, cy - ry * 0.16);
    ctx.quadraticCurveTo(cx + sign * rx * 0.9, cy - ry * 1.16, cx + sign * rx * 0.74, cy - ry * 1.44);
    ctx.quadraticCurveTo(cx + sign * rx * 0.44, cy - ry * 1.26, cx + sign * rx * 0.2, cy - ry * 0.56);
    ctx.closePath();
  };

  const traceDome = () => {
    const x = cx - rx;
    const y = cy - ry;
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
  const grad = ctx.createLinearGradient(cx, cy - ry * 1.2, cx, cy + ry);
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
    ctx.moveTo(cx + s * rx * 0.66, cy - ry * 0.56);
    ctx.lineTo(cx + s * rx * 0.68, cy - ry * 1.22);
    ctx.lineTo(cx + s * rx * 0.34, cy - ry * 0.72);
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Blush
  const eyeDX = rx * 0.44;
  const eyeY = cy - ry * 0.06;
  if (mood === "cheering" || mood === "focused" || mood === "alert" || mood === "sleepy") {
    ctx.fillStyle = mood === "cheering" ? "rgba(250, 132, 163, 0.55)" : "rgba(250, 132, 163, 0.35)";
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(cx + s * eyeDX * 1.24, eyeY + ry * 0.34, u * 0.044, u * 0.026, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const ink = "#F0F5FF";
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  ctx.lineWidth = Math.max(1.8, u * 0.06);

  if (mood === "sleepy") {
    for (const s of [-1, 1]) {
      const ex = cx + s * eyeDX;
      ctx.beginPath();
      ctx.moveTo(ex - rx * 0.24, eyeY);
      ctx.quadraticCurveTo(ex, eyeY + ry * 0.26, ex + rx * 0.24, eyeY);
      ctx.stroke();
    }
    ctx.lineWidth = Math.max(1.5, u * 0.045);
    ctx.beginPath();
    ctx.moveTo(cx - rx * 0.18, cy + ry * 0.34);
    ctx.quadraticCurveTo(cx, cy + ry * 0.4, cx + rx * 0.18, cy + ry * 0.34);
    ctx.stroke();

    // Z accent
    ctx.strokeStyle = rim;
    ctx.lineWidth = Math.max(1.4, u * 0.045);
    const zx = cx + u * 0.32;
    const zy = cy - u * 0.29;
    const zs = u * 0.08;
    ctx.beginPath();
    ctx.moveTo(zx - zs, zy - zs);
    ctx.lineTo(zx + zs, zy - zs);
    ctx.lineTo(zx - zs, zy + zs);
    ctx.lineTo(zx + zs, zy + zs);
    ctx.stroke();
  } else if (mood === "focused" || mood === "alert") {
    const ew = u * 0.06;
    const eh = u * 0.075 * (mood === "alert" ? 1.12 : 1);
    const lookX = mood === "alert" ? u * 0.015 : 0;
    for (const s of [-1, 1]) {
      const ex = cx + s * eyeDX;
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
      ctx.arc(cx, cy + ry * 0.34, u * 0.036, 0, Math.PI * 2);
      ctx.fill();

      // Waving paw
      ctx.fillStyle = "#38426B";
      ctx.strokeStyle = rim;
      ctx.lineWidth = Math.max(1.4, u * 0.04);
      ctx.beginPath();
      ctx.ellipse(cx + u * 0.36, cy - u * 0.02, u * 0.065, u * 0.08, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.lineWidth = Math.max(1.4, u * 0.045);
      ctx.beginPath();
      ctx.moveTo(cx - rx * 0.22, cy + ry * 0.32);
      ctx.quadraticCurveTo(cx, cy + ry * 0.48, cx + rx * 0.22, cy + ry * 0.32);
      ctx.stroke();

      // Sparkle
      const sx = cx + u * 0.34;
      const sy = cy - u * 0.28;
      const sr = u * 0.08;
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
      const ex = cx + s * eyeDX;
      ctx.beginPath();
      ctx.moveTo(ex - rx * 0.22, eyeY + ry * 0.08);
      ctx.quadraticCurveTo(ex, eyeY - ry * 0.24, ex + rx * 0.22, eyeY + ry * 0.08);
      ctx.stroke();
    }
    ctx.fillStyle = "#FF7A9E";
    ctx.beginPath();
    ctx.moveTo(cx - rx * 0.28, cy + ry * 0.22);
    ctx.lineTo(cx + rx * 0.28, cy + ry * 0.22);
    ctx.quadraticCurveTo(cx, cy + ry * 0.65, cx - rx * 0.28, cy + ry * 0.22);
    ctx.fill();

    // Dual sparkles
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
    drawStar(cx - u * 0.34, cy - u * 0.28, u * 0.08, "#FCE047");
    drawStar(cx + u * 0.34, cy - u * 0.25, u * 0.09, rim);
  } else if (mood === "panic") {
    for (const s of [-1, 1]) {
      const ex = cx + s * eyeDX;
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
    ctx.moveTo(cx - rx * 0.28, cy + ry * 0.34);
    ctx.quadraticCurveTo(cx - rx * 0.14, cy + ry * 0.22, cx, cy + ry * 0.34);
    ctx.quadraticCurveTo(cx + rx * 0.14, cy + ry * 0.46, cx + rx * 0.28, cy + ry * 0.34);
    ctx.stroke();

    // Sweat drop
    ctx.fillStyle = "#5CD6FF";
    const dx = cx + u * 0.31;
    const dy = cy - u * 0.12;
    const ds = u * 0.08;
    ctx.beginPath();
    ctx.moveTo(dx, dy - ds);
    ctx.quadraticCurveTo(dx + ds * 0.85, dy + ds * 0.3, dx, dy + ds * 0.8);
    ctx.quadraticCurveTo(dx - ds * 0.85, dy + ds * 0.3, dx, dy - ds);
    ctx.fill();
  } else {
    // worried
    for (const s of [-1, 1]) {
      const ex = cx + s * eyeDX;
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
    ctx.moveTo(cx - rx * 0.22, cy + ry * 0.42);
    ctx.quadraticCurveTo(cx, cy + ry * 0.28, cx + rx * 0.22, cy + ry * 0.42);
    ctx.stroke();
  }

  ctx.restore();
}
