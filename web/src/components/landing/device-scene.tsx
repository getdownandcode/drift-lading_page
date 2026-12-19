"use client";

import Image from "next/image";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { drawKuroOnCanvas, KURO_MOODS, type KuroMoodKey } from "./kuro-moods";

if (typeof window !== "undefined") {
  gsap.registerPlugin(ScrollTrigger);
}

const DISPLAY_WIDTH = 1024;
const DISPLAY_HEIGHT = 660;
const DISPLAY_FRAME_MS = 1000 / 3;

function formatClockSeconds(baseHour: number, baseMin: number, phase: number): string {
  const totalSec = Math.max(0, Math.floor(phase));
  const sec = totalSec % 60;
  const extraMin = Math.floor(totalSec / 60);
  const mm = (baseMin + extraMin) % 60;
  const hh = (baseHour + Math.floor((baseMin + extraMin) / 60)) % 24;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(hh)}:${pad(mm)}:${pad(sec)}`;
}

function formatElapsedMMSS(baseMin: number, baseSec: number, phase: number): string {
  const total = baseMin * 60 + baseSec + Math.max(0, Math.floor(phase));
  const mm = Math.floor(total / 60);
  const ss = total % 60;
  return `${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
}

function drawAppleGlyph(ctx: CanvasRenderingContext2D, cx: number, cy: number, scale = 1) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.beginPath();
  // Iconic Apple body silhouette
  ctx.moveTo(0.4, -3.5);
  ctx.bezierCurveTo(-1.4, -3.5, -2.5, -4.4, -4.1, -4.4);
  ctx.bezierCurveTo(-6.8, -4.4, -8.8, -2.0, -8.8, 1.5);
  ctx.bezierCurveTo(-8.8, 5.2, -6.2, 8.8, -4.1, 8.8);
  ctx.bezierCurveTo(-2.7, 8.8, -2.0, 7.9, -0.5, 7.9);
  ctx.bezierCurveTo(1.0, 7.9, 1.6, 8.8, 3.1, 8.8);
  ctx.bezierCurveTo(5.1, 8.8, 7.2, 5.5, 7.8, 3.7);
  ctx.bezierCurveTo(4.7, 2.5, 4.4, -1.6, 7.6, -2.9);
  ctx.bezierCurveTo(6.3, -4.3, 4.4, -4.6, 3.5, -4.6);
  ctx.bezierCurveTo(2.1, -4.6, 1.2, -3.5, 0.4, -3.5);
  ctx.closePath();
  ctx.fill();
  // Top leaf
  ctx.beginPath();
  ctx.ellipse(1.6, -6.8, 1.7, 2.8, 0.55, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawMacWallpaper(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cfg: (typeof KURO_MOODS)[KuroMoodKey],
) {
  // Deep Apple Sequoia twilight gradient base
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, cfg.wallpaperCenter);
  bg.addColorStop(0.48, "#0B1528");
  bg.addColorStop(1, cfg.wallpaperEdge);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Flowing diagonal luminous aurora ribbons (Sequoia silk wave feel)
  const ribbon1 = ctx.createRadialGradient(w * 0.8, h * 0.22, 40, w * 0.62, h * 0.36, 760);
  ribbon1.addColorStop(0, "rgba(104, 178, 240, 0.36)");
  ribbon1.addColorStop(0.38, cfg.glow);
  ribbon1.addColorStop(0.72, "rgba(38, 68, 118, 0.16)");
  ribbon1.addColorStop(1, "rgba(5, 7, 11, 0)");
  ctx.fillStyle = ribbon1;
  ctx.fillRect(0, 0, w, h);

  const ribbon2 = ctx.createRadialGradient(w * 0.18, h * 0.78, 30, w * 0.28, h * 0.64, 620);
  ribbon2.addColorStop(0, "rgba(86, 146, 214, 0.28)");
  ribbon2.addColorStop(0.5, "rgba(44, 72, 116, 0.16)");
  ribbon2.addColorStop(1, "rgba(5, 7, 11, 0)");
  ctx.fillStyle = ribbon2;
  ctx.fillRect(0, 0, w, h);

  // Sculpted curved silk fold highlights across desktop
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, h * 0.62);
  ctx.bezierCurveTo(w * 0.32, h * 0.28, w * 0.66, h * 0.72, w, h * 0.3);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  const foldGrad = ctx.createLinearGradient(0, h * 0.3, w, h);
  foldGrad.addColorStop(0, "rgba(140, 198, 255, 0.10)");
  foldGrad.addColorStop(0.45, "rgba(30, 52, 88, 0.14)");
  foldGrad.addColorStop(1, "rgba(6, 10, 18, 0.55)");
  ctx.fillStyle = foldGrad;
  ctx.fill();
  ctx.restore();
}

function drawTrafficLights(ctx: CanvasRenderingContext2D, x: number, y: number) {
  const dots = ["#FF5F57", "#FEBC2E", "#28C840"];
  dots.forEach((col, i) => {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(x + i * 18, y, 5.2, 0, Math.PI * 2);
    ctx.fill();
  });
}

