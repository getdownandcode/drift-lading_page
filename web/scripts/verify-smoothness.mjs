#!/usr/bin/env node

/**
 * Production smoothness, render-speed, layout, and responsiveness verifier for Drift.
 *
 * Dependency-free Node.js (>=20) verifier using built-in WebSocket + Chrome DevTools Protocol.
 *
 * Usage:
 *   node scripts/verify-smoothness.mjs [options]
 *
 * Options:
 *   --port <port>              Port for `next start -p <port>` (or reuse if already listening)
 *   --url <url>                Base URL of an already-running server (skips spawning `next start`)
 *   --screenshots-dir <path>   Optional directory to save desktop & mobile PNG screenshots
 *   --chrome <path>            Chrome executable path override
 *   --timeout <ms>             Server/page timeout in milliseconds (default: 30000)
 *   --help, -h                 Show help
 */

import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const DEFAULT_CHROME_PATH = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR = path.resolve(SCRIPT_DIR, "..");
const NEXT_BIN = path.join(WEB_DIR, "node_modules", ".bin", "next");

const THRESHOLDS = {
  domContentLoadedMs: 3000,
  loadMs: 5000,
  fcpMs: 2500,
  ttiMs: 5000,
  clsMax: 0.01,
  scrollLongTasksMax: 0,
  scrollP95DtMaxMs: 35,
  scrollDropped35Max: 2,
  scrollDropped50Max: 0,
  inpMaxMs: 200,
};

function printUsage() {
  console.log(`Drift Smoothness & Render Verifier

Usage:
  node scripts/verify-smoothness.mjs [options]

Options:
  --port <port>              Port for next start -p <port> (or reuse active server on that port)
  --url <url>                Base URL of an already-running server (e.g. http://127.0.0.1:3000)
  --screenshots-dir <path>   Save desktop (1440x900) and mobile (390x844) PNG screenshots
  --chrome <path>            Chrome binary path (default: ${DEFAULT_CHROME_PATH})
  --timeout <ms>             Startup & step timeout in ms (default: 30000)
  --help, -h                 Show this help message`);
}

function parseArgs(argv) {
  const opts = {
    port: null,
    url: null,
    screenshotsDir: null,
    chromePath: DEFAULT_CHROME_PATH,
    timeoutMs: 30000,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      printUsage();
      process.exit(0);
    }
    if (arg === "--port") {
      const val = Number(argv[++i]);
      if (!Number.isInteger(val) || val <= 0 || val > 65535) {
        throw new Error(`Invalid --port value: ${argv[i]}`);
      }
      opts.port = val;
      continue;
    }
    if (arg === "--url") {
      const val = argv[++i];
      if (!val) throw new Error("Missing value for --url");
      opts.url = new URL(val).toString().replace(/\/$/, "");
      continue;
    }
    if (arg === "--screenshots-dir") {
      const val = argv[++i];
      if (!val) throw new Error("Missing value for --screenshots-dir");
      opts.screenshotsDir = path.resolve(process.cwd(), val);
      continue;
    }
    if (arg === "--chrome") {
      const val = argv[++i];
      if (!val) throw new Error("Missing value for --chrome");
      opts.chromePath = val;
      continue;
    }
    if (arg === "--timeout") {
      const val = Number(argv[++i]);
      if (!Number.isFinite(val) || val < 1000) {
        throw new Error(`Invalid --timeout value: ${argv[i]}`);
      }
      opts.timeoutMs = val;
      continue;
    }
    throw new Error(`Unknown argument: ${arg}`);
  }

  return opts;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function round(num, digits = 2) {
  if (typeof num !== "number" || !Number.isFinite(num)) return null;
  const factor = 10 ** digits;
  return Math.round(num * factor) / factor;
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "0.0.0.0", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close(() => reject(new Error("Could not allocate free port")));
        return;
      }
      const { port } = address;
      server.close((err) => {
        if (err) reject(err);
        else resolve(port);
      });
    });
  });
}

async function isPortOpen(port, host = "localhost") {
  return new Promise((resolve) => {
    const socket = net.createConnection({ port, host });
    socket.setTimeout(600);
    socket.on("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.on("timeout", () => {
      socket.destroy();
      resolve(false);
    });
    socket.on("error", () => {
      socket.destroy();
      resolve(false);
    });
  });
}

async function waitForHttpReady(baseUrl, timeoutMs, isExited) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (isExited?.()) {
      throw new Error("Next.js server exited prematurely before becoming ready.");
    }
    try {
      const res = await fetch(`${baseUrl}/`, {
        redirect: "manual",
        headers: { connection: "close" },
        signal: AbortSignal.timeout(2500),
      });
      if (res.status > 0) {
        await res.arrayBuffer().catch(() => undefined);
        return;
      }
    } catch {
      // Retry until ready
    }
    await sleep(250);
  }
  throw new Error(`Timed out waiting for server readiness at ${baseUrl}`);
}

async function startNextServerIfNeeded(opts) {
  if (opts.url) {
    await waitForHttpReady(opts.url, opts.timeoutMs, () => false);
    return { baseUrl: opts.url, srv: null, reused: true };
  }

  let port = opts.port;
  if (port !== null) {
    const listening = await isPortOpen(port);
    if (listening) {
      const baseUrl = `http://localhost:${port}`;
      await waitForHttpReady(baseUrl, Math.min(opts.timeoutMs, 5000), () => false);
      return { baseUrl, srv: null, reused: true };
    }
  } else {
    port = await getFreePort();
  }

  const buildIdPath = path.join(WEB_DIR, ".next", "BUILD_ID");
  if (!fs.existsSync(buildIdPath)) {
    throw new Error(
      `Missing production build at ${buildIdPath}. Run "cd web && npm run build" first, or pass --url / --port for a running server.`,
    );
  }
  if (!fs.existsSync(NEXT_BIN)) {
    throw new Error(`Missing Next.js binary at ${NEXT_BIN}. Run "cd web && npm install" first.`);
  }

  const logs = [];
  let exited = false;
  let exitInfo = "";

  const srv = spawn(NEXT_BIN, ["start", "-p", String(port)], {
    cwd: WEB_DIR,
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  });

  const appendLog = (chunk) => {
    const text = chunk.toString();
    logs.push(text);
    if (logs.length > 40) logs.shift();
  };
  srv.stdout.on("data", appendLog);
  srv.stderr.on("data", appendLog);
  srv.on("exit", (code, signal) => {
    exited = true;
    exitInfo = `code=${code ?? "null"} signal=${signal ?? "null"}`;
  });

  const baseUrl = `http://localhost:${port}`;
  try {
    await waitForHttpReady(baseUrl, opts.timeoutMs, () => exited);
  } catch (err) {
    const detail = logs.join("").trim();
    throw new Error(`${err.message}${exitInfo ? ` (${exitInfo})` : ""}\n${detail}`);
  }

  return { baseUrl, srv, reused: false };
}

async function killServerProcessGroup(srv) {
  if (!srv || !srv.pid) return;
  try {
    process.kill(-srv.pid, "SIGTERM");
  } catch {
    return;
  }

  const deadline = Date.now() + 2000;
  while (Date.now() < deadline) {
    try {
      process.kill(-srv.pid, 0);
      await sleep(80);
    } catch {
      return;
    }
  }

  try {
    process.kill(-srv.pid, "SIGKILL");
  } catch {
    // Already dead
  }
}

class CdpClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
  }

  async connect(timeoutMs = 10000) {
    await new Promise((resolve, reject) => {
      const ws = new WebSocket(this.wsUrl);
      this.ws = ws;
      const timer = setTimeout(() => {
        ws.close();
        reject(new Error("Timed out connecting to Chrome CDP WebSocket"));
      }, timeoutMs);

      ws.addEventListener(
        "open",
        () => {
          clearTimeout(timer);
          resolve();
        },
        { once: true },
      );

      ws.addEventListener(
        "error",
        () => {
          clearTimeout(timer);
          reject(new Error("Chrome CDP WebSocket connection failed"));
        },
        { once: true },
      );

      ws.addEventListener("message", (event) => {
        let msg;
        try {
          msg = JSON.parse(String(event.data));
        } catch {
          return;
        }
        if (typeof msg.id === "number") {
          const entry = this.pending.get(msg.id);
          if (!entry) return;
          this.pending.delete(msg.id);
          clearTimeout(entry.timer);
          if (msg.error) {
            entry.reject(new Error(`CDP ${entry.method}: ${msg.error.message}`));
          } else {
            entry.resolve(msg.result);
          }
          return;
        }
        if (msg.method) {
          const handlers = this.listeners.get(msg.method);
          if (handlers) {
            for (const fn of handlers) {
              try {
                fn(msg.params ?? {});
              } catch {
                // Ignore listener error
              }
            }
          }
        }
      });

      ws.addEventListener("close", () => {
        for (const [, entry] of this.pending) {
          clearTimeout(entry.timer);
          entry.reject(new Error(`CDP WebSocket closed while awaiting ${entry.method}`));
        }
        this.pending.clear();
      });
    });
  }

  on(method, fn) {
    let set = this.listeners.get(method);
    if (!set) {
      set = new Set();
      this.listeners.set(method, set);
    }
    set.add(fn);
    return () => set.delete(fn);
  }

  send(method, params = {}, timeoutMs = 15000) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error(`CDP WebSocket not open for ${method}`));
    }
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timeout after ${timeoutMs}ms: ${method}`));
      }, timeoutMs);
      this.pending.set(id, { method, resolve, reject, timer });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression, { awaitPromise = true, timeoutMs = 15000 } = {}) {
    const res = await this.send(
      "Runtime.evaluate",
      {
        expression,
        awaitPromise,
        returnByValue: true,
      },
      timeoutMs,
    );
    if (res?.exceptionDetails) {
      const desc =
        res.exceptionDetails.exception?.description ||
        res.exceptionDetails.text ||
        "Runtime evaluation exception";
      throw new Error(desc);
    }
    return res?.result?.value;
  }

  close() {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.close();
    }
  }
}

async function launchChrome(chromePath, timeoutMs) {
  if (!fs.existsSync(chromePath)) {
    throw new Error(`Google Chrome binary not found at: ${chromePath}`);
  }

  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "drift-cdp-"));
  const chromeArgs = [
    "--headless=new",
    "--remote-debugging-port=0",
    `--user-data-dir=${userDataDir}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-background-timer-throttling",
    "--disable-backgrounding-occluded-windows",
    "--disable-renderer-backgrounding",
    "--disable-dev-shm-usage",
    "--window-size=1440,900",
    "about:blank",
  ];

  const chromeProc = spawn(chromePath, chromeArgs, {
    stdio: ["ignore", "ignore", "pipe"],
  });

  const cdpPort = await new Promise((resolve, reject) => {
    let stderrBuf = "";
    const timer = setTimeout(() => {
      reject(new Error(`Timed out launching Chrome CDP.\n${stderrBuf}`));
    }, timeoutMs);

    chromeProc.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`Chrome exited prematurely (${code}).\n${stderrBuf}`));
    });

    chromeProc.stderr.on("data", (chunk) => {
      stderrBuf += chunk.toString();
      const match = stderrBuf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match) {
        clearTimeout(timer);
        const port = Number(new URL(match[1]).port);
        resolve(port);
      }
    });
  });

  let pageWsUrl = null;
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json();
      const pageTarget = targets.find((item) => item.type === "page" && item.webSocketDebuggerUrl);
      if (pageTarget) {
        pageWsUrl = pageTarget.webSocketDebuggerUrl;
        break;
      }
    } catch {
      // Wait for target list
    }
    await sleep(100);
  }

  if (!pageWsUrl) {
    throw new Error("Could not find a page target WebSocket URL from Chrome CDP.");
  }

  const cdp = new CdpClient(pageWsUrl);
  await cdp.connect(timeoutMs);

  const shutdown = () => {
    try {
      cdp.close();
    } catch {
      // Ignore close error
    }
    try {
      chromeProc.kill("SIGKILL");
    } catch {
      // Ignore kill error
    }
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup error
    }
  };

  return { cdp, shutdown };
}

const PRE_NAV_INSTRUMENTATION = `(() => {
  if (window.__driftPerfInstalled) return;
  window.__driftPerfInstalled = true;

  const perf = {
    runtimeErrors: [],
    fcpMs: null,
    fpMs: null,
    clsNonRecent: 0,
    clsDuringScroll: 0,
    clsEntries: [],
    longTasks: [],
    eventTimings: [],
    scrollActive: false,
    scrollStartMs: null,
    scrollEndMs: null,
    scrollFrameTimes: [],
    lenisSeenAt: null,
    canvasSeenAt: null,
    ttiMs: null,
    heroPaints: 0,
  };
  window.__driftPerf = perf;

  window.addEventListener("error", (ev) => {
    perf.runtimeErrors.push({
      kind: "error",
      message: ev?.message || String(ev?.error || "Window error"),
      filename: ev?.filename || null,
      lineno: ev?.lineno || null,
    });
  });

  window.addEventListener("unhandledrejection", (ev) => {
    const reason = ev?.reason;
    perf.runtimeErrors.push({
      kind: "unhandledrejection",
      message: reason instanceof Error ? reason.message : String(reason ?? "Unhandled rejection"),
    });
  });

  const drawImage = CanvasRenderingContext2D.prototype.drawImage;
  CanvasRenderingContext2D.prototype.drawImage = function (...args) {
    if (this.canvas.matches(".figma-laptop-screen-slot canvas")) perf.heroPaints += 1;
    return drawImage.apply(this, args);
  };

  try {
    const paintObs = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.name === "first-paint" && perf.fpMs === null) {
          perf.fpMs = entry.startTime;
        }
        if (entry.name === "first-contentful-paint" && perf.fcpMs === null) {
          perf.fcpMs = entry.startTime;
        }
      }
    });
    paintObs.observe({ type: "paint", buffered: true });
  } catch {
    // Ignore unsupported observer
  }

  try {
    const clsObs = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        perf.clsEntries.push({
          startTime: entry.startTime,
          value: entry.value,
          hadRecentInput: Boolean(entry.hadRecentInput),
          duringScroll: perf.scrollActive,
        });
        if (perf.scrollActive) {
          perf.clsDuringScroll += entry.value;
        } else if (!entry.hadRecentInput) {
          perf.clsNonRecent += entry.value;
        }
      }
    });
    clsObs.observe({ type: "layout-shift", buffered: true });
  } catch {
    // Ignore unsupported observer
  }

  try {
    const ltObs = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        perf.longTasks.push({
          startTime: entry.startTime,
          duration: entry.duration,
          name: entry.name || "self",
        });
      }
    });
    ltObs.observe({ type: "longtask", buffered: true });
  } catch {
    // Ignore unsupported observer
  }

  try {
    const eventObs = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.name === "click" || entry.name === "pointerup") {
          perf.eventTimings.push({
            name: entry.name,
            startTime: entry.startTime,
            duration: entry.duration,
            processingStart: entry.processingStart,
            processingEnd: entry.processingEnd,
          });
        }
      }
    });
    eventObs.observe({ type: "event", buffered: true, durationThreshold: 16 });
  } catch {
    // Ignore unsupported observer
  }

  const checkTTI = () => {
    const now = performance.now();
    const hasLenis =
      document.documentElement.classList.contains("lenis") &&
      Boolean(window.lenis && window.lenis.version);
    const hasCanvas = perf.heroPaints > 0;

    if (hasLenis && perf.lenisSeenAt === null) perf.lenisSeenAt = now;
    if (hasCanvas && perf.canvasSeenAt === null) perf.canvasSeenAt = now;

    if (hasLenis && hasCanvas) {
      if (perf.ttiMs === null) perf.ttiMs = now;
      return;
    }
    requestAnimationFrame(checkTTI);
  };
  requestAnimationFrame(checkTTI);

  let scrollRafId = null;
  const recordScrollFrame = (ts) => {
    if (!perf.scrollActive) return;
    perf.scrollFrameTimes.push(ts);
    scrollRafId = requestAnimationFrame(recordScrollFrame);
  };

  window.__driftScrollRecorder = {
    start() {
      perf.scrollFrameTimes = [];
      perf.clsDuringScroll = 0;
      perf.scrollStartMs = performance.now();
      perf.scrollEndMs = null;
      perf.scrollActive = true;
      scrollRafId = requestAnimationFrame(recordScrollFrame);
    },
    stop() {
      perf.scrollActive = false;
      perf.scrollEndMs = performance.now();
      if (scrollRafId !== null) {
        cancelAnimationFrame(scrollRafId);
        scrollRafId = null;
      }
    },
  };
})();`;

