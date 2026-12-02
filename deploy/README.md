# Triển khai lên VPS: T&Q Mart (CSR + SSR trên cùng một máy chủ)

```
                        ┌──────────────────── VPS Ubuntu 24.04 ────────────────────┐
trình duyệt ──HTTPS──▶  │  Nginx (TLS, HTTP/2, gzip — cấu hình CHUNG cho 2 bản)     │
                        │   ├─ a.tqmart-lab.com → /var/www/tqmart-csr (file tĩnh)  │
                        │   └─ b.tqmart-lab.com → 127.0.0.1:3001 (Next.js, pm2)    │
                        └──────────────────────────────────────────────────────────┘
ảnh sản phẩm ──────────▶  Cloudflare R2 (img.tqmart-lab.com) — dùng chung cho 2 bản
```

Hai bản chạy trên **cùng một máy**, qua **cùng một Nginx**, cùng chứng chỉ HTTPS, cùng mức nén. Khác biệt duy nhất là cách render. Tên miền phụ `a` và `b` được đặt trung tính để người tham gia khảo sát không đoán được kiến trúc. Bảng đối chiếu `a` = CSR, `b` = SSR chỉ ghi trong báo cáo.

| File | Việc |
|---|---|
| `setup-server.sh` | Cài máy chủ lần đầu (root) |
| `deploy.sh` | Build và chạy cả hai bản (user `deploy`), chạy lại mỗi lần cập nhật code hoặc đổi ngưỡng |
| `install-nginx.sh` | Cấu hình Nginx và xin chứng chỉ HTTPS (root) |
| `ecosystem.config.cjs` | pm2 giữ bản SSR luôn chạy |
| `nginx/` | Mẫu cấu hình Nginx |
| `deploy.env.example` | Mẫu `/etc/tqmart/deploy.env` (tên miền, DATASET, SHOW_ARCH_LABEL) |

Lệnh có `PS>` chạy trên **máy Windows của bạn** (PowerShell). Lệnh có `#` chạy trên VPS bằng **root**. Lệnh có `$` chạy trên VPS bằng **user deploy**.

---

## Bước 1: Tạo bản ghi DNS

Ở trang quản lý tên miền `tqmart-lab.com` (nút **Bản ghi**), hoặc ở Cloudflare nếu đã chuyển DNS sang đó, tạo:

| Loại | Tên | Giá trị | Ghi chú |
|---|---|---|---|
| A | `a` | `202.92.4.114` | Nếu dùng Cloudflare: **DNS only (mây xám)** |
| A | `b` | `202.92.4.114` | Nếu dùng Cloudflare: **DNS only (mây xám)** |

Kiểm tra sau vài phút:

```powershell
PS> nslookup a.tqmart-lab.com
PS> nslookup b.tqmart-lab.com
```

Cả hai phải trả về `202.92.4.114`.

## Bước 2: Đưa repo lên GitHub

```powershell
PS> cd D:\2025_2026_II\NCKH\SSR_VS_CSR\web-vitals
PS> git add -A; git commit -m "Bo trien khai VPS"; git push
```

## Bước 3: Cài máy chủ (1 lần)

Mở PowerShell **ở thư mục dự án**, chép thư mục `deploy` lên VPS rồi đăng nhập:

```powershell
PS> cd D:\2025_2026_II\NCKH\SSR_VS_CSR\web-vitals
PS> scp -r deploy root@202.92.4.114:/root/
PS> ssh root@202.92.4.114
```

Nếu báo `Connection refused`, VPS đang dùng cổng SSH khác 22. Xem cổng trong email kích hoạt hoặc trong trang quản lý VPS, rồi thêm `-P <cổng>` cho `scp` (P hoa) và `-p <cổng>` cho `ssh` (p thường). Ví dụ với cổng 2222: `scp -P 2222 -r deploy root@202.92.4.114:/root/`, `ssh -p 2222 root@202.92.4.114`. `setup-server.sh` tự nhận cổng SSH đang dùng và mở cổng đó trên tường lửa.

Đăng nhập thành công thì dấu nhắc đổi thành `root@...:~#`. **Từ đây trở xuống, các lệnh `#` gõ trong cửa sổ đó**, không gõ trong PowerShell.

Trên VPS:

```bash
# passwd                                   # đổi mật khẩu root nhà cung cấp gửi
# sed -i 's/\r$//' /root/deploy/*.sh /root/deploy/*.example   # bỏ ký tự xuống dòng kiểu Windows (nếu có)
# bash /root/deploy/setup-server.sh        # khoảng 3–5 phút
# nano /etc/tqmart/deploy.env              # sửa CERT_EMAIL; kiểm tra BRANCH (main hay master)
```

## Bước 4: Lấy mã nguồn về VPS (1 lần)

```bash
# su - deploy
$ ssh-keygen -t ed25519 -N "" -f ~/.ssh/id_ed25519
$ cat ~/.ssh/id_ed25519.pub
```

Copy dòng vừa in ra. Trên GitHub, vào repo → **Settings → Deploy keys → Add deploy key**, dán vào, **không** tick "Allow write access". Sau đó:

