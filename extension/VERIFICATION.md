# Verification — Maiseat Desk 0.3.5

## 0.3.5 — Đồng bộ trạng thái tải sự kiện trên panel

- Trước đây draft chỉ lưu link/ID, project/performs nằm riêng trong React và bị mất khi content script được tạo lại; placeholder và footer còn lặp thông báo thiếu sự kiện.
- UI chỉ hiện thẻ tên/nhãn “Đã tải” và vùng chọn vé khi metadata, link và draft ID cùng khớp. Bỏ placeholder “Chưa tải sự kiện”, không render hint tải sự kiện ở footer. Loading nằm trên nút Tải; đổi link khác ID hiện một trạng thái ngắn, chặn chạy và ẩn dữ liệu cũ.
- Gộp project/performs thành một inspection state; lưu draft ngay sau tải thành công. Đổi sự kiện/legacy chưa rõ ID không tự mang ưu tiên vé sang, kể cả performId trùng nhau.
- Thêm cache một kết quả công khai trong bộ nhớ offscreen và lệnh READ_EVENT chỉ đọc, theo đúng ID. Panel khôi phục metadata sau reload trang khi host còn sống, không tự gọi API. Cache bị hủy khi host/extension/Chrome khởi động lại; không persist vào storage, không giữ giá/tồn kho/PII hoặc checkpoint mua.
- Xóa cache của chính sự kiện trước khi tải lại, không khôi phục kết quả cũ sau tải lại lỗi. Cache dùng defensive copies. Không cho UI ghi cache; không thay auth, engine giao dịch, journal, retry hoặc resources.
- `canRun` vẫn yêu cầu metadata khớp; engine vẫn preflight dữ liệu hiện tại trước POST. Nút Điền chỉ gắn với blocker thiếu thông tin nhận vé, không gắn nhầm với thiếu vé/sự kiện.
- Active LSP: **9/9 file không có error**, không timeout/unavailable.
- `pnpm typecheck && pnpm test && pnpm zip`: **thành công, exit 0**.
- Unit tests: **67/67, 5/5 file**. Thêm 20 case thuần Node cho readiness, URL/ID alias, stale/invalid input, khôi phục cache, đồng bộ draft, không mang ưu tiên chéo sự kiện, tránh warning trùng, cache invalidation/defensive copies và protocol read-only. Không render UI, không browser hoặc API thật.
- ZIP `.output/maiseat-desk-0.3.5-chrome.zip`: **258727 bytes, 15 file**. CRC/so từng file với unpacked đạt; manifest 0.3.5, bundle có READ_EVENT và không còn placeholder cũ. Không HAR/resources/.env/node_modules/tests.
- SHA-256: `aa9dbb53c92cf2ae1524b30b833d2c0f14c07a4455823783bd92e9461878ebaa`.
- **Không chạy UI/browser/API thật hoặc dev server.** Chưa xác minh rendering/lifecycle Chrome thực tế; unit state/cache tests không thay thế xác nhận của anh.
- Reload extension ở `.output/chrome-mv3/`, tải lại trang Maiseat, bấm Tải một lần để tạo cache mới. Các phần dưới là lịch sử phiên bản cũ.

---

## 0.3.4 — Không báo hết phiên vì email mã hóa