function computeScrollStats(frameTimes) {
  if (!Array.isArray(frameTimes) || frameTimes.length < 2) {
    return {
      frameCount: frameTimes?.length ?? 0,
      minDt: null,
      p50Dt: null,
      p95Dt: null,
      maxDt: null,
      droppedOver35ms: 0,
      droppedOver50ms: 0,
    };
  }
  const dts = [];
  for (let i = 1; i < frameTimes.length; i += 1) {
    dts.push(frameTimes[i] - frameTimes[i - 1]);
  }
  const sorted = [...dts].sort((a, b) => a - b);
  const percentile = (p) => {
    const idx = Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p));
    return sorted[idx];
  };
  return {
    frameCount: dts.length,
    minDt: round(sorted[0]),
    p50Dt: round(percentile(0.5)),
    p95Dt: round(percentile(0.95)),
    maxDt: round(sorted[sorted.length - 1]),
    droppedOver35ms: dts.filter((dt) => dt > 35).length,
    droppedOver50ms: dts.filter((dt) => dt > 50).length,
  };
}

async function setViewport(cdp, { width, height, deviceScaleFactor = 1, mobile = false }) {
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor,
    mobile,
  });
  await cdp.send("Emulation.setTouchEmulationEnabled", {
    enabled: mobile,
  });
}

async function navigateAndCollect(
  cdp,
  url,
  { settleMs = 800, timeoutMs = 20000, allowErrorStatus = false } = {},
) {
  const targetUrl = new URL(url);
  const cdpExceptions = [];
  let docStatus = null;

  const offException = cdp.on("Runtime.exceptionThrown", (params) => {
    const detail = params?.exceptionDetails;
    cdpExceptions.push({
      text: detail?.text || "Runtime.exceptionThrown",
      description: detail?.exception?.description || null,
      url: detail?.url || null,
      lineNumber: detail?.lineNumber ?? null,
    });
  });

  const offResponse = cdp.on("Network.responseReceived", (params) => {
    if (params.type !== "Document") return;
    try {
      const respUrl = new URL(params.response.url);
      if (respUrl.pathname === targetUrl.pathname && docStatus === null) {
        docStatus = params.response.status;
      }
    } catch {
      // Ignore malformed URL
    }
  });

  const loadFired = new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      offLoad();
      reject(new Error(`Timed out waiting for load event on ${url}`));
    }, timeoutMs);
    const offLoad = cdp.on("Page.loadEventFired", () => {
      clearTimeout(timer);
      offLoad();
      resolve();
    });
  });

  try {
    const navResult = await cdp.send("Page.navigate", { url }, timeoutMs);
    if (navResult?.errorText) {
      if (allowErrorStatus && navResult.errorText === "net::ERR_HTTP_RESPONSE_CODE_FAILURE") {
        await sleep(Math.min(settleMs, 250));
        return {
          docStatus,
          navigationErrorText: navResult.errorText,
          cdpExceptions,
          pageErrors: [],
        };
      }
      throw new Error(`Navigation error for ${url}: ${navResult.errorText}`);
    }
    await loadFired;
    if (settleMs > 0) {
      await sleep(settleMs);
    }

    const pageErrors = await cdp.evaluate(
      `(() => (window.__driftPerf && window.__driftPerf.runtimeErrors) || [])()`,
    );

    return {
      docStatus,
      navigationErrorText: null,
      cdpExceptions,
      pageErrors: Array.isArray(pageErrors) ? pageErrors : [],
    };
  } finally {
    offException();
    offResponse();
  }
}

async function saveScreenshot(cdp, screenshotsDir, filename) {
  if (!screenshotsDir) return null;
  fs.mkdirSync(screenshotsDir, { recursive: true });
  const result = await cdp.send("Page.captureScreenshot", { format: "png" }, 20000);
  const fullPath = path.join(screenshotsDir, filename);
  fs.writeFileSync(fullPath, Buffer.from(result.data, "base64"));
  return fullPath;
}

async function waitForLandingReady(cdp, timeoutMs = 12000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const state = await cdp.evaluate(`(() => {
      const nav = performance.getEntriesByType("navigation")[0];
      const p = window.__driftPerf || {};
      return {
        readyState: document.readyState,
        dcl: nav ? nav.domContentLoadedEventEnd : 0,
        load: nav ? nav.loadEventEnd : 0,
        fcpMs: p.fcpMs,
        ttiMs: p.ttiMs,
        hasLenis: document.documentElement.classList.contains("lenis") && Boolean(window.lenis && window.lenis.version),
        hasCanvas: Boolean(window.__driftPerf?.heroPaints),
      };
    })()`);

    if (
      state?.readyState === "complete" &&
      state.load > 0 &&
      state.hasLenis &&
      state.hasCanvas &&
      state.ttiMs !== null
    ) {
      await cdp.evaluate(`document.fonts ? document.fonts.ready : Promise.resolve()`);
      return state;
    }
    await sleep(100);
  }

  return cdp.evaluate(`(() => {
    const nav = performance.getEntriesByType("navigation")[0];
    const p = window.__driftPerf || {};
    return {
      readyState: document.readyState,
      dcl: nav ? nav.domContentLoadedEventEnd : 0,
      load: nav ? nav.loadEventEnd : 0,
      fcpMs: p.fcpMs,
      ttiMs: p.ttiMs,
      hasLenis: document.documentElement.classList.contains("lenis") && Boolean(window.lenis && window.lenis.version),
      hasCanvas: Boolean(window.__driftPerf?.heroPaints),
    };
  })()`);
}

async function inspectChromeAndAuth(cdp) {
  return cdp.evaluate(`(() => {
    const scrollBehavior = getComputedStyle(document.documentElement).scrollBehavior;
    const siteNavEl = document.querySelector("header.site-nav");
    const headerAnchorTabs = Array.from(document.querySelectorAll('header nav a[href^="#"]')).map((a) =>
      a.getAttribute("href"),
    );

    const candidateLinks = Array.from(
      document.querySelectorAll('a[href^="/login"], a[href^="/sign-up"], a[href^="/account"]'),
    ).filter((el) => !el.closest("footer"));

    const visibleAuthLinks = candidateLinks
      .map((el) => {
        const rect = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        let isFixed = false;
        let cur = el;
        while (cur && cur !== document.documentElement) {
          if (getComputedStyle(cur).position === "fixed") {
            isFixed = true;
            break;
          }
          cur = cur.parentElement;
        }
        return {
          href: el.getAttribute("href"),
          text: el.textContent ? el.textContent.trim() : "",
          visible: rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && Number(style.opacity) > 0,
          isFixed,
          rect: {
            top: Math.round(rect.top),
            left: Math.round(rect.left),
            right: Math.round(rect.right),
            bottom: Math.round(rect.bottom),
            width: Math.round(rect.width),
            height: Math.round(rect.height),
          },
          inViewport:
            rect.top >= 0 &&
            rect.left >= 0 &&
            rect.right <= window.innerWidth + 1 &&
            rect.bottom <= window.innerHeight + 1,
        };
      })
      .filter((item) => item.visible);

    const pillContainer =
      document.querySelector(".site-header .nav-actions") ||
      document.querySelector(".floating-header .nav-actions") ||
      document.querySelector('[class*="auth-pill"], [class*="floating-auth"], [data-auth-pill]');
    const pillRect = pillContainer ? pillContainer.getBoundingClientRect() : null;

    return {
      scrollBehavior,
      siteNavRemoved: siteNavEl === null && headerAnchorTabs.length === 0,
      siteNavFound: siteNavEl !== null,
      headerAnchorTabs,
      visibleAuthLinks,
      pillFound: Boolean(pillContainer && pillRect && pillRect.width > 0),
      pillInViewport: Boolean(
        pillRect &&
          pillRect.top >= 0 &&
          pillRect.left >= 0 &&
          pillRect.right <= window.innerWidth + 1 &&
          pillRect.bottom <= window.innerHeight + 1,
      ),
      overflowX: {
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        ok: document.documentElement.scrollWidth <= window.innerWidth + 1,
      },
    };
  })()`);
}

