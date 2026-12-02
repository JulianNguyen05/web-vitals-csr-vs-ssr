"use client";

import { useEffect } from "react";
import { onCLS, onFCP, onINP, onLCP, onTTFB, type Metric } from "web-vitals";

export interface VitalsRecord {
  name: Metric["name"];
  value: number;
  rating: Metric["rating"];
  id: string;
  navigationType: Metric["navigationType"];
}

declare global {
  interface Window {
    /** Giá trị mới nhất của từng chỉ số — script đo (Playwright) đọc trực tiếp biến này. */
    __WEB_VITALS__?: Partial<Record<Metric["name"], VitalsRecord>>;
  }
}

function record(metric: Metric) {
  const store = (window.__WEB_VITALS__ ??= {});
  store[metric.name] = {
    name: metric.name,
    value: metric.value,
    rating: metric.rating,
    id: metric.id,
    navigationType: metric.navigationType,
  };
  console.log(`[web-vitals] ${metric.name}=${metric.value.toFixed(metric.name === "CLS" ? 4 : 0)} (${metric.rating})`);
}

// ---------------------------------------------------------------------------
// Khảo sát người dùng (Công việc 3.2): CHỈ chạy khi trang được mở từ mã QR trên phiếu
// (đường dẫn có ?ks=<mã phiếu>). Khi đo bằng công cụ (không có ?ks) không gửi gì về server,
// nên không ảnh hưởng phép đo. Dữ liệu ẩn danh: không thu tên, IP hay thông tin cá nhân.
// ---------------------------------------------------------------------------
const KS_KEY = "tqmart-ks";
const KS_RE = /^[0-9A-Za-z-]{1,12}$/;

function surveyCode(): string | null {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get("ks");
    if (fromUrl && KS_RE.test(fromUrl)) sessionStorage.setItem(KS_KEY, fromUrl);
    return sessionStorage.getItem(KS_KEY);
  } catch {
    return null;
  }
}

type Nav = Navigator & {
  deviceMemory?: number;
  connection?: { type?: string; effectiveType?: string; downlink?: number; rtt?: number; saveData?: boolean };
  userAgentData?: {
    mobile?: boolean;
    platform?: string;
    getHighEntropyValues?: (h: string[]) => Promise<Record<string, unknown>>;
  };
};

function startSurvey(ks: string) {
  const n = navigator as Nav;
  const loadId = Math.random().toString(36).slice(2, 10);
  // Đường dẫn kèm tham số (ví dụ ?category=...), bỏ tham số ks.
  const here = () => (window.location.pathname + window.location.search).replace(/([?&])ks=[^&]*&?/, "$1").replace(/[?&]$/, "");
  const visited = [here()];
  const track = () => {
    const p = here();
    if (visited[visited.length - 1] !== p) visited.push(p);
  };
  for (const m of ["pushState", "replaceState"] as const) {
    const orig = history[m].bind(history);
    history[m] = (...args: Parameters<History["pushState"]>) => {
      orig(...args);
      track();
    };
  }
  window.addEventListener("popstate", track);

  // repeat = người dùng quét lại cùng mã QR trên cùng máy (trang có thể đã nằm trong cache).
  let repeat = false;
  try {
    if (new URLSearchParams(window.location.search).has("ks")) {
      const seen = `tqmart-ks-seen-${ks}`;
      repeat = localStorage.getItem(seen) === "1";
      localStorage.setItem(seen, "1");
    }
  } catch {}

  const navEntry = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  const device: Record<string, unknown> = {
    ua: n.userAgent,
    mobile: n.userAgentData?.mobile,
    platform: n.userAgentData?.platform,
    cores: n.hardwareConcurrency,
    memory: n.deviceMemory,
    screen: [screen.width, screen.height, window.devicePixelRatio],
    viewport: [window.innerWidth, window.innerHeight],
  };
  n.userAgentData
    ?.getHighEntropyValues?.(["model", "platformVersion"])
    .then((h) => Object.assign(device, { model: h.model, platformVersion: h.platformVersion }))
    .catch(() => {});

  const send = (reason: string) => {
    const c = n.connection;
    const body = JSON.stringify({
      ks,
      loadId,
      reason,
      repeat,
      start: visited[0],
      visited,
      clientTime: new Date().toISOString(),
      nav: navEntry
        ? { type: navEntry.type, transferSize: navEntry.transferSize, protocol: navEntry.nextHopProtocol }
        : null,
      net: c ? { type: c.type, effectiveType: c.effectiveType, downlink: c.downlink, rtt: c.rtt, saveData: c.saveData } : null,
      device,
      vitals: window.__WEB_VITALS__ ?? {},
    });
    const blob = new Blob([body], { type: "text/plain" });
    if (!navigator.sendBeacon?.("/ks/collect", blob)) {
      fetch("/ks/collect", { method: "POST", body, keepalive: true }).catch(() => {});
    }
  };
  // Gửi khi người dùng rời trang/chuyển ứng dụng (ví dụ quét mã QR tiếp theo) và một lần dự phòng sau 20 giây.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") send("hidden");
  });
  window.addEventListener("pagehide", () => send("pagehide"));
  window.setTimeout(() => send("t20s"), 20_000);
}

/**
 * Thu thập LCP, INP, CLS, FCP, TTFB bằng thư viện web-vitals (Google).
 * TBT là chỉ số phòng lab, chỉ Lighthouse đo được → lấy trong scripts/measurement.
 * Gắn ở cả 2 app, cùng một chỗ (sau lần render đầu) để điều kiện thu thập giống nhau.
 * Observer dùng buffered: true nên vẫn bắt được FCP/LCP xảy ra trước khi effect chạy.
 */
export function WebVitalsReporter() {
  useEffect(() => {
    const opts = { reportAllChanges: true };
    onLCP(record, opts);
    onINP(record, opts);
    onCLS(record, opts);
    onFCP(record);
    onTTFB(record);
    const ks = surveyCode();
    if (ks) startSurvey(ks);
  }, []);
  return null;
}