function drawMacDesktopEnvironment(
  ctx: CanvasRenderingContext2D,
  mood: KuroMoodKey,
  cfg: (typeof KURO_MOODS)[KuroMoodKey],
) {
  // Top-left Desktop Widgets (Calendar & Batteries)
  // Top-left Desktop Widgets (Calendar & Batteries)
  const wx = 34;
  const wy = 50;
  ctx.fillStyle = "rgba(16, 22, 34, 0.74)";
  ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(wx, wy, 256, 82, 14);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#FF6961";
  ctx.font = "700 10.5px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText("MON", wx + 18, wy + 24);
  ctx.fillStyle = "#F2F4F7";
  ctx.font = "300 26px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText("14", wx + 16, wy + 52);

  ctx.fillStyle = "rgba(255,255,255,0.1)";
  ctx.fillRect(wx + 62, wy + 14, 1, 54);

  ctx.fillStyle = "#5AB9FC";
  ctx.fillRect(wx + 74, wy + 18, 3, 44);
  ctx.fillStyle = "#F2F4F7";
  ctx.font = "600 12.5px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText("Product Design Review", wx + 86, wy + 32);
  ctx.fillStyle = "rgba(213, 224, 236, 0.65)";
  ctx.font = "400 11px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText("10:30 – 11:15 AM · Meet", wx + 86, wy + 50);

  // Widget 2: macOS Batteries Ring Widget
  const by = wy + 92;
  ctx.fillStyle = "rgba(16, 22, 34, 0.74)";
  ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
  ctx.beginPath();
  ctx.roundRect(wx, by, 256, 70, 14);
  ctx.fill();
  ctx.stroke();

  const rings = [
    { cx: wx + 46, pct: mood === "worried" ? 0.18 : 0.96, label: mood === "worried" ? "18%" : "96%", col: mood === "worried" ? "#E5A93C" : "#34D399", sub: "MacBook" },
    { cx: wx + 158, pct: 0.88, label: "88%", col: "#5AB9FC", sub: "AirPods" },
  ];
  rings.forEach((r) => {
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(r.cx, by + 35, 18, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = r.col;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(r.cx, by + 35, 18, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * r.pct);
    ctx.stroke();

    ctx.fillStyle = "#F2F4F7";
    ctx.font = "600 11px -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.fillText(r.label, r.cx + 26, by + 32);
    ctx.fillStyle = "rgba(213,224,236,0.6)";
    ctx.font = "400 10.5px -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.fillText(r.sub, r.cx + 26, by + 47);
  });

  // Left Open Finder Window (`Downloads` cleanly framed above the macOS Dock)
  const fx = 34;
  const fy = 338;
  const fw = 592;
  const fh = 398;

  // Crisp subtle window shadow frame
  ctx.fillStyle = "rgba(0, 0, 0, 0.34)";
  ctx.beginPath();
  ctx.roundRect(fx - 4, fy + 4, fw + 8, fh + 10, 18);
  ctx.fill();

  ctx.fillStyle = "rgba(18, 22, 32, 0.94)";
  ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(fx, fy, fw, fh, 14);
  ctx.fill();
  ctx.stroke();

  // Finder Sidebar
  ctx.fillStyle = "rgba(26, 32, 46, 0.72)";
  ctx.beginPath();
  ctx.roundRect(fx, fy, 154, fh, [14, 0, 0, 14]);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.08)";
  ctx.fillRect(fx + 154, fy, 1, fh);

  drawTrafficLights(ctx, fx + 22, fy + 22);

  ctx.fillStyle = "rgba(213,224,236,0.45)";
  ctx.font = "600 10.5px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText("Favorites", fx + 18, fy + 56);

  const sidebarItems = ["Recents", "Applications", "Desktop", "Documents", "Downloads", "iCloud Drive"];
  sidebarItems.forEach((item, idx) => {
    const iy = fy + 76 + idx * 30;
    const isSel = item === "Downloads";
    if (isSel) {
      ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
      ctx.beginPath();
      ctx.roundRect(fx + 10, iy - 16, 134, 24, 6);
      ctx.fill();
    }
    ctx.fillStyle = isSel ? "#5AB9FC" : "rgba(213,224,236,0.52)";
    ctx.beginPath();
    ctx.roundRect(fx + 18, iy - 9, 11, 11, 3);
    ctx.fill();

    ctx.fillStyle = isSel ? "#F2F4F7" : "rgba(213,224,236,0.82)";
    ctx.font = `${isSel ? 600 : 400} 12px -apple-system, BlinkMacSystemFont, sans-serif`;
    ctx.fillText(item, fx + 36, iy);
  });

  // Finder Toolbar & File List
  ctx.fillStyle = "rgba(255,255,255,0.07)";
  ctx.fillRect(fx + 155, fy + 44, fw - 155, 1);

  ctx.fillStyle = "rgba(213,224,236,0.5)";
  ctx.font = "600 14px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText("‹   ›", fx + 174, fy + 27);
  ctx.fillStyle = "#F2F4F7";
  ctx.font = "600 13.5px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText("Downloads", fx + 220, fy + 27);

  // Finder search pill
  ctx.fillStyle = "rgba(255,255,255,0.06)";
  ctx.beginPath();
  ctx.roundRect(fx + fw - 134, fy + 11, 118, 22, 6);
  ctx.fill();
  ctx.fillStyle = "rgba(213,224,236,0.45)";
  ctx.font = "400 11px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText("Search", fx + fw - 122, fy + 26);

  // Finder rows
  const files = [
    { name: "macOS-Build-Archive.dmg", meta: "4.8 GB · Downloading", progress: 0.68, active: true },
    { name: "Xcode_16_Universal.xip", meta: "7.2 GB · Verifying package", progress: 0.91, active: false },
    { name: "Drift-Design-System.fig", meta: "184 MB · Saved today", progress: 0, active: false },
    { name: "Product-Launch-Cut.mov", meta: "2.4 GB · Final render", progress: 0, active: false },
  ];
  files.forEach((file, idx) => {
    const ry = fy + 62 + idx * 78;
    ctx.fillStyle = file.active ? "rgba(58, 128, 210, 0.18)" : "rgba(255,255,255,0.02)";
    ctx.strokeStyle = file.active ? "rgba(90, 185, 252, 0.32)" : "rgba(255,255,255,0.05)";
    ctx.beginPath();
    ctx.roundRect(fx + 172, ry, fw - 190, 62, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = file.active ? "#5AB9FC" : "rgba(213,224,236,0.34)";
    ctx.beginPath();
    ctx.roundRect(fx + 184, ry + 15, 28, 32, 6);
    ctx.fill();

    ctx.fillStyle = "#F2F4F7";
    ctx.font = "500 12.5px -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.fillText(file.name, fx + 224, ry + 28);
    ctx.fillStyle = "rgba(213,224,236,0.62)";
    ctx.font = "400 11px -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.fillText(file.meta, fx + 224, ry + 45);

    if (file.progress > 0) {
      ctx.fillStyle = "rgba(255,255,255,0.10)";
      ctx.beginPath();
      ctx.roundRect(fx + fw - 134, ry + 28, 98, 6, 999);
      ctx.fill();
      ctx.fillStyle = "#5AB9FC";
      ctx.beginPath();
      ctx.roundRect(fx + fw - 134, ry + 28, 98 * file.progress, 6, 999);
      ctx.fill();
    }
  });

  // Right Desktop Shortcut Cluster (Macintosh HD & Archive stacks)
  const desktopIcons = [
    { label: "Macintosh HD", kind: "drive", y: 60 },
    { label: "Xcode-Exports", kind: "folder", y: 142 },
    { label: "Launch-Assets", kind: "folder", y: 224 },
  ];
  desktopIcons.forEach((ic) => {
    const ix = 1176;
    if (ic.kind === "drive") {
      ctx.fillStyle = "#CBD5E1";
      ctx.beginPath();
      ctx.roundRect(ix + 10, ic.y, 44, 34, 7);
      ctx.fill();
      ctx.fillStyle = "#475569";
      ctx.fillRect(ix + 14, ic.y + 24, 36, 4);
    } else {
      ctx.fillStyle = "#38BDF8";
      ctx.beginPath();
      ctx.roundRect(ix + 8, ic.y + 4, 48, 34, 6);
      ctx.fill();
      ctx.fillStyle = "#7DD3FC";
      ctx.beginPath();
      ctx.roundRect(ix + 8, ic.y, 20, 8, [5, 5, 0, 0]);
      ctx.fill();
    }
    ctx.fillStyle = "rgba(242, 244, 247, 0.9)";
    ctx.font = "500 10.5px -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(ic.label, ix + 32, ic.y + 52);
  });
  ctx.textAlign = "left";

  // Right Open Studio Export Window (`Final Cut Pro` render job cleanly framed above Dock)
  const sx = 656;
  const sy = 328;
  const sw = 590;
  const sh = 408;

  ctx.fillStyle = "rgba(0, 0, 0, 0.36)";
  ctx.beginPath();
  ctx.roundRect(sx - 4, sy + 4, sw + 8, sh + 10, 18);
  ctx.fill();

  ctx.fillStyle = "rgba(15, 19, 28, 0.95)";
  ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
  ctx.beginPath();
  ctx.roundRect(sx, sy, sw, sh, 14);
  ctx.fill();
  ctx.stroke();

  drawTrafficLights(ctx, sx + 22, sy + 22);
  ctx.fillStyle = "#F2F4F7";
  ctx.font = "600 13px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText("Final Cut Pro — Exporting Launch Cut.mov", sx + 86, sy + 27);
  ctx.fillStyle = "rgba(255,255,255,0.07)";
  ctx.fillRect(sx, sy + 44, sw, 1);

  // Canvas Video Preview Inside Window
  const px = sx + 22;
  const py = sy + 60;
  const pw = sw - 44;
  const ph = 188;
  const previewGrad = ctx.createLinearGradient(px, py, px + pw, py + ph);
  previewGrad.addColorStop(0, "#0A1220");
  previewGrad.addColorStop(0.55, cfg.wallpaperCenter);
  previewGrad.addColorStop(1, "#0B192E");
  ctx.fillStyle = previewGrad;
  ctx.beginPath();
  ctx.roundRect(px, py, pw, ph, 10);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.1)";
  ctx.stroke();

  // Timeline waveform bars inside studio preview
  for (let i = 0; i < 42; i += 1) {
    const barH = 10 + Math.abs(Math.sin(i * 0.45) * 38 + Math.cos(i * 0.9) * 14);
    ctx.fillStyle = i < 31 ? "rgba(90, 185, 252, 0.72)" : "rgba(213, 224, 236, 0.2)";
    ctx.beginPath();
    ctx.roundRect(px + 28 + i * 11.5, py + ph / 2 - barH / 2, 5, barH, 2.5);
    ctx.fill();
  }

  // Timeline Scrubbing Progress Sheet
  ctx.fillStyle = "rgba(255,255,255,0.04)";
  ctx.strokeStyle = "rgba(255,255,255,0.09)";
  ctx.beginPath();
  ctx.roundRect(px, py + ph + 16, pw, 102, 10);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#F2F4F7";
  ctx.font = "600 13.5px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText("Apple ProRes 422 HQ · Hardware Accelerated", px + 18, py + ph + 44);
  ctx.fillStyle = "rgba(213,224,236,0.62)";
  ctx.font = "400 12px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText("PreventUserIdleDisplaySleep active · 74% (4m 18s left)", px + 18, py + ph + 64);

  ctx.fillStyle = "rgba(255,255,255,0.10)";
  ctx.beginPath();
  ctx.roundRect(px + 18, py + ph + 82, pw - 36, 8, 999);
  ctx.fill();
  ctx.fillStyle = "#5AB9FC";
  ctx.beginPath();
  ctx.roundRect(px + 18, py + ph + 82, (pw - 36) * 0.74, 8, 999);
  ctx.fill();
}