async function sampleHeroPaints(cdp) {
  const readPaints = () => cdp.evaluate("window.__driftPerf?.heroPaints ?? 0");
  const before = await readPaints();
  await sleep(750);
  return (await readPaints()) - before;
}

async function verifyHeroZoom(cdp) {
  return cdp.evaluate(`(async () => {
    const hero = document.querySelector("#top");
    const shell = hero?.querySelector(".figma-laptop-shell");
    const photo = shell?.querySelector(".figma-laptop-photo");
    const slot = shell?.querySelector(".figma-laptop-screen-slot");
    const canvas = slot?.querySelector("canvas");
    if (!canvas || !photo) return { pass: false, samples: [] };

    const revealEnd = hero.offsetHeight / 2 - innerHeight * 0.22;
    const samples = [];
    for (const fraction of [0, 0.15, 0.35, 0.65, 1, 1.25]) {
      const y = Math.ceil(revealEnd * fraction);
      window.scrollTo({ top: y, behavior: "instant" });
      await new Promise(requestAnimationFrame);
      const screen = canvas.getBoundingClientRect();
      const aperture = slot.getBoundingClientRect();
      const photoBounds = photo.getBoundingClientRect();
      samples.push({
        y,
        scale: new DOMMatrixReadOnly(getComputedStyle(shell).transform).a,
        expectedScale: 1 - 0.1 * (1 - Math.min(1, y / revealEnd)) ** 3,
        alignmentError: Math.max(
          Math.abs(screen.left - aperture.left),
          Math.abs(screen.top - aperture.top),
          Math.abs(screen.width - aperture.width),
          Math.abs(screen.height - aperture.height),
          Math.abs(aperture.left - photoBounds.left - photoBounds.width * 0.2368),
          Math.abs(aperture.top - photoBounds.top - photoBounds.height * 0.2739),
          Math.abs(aperture.width - photoBounds.width * 0.5264),
          Math.abs(aperture.height - photoBounds.height * 0.4528),
        ),
        width: canvas.width,
        height: canvas.height,
      });
    }
    return {
      samples,
      pass: samples.every(({ scale, expectedScale, alignmentError, width, height }) =>
        Math.abs(scale - expectedScale) < 0.002 && alignmentError < 0.1 && width === 1024 && height === 660),
    };
  })()`);
}

async function runScrollSweep(cdp) {
  const maxScroll = await cdp.evaluate(
    `Math.max(0, document.documentElement.scrollHeight - window.innerHeight)`,
  );
  const wheelStepPx = 130;
  const totalSteps = Math.min(140, Math.max(24, Math.ceil((maxScroll || 6000) / wheelStepPx) + 12));

  await cdp.evaluate(`window.__driftScrollRecorder.start()`);

  for (let i = 0; i < totalSteps; i += 1) {
    await cdp.send("Input.dispatchMouseEvent", {
      type: "mouseWheel",
      x: 720,
      y: 450,
      deltaX: 0,
      deltaY: wheelStepPx,
    });
    await sleep(24);
  }

  // Let Lenis inertia & ScrollTrigger updates settle inside the page without CDP polling jitter
  await cdp.evaluate(`new Promise((resolve) => {
    let lastY = window.scrollY;
    let stableFrames = 0;
    const deadline = performance.now() + 2600;
    const check = () => {
      const y = window.scrollY;
      const scrolling = document.documentElement.classList.contains("lenis-scrolling");
      if (!scrolling && Math.abs(y - lastY) < 0.5) {
        stableFrames += 1;
        if (stableFrames >= 6) {
          resolve();
          return;
        }
      } else {
        stableFrames = 0;
      }
      lastY = y;
      if (performance.now() >= deadline) {
        resolve();
        return;
      }
      requestAnimationFrame(check);
    };
    requestAnimationFrame(check);
  })`);

  await cdp.evaluate(`window.__driftScrollRecorder.stop()`);

  const raw = await cdp.evaluate(`(() => {
    const p = window.__driftPerf || {};
    const sStart = p.scrollStartMs ?? 0;
    const sEnd = p.scrollEndMs ?? performance.now();
    const scrollLongTasks = (p.longTasks || []).filter(
      (t) => t.startTime >= sStart && t.startTime <= sEnd,
    );
    const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    return {
      frameTimes: p.scrollFrameTimes || [],
      clsNonRecent: p.clsNonRecent || 0,
      clsDuringScroll: p.clsDuringScroll || 0,
      scrollLongTasks,
      totalLongTasks: (p.longTasks || []).length,
      finalScrollY: window.scrollY,
      maxScroll,
      scrollCoverage: maxScroll > 0 ? window.scrollY / maxScroll : 1,
      overflowX: {
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        ok: document.documentElement.scrollWidth <= window.innerWidth + 1,
      },
    };
  })()`);

  const stats = computeScrollStats(raw.frameTimes);
  const clsTotal = round(raw.clsNonRecent + raw.clsDuringScroll, 5) ?? 0;
  return {
    ...stats,
    clsTotal,
    clsNonRecent: round(raw.clsNonRecent, 5) ?? 0,
    clsDuringScroll: round(raw.clsDuringScroll, 5) ?? 0,
    longTasks: raw.scrollLongTasks.length,
    scrollLongTaskDetails: raw.scrollLongTasks,
    totalPageLongTasks: raw.totalLongTasks,
    finalScrollY: Math.round(raw.finalScrollY),
    maxScroll: Math.round(raw.maxScroll),
    scrollCoverage: round(raw.scrollCoverage, 3),
    overflowX: raw.overflowX,
  };
}

async function scrollElementToCenter(cdp, locatorScript) {
  const info = await cdp.evaluate(`(() => {
    const el = (${locatorScript})();
    if (!el) return { found: false };
    el.scrollIntoView({ block: "center", behavior: "instant" });
    return { found: true };
  })()`);
  if (!info?.found) {
    return { found: false };
  }
  await cdp.evaluate(`new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))`);
  return cdp.evaluate(`(() => {
    const el = (${locatorScript})();
    if (!el) return { found: false };
    const rect = el.getBoundingClientRect();
    const cx = Math.round(rect.left + rect.width / 2);
    const cy = Math.round(rect.top + rect.height / 2);
    const hit = document.elementFromPoint(cx, cy);
    return {
      found: true,
      cx,
      cy,
      width: Math.round(rect.width),
      height: Math.round(rect.height),
      clickable: Boolean(hit && (el === hit || el.contains(hit) || hit.contains(el))),
    };
  })()`);
}