- Đối chiếu cục bộ 8 phản hồi userInfo thành công trong 3 HAR: email không có `@`, có dạng Base64 khối; mixId là string ổn định trong từng HAR. Không in token hoặc thông tin tài khoản; không sửa resources.
- Chỉ xác minh profile sau envelope API thành công và mixId hợp lệ. Email không còn là điều kiện xác thực; email mã hóa/không thuần không đưa vào profile/UI, không tự giải mã hoặc điền recipient. UI fallback nickname/“Đã đăng nhập”.
- Thêm `accountId` từ mixId, dùng cho header mix-uid và so đổi tài khoản thay email. Chỉ giữ trong bộ nhớ/runtime message, không thêm vào journal/diagnostics. Thiếu/đổi định danh vẫn reset recipient, địa chỉ và auto-submit qua luồng hiện có.
- UserInfo thiếu/sai định danh trả `PROFILE_RESPONSE` với HTTP 200 trong trace, không tự gán 1005. HTTP 401/API 1005 thật vẫn từ chối và xóa trạng thái profile đã xác minh.
- Giữ nguyên SID capture, CSRF/DNR, engine, journal và retry. Không thêm quyền Chrome, dependency hoặc retry POST.
- Active LSP: **8/8 file xác nhận sạch ở mức error**, không timeout/unavailable.
- `pnpm typecheck && pnpm test && pnpm zip`: **thành công, exit 0**.
- Unit tests: **47/47, 4/4 file**, Node/fixture/fetch giả. Thêm 24 case về email mã hóa/tùy chọn, định danh không hợp lệ, đổi tài khoản, legacy profile, trace PROFILE_RESPONSE, 401/1005 thật, giữ SID/mix-uid và xóa identity khi clear/thay SID. Không đọc HAR hoặc dùng tài khoản thật trong test.
- ZIP `.output/maiseat-desk-0.3.4-chrome.zip`: **258323 bytes, 15 file**. CRC và so từng file với unpacked đạt; manifest 0.3.4, bundle có PROFILE_RESPONSE/accountId/native fetch wrapper. Không HAR/resources/.env/node_modules/tests.
- SHA-256: `878ffec86db317bf7ed8e6d8e3ef90d8dc39e87fe930ef202fc17c489ed8f85d`.
- **Không chạy UI/browser/API thật hoặc dev server.** Kết quả unit mocks không xác nhận phiên thực tế trong Chrome sau cập nhật; anh sẽ kiểm thử.
- Reload extension ở `.output/chrome-mv3/`, tải lại trang Maiseat rồi bấm icon lấy phiên. Các phần bên dưới là lịch sử phiên bản cũ.

---

## 0.3.3 — Icon reload phiên đăng nhập

- Đổi nút chữ Tải phiên thành icon reload ↻ cạnh email/“Chưa có phiên” trong tab Săn vé, tái sử dụng `desk.reloadSession` / `RELOAD_SESSION`. Không reload website hoặc tự đăng nhập; vẫn cần phiên đã được quan sát từ tab Maiseat.
- Thêm tooltip/aria-label “Tải phiên đăng nhập từ website”, `aria-busy`, icon quay lúc tải, disabled khi bận/khóa và hỗ trợ `prefers-reduced-motion`. Không thêm helper text trên UI.
- Không đổi auth, engine, transport, DNR, quyền Chrome hoặc resources.
- `pnpm typecheck && pnpm zip`: **thành công, exit 0**; build TypeScript/CSS production đạt.
- Active LSP batch 2 file: **1 clean, 1 timeout chưa xác nhận**. Không coi toàn bộ batch là sạch.
- Không chạy lại unit tests cho thay đổi UI-only; kết quả 23/23 bên dưới thuộc 0.3.2.
- ZIP `.output/maiseat-desk-0.3.3-chrome.zip`: **258004 bytes, 15 file**. CRC và so từng file với unpacked đạt; manifest 0.3.3, icon/state và CSS animation có trong bundle; không HAR/resources/.env/node_modules.
- SHA-256: `d6b247d887ad850dfde14ea46b48c042f7c11b6ba2701348d96256882c5eee0b`.
- **Không chạy UI/browser/API thật hoặc dev server.** Chưa xác minh thao tác lấy phiên thực tế trong Chrome.
- Unpacked vẫn là `.output/chrome-mv3/`. Reload extension rồi tải lại trang Maiseat để thay content script cũ. Các phần bên dưới là lịch sử kiểm chứng.

---

## 0.3.2 — Sửa ngữ cảnh native fetch