```bash
$ git clone git@github.com:<tai-khoan>/<ten-repo>.git /srv/tqmart
```

Nếu repo để public, có thể clone bằng `https://github.com/<tai-khoan>/<ten-repo>.git` mà không cần deploy key.

## Bước 5: Build và chạy hai bản

```bash
$ bash /srv/tqmart/deploy/deploy.sh --no-pull
```

Ở ngưỡng 2000, script chạy khoảng 5–8 phút. Cuối cùng phải thấy dòng `SSR đang hiển thị: 2.000 sản phẩm`.

## Bước 6: Nginx và HTTPS

```bash
$ exit                                        # về lại root
# bash /srv/tqmart/deploy/install-nginx.sh
# env PATH=$PATH:/usr/bin pm2 startup systemd -u deploy --hp /home/deploy   # bản SSR tự chạy khi VPS khởi động lại
```

## Bước 7: Kiểm thử từ máy bạn

```powershell
PS> pnpm test --csr https://a.tqmart-lab.com --ssr https://b.tqmart-lab.com
```

Phải đạt **45/45**. Đạt rồi thì vào trang quản lý VPS **tạo 1 Snapshot**, để sau này hỏng gì cũng khôi phục được đúng cấu hình đã kiểm thử.

---

## Công việc thường gặp

**Đổi ngưỡng dữ liệu** (ví dụ sang 500):

```bash
# nano /etc/tqmart/deploy.env                  # DATASET=500
# su - deploy -c "bash /srv/tqmart/deploy/deploy.sh --no-pull"
```

Sau đó chạy lại `pnpm test` từ máy bạn trước khi đo.

**Cập nhật code** sau khi push lên GitHub:

```bash
# su - deploy -c "bash /srv/tqmart/deploy/deploy.sh"
```

**Bản dùng cho khảo sát** (ẩn nhãn CSR/SSR): sửa `SHOW_ARCH_LABEL=0` trong `/etc/tqmart/deploy.env`, rồi chạy `deploy.sh --no-pull`.

**Khảo sát 200 người dùng bằng mã QR** (Công việc 3.2). Mỗi phiếu in hai mã QR dạng `https://a.tqmart-lab.com/?ks=007`. Khi trang mở bằng đường dẫn có `?ks=`, hai bản gửi số đo ẩn danh (LCP, FCP, CLS, INP, TTFB, loại thiết bị, chất lượng mạng nếu trình duyệt cho biết) về `/ks/collect`. Nginx chuyển tới `survey-collector.cjs` (pm2 `tqmart-survey`, 127.0.0.1:3099), và mỗi lần gửi được ghi một dòng vào `~/tqmart-survey/survey.jsonl` của user deploy, kèm `DATASET` đang chạy. Không có `?ks=` thì trang không gửi gì, nên phép đo bằng công cụ không bị ảnh hưởng.

Bật lần đầu (sau khi đã push code lên `main`):

```
# su - deploy -c "bash /srv/tqmart/deploy/deploy.sh"      # kéo code mới, build lại, pm2 chạy thêm tqmart-survey
# bash /srv/tqmart/deploy/install-nginx.sh                 # thêm location /ks/collect cho cả 2 bản
# su - deploy -c "pm2 status"                              # thấy tqmart-ssr và tqmart-survey đều online
```

Mỗi đợt khảo sát dùng một ngưỡng: sửa `DATASET` (20, 500 hoặc 2000) và `SHOW_ARCH_LABEL=0`, rồi chạy `deploy.sh --no-pull`. Lấy dữ liệu về máy:

```
PS> scp -P 24700 deploy@202.92.4.114:tqmart-survey/survey.jsonl scripts/measurement/results/survey/
PS> node scripts/measurement/survey-export.mjs scripts/measurement/results/survey/survey.jsonl
```

**Xem log và trạng thái:**

```bash
# su - deploy -c "pm2 status"
# su - deploy -c "pm2 logs tqmart-ssr --lines 50"
# tail -f /var/log/nginx/tqmart.access.log
```

## Lưu ý về phương pháp đo

- **Nén:** Nginx nén cho cả hai bản cùng một mức. Next.js đã tắt nén riêng (`compress: false`).
- **File JS/CSS tĩnh:** của cả hai bản đều do Nginx phục vụ trực tiếp, với cùng header cache. Bản SSR chỉ đi qua Node.js đối với phần HTML.
- **Stream:** `proxy_buffering off` giúp HTML của bản SSR được stream thẳng tới trình duyệt, không bị Nginx gom lại.
- **pm2:** chạy 1 tiến trình duy nhất, cố định trong suốt đợt đo.
- **Khởi động lại máy:** VPS không tự khởi động lại khi cập nhật bảo mật, tránh gián đoạn giữa đợt đo.
- **Ghi vào báo cáo:** cấu hình VPS (2 vCPU, 4 GB RAM, Ubuntu 24.04, Nginx 1.24, Node.js 22), vị trí máy chủ, và thời điểm đo.