async function measureClickInteraction(cdp, { name, locatorScript, captureBeforeScript, verifyAfterScript }) {
  const target = await scrollElementToCenter(cdp, locatorScript);
  if (!target.found) {
    return { name, pass: false, latencyMs: null, error: "Target control not found" };
  }
  if (target.width === 0 || target.height === 0) {
    return { name, pass: false, latencyMs: null, error: "Target control has zero dimensions" };
  }

  const beforeState = captureBeforeScript ? await cdp.evaluate(`(${captureBeforeScript})()`) : null;

  await cdp.evaluate(`(() => {
    window.__driftClickMeasure = new Promise((resolve) => {
      const onClick = () => {
        const t0 = performance.now();
        requestAnimationFrame(() => {
          setTimeout(() => {
            resolve(performance.now() - t0);
          }, 0);
        });
      };
      window.addEventListener("click", onClick, { capture: true, once: true });
    });
    window.__driftInpBaseCount = (window.__driftPerf?.eventTimings || []).length;
  })()`);

  await cdp.send("Input.dispatchMouseEvent", {
    type: "mousePressed",
    x: target.cx,
    y: target.cy,
    button: "left",
    clickCount: 1,
  });
  await cdp.send("Input.dispatchMouseEvent", {
    type: "mouseReleased",
    x: target.cx,
    y: target.cy,
    button: "left",
    clickCount: 1,
  });

  const latencyMs = await cdp.evaluate(`Promise.race([
    window.__driftClickMeasure,
    new Promise((_, rej) => setTimeout(() => rej(new Error("Click paint timeout")), 4000))
  ])`);

  await sleep(60);

  const inpDuration = await cdp.evaluate(`(() => {
    const entries = (window.__driftPerf?.eventTimings || []).slice(window.__driftInpBaseCount || 0);
    if (!entries.length) return null;
    return Math.max(...entries.map((e) => e.duration));
  })()`);

  const afterVerification = await cdp.evaluate(
    `(${verifyAfterScript})(${JSON.stringify(beforeState)})`,
  );

  const measuredMs = round(latencyMs);
  const pass = Boolean(afterVerification?.ok) && measuredMs !== null && measuredMs <= THRESHOLDS.inpMaxMs;

  return {
    name,
    pass,
    latencyMs: measuredMs,
    eventTimingMs: inpDuration !== null ? round(inpDuration) : null,
    verified: Boolean(afterVerification?.ok),
    detail: afterVerification?.detail ?? null,
    clickable: target.clickable,
  };
}

async function testInteractiveControls(cdp) {
  const interactions = [
    {
      name: "Bento timer preset toggle",
      locatorScript: `() => document.querySelector("#cli .bento-pill-btn:not(.is-selected)")`,
      captureBeforeScript: `() => ({
        chipText: document.querySelector("#cli .bento-status-chip")?.textContent?.trim() || "",
        targetText: document.querySelector("#cli .bento-pill-btn:not(.is-selected)")?.textContent?.trim() || "",
      })`,
      verifyAfterScript: `(before) => {
        const chipText = document.querySelector("#cli .bento-status-chip")?.textContent?.trim() || "";
        const selected = document.querySelector("#cli .bento-pill-btn.is-selected");
        const ok = Boolean(selected && selected.textContent?.trim() === before.targetText && chipText !== before.chipText);
        return { ok, detail: chipText || null };
      }`,
    },
    {
      name: "Sleep Trap stage click",
      locatorScript: `() => document.querySelector("#sleep-trap button.sleep-editorial-beat:not(.is-active), #sleep-trap button.story-row:not(.is-active)")`,
      captureBeforeScript: `() => {
        const target = document.querySelector("#sleep-trap button.sleep-editorial-beat:not(.is-active), #sleep-trap button.story-row:not(.is-active)");
        const all = Array.from(document.querySelectorAll("#sleep-trap button.sleep-editorial-beat, #sleep-trap button.story-row"));
        return { targetIndex: all.indexOf(target) };
      }`,
      verifyAfterScript: `(before) => {
        const all = Array.from(document.querySelectorAll("#sleep-trap button.sleep-editorial-beat, #sleep-trap button.story-row"));
        const target = all[before.targetIndex];
        const ok = Boolean(target && (target.classList.contains("is-active") || target.getAttribute("aria-pressed") === "true"));
        return { ok, detail: \`stageIndex=\${before.targetIndex}\` };
      }`,
    },
    {
      name: "Watch Engine rule toggle",
      locatorScript: `() => document.querySelector("#engine .sim-rules label.rule-row")`,
      captureBeforeScript: `() => {
        const input = document.querySelector("#engine .sim-rules label.rule-row input[type='checkbox']");
        return { checked: Boolean(input?.checked), notch: document.querySelector("#engine .sim-notch")?.textContent?.trim() || "" };
      }`,
      verifyAfterScript: `(before) => {
        const input = document.querySelector("#engine .sim-rules label.rule-row input[type='checkbox']");
        const afterChecked = Boolean(input?.checked);
        const notch = document.querySelector("#engine .sim-notch")?.textContent?.trim();
        return { ok: afterChecked !== before.checked && notch !== before.notch, detail: \`checked=\${before.checked}->\${afterChecked}\` };
      }`,
    },
    {
      name: "Watch Engine low battery",
      locatorScript: `() => document.querySelector("#engine .sim-triggers button[aria-pressed='false']")`,
      captureBeforeScript: `() => ({ status: document.querySelector("#engine .sim-status")?.textContent })`,
      verifyAfterScript: `(before) => {
        const notch = document.querySelector("#engine .sim-notch")?.textContent?.trim();
        const status = document.querySelector("#engine .sim-status")?.textContent;
        return { ok: before.status === "Keeping Mac awake" && status === "Safe to sleep" && notch === "Battery low · Sleeping", detail: status };
      }`,
    },
    {
      name: "Watch Engine failed build",
      locatorScript: `() => Array.from(document.querySelectorAll("#engine .sim-triggers button")).find((b) => /failed build/i.test(b.textContent || ""))`,
      captureBeforeScript: `() => ({ count: document.querySelectorAll("#engine .sim-banner.is-failed").length })`,
      verifyAfterScript: `(before) => {
        const count = document.querySelectorAll("#engine .sim-banner.is-failed").length;
        return { ok: count > before.count, detail: \`failedBanners=\${count}\` };
      }`,
    },
    {
      name: "Craft Notch/Pill morph toggle",
      locatorScript: `() => document.querySelector("#craft .shape-toggle button:not(.active)")`,
      captureBeforeScript: `() => ({
        pillClass: document.querySelector("#craft .sketch-pill-morph")?.className || "",
      })`,
      verifyAfterScript: `(before) => {
        const pillClass = document.querySelector("#craft .sketch-pill-morph")?.className || "";
        return { ok: pillClass !== before.pillClass && pillClass.includes("is-pill"), detail: pillClass };
      }`,
    },
    {
      name: "Pricing currency toggle",
      locatorScript: `() => document.querySelector("#pricing .currency-switch button:not(.active)")`,
      captureBeforeScript: `() => ({
        activeText: document.querySelector("#pricing .currency-switch button.active")?.textContent?.trim() || "",
      })`,
      verifyAfterScript: `(before) => {
        const activeText = document.querySelector("#pricing .currency-switch button.active")?.textContent?.trim() || "";
        const cardText = document.querySelector("#pricing .plan-card")?.textContent || "";
        return { ok: activeText !== before.activeText && cardText.includes("₹"), detail: activeText };
      }`,
    },
    {
      name: "Pricing FAQ accordion",
      locatorScript: `() => document.querySelector('#pricing .faq-list button.faq-trigger[aria-expanded="false"]')`,
      captureBeforeScript: `() => {
        const btn = document.querySelector('#pricing .faq-list button.faq-trigger[aria-expanded="false"]');
        const all = Array.from(document.querySelectorAll("#pricing .faq-list button.faq-trigger"));
        return { index: all.indexOf(btn) };
      }`,
      verifyAfterScript: `(before) => {
        const all = Array.from(document.querySelectorAll("#pricing .faq-list button.faq-trigger"));
        const btn = all[before.index];
        const expanded = btn?.getAttribute("aria-expanded") === "true";
        return { ok: expanded, detail: \`faqIndex=\${before.index}\` };
      }`,
    },
  ];

  const results = [];
  for (const item of interactions) {
    const outcome = await measureClickInteraction(cdp, item);
    results.push(outcome);
  }
  return results;
}