- Đổi default transport từ tham chiếu native `fetch` sang wrapper `(input, init) => globalThis.fetch(input, init)` để không truyền đối tượng `MaiseatApi` làm receiver.
- Phân loại TypeError `Illegal invocation` / `incompatible receiver` thành `FETCH_CONTEXT` với thông báo nội bộ riêng; không export raw error, header hoặc thông tin tài khoản. Giữ nguyên phân loại lỗi mạng, timeout và HTTP.
- Không sửa engine, auth, DNR, journal, chính sách retry hoặc resources. Không thêm retry POST.
- Active LSP: **2/2 file sạch**, không error/warning, không timeout/unavailable.
- `pnpm typecheck && pnpm test && pnpm zip`: **thành công, exit 0**.
- Unit tests: **23/23, 3/3 file**, thuần Node/fixture/fetch giả. Thêm 7 case cho receiver global của default fetch, lỗi ngữ cảnh đồng bộ/bất đồng bộ, không lộ raw lỗi, lỗi mạng/timeout/HTTP và không replay POST tạo đơn.
- ZIP `.output/maiseat-desk-0.3.2-chrome.zip`: **257780 bytes, 15 file**. CRC, so từng file với unpacked, version manifest, host permissions và wrapper fetch trong bundle đều đạt; không HAR/resources/.env/node_modules.
- SHA-256: `ef88e239e5f6b7d7c5256022d33cb6e181a89747290ad7410afcc7f18f4e4c02`.
- **Không chạy UI/browser/API thật hoặc dev server.** Log `GET system/time · 0 · NETWORK · 0–1 ms` của anh phù hợp với lỗi receiver, nhưng chưa xác minh runtime Chrome hay sự kiện 18796 sau sửa. Unit fetch giả không thay thế xác nhận đó.
- Load unpacked: `.output/chrome-mv3/`; Reload extension rồi tải lại trang Maiseat để dùng bản mới. Các mục bên dưới là lịch sử kiểm chứng của phiên bản cũ.

---

## 0.3.1 — Rút gọn description text

- Bỏ các đoạn hướng dẫn lặp/help block ở panel, popup, picker và form; giữ nhãn, trạng thái, lỗi, giới hạn và xác nhận đối soát.
- Dọn CSS/ARIA tương ứng, bổ sung explicit `type="button"` cho các nút trong file chỉnh sửa. Không sửa engine/API/journal.
- `pnpm typecheck && pnpm zip`: thành công, exit 0; ZIP bao gồm build production.
- LSP batch 6 file: 5 clean, 1 timeout chưa xác nhận (không coi là toàn bộ batch sạch). Typecheck và CSS production build thành công.
- Không chạy lại unit tests cho thay đổi copy-only; kết quả 16/16 bên dưới thuộc 0.3.0.
- Không chạy UI/browser/API test hoặc dev server.
- ZIP `.output/maiseat-desk-0.3.1-chrome.zip`: **257647 bytes, 15 file**, CRC và so với unpacked đều đạt, không HAR/resources/.env/node_modules.
- SHA-256: `f7ae105862d469ff6d2a60b319148c33314b8d624b34dd692d92267c1174ab7f`
- Load unpacked vẫn là `.output/chrome-mv3/`. Các phần bên dưới là lịch sử kiểm chứng **0.3.0**, không phải kết quả chạy lại cho 0.3.1.

---

## Deliverable

Refactor theo UI/UX và cấu trúc `D:/Dev/tools/cticket/extension`: panel navy 380 px, popup theo dõi 340 px, footer cố định, TicketPicker native dialog hai cột và code nhóm `domain/runtime/ui`.

Đã bỏ import profile/config/SID/HAR/cURL, public CONNECT và nhập license key. Không thêm backend/license server. Phiên Maiseat vẫn cần được lấy từ tab đã đăng nhập qua background. Không thay đổi `resources/` hoặc source CTicket.

## Kiểm tra đã chạy

