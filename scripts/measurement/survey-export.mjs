#!/usr/bin/env node
/**
 * Xuất số đo của khảo sát người dùng (thu bằng mã QR trên phiếu) thành CSV, tách theo đợt (ngưỡng dữ liệu).
 *
 *   1) Tải file từ VPS:   scp -P 24700 deploy@202.92.4.114:tqmart-survey/survey.jsonl results/survey/
 *   2) Xuất CSV:          node survey-export.mjs results/survey/survey.jsonl
 *
 * Mỗi lần trang được tải đầy đủ (loadId) có thể gửi nhiều bản ghi (khi ẩn trang, khi rời trang, sau 20 giây);
 * chỉ giữ bản ghi cuối cùng của mỗi loadId vì nó có giá trị cuối của LCP, CLS, INP.
 * Kết quả: <thư mục>/survey_all.csv và survey_dot_<ngưỡng>.csv (mỗi dòng = một lần tải trang của một phiếu).
 */
import fs from "node:fs";
import path from "node:path";

const file = process.argv[2];
if (!file || !fs.existsSync(file)) {
  console.error("Cách dùng: node survey-export.mjs <đường dẫn survey.jsonl>");
  process.exit(1);
}
const last = new Map();
for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
  if (!line.trim()) continue;
  let o;
  try { o = JSON.parse(line); } catch { continue; }
  const key = `${o.ks}|${o.app}|${o.loadId}`;
  const prev = last.get(key);
  if (!prev || String(o.received) >= String(prev.received)) last.set(key, o);
}

const osOf = (ua = "") => /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "Khác";
const browserOf = (ua = "") => /Edg\//.test(ua) ? "Edge" : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /CriOS|Chrome\//.test(ua) ? "Chrome" : /FxiOS|Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Khác";
const deviceOf = (o) => (o.device?.mobile ?? /Mobile|Android|iPhone/.test(o.device?.ua || "")) ? "Dien thoai" : "May tinh";
const num = (v, d = 0) => (v == null || v === "" ? "" : Number(v).toFixed(d));
const vit = (o, k, d = 0) => num(o.vitals?.[k]?.value, d);
const q = (s) => `"${String(s ?? "").replace(/"/g, '""')}"`;

const cols = ["ma_phieu", "dot_nguong", "ung_dung", "trang_dau", "cac_trang", "LCP", "FCP", "CLS", "INP", "TTFB",
  "thiet_bi", "he_dieu_hanh", "trinh_duyet", "model", "so_nhan_cpu", "ram_gb", "man_hinh", "mang_uoc_luong", "downlink_mbps", "rtt_ms",
  "loai_dieu_huong", "tai_tu_cache", "quet_lai", "thoi_gian"];
const rows = [...last.values()]
  .sort((a, b) => String(a.ks).localeCompare(String(b.ks)) || String(a.received).localeCompare(String(b.received)))
  .map((o) => [o.ks, o.dataset, o.app, o.start, (o.visited || []).join(" > "), vit(o, "LCP"), vit(o, "FCP"), vit(o, "CLS", 4), vit(o, "INP"), vit(o, "TTFB"),
    deviceOf(o), osOf(o.device?.ua), browserOf(o.device?.ua), o.device?.model ?? "", o.device?.cores ?? "", o.device?.memory ?? "",
    (o.device?.screen || []).join("x"), o.net?.effectiveType ?? "", o.net?.downlink ?? "", o.net?.rtt ?? "",
    o.nav?.type ?? "", o.nav ? (o.nav.transferSize === 0 ? 1 : 0) : "", o.repeat ? 1 : 0, o.received]);

const outDir = path.dirname(file);
const write = (name, rs) => fs.writeFileSync(path.join(outDir, name), "﻿" + [cols.join(","), ...rs.map((r) => r.map(q).join(","))].join("\n") + "\n");
write("survey_all.csv", rows);
const byDot = {};
for (const r of rows) (byDot[r[1]] ??= []).push(r);
for (const [d, rs] of Object.entries(byDot)) write(`survey_dot_${d === "?" ? "khong_ro" : d}.csv`, rs);
console.log(`${rows.length} lần tải trang, ${new Set(rows.map((r) => r[0])).size} phiếu →`, Object.entries(byDot).map(([d, rs]) => `đợt ${d}: ${rs.length}`).join("; "));