async function verifyFloatingAuthPillNavigation(cdp, baseUrl) {
  const pillLink = await cdp.evaluate(`(() => {
    const link = Array.from(
      document.querySelectorAll('a[href^="/login"], a[href^="/sign-up"]'),
    ).find((el) => {
      if (el.closest("footer")) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
    if (!link) return { found: false };
    const rect = link.getBoundingClientRect();
    return {
      found: true,
      href: link.getAttribute("href"),
      cx: Math.round(rect.left + rect.width / 2),
      cy: Math.round(rect.top + rect.height / 2),
    };
  })()`);

  if (!pillLink?.found) {
    return { pass: false, error: "Floating auth pill link not found in viewport" };
  }

  const cdpExceptions = [];
  const offEx = cdp.on("Runtime.exceptionThrown", (params) => {
    cdpExceptions.push(params?.exceptionDetails?.text || "Runtime.exceptionThrown");
  });

  try {
    await cdp.send("Input.dispatchMouseEvent", {
      type: "mousePressed",
      x: pillLink.cx,
      y: pillLink.cy,
      button: "left",
      clickCount: 1,
    });
    await cdp.send("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      x: pillLink.cx,
      y: pillLink.cy,
      button: "left",
      clickCount: 1,
    });

    const targetPathname = new URL(pillLink.href, baseUrl).pathname;
    const deadline = Date.now() + 8000;
    let currentPath = "";
    while (Date.now() < deadline) {
      currentPath = await cdp.evaluate(`window.location.pathname`);
      if (currentPath === targetPathname) break;
      await sleep(100);
    }

    await sleep(400);
    const pageErrors = await cdp.evaluate(
      `(() => (window.__driftPerf && window.__driftPerf.runtimeErrors) || [])()`,
    );

    const pass =
      currentPath === targetPathname &&
      cdpExceptions.length === 0 &&
      (!Array.isArray(pageErrors) || pageErrors.length === 0);

    return {
      pass,
      clickedHref: pillLink.href,
      landedPath: currentPath,
      runtimeErrors: cdpExceptions.length + (pageErrors?.length ?? 0),
    };
  } finally {
    offEx();
  }
}

async function captureDesktopChapters(cdp, screenshotsDir) {
  if (!screenshotsDir) return [];
  const saved = [];

  await cdp.evaluate(`window.scrollTo({ top: 160, behavior: "instant" })`);
  await sleep(250);
  const midZoomShot = await saveScreenshot(cdp, screenshotsDir, "01a-desktop-hero-mid-zoom.png");
  if (midZoomShot) saved.push(midZoomShot);

  const laptopTarget = await scrollElementToCenter(cdp, `() => document.querySelector("#laptop-showcase .device-stage")`);
  if (!laptopTarget?.found) {
    await cdp.evaluate(`window.scrollTo({ top: 480, behavior: "instant" })`);
  }
  await sleep(650);
  const zoomShot = await saveScreenshot(cdp, screenshotsDir, "01b-desktop-hero-notch-zoom.png");
  if (zoomShot) saved.push(zoomShot);

  const chapters = [
    { id: "sleep-trap", file: "02-desktop-sleep-trap.png" },
    { id: "engine", file: "03-desktop-watch-engine.png" },
    { id: "cli", file: "04-desktop-cli.png" },
    { id: "craft", file: "05-desktop-craft.png" },
    { selector: "#craft .craft-hardware-stage", block: "center", file: "05b-desktop-craft-morph.png" },
    { id: "pricing", file: "06-desktop-pricing.png" },
  ];
  for (const ch of chapters) {
    await cdp.evaluate(`(() => {
      const el = ${
        ch.selector
          ? `document.querySelector(${JSON.stringify(ch.selector)})`
          : `document.getElementById(${JSON.stringify(ch.id)})`
      };
      if (el) el.scrollIntoView({ block: ${JSON.stringify(ch.block ?? "start")}, behavior: "instant" });
    })()`);
    await sleep(450);
    const savedPath = await saveScreenshot(cdp, screenshotsDir, ch.file);
    if (savedPath) saved.push(savedPath);
  }
  return saved;
}