| Kiểm tra | Kết quả |
| --- | --- |
| Active LSP cho 27 file source/config/test | 0 error diagnostics; 27 clean, không unsupported/unavailable |
| `wxt prepare` | Thành công |
| `pnpm typecheck` | Thành công |
| `pnpm test` | **16/16 test, 2/2 file**, Node, fixture/API giả |
| `pnpm zip` (bao gồm build production) | Thành công, exit 0 |
| Local source import paths | Không có đường dẫn import thiếu sau di chuyển module |
| ZIP CRC và so từng file với unpacked | Thành công, 15 file |
| Manifest version/host permissions | 0.3.0, chỉ Maiseat/www/REST Maiseat |
| ZIP loại HAR/resources/.env/node_modules | Thành công |
| UI/browser/screenshot/Playwright/E2E | **Không chạy** |
| Dev server/backend local | **Không chạy/không cần** |
| Phiên/CSRF/đặt vé từ extension thật trong Chrome | **Chưa xác minh runtime** |
| Giữ vé/tạo đơn/thanh toán trên API thật | **Không thực hiện** |

Lệnh kiểm tra cuối: `wxt prepare && pnpm typecheck && pnpm test && pnpm zip`. WXT 0.21.5 / Vite 8.4.0 / Vitest 5.1.2.

## Unit regression coverage

Fixture chỉ là dữ liệu tổng hợp, không dùng HAR/tài khoản/recipient thật:

- Chọn GA chưa mở bán vẫn được; chặn chọn ghế, giới hạn chưa biết/quá giới hạn, suất/hạng không còn tồn tại.
- Ưu tiên theo cặp suất+hạng, de-duplicate, bulk cap 30, di chuyển không sửa input, tìm tiếng Việt, không đoán số tiền có định dạng.
- UI schema từ chối CONNECT/import profile/activate/SET_SESSION. Chỉ schema engine cho phép SET_SESSION và sender vẫn phải là background.
- Journal 0.2.0 thiếu metadata mới vẫn giữ unknown-outcome lock, không tự cho lượt mới.
- Khôi phục known order không mất mã, checkout URL được suy ra từ ID trên origin Maiseat.
- Lỗi journal đầu lượt không chạm API; lỗi ACK intent giữ vé không tới mutation.
- Stop đến lúc lưu review trước auto-submit không được gửi submit, vẫn giữ lock để đối soát.

Đây không phải UI test hoặc bằng chứng mua thành công. Unit mocks/typecheck/build không chứng minh CSRF transport, browser lifecycle, native dialog hoặc purchase flow thật hoạt động trên Chrome.

## Artifact

- Unpacked: `.output/chrome-mv3/`
- ZIP: `.output/maiseat-desk-0.3.0-chrome.zip`
- Files: **15**
- Size: **258358 bytes**
- SHA-256: `80ce2a52905cede0b58770e79a503df65cf7321927560615fa4ba946da5d5bc7`

ZIP 0.2.0 cũ trong `.output` đã được dọn sau khi xác nhận trùng bản backup, tránh nạp nhầm. Source/ZIP trước refactor giữ tại `D:/Dev/tools/_maiseat-backup-0.2.0-before-cticket-refactor`. Journal/cấu hình trong Chrome không bị xóa bằng thao tác build/dọn file này.

## Rà giới hạn và an toàn

- Domain và API Maiseat được giữ, không thay bằng wire protocol CTicket, không copy queue/quiz/CAPTCHA/license/admin server.
- Không đổi chốt journal ACK trước mutation, chính sách không POST retry, fallback chỉ sau code 50414, giữ kết quả đến muộn và đối soát thủ công.
- Metadata mới dùng schema defaults để đọc journal cũ; không “migration” bằng cách xóa journal/lock.
- UI không chỉnh được cấu hình giữa lượt/giỏ cần đối soát. Sửa link phải tải lại trước Start; draft autosave được nối hàng.
- Recipient không tự điền/import từ profile/file; storage.session, không export vào diagnostics hoặc local disk.
- Price list chỉ tải khi chọn suất trong picker, không tự quét mọi suất. Availability không dùng để chặn lựa chọn trước giờ bán, engine vẫn xác minh trước POST.
- Chưa hỗ trợ reserved seats/attendee/real-name forms. Không tự thanh toán, giải CAPTCHA hoặc cam kết có vé.
