// Nhận số đo ẩn danh của khảo sát người dùng (Công việc 3.2).
// Hai bản gửi về cùng đường dẫn /ks/collect (Nginx chuyển tới đây, 127.0.0.1:3099) – chỉ khi trang được mở
// từ mã QR trên phiếu (?ks=<mã phiếu>). Mỗi bản ghi một dòng JSON vào ~/tqmart-survey/survey.jsonl,
// kèm ngưỡng dữ liệu (DATASET) đang chạy để tách dữ liệu theo đợt. Không lưu IP.
const http = require("node:http");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const DIR = process.env.SURVEY_DIR || path.join(os.homedir(), "tqmart-survey");
const FILE = path.join(DIR, "survey.jsonl");
const ENV_FILE = "/etc/tqmart/deploy.env";
fs.mkdirSync(DIR, { recursive: true });

function dataset() {
  try {
    const m = fs.readFileSync(ENV_FILE, "utf8").match(/^DATASET=(\d+)/m);
    return m ? m[1] : "?";
  } catch {
    return "?";
  }
}

http
  .createServer((req, res) => {
    if (req.method !== "POST" || !req.url.startsWith("/ks/collect")) {
      res.writeHead(404);
      return res.end();
    }
    let body = "";
    req.setEncoding("utf8");
    req.on("data", (c) => {
      body += c;
      if (body.length > 32768) req.destroy();
    });
    req.on("end", () => {
      let o;
      try {
        o = JSON.parse(body);
      } catch {
        res.writeHead(400);
        return res.end();
      }
      if (!o || typeof o.ks !== "string" || !/^[0-9A-Za-z-]{1,12}$/.test(o.ks)) {
        res.writeHead(400);
        return res.end();
      }
      const host = String(req.headers.host || "");
      const rec = { ...o, received: new Date().toISOString(), dataset: dataset(), host, app: host.startsWith("a.") ? "A" : host.startsWith("b.") ? "B" : "?" };
      fs.appendFile(FILE, JSON.stringify(rec) + "\n", () => {});
      res.writeHead(204);
      res.end();
    });
  })
  .listen(3099, "127.0.0.1", () => console.log(`survey-collector: 127.0.0.1:3099 → ${FILE}`));