async function verifyMobileViewport(cdp, baseUrl, screenshotsDir, timeoutMs) {
  await setViewport(cdp, { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  const nav = await navigateAndCollect(cdp, `${baseUrl}/`, { settleMs: 600, timeoutMs });
  const ready = await waitForLandingReady(cdp, 12000);
  await sleep(400);

  const initialCheck = await inspectChromeAndAuth(cdp);
  const screenshots = [];
  const heroShot = await saveScreenshot(cdp, screenshotsDir, "07-mobile-hero.png");
  if (heroShot) screenshots.push(heroShot);

  const chapterCheckpoints = ["sleep-trap", "engine", "cli", "craft", "pricing"];
  const overflowChecks = [
    {
      location: "top",
      ...initialCheck.overflowX,
    },
  ];

  for (const id of chapterCheckpoints) {
    await cdp.evaluate(`(() => {
      const el = document.getElementById(${JSON.stringify(id)});
      if (el) el.scrollIntoView({ block: "start", behavior: "instant" });
    })()`);
    await sleep(400);
    const ov = await cdp.evaluate(`(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      ok: document.documentElement.scrollWidth <= window.innerWidth + 1,
    }))()`);
    overflowChecks.push({ location: id, ...ov });

    if (id === "engine") {
      const shot = await saveScreenshot(cdp, screenshotsDir, "08-mobile-watch-engine.png");
      if (shot) screenshots.push(shot);
    }
    if (id === "pricing") {
      const shot = await saveScreenshot(cdp, screenshotsDir, "09-mobile-pricing.png");
      if (shot) screenshots.push(shot);
    }
  }

  const heroZoom = await verifyHeroZoom(cdp);

  if (screenshotsDir) {
    await navigateAndCollect(cdp, `${baseUrl}/login`, { settleMs: 900, timeoutMs });
    const mobileLoginShot = await saveScreenshot(cdp, screenshotsDir, "12-mobile-login.png");
    if (mobileLoginShot) screenshots.push(mobileLoginShot);
  }

  const runtimeErrorCount = nav.cdpExceptions.length + nav.pageErrors.length;
  const zeroOverflow = overflowChecks.every((item) => item.ok);
  const maxScrollWidth = Math.max(...overflowChecks.map((item) => item.scrollWidth));

  return {
    pass:
      runtimeErrorCount === 0 &&
      zeroOverflow &&
      heroZoom.pass &&
      initialCheck.scrollBehavior === "auto" &&
      initialCheck.siteNavRemoved &&
      initialCheck.visibleAuthLinks.length > 0 &&
      initialCheck.pillInViewport &&
      Boolean(ready.hasCanvas),
    viewport: "390x844",
    runtimeErrors: runtimeErrorCount,
    scrollBehavior: initialCheck.scrollBehavior,
    siteNavRemoved: initialCheck.siteNavRemoved,
    floatingAuthPillVisible: initialCheck.visibleAuthLinks.length > 0 && initialCheck.pillInViewport,
    hasCanvas: Boolean(ready.hasCanvas),
    zeroOverflow,
    heroZoom,
    maxScrollWidth,
    overflowChecks,
    screenshots,
  };
}

async function verifyRoutesAndSecurity(cdp, baseUrl, timeoutMs) {
  const routes = [
    { path: "/", expectedStatus: 200 },
    { path: "/login", expectedStatus: 200 },
    { path: "/sign-up", expectedStatus: 200 },
    { path: "/sso-callback", expectedStatus: 200 },
    { path: "/admin", expectedStatus: 404 },
  ];

  const results = [];
  for (const route of routes) {
    const targetUrl = `${baseUrl}${route.path}`;
    const res = await fetch(targetUrl, {
      redirect: "manual",
      headers: { connection: "close" },
      signal: AbortSignal.timeout(10000),
    });
    const fetchStatus = res.status;
    await res.arrayBuffer().catch(() => undefined);

    const browserResult = await navigateAndCollect(cdp, targetUrl, {
      settleMs: route.path === "/admin" ? 300 : 1100,
      timeoutMs,
      allowErrorStatus: route.expectedStatus >= 400,
    });

    const runtimeErrors = browserResult.cdpExceptions.length + browserResult.pageErrors.length;
    const statusOk =
      fetchStatus === route.expectedStatus &&
      (browserResult.docStatus === null || browserResult.docStatus === route.expectedStatus);
    const errorsOk = route.path === "/admin" ? true : runtimeErrors === 0;

    results.push({
      path: route.path,
      expectedStatus: route.expectedStatus,
      fetchStatus,
      browserStatus: browserResult.docStatus,
      runtimeErrors,
      cdpExceptions: browserResult.cdpExceptions,
      pageErrors: browserResult.pageErrors,
      pass: statusOk && errorsOk,
    });
  }
  return results;
}

function buildScorecard(report) {
  const lines = [];
  const mark = (ok) => (ok ? "PASS" : "FAIL");

  lines.push("");
  lines.push("=== Drift Smoothness, Render-Speed & Responsiveness Scorecard ===");
  lines.push(`Target URL: ${report.baseUrl}`);
  lines.push("");

  lines.push(
    `[${mark(report.checks.routes.pass)}] Routes & Security (/ , /login, /sign-up, /sso-callback = 200 & 0 errors; /admin = 404)`,
  );
  for (const r of report.routes) {
    lines.push(
      `   - ${r.path}: HTTP ${r.fetchStatus} (browser ${r.browserStatus ?? "n/a"}), runtimeErrors=${r.runtimeErrors} [${mark(r.pass)}]`,
    );
  }

  const rs = report.renderSpeed;
  lines.push(
    `[${mark(report.checks.renderSpeed.pass)}] Render Speed (/): DCL=${rs.domContentLoadedMs}ms, Load=${rs.loadMs}ms, FCP=${rs.fcpMs}ms, TTI(lenis+canvas)=${rs.ttiMs}ms`,
  );

  const sc = report.scrollSmoothness;
  lines.push(
    `[${mark(report.checks.scrollSmoothness.pass)}] Scroll Smoothness: frames=${sc.frameCount}, min=${sc.minDt}ms, p50=${sc.p50Dt}ms, p95=${sc.p95Dt}ms, max=${sc.maxDt}ms, >35ms=${sc.droppedOver35ms}, >50ms=${sc.droppedOver50ms}, CLS=${sc.clsTotal}, scrollLongTasks=${sc.longTasks}`,
  );

  const nav = report.navigationAndChrome;
  lines.push(
    `[${mark(report.checks.navigationAndChrome.pass)}] Chrome & Scroll Config: scrollBehavior=${nav.scrollBehavior}, siteNavRemoved=${nav.siteNavRemoved}, floatingAuthPillVisible=${nav.floatingAuthPillVisible}, floatingAuthPillWorks=${nav.floatingAuthPillWorks}`,
  );

  const paints = report.heroCanvasPause;
  lines.push(
    `[${mark(report.checks.heroCanvasPause.pass)}] Hero Canvas Paints: visible=${paints.visible}, offscreen=${paints.offscreen}, resumed=${paints.resumed}`,
    `[${mark(report.checks.heroZoom.pass)}] Hero Zoom: 1024×660 backing store and screen alignment across ${report.heroZoom.samples.length} desktop and ${report.mobileViewport.heroZoom.samples.length} mobile scroll positions`,
  );

  lines.push(`[${mark(report.checks.interactiveResponsiveness.pass)}] Interactive Responsiveness (INP <= ${THRESHOLDS.inpMaxMs}ms):`);
  for (const item of report.interactiveControls) {
    lines.push(
      `   - ${item.name}: ${item.latencyMs ?? "n/a"}ms (verified=${item.verified}) [${mark(item.pass)}]`,
    );
  }

  lines.push(
    `[${mark(report.checks.desktopViewport.pass)}] Desktop Viewport (1440x900): scrollWidth=${report.desktopViewport.maxScrollWidth}px <= 1441px`,
  );
  lines.push(
    `[${mark(report.checks.mobileViewport.pass)}] Mobile Viewport (390x844): scrollWidth=${report.mobileViewport.maxScrollWidth}px <= 391px, runtimeErrors=${report.mobileViewport.runtimeErrors}`,
  );
  lines.push("");
  lines.push(`OVERALL: ${report.passed ? "PASS" : "FAIL"}`);
  lines.push("");
  return lines.join("\n");
}

async function main() {
  const majorNode = Number(process.versions.node.split(".")[0]);
  if (majorNode < 20 || typeof globalThis.WebSocket !== "function") {
    throw new Error("Node.js >= 20 with built-in WebSocket is required.");
  }

  const opts = parseArgs(process.argv.slice(2));
  let srv = null;
  let chromeShutdown = null;
  let cleanedUp = false;

  const cleanup = async () => {
    if (cleanedUp) return;
    cleanedUp = true;
    if (chromeShutdown) chromeShutdown();
    if (srv) await killServerProcessGroup(srv);
  };

  const handleSignal = async (signal) => {
    await cleanup();
    process.exit(signal === "SIGINT" ? 130 : 143);
  };
  process.on("SIGINT", handleSignal);
  process.on("SIGTERM", handleSignal);

  try {
    const serverInfo = await startNextServerIfNeeded(opts);
    srv = serverInfo.srv;
    const baseUrl = serverInfo.baseUrl;

    const chrome = await launchChrome(opts.chromePath, opts.timeoutMs);
    chromeShutdown = chrome.shutdown;
    const { cdp } = chrome;

    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Network.enable");
    await cdp.send("Page.addScriptToEvaluateOnNewDocument", {
      source: PRE_NAV_INSTRUMENTATION,
    });

    // 1. Desktop route HTTP status & unauthenticated runtime checks
    await setViewport(cdp, { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    const routeResults = await verifyRoutesAndSecurity(cdp, baseUrl, opts.timeoutMs);
    const routesPass = routeResults.every((r) => r.pass);

    // 2. Fresh Desktop (1440x900) Landing Page load for Render Speed + Smoothness
    const landingNav = await navigateAndCollect(cdp, `${baseUrl}/`, {
      settleMs: 120,
      timeoutMs: opts.timeoutMs,
    });
    const screenshots = [];
    const preloaderShot = await saveScreenshot(cdp, opts.screenshotsDir, "00-desktop-preloader.png");
    if (preloaderShot) screenshots.push(preloaderShot);
    const readyState = await waitForLandingReady(cdp, 12000);
    await sleep(1100);

    const renderSpeed = {
      domContentLoadedMs: round(readyState.dcl),
      loadMs: round(readyState.load),
      fcpMs: round(readyState.fcpMs),
      ttiMs: round(readyState.ttiMs),
      hasLenis: Boolean(readyState.hasLenis),
      hasCanvas: Boolean(readyState.hasCanvas),
      runtimeErrors: landingNav.cdpExceptions.length + landingNav.pageErrors.length,
    };

    const renderSpeedPass =
      renderSpeed.runtimeErrors === 0 &&
      renderSpeed.hasLenis &&
      renderSpeed.hasCanvas &&
      renderSpeed.domContentLoadedMs !== null &&
      renderSpeed.domContentLoadedMs <= THRESHOLDS.domContentLoadedMs &&
      renderSpeed.loadMs !== null &&
      renderSpeed.loadMs <= THRESHOLDS.loadMs &&
      renderSpeed.fcpMs !== null &&
      renderSpeed.fcpMs <= THRESHOLDS.fcpMs &&
      renderSpeed.ttiMs !== null &&
      renderSpeed.ttiMs <= THRESHOLDS.ttiMs;

    const desktopHeroShot = await saveScreenshot(cdp, opts.screenshotsDir, "01-desktop-hero.png");
    if (desktopHeroShot) screenshots.push(desktopHeroShot);

    // 3. Pre-scroll Chrome checks and visible hero canvas paints
    const preScrollChrome = await inspectChromeAndAuth(cdp);
    const visiblePaints = await sampleHeroPaints(cdp);

    // 4. Incremental mouseWheel scroll sweep (Acts I -> VI)
    const scrollSmoothness = await runScrollSweep(cdp);
    const postScrollChrome = await inspectChromeAndAuth(cdp);

    // 5. Verify that the hero canvas stops painting offscreen and resumes on return.
    await sleep(350);
    const offscreenPaints = await sampleHeroPaints(cdp);
    await cdp.evaluate(`window.scrollTo({ top: 0, behavior: "instant" })`);
    await sleep(300);
    const resumedPaints = await sampleHeroPaints(cdp);
    const heroZoom = await verifyHeroZoom(cdp);

    const scrollSmoothnessPass =
      scrollSmoothness.frameCount >= 20 &&
      scrollSmoothness.p95Dt !== null &&
      scrollSmoothness.p95Dt <= THRESHOLDS.scrollP95DtMaxMs &&
      scrollSmoothness.droppedOver35ms <= THRESHOLDS.scrollDropped35Max &&
      scrollSmoothness.droppedOver50ms <= THRESHOLDS.scrollDropped50Max &&
      scrollSmoothness.clsTotal <= THRESHOLDS.clsMax &&
      scrollSmoothness.longTasks <= THRESHOLDS.scrollLongTasksMax &&
      scrollSmoothness.scrollCoverage >= 0.9;

    const heroCanvasPause = { visible: visiblePaints, offscreen: offscreenPaints, resumed: resumedPaints };
    const heroCanvasPausePass = visiblePaints > 0 && offscreenPaints === 0 && resumedPaints > 0;

    // 6. Desktop chapter screenshots (captured after scroll sweep so screenshots never add frame jitter)
    const chapterShots = await captureDesktopChapters(cdp, opts.screenshotsDir);
    screenshots.push(...chapterShots);

    // 7. Interactive Responsiveness (INP-style click-to-next-paint across all 7 controls)
    const interactiveControls = await testInteractiveControls(cdp);
    const interactivePass = interactiveControls.every((c) => c.pass);

    if (opts.screenshotsDir) {
      const modalTrigger = await scrollElementToCenter(
        cdp,
        `() => document.querySelector("#pricing .plan-card button.button-primary")`,
      );
      if (modalTrigger?.found) {
        await cdp.send("Input.dispatchMouseEvent", {
          type: "mousePressed",
          x: modalTrigger.cx,
          y: modalTrigger.cy,
          button: "left",
          clickCount: 1,
        });
        await cdp.send("Input.dispatchMouseEvent", {
          type: "mouseReleased",
          x: modalTrigger.cx,
          y: modalTrigger.cy,
          button: "left",
          clickCount: 1,
        });
        await sleep(320);
        const modalShot = await saveScreenshot(cdp, opts.screenshotsDir, "13-desktop-checkout-modal.png");
        if (modalShot) screenshots.push(modalShot);
        await cdp.evaluate(`(() => {
          window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        })()`);
        await sleep(180);
      }
    }

    // 8. Verify floating auth pill actually navigates cleanly when clicked
    const pillClickResult = await verifyFloatingAuthPillNavigation(cdp, baseUrl);
    if (opts.screenshotsDir) {
      await navigateAndCollect(cdp, `${baseUrl}/login`, { settleMs: 900, timeoutMs: opts.timeoutMs });
      const desktopLoginShot = await saveScreenshot(cdp, opts.screenshotsDir, "10-desktop-login.png");
      if (desktopLoginShot) screenshots.push(desktopLoginShot);
      await navigateAndCollect(cdp, `${baseUrl}/sign-up`, { settleMs: 900, timeoutMs: opts.timeoutMs });
      const desktopSignupShot = await saveScreenshot(cdp, opts.screenshotsDir, "11-desktop-signup.png");
      if (desktopSignupShot) screenshots.push(desktopSignupShot);
      await navigateAndCollect(cdp, `${baseUrl}/sso-callback`, { settleMs: 700, timeoutMs: opts.timeoutMs });
      const desktopSsoShot = await saveScreenshot(cdp, opts.screenshotsDir, "12-desktop-sso-callback.png");
      if (desktopSsoShot) screenshots.push(desktopSsoShot);
      await navigateAndCollect(cdp, `${baseUrl}/account`, { settleMs: 900, timeoutMs: opts.timeoutMs });
      const desktopAccountShot = await saveScreenshot(cdp, opts.screenshotsDir, "14-desktop-account.png");
      if (desktopAccountShot) screenshots.push(desktopAccountShot);
    }
    const navAndChrome = {
      scrollBehavior: preScrollChrome.scrollBehavior,
      siteNavRemoved: preScrollChrome.siteNavRemoved,
      floatingAuthPillVisible:
        preScrollChrome.visibleAuthLinks.length > 0 &&
        preScrollChrome.pillInViewport &&
        postScrollChrome.visibleAuthLinks.length > 0 &&
        postScrollChrome.pillInViewport &&
        preScrollChrome.visibleAuthLinks.some((a) => a.isFixed),
      floatingAuthPillWorks: Boolean(pillClickResult.pass),
      pillNavigation: pillClickResult,
    };
    const navAndChromePass =
      navAndChrome.scrollBehavior === "auto" &&
      navAndChrome.siteNavRemoved &&
      navAndChrome.floatingAuthPillVisible &&
      navAndChrome.floatingAuthPillWorks;

    const desktopMaxScrollWidth = Math.max(
      preScrollChrome.overflowX.scrollWidth,
      scrollSmoothness.overflowX.scrollWidth,
    );
    const desktopViewport = {
      viewport: "1440x900",
      zeroOverflow: preScrollChrome.overflowX.ok && scrollSmoothness.overflowX.ok,
      maxScrollWidth: desktopMaxScrollWidth,
    };

    // 9. Mobile (390x844) layout, overflow, and runtime checks
    const mobileViewport = await verifyMobileViewport(
      cdp,
      baseUrl,
      opts.screenshotsDir,
      opts.timeoutMs,
    );
    screenshots.push(...mobileViewport.screenshots);

    // Final runtime error check across landing interactive session
    const totalDesktopSessionErrors = await cdp.evaluate(
      `(() => (window.__driftPerf && window.__driftPerf.runtimeErrors.length) || 0)()`,
    );

    const passed =
      routesPass &&
      renderSpeedPass &&
      scrollSmoothnessPass &&
      navAndChromePass &&
      heroCanvasPausePass &&
      heroZoom.pass &&
      interactivePass &&
      desktopViewport.zeroOverflow &&
      mobileViewport.pass &&
      totalDesktopSessionErrors === 0;

    const report = {
      passed,
      baseUrl,
      serverReused: serverInfo.reused,
      thresholds: THRESHOLDS,
      checks: {
        routes: { pass: routesPass },
        renderSpeed: { pass: renderSpeedPass },
        scrollSmoothness: { pass: scrollSmoothnessPass },
        navigationAndChrome: { pass: navAndChromePass },
        heroCanvasPause: { pass: heroCanvasPausePass },
        heroZoom: { pass: heroZoom.pass && mobileViewport.heroZoom.pass },
        interactiveResponsiveness: { pass: interactivePass },
        desktopViewport: { pass: desktopViewport.zeroOverflow },
        mobileViewport: { pass: mobileViewport.pass },
      },
      routes: routeResults,
      renderSpeed,
      scrollSmoothness,
      navigationAndChrome: navAndChrome,
      heroCanvasPause,
      heroZoom,
      interactiveControls,
      desktopViewport,
      mobileViewport: {
        ...mobileViewport,
        screenshots: undefined,
      },
      screenshots,
    };

    console.log(JSON.stringify(report, null, 2));
    console.log(buildScorecard(report));

    await cleanup();
    process.exit(passed ? 0 : 1);
  } catch (err) {
    console.error(`[verify-smoothness] Fatal error: ${err instanceof Error ? err.stack || err.message : String(err)}`);
    await cleanup();
    process.exit(1);
  }
}

main();