let cachedDriftPaths: { spine: Path2D; bot: Path2D; top: Path2D } | null = null;
function getDriftLogoPaths() {
  if (!cachedDriftPaths && typeof Path2D !== "undefined") {
    cachedDriftPaths = {
      spine: new Path2D(
        "M63.5 173 C65.5 142 70.5 106 75.5 80 C77.5 68 85 62 94 62 C104 62 109.5 68 108 79 C104 106 99 140 96 172 C94 184 86 192 76 194 C66 195 62 185 63.5 173 Z"
      ),
      bot: new Path2D(
        "M78 202 C64 202 59 192 61 180 C63 170 70 165 81 165 H130 C154 165 168 150 168 126 C168 114 165 104 160 95 L196 86 C203 98 206 112 206 128 C206 172 178 202 130 202 H78 Z"
      ),
      top: new Path2D(
        "M74 71 C77 58 87 52 102 52 H134 C178 52 206 82 206 126 C206 132 205.5 138 204 143 C192 129 180 122 168 126 C168 103 154 88 130 88 H91 C79 88 72 82 74 71 Z"
      ),
    };
  }
  return cachedDriftPaths;
}

function drawMacDock(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const dockW = 540;
  const dockH = 54;
  const dockX = (w - dockW) / 2;
  const dockY = h - 64;

  ctx.fillStyle = "rgba(18, 22, 32, 0.74)";
  ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(dockX, dockY, dockW, dockH, 18);
  ctx.fill();
  ctx.stroke();

  const iconY = dockY + 9;
  const size = 38;
  const drawSq = (ix: number, topCol: string, botCol: string) => {
    const g = ctx.createLinearGradient(ix, iconY, ix, iconY + size);
    g.addColorStop(0, topCol);
    g.addColorStop(1, botCol);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.roundRect(ix, iconY, size, size, 9);
    ctx.fill();
  };

  let ix = dockX + 16;

  // 1. Finder (two-tone blue smiling face)
  drawSq(ix, "#69C1FF", "#1E78E8");
  ctx.fillStyle = "#FFFFFF";
  ctx.beginPath();
  ctx.roundRect(ix + 19, iconY, 19, size, [0, 9, 9, 0]);
  ctx.globalAlpha = 0.24;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = "#0F294D";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(ix + 19, iconY + 21, 9, 0.25, Math.PI - 0.25);
  ctx.stroke();
  ctx.fillStyle = "#0F294D";
  ctx.fillRect(ix + 11, iconY + 11, 2.5, 5.5);
  ctx.fillRect(ix + 24, iconY + 11, 2.5, 5.5);

  ix += 48;
  // 2. Safari (compass icon)
  drawSq(ix, "#F8FAFC", "#CBD5E1");
  ctx.fillStyle = "#258AF5";
  ctx.beginPath();
  ctx.arc(ix + 19, iconY + 19, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#EF4444";
  ctx.beginPath();
  ctx.moveTo(ix + 19, iconY + 19);
  ctx.lineTo(ix + 26, iconY + 10);
  ctx.lineTo(ix + 22, iconY + 22);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#FFFFFF";
  ctx.beginPath();
  ctx.moveTo(ix + 19, iconY + 19);
  ctx.lineTo(ix + 12, iconY + 28);
  ctx.lineTo(ix + 16, iconY + 16);
  ctx.closePath();
  ctx.fill();

  ix += 48;
  // 3. Messages (emerald green speech bubble)
  drawSq(ix, "#5EE97A", "#22B643");
  ctx.fillStyle = "#FFFFFF";
  ctx.beginPath();
  ctx.ellipse(ix + 19, iconY + 18, 11, 8.5, 0, 0, Math.PI * 2);
  ctx.fill();

  ix += 48;
  // 4. Notes (yellow header + ruled cream pad)
  drawSq(ix, "#FFFBEB", "#E2E8F0");
  ctx.fillStyle = "#F59E0B";
  ctx.beginPath();
  ctx.roundRect(ix, iconY, size, 11, [9, 9, 0, 0]);
  ctx.fill();
  ctx.fillStyle = "rgba(100,116,139,0.45)";
  ctx.fillRect(ix + 6, iconY + 18, size - 12, 1.5);
  ctx.fillRect(ix + 6, iconY + 25, size - 12, 1.5);
  ctx.fillRect(ix + 6, iconY + 32, size - 16, 1.5);

  ix += 48;
  // 5. Calendar (red DEC band + 14)
  drawSq(ix, "#FFFFFF", "#E2E8F0");
  ctx.fillStyle = "#EF4444";
  ctx.beginPath();
  ctx.roundRect(ix, iconY, size, 12, [9, 9, 0, 0]);
  ctx.fill();
  ctx.fillStyle = "#FFFFFF";
  ctx.font = "700 7.5px -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("DEC", ix + 19, iconY + 9);
  ctx.fillStyle = "#0F172A";
  ctx.font = "700 17px -apple-system, sans-serif";
  ctx.fillText("14", ix + 19, iconY + 31);
  ctx.textAlign = "left";

  ix += 48;
  // 6. Drift (white-tile folded kinetic D app icon) + active indicator dot
  drawSq(ix, "#FFFFFF", "#ECF2FA");
  ctx.strokeStyle = "rgba(11, 19, 36, 0.14)";
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.roundRect(ix + 0.5, iconY + 0.5, size - 1, size - 1, 9);
  ctx.stroke();
  ctx.save();
  ctx.translate(ix, iconY);
  ctx.scale(size / 256, size / 256);
  const driftPaths = getDriftLogoPaths();
  if (driftPaths) {
    ctx.fillStyle = "#0B111F";
    ctx.fill(driftPaths.spine);
    const dBotGrad = ctx.createLinearGradient(202, 104, 64, 198);
    dBotGrad.addColorStop(0, "#003AD1");
    dBotGrad.addColorStop(0.45, "#0078FF");
    dBotGrad.addColorStop(1, "#54E8FF");
    ctx.fillStyle = dBotGrad;
    ctx.fill(driftPaths.bot);
    const dTopGrad = ctx.createLinearGradient(74, 52, 198, 146);
    dTopGrad.addColorStop(0, "#60F5FF");
    dTopGrad.addColorStop(0.42, "#12A2FF");
    dTopGrad.addColorStop(1, "#004DFF");
    ctx.fillStyle = dTopGrad;
    ctx.fill(driftPaths.top);
  }
  ctx.restore();
  ctx.fillStyle = "#F2F4F7";
  ctx.beginPath();
  ctx.arc(ix + 19, dockY + 52, 2, 0, Math.PI * 2);
  ctx.fill();

  ix += 48;
  // 7. Xcode / Studio (azure blueprint icon) + active dot
  drawSq(ix, "#3B9EFF", "#1A56DB");
  ctx.strokeStyle = "#FFFFFF";
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(ix + 11, iconY + 29);
  ctx.lineTo(ix + 27, iconY + 10);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(ix + 26, iconY + 11, 3.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = "#F2F4F7";
  ctx.beginPath();
  ctx.arc(ix + 19, dockY + 52, 2, 0, Math.PI * 2);
  ctx.fill();

  ix += 48;
  // 8. Spotify / Music (obsidian green wave emblem) + active dot
  drawSq(ix, "#1E293B", "#0F172A");
  ctx.fillStyle = "#1DB954";
  ctx.beginPath();
  ctx.arc(ix + 19, iconY + 19, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#0F172A";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(ix + 19, iconY + 26, 9, -2.2, -0.95);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(ix + 19, iconY + 26, 6, -2.15, -1.0);
  ctx.stroke();
  ctx.fillStyle = "#F2F4F7";
  ctx.beginPath();
  ctx.arc(ix + 19, dockY + 52, 2, 0, Math.PI * 2);
  ctx.fill();

  // Dock vertical divider
  ix += 48;
  ctx.fillStyle = "rgba(255, 255, 255, 0.22)";
  ctx.fillRect(ix + 2, iconY + 4, 1, size - 8);

  ix += 14;
  // 9. Downloads Folder stack
  drawSq(ix, "#7DD3FC", "#0284C7");
  ctx.fillStyle = "#BAE6FD";
  ctx.beginPath();
  ctx.roundRect(ix + 4, iconY + 8, size - 8, size - 12, 5);
  ctx.fill();

  ix += 48;
  // 10. Trash
  drawSq(ix, "#64748B", "#334155");
  ctx.fillStyle = "#CBD5E1";
  ctx.fillRect(ix + 10, iconY + 11, 18, 3);
  ctx.fillRect(ix + 12, iconY + 15, 14, 15);
}

function paintStaticBackground(canvas: HTMLCanvasElement, mood: KuroMoodKey) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const logicalW = 1280;
  const logicalH = 826;
  const scaleX = canvas.width / logicalW;
  const scaleY = canvas.height / logicalH;
  const cfg = KURO_MOODS[mood];

  ctx.save();
  ctx.scale(scaleX, scaleY);

  // 1. Rich layered macOS Sequoia dark silk wallpaper
  drawMacWallpaper(ctx, logicalW, logicalH, cfg);

  // 2. Translucent macOS Menu Bar
  ctx.fillStyle = "rgba(9, 13, 22, 0.72)";
  ctx.fillRect(0, 0, logicalW, 36);
  ctx.fillStyle = "rgba(255, 255, 255, 0.09)";
  ctx.fillRect(0, 35, logicalW, 1);

  ctx.fillStyle = "rgba(255, 255, 255, 0.94)";
  drawAppleGlyph(ctx, 26, 17, 1.05);

  ctx.font = "700 13px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText("Finder", 46, 22.5);
  ctx.fillStyle = "rgba(242, 244, 247, 0.86)";
  ctx.font = "500 13px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText("File", 98, 22.5);
  ctx.fillText("Edit", 130, 22.5);
  ctx.fillText("View", 164, 22.5);
  ctx.fillText("Go", 204, 22.5);
  ctx.fillText("Window", 232, 22.5);
  ctx.fillText("Help", 288, 22.5);

  // Right macOS Status Icons (Wi-Fi, Spotlight, Battery with terminal nubbin)
  const batteryText = mood === "worried" ? "18%" : "96%";
  // Drift tiny status cat silhouette in menu bar
  ctx.fillStyle = cfg.rim;
  ctx.beginPath();
  ctx.arc(logicalW - 320, 18, 5, 0, Math.PI * 2);
  ctx.fill();
  // Wi-Fi arcs
  ctx.strokeStyle = "rgba(242, 244, 247, 0.88)";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(logicalW - 294, 22, 8.5, -Math.PI * 0.78, -Math.PI * 0.22);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(logicalW - 294, 22, 4.5, -Math.PI * 0.78, -Math.PI * 0.22);
  ctx.stroke();
  ctx.fillStyle = "rgba(242, 244, 247, 0.92)";
  ctx.beginPath();
  ctx.arc(logicalW - 294, 22, 1.6, 0, Math.PI * 2);
  ctx.fill();
  // Spotlight loupe
  ctx.strokeStyle = "rgba(242, 244, 247, 0.88)";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(logicalW - 270, 16, 4.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(logicalW - 267, 19.5);
  ctx.lineTo(logicalW - 263.5, 23);
  ctx.stroke();
  // Battery shell + nubbin + charge bar
  ctx.strokeStyle = "rgba(242, 244, 247, 0.62)";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(logicalW - 246, 11.5, 24, 12.5, 3);
  ctx.stroke();
  ctx.fillStyle = "rgba(242, 244, 247, 0.62)";
  ctx.fillRect(logicalW - 221.5, 15, 2, 5.5);
  ctx.fillStyle = mood === "worried" ? "#E5A93C" : "rgba(242, 244, 247, 0.92)";
  ctx.beginPath();
  ctx.roundRect(logicalW - 244, 13.5, mood === "worried" ? 5 : 19, 8.5, 1.5);
  ctx.fill();
  ctx.font = "500 12.5px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText(batteryText, logicalW - 212, 22.5);

  // 3. Real Open macOS Windows & Desktop Widgets Behind Notch
  drawMacDesktopEnvironment(ctx, mood, cfg);

  // 4. Expanded Drift Hardware Notch Drawer emerging seamlessly from Physical Camera Notch
  const panelW = 640;
  const panelH = mood === "panic" ? 344 : 322;
  const panelX = (logicalW - panelW) / 2;

  ctx.fillStyle = "rgba(0, 0, 0, 0.36)";
  ctx.beginPath();
  ctx.roundRect(panelX - 8, 0, panelW + 16, panelH + 10, [0, 0, 30, 30]);
  ctx.fill();

  ctx.fillStyle = "#020305";
  ctx.beginPath();
  ctx.roundRect(panelX, 0, panelW, panelH, [0, 0, 26, 26]);
  ctx.fill();

  // Subtle metallic rim catchlight echoing mood accent
  ctx.save();
  ctx.strokeStyle = cfg.rim;
  ctx.globalAlpha = 0.34;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(panelX + 1, -2, panelW - 2, panelH + 1, [0, 0, 26, 26]);
  ctx.stroke();
  ctx.restore();

  // Physical MacBook Pro hardware camera notch pill centered cleanly on top edge
  ctx.fillStyle = "#000000";
  ctx.beginPath();
  ctx.roundRect(logicalW / 2 - 76, 0, 152, 28, [0, 0, 10, 10]);
  ctx.fill();
  ctx.fillStyle = "rgba(38, 66, 112, 0.45)";
  ctx.beginPath();
  ctx.arc(logicalW / 2, 14, 3.2, 0, Math.PI * 2);
  ctx.fill();

  const innerX = panelX + 24;
  const innerW = panelW - 48;
  const headerY = 42;

  const headline =
    mood === "sleepy"
      ? "Idle — Ready to sleep"
      : mood === "focused"
        ? "Keeping Mac awake"
        : mood === "alert"
          ? "Agent waiting for input"
          : mood === "cheering"
            ? "Finished! Returning to sleep"
            : mood === "worried"
              ? "Low battery — sleep allowed"
              : "Job failed — Mac held awake";

  const subline =
    mood === "sleepy"
      ? "No active jobs holding system sleep"
      : mood === "focused"
        ? "2 active jobs holding awake"
        : mood === "alert"
          ? "Waiting for your approval"
          : mood === "cheering"
            ? "Release grace window active (24s)"
            : "Battery guard threshold reached";

  ctx.fillStyle = "#F2F4F7";
  ctx.font = "600 19.5px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText(headline, innerX + 76, headerY + 25);

  ctx.fillStyle = "rgba(213, 224, 236, 0.68)";
  ctx.font = "400 13.5px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText(subline, innerX + 76, headerY + 46);

  ctx.fillStyle = "rgba(62, 207, 142, 0.16)";
  ctx.beginPath();
  ctx.roundRect(innerX + innerW - 122, headerY + 10, 56, 24, 999);
  ctx.fill();
  ctx.fillStyle = "#4ADE80";
  ctx.textAlign = "center";
  ctx.font = "600 11.5px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText("✓ Pro", innerX + innerW - 94, headerY + 26);

  ctx.fillStyle = "rgba(213, 224, 236, 0.10)";
  ctx.beginPath();
  ctx.roundRect(innerX + innerW - 58, headerY + 10, 58, 24, 999);
  ctx.fill();
  ctx.fillStyle = "rgba(242, 244, 247, 0.85)";
  ctx.font = "600 11.5px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText(batteryText, innerX + innerW - 29, headerY + 26);
  ctx.textAlign = "left";

  const tabs = [
    { label: "Overview", active: true },
    { label: "Media", active: false },
    { label: "Shelf · 2", active: false },
    { label: "Focus", active: false },
  ];
  let tabX = innerX;
  const tabY = headerY + 72;
  tabs.forEach((tab) => {
    ctx.font = "600 12px -apple-system, BlinkMacSystemFont, sans-serif";
    const tw = ctx.measureText(tab.label).width + 24;
    ctx.fillStyle = tab.active ? "#F2F4F7" : "rgba(255, 255, 255, 0.08)";
    ctx.beginPath();
    ctx.roundRect(tabX, tabY, tw, 26, 999);
    ctx.fill();

    ctx.fillStyle = tab.active ? "#05070B" : "rgba(242, 244, 247, 0.82)";
    ctx.fillText(tab.label, tabX + 12, tabY + 17.5);
    tabX += tw + 8;
  });

  const card1Y = tabY + 38;
  ctx.fillStyle = "rgba(255, 255, 255, 0.055)";
  ctx.strokeStyle = "rgba(213, 224, 236, 0.1)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(innerX, card1Y, innerW, 50, 11);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = cfg.rim;
  ctx.beginPath();
  ctx.arc(innerX + 18, card1Y + 25, 4, 0, Math.PI * 2);
  ctx.fill();

  const row1Title =
    mood === "sleepy"
      ? "All system jobs finished · Idle allowed"
      : mood === "panic"
        ? "Vite Production Build · Exited with error"
        : mood === "alert"
          ? "Design Sync Calendar Alert · Starts in 6m"
          : "Final Cut Export & Downloads";

  ctx.fillStyle = "#F2F4F7";
  ctx.font = "600 13px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText(row1Title, innerX + 34, card1Y + 21);

  const actLabel =
    mood === "sleepy" ? "Idle" : mood === "alert" ? "Join" : mood === "panic" ? "Inspect" : "Active";
  ctx.fillStyle = mood === "focused" ? "rgba(90, 185, 252, 0.16)" : "rgba(255, 255, 255, 0.1)";
  ctx.beginPath();
  ctx.roundRect(innerX + innerW - 82, card1Y + 12, 68, 26, 8);
  ctx.fill();
  ctx.fillStyle = mood === "focused" ? "#5AB9FC" : "#F2F4F7";
  ctx.textAlign = "center";
  ctx.font = "600 11.5px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText(actLabel, innerX + innerW - 48, card1Y + 29);
  ctx.textAlign = "left";

  const card2Y = card1Y + 58;
  ctx.fillStyle = "rgba(255, 255, 255, 0.045)";
  ctx.strokeStyle = "rgba(213, 224, 236, 0.08)";
  ctx.beginPath();
  ctx.roundRect(innerX, card2Y, innerW, 48, 11);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "rgba(90, 185, 252, 0.18)";
  ctx.beginPath();
  ctx.roundRect(innerX + 10, card2Y + 9, 30, 30, 7);
  ctx.fill();
  ctx.fillStyle = "#5AB9FC";
  ctx.font = "600 14px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText("♫", innerX + 20, card2Y + 29);

  ctx.fillStyle = "#F2F4F7";
  ctx.font = "600 13px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText("Late Night Focus — Lo-Fi Streams", innerX + 52, card2Y + 21);
  ctx.fillStyle = "rgba(213, 224, 236, 0.56)";
  ctx.font = "400 11.5px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText("Spotify · AirPods Pro 88%", innerX + 52, card2Y + 37);

  const barY = card2Y + 60;
  ctx.fillStyle = "rgba(213, 224, 236, 0.62)";
  ctx.font = "500 12px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText("Awake:", innerX, barY + 18);

  const presets = ["30m", "1h", "2h", "4h", "Until Stopped"];
  let px = innerX + 48;
  presets.forEach((label, idx) => {
    const selected = mood === "focused" && idx === 4;
    ctx.font = "600 11.5px -apple-system, BlinkMacSystemFont, sans-serif";
    const pw = ctx.measureText(label).width + 20;
    ctx.fillStyle = selected ? "rgba(90, 185, 252, 0.22)" : "rgba(255, 255, 255, 0.09)";
    ctx.beginPath();
    ctx.roundRect(px, barY, pw, 26, 999);
    ctx.fill();
    ctx.fillStyle = selected ? "#5AB9FC" : "rgba(242, 244, 247, 0.88)";
    ctx.fillText(label, px + 10, barY + 17);
    px += pw + 7;
  });

  // 5. Detailed macOS Sequoia Glass Dock
  drawMacDock(ctx, logicalW, logicalH);

  ctx.restore();
}

function paintDisplayCanvas(
  canvas: HTMLCanvasElement,
  bgCanvas: HTMLCanvasElement,
  mood: KuroMoodKey,
  phase = 0,
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.drawImage(bgCanvas, 0, 0);

  const logicalW = 1280;
  const logicalH = 826;
  const scaleX = canvas.width / logicalW;
  const scaleY = canvas.height / logicalH;
  const panelW = 640;
  const panelX = (logicalW - panelW) / 2;
  const innerX = panelX + 24;
  const innerW = panelW - 48;
  const headerY = 42;
  const card1Y = headerY + 72 + 38;
  const card2Y = card1Y + 58;

  ctx.save();
  ctx.scale(scaleX, scaleY);

  // Dynamic Menu Bar Date & Ticking Clock
  ctx.fillStyle = "rgba(242, 244, 247, 0.9)";
  ctx.font = "500 13px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.textAlign = "right";
  ctx.fillText(`Mon Dec 14   ${formatClockSeconds(2, mood === "sleepy" ? 14 : 28, phase)}`, logicalW - 22, 22.5);
  ctx.textAlign = "left";

  // Animated Kuro companion inside Notch Header
  drawKuroOnCanvas(ctx, innerX + 34, headerY + 34, 62, mood, phase);

  // Live elapsed counter subline
  const row1Sub =
    mood === "sleepy"
      ? "Tap a preset below to hold awake anytime"
      : mood === "panic"
        ? "Kept display awake so logs remain visible"
        : mood === "alert"
          ? "Click Join or notify teammates you’re 5m late"
          : `PreventUserIdleSystemSleep · ${formatElapsedMMSS(14, 22, phase)}`;
  ctx.fillStyle = "rgba(213, 224, 236, 0.62)";
  ctx.font = "400 11.5px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText(row1Sub, innerX + 34, card1Y + 38);

  // Subtle waveform bars animating live inside notch
  for (let b = 0; b < 4; b += 1) {
    const h = 5 + Math.abs(Math.sin(phase * 5 + b * 1.1)) * 12;
    ctx.fillStyle = "#5AB9FC";
    ctx.beginPath();
    ctx.roundRect(innerX + innerW - 36 + b * 6, card2Y + 24 - h / 2, 3, h, 2);
    ctx.fill();
  }

  ctx.restore();
}

const subscribeReducedMotion = (cb: () => void) => {
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};

const getReducedMotionSnapshot = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const getReducedMotionServerSnapshot = () => false;

export default function DeviceScene({ mood }: { mood: KuroMoodKey }) {
  const frameRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const backgroundRef = useRef<HTMLCanvasElement | null>(null);
  const elapsedMsRef = useRef(0);
  const [inView, setInView] = useState(false);
  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot,
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let background = backgroundRef.current;
    if (!background) {
      background = document.createElement("canvas");
      background.width = DISPLAY_WIDTH;
      background.height = DISPLAY_HEIGHT;
      backgroundRef.current = background;
    }

    elapsedMsRef.current = 0;
    paintStaticBackground(background, mood);
    paintDisplayCanvas(canvas, background, mood);
  }, [mood, reducedMotion]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting));
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const background = backgroundRef.current;
    if (!canvas || !background || !inView || reducedMotion) return;

    const startTime = performance.now() - elapsedMsRef.current;
    const timer = window.setInterval(() => {
      if (document.hidden || document.documentElement.classList.contains("lenis-scrolling")) return;
      elapsedMsRef.current = performance.now() - startTime;
      paintDisplayCanvas(canvas, background, mood, elapsedMsRef.current / 1000);
    }, DISPLAY_FRAME_MS);

    return () => window.clearInterval(timer);
  }, [inView, mood, reducedMotion]);

  useEffect(() => {
    const frame = frameRef.current;
    const hero = frame?.closest("#top");
    if (!frame || !hero || reducedMotion) return;

    const applyEaseOutReveal = (progress: number) => {
      const easeOutCubic = 1 - (1 - progress) ** 3;
      frame.style.transform = `scale(${0.9 + 0.1 * easeOutCubic})`;
    };

    const trigger = ScrollTrigger.create({
      trigger: hero,
      start: "top top",
      end: "center 22%",
      onUpdate: (self) => applyEaseOutReveal(self.progress),
      onRefresh: (self) => applyEaseOutReveal(self.progress),
    });
    applyEaseOutReveal(trigger.progress);

    return () => {
      trigger.kill();
      frame.style.removeProperty("transform");
    };
  }, [reducedMotion]);

  return (
    <div className="device-canvas-host">
      <div ref={frameRef} className="figma-laptop-shell">
        <Image
          src="/figma/celestial-laptop-shell.webp"
          alt="MacBook Pro displaying Drift in the menu bar notch"
          className="figma-laptop-photo"
          width={2200}
          height={1650}
          priority
          unoptimized
        />
        <div className="figma-laptop-screen-slot">
          <canvas ref={canvasRef} width={DISPLAY_WIDTH} height={DISPLAY_HEIGHT} aria-hidden="true" />
          <div className="figma-laptop-glare" aria-hidden="true" />
        </div>
      </div>
    </div>
  );
}
