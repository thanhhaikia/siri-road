# SiriRoad – Cảnh báo giao thông

Ứng dụng Android cảnh báo tốc độ và camera giao thông bằng giọng nói tiếng Việt, lấy ý tưởng từ VIETMAP (cảnh báo tốc độ) và WYN (cảnh báo cộng đồng).

## Tính năng
- Đồng hồ tốc độ GPS, đổi màu và nháy đỏ khi vượt tốc độ; giọng nói + tiếng bíp nhắc lại mỗi 12 giây.
- Biển giới hạn tốc độ của con đường đang đi: lấy từ OpenStreetMap (`maxspeed`), nếu không có thì ước tính theo loại đường và Thông tư 38/2024/TT-BGTVT cho từng loại xe (ô tô con, xe khách/tải lớn, xe buýt/đầu kéo, xe mô tô, xe gắn máy).
- Báo trước 300 m – 1 km: camera tốc độ, camera đèn đỏ, camera phạt nguội, CSGT, biển hạn chế tốc độ, khu dân cư, trường học, điểm đen, khúc cua, đường sắt, trạm thu phí, sự cố. Chỉ báo điểm nằm phía trước và đúng chiều đi.
- Báo nhanh 1 chạm khi đang lái (Camera / CSGT / Nguy hiểm). Điểm CSGT tự hết hạn sau 4 giờ, sự cố sau 6 giờ.
- Biển hạn chế tốc độ / khu dân cư do bạn thêm sẽ áp dụng giới hạn đó trong 2 km sau khi đi qua.
- Bản đồ (Leaflet + OpenStreetMap): xem các điểm, nhấn giữ để thêm điểm, xóa điểm.
- Xuất / nhập file điểm cảnh báo (JSON) để chia sẻ với người khác.
- Chế độ HUD (chữ số lớn, có chế độ phản chiếu để hắt lên kính lái).
- Chạy nền: vẫn cảnh báo khi tắt màn hình hoặc mở app khác (thông báo thường trực).
- Lịch sử hành trình: quãng đường, thời gian, tốc độ TB / tối đa, số lần vượt tốc.
- Nút "Chạy thử" mô phỏng một đoạn đường có camera để nghe thử cảnh báo mà không cần lái xe.

## Cấu trúc
- `www/` – ứng dụng web (HTML/CSS/JS thuần, không cần build). Logic chính trong `www/js/`: `alerts.js` (bộ máy cảnh báo), `limits.js` (tốc độ theo TT 38/2024), `osm.js` (tải dữ liệu OpenStreetMap), `roads.js` (khớp vị trí với con đường), `location.js` (GPS / chạy nền / chạy thử), `app.js` (giao diện).
- `android/` – dự án Android (Capacitor 6).
- `tests/` – kiểm thử `node --test`.
- `assets/logo-source.png` – logo Siri Nono gốc; chạy `python3 scripts/make-icons.py` (cần Pillow) để tạo lại icon web, icon Android và màn hình khởi động.

## Chạy và build
```bash
npm install
npm test              # kiểm thử logic
npm start             # chạy bản web tại http://localhost:8080
npm run apk           # build APK: android/app/build/outputs/apk/release/app-release.apk
```
Cần JDK 17 và Android SDK 34. Ký APK release: tạo `android/keystore.properties` (không đưa lên git) với `storeFile`, `storePassword`, `keyAlias`, `keyPassword`; nếu không có file này APK release sẽ chưa ký.

## Giới hạn
- Dữ liệu camera ở Việt Nam trên OpenStreetMap còn ít; phần lớn điểm camera/CSGT đến từ người dùng tự thêm hoặc nhập file.
- Cần mạng để tải bản đồ và giới hạn tốc độ (khoảng 1–2 MB cho mỗi vùng bán kính 2 km); điểm do bạn thêm vẫn cảnh báo khi không có mạng.
- Giọng đọc dùng bộ chuyển văn bản thành giọng nói của điện thoại; nếu máy chưa có tiếng Việt hãy tải trong Cài đặt > Chuyển văn bản thành giọng nói.
- Ứng dụng chỉ mang tính hỗ trợ – luôn tuân thủ biển báo và hiệu lệnh thực tế.

Dữ liệu bản đồ © OpenStreetMap contributors (ODbL).
