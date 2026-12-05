# Maiseat Desk 0.3.5

0.3.5 đồng bộ trạng thái tải sự kiện: chỉ hiển thị thẻ tên/“Đã tải” khi metadata khớp link và cấu hình. Bỏ placeholder “Chưa tải sự kiện” và cảnh báo tải sự kiện lặp ở footer. Panel có thể đọc lại kết quả tải gần nhất từ bộ nhớ offscreen khi trang được tạo lại; đổi link khác ID thì chặn chạy và yêu cầu tải lại. Giữ các bản sửa phiên/fetch, engine giao dịch, journal và chính sách retry.

Chrome extension MV3, refactor UI/UX và cách tổ chức theo **`D:/Dev/tools/cticket/extension`**. WXT + React + TypeScript + Tailwind + Zod. **Không license/key, không nhập/xuất profile hoặc cấu hình, không nhập SID/HAR/cURL, không backend local hay license server.** API chính thức và xác thực tài khoản Maiseat vẫn được giữ.

## Cài / cập nhật

Mở `chrome://extensions` → Developer mode → **Load unpacked** → chọn:

```text
D:\Dev\tools\maiseat\extension\.output\chrome-mv3
```

Đã cài thì bấm Reload extension, rồi tải lại trang Maiseat để thay content script cũ. Không chọn thư mục source `extension/` hoặc thư mục `extension/maiseat` của bản bỏ đi.

Build từ source (Node.js 22+, pnpm):

```powershell
cd D:\Dev\tools\maiseat\extension
pnpm install
pnpm typecheck
pnpm test
pnpm zip
```

`pnpm test` chỉ chạy unit Node, fixture tổng hợp/API giả, không browser hoặc API thật. `pnpm zip` build production và tạo `.output/maiseat-desk-0.3.5-chrome.zip`. `pnpm build` chỉ build unpacked. `pnpm dev` dành cho phát triển và có thể mở browser; không cần chạy để sử dụng extension.

## UI / cách dùng

### Panel trên website

Panel 380 px, header navy và ba tab **Săn vé / Biểu mẫu / Nhật ký** như CTicket. Footer thao tác cố định; phần nội dung cuộn riêng. Thu gọn thành launcher; trạng thái mở/đóng được lưu riêng với cấu hình.

1. Đăng nhập trên Maiseat. Trong tab **Săn vé**, bấm **icon reload ↻** cạnh email/nickname/“Chưa có phiên” (tooltip **Tải phiên đăng nhập từ website**). Nút lấy lại phiên và cập nhật danh sách địa chỉ, không tải lại trang. Nếu chưa quan sát được SID của tab, tải lại website sau khi extension đã được cài rồi bấm lại. Không cần dán token hoặc import profile.
2. Dán link/ID sự kiện → **Tải**; thành công sẽ hiện tên sự kiện và **Đã tải**. ID điền sẵn từ `/shows/{id}` hoặc `/skuSelect/{id}` không tự được coi là đã tải. Nếu tải lại trang trong khi offscreen còn hoạt động, panel khôi phục metadata gần nhất đúng ID, không tự gọi API. Đổi link sang ID khác thì ẩn dữ liệu cũ, chặn chạy và yêu cầu tải lại. Reload extension/Chrome hoặc offscreen bị tạo lại sẽ mất cache, cần bấm Tải lại một lần.
3. **Chọn hạng vé** mở hộp thoại giống CTicket:
   - Cột trái: chọn suất, tìm tên, tích nhiều hạng, chọn/bỏ tất cả kết quả.
   - Cột phải: danh sách ưu tiên; kéo tay nắm hoặc dùng nút lên đầu/lên/xuống/bỏ.
   - **Áp dụng** mới thay cấu hình; **Hủy/Escape** giữ nguyên lựa chọn đã lưu. Tìm kiếm/đổi suất không làm mất lựa chọn.
   - Màn hình hẹp chuyển giữa Hạng vé / Đã chọn; dialog native giữ focus, khôi phục focus khi đóng.
4. Chọn số vé và chế độ tạo đơn: **Xác nhận giá trước** hoặc **Tự động nếu cùng giá**.
5. Tab **Biểu mẫu**: tự điền email, điện thoại, mã quốc gia; chọn địa chỉ có sẵn trên tài khoản Maiseat. Chưa có thì tạo trên website, sau đó tải lại danh sách. Không có chức năng import profile hoặc lấy thông tin người mua từ file.
6. **Kiểm tra** chỉ kiểm cấu hình, account, địa chỉ, sự kiện/hạng; không giữ vé/tạo đơn. `address/list` dùng POST đọc dữ liệu, không tạo địa chỉ.
7. **Bắt đầu săn vé** có thể giữ vé theo giờ bán của Maiseat. Khối trạng thái hiển thị tiến trình, đếm ngược, quote và mã đơn. Chọn xác nhận thủ công thì phải bấm **Xác nhận giá & tạo đơn**.
8. Mở đơn để thanh toán trên website chính thức. Có mã đơn không đồng nghĩa đã thanh toán/phát hành vé.

### Popup

Popup 340 px là màn **theo dõi** như CTicket: trạng thái lượt chạy, quote/đơn, Dừng, đối soát và mở Maiseat. Không còn nhét toàn bộ form cấu hình vào popup. Cấu hình thực hiện trên panel website.

Đóng popup, thu panel hoặc điều hướng tab không tự dừng engine. Giữ Chrome/máy hoạt động, tránh sleep. Dùng Dừng khi muốn ngừng; nếu request mua đã gửi, vẫn chờ kết quả để không mất mã đơn.

## Cấu trúc theo CTicket

```text
extension/
  entrypoints/
    background.ts          # storage, SID quan sát, CSRF header rule, broker
    content/
      App.tsx              # shell/tab/footer, không nhúng engine
      HuntTab.tsx          # sự kiện và cấu hình săn vé
      LogTab.tsx           # nhật ký + export diagnostics không PII
      index.tsx            # Shadow DOM mount
      style.css            # design tokens/layout theo CTicket
    popup/                 # popup theo dõi riêng
    offscreen/             # host engine, chỉ runtime messaging
  lib/
    api/client.ts          # transport Maiseat, không backend trung gian
    auth/                  # chữ ký/crypto browser + SID trusted/session
    domain/
      types.ts             # domain và Zod schemas
      event.ts             # parser/validation wire, quote, URL Maiseat
      profile.ts           # userInfo, email hiển thị tùy chọn, định danh tài khoản
    runtime/
      engine.ts            # state machine và journal trước mutation
      inspection-cache.ts  # một kết quả sự kiện gần nhất, chỉ trong bộ nhớ offscreen
    ui/
      Brand.tsx
      Status.tsx           # trạng thái dùng chung panel/popup
      TicketPicker.tsx     # chọn vé hai cột
      ticket-selection.ts  # selection logic thuần, có unit tests
      event-context.ts     # readiness/khôi phục lựa chọn và điều kiện hiển thị cảnh báo
      RecipientForm.tsx
      hooks.ts             # runtime push/poll và clock
      useDesk.ts           # controller form/selection/persistence
    messaging.ts           # RPC typed, UI/internal schemas tách quyền
    settings.ts            # background-only storage
  tests/                   # unit Node, không UI/API thật
  public/icon/
  .output/                 # unpacked/ZIP sau build
```

Chỉ mượn bố cục, tương tác và cách phân nhóm code; không sao chép CTicket API, queue/quiz, CAPTCHA solver, license, admin config hay server. Không có `.env` hoặc license endpoint cần thiết để chạy tool.

## Giao dịch và dữ liệu

- Engine nằm trong offscreen; background nắm toàn bộ storage và xác nhận journal trước POST giữ vé/tạo đơn.
- Không tự retry POST. Chỉ `50414` xác nhận thiếu vé mới cho phép thử ưu tiên tiếp theo sau POST. GET có thể refresh CSRF một lần khi code `1013`.
- API tuần tự, cách tối thiểu 250 ms, ký mới từng request và dùng `X-Token` mới từ giá. CAPTCHA/401/403/429 dừng, không né xác minh.
- Mất kết quả sau request mua, restart giữa lượt hoặc lỗi lưu journal → khóa để đối soát. Không tự resume lượt mua.
- Bấm Dừng ngay trước tự tạo đơn vẫn được kiểm lại sau journal ACK. Đã có mã đơn thì lỗi đọc thông tin thanh toán không được xóa kết quả.
- `0.3.0` đọc được journal `0.2.0`: metadata hiển thị mới có default; **không xóa giỏ/đơn hoặc lock cũ** khi nâng cấp.
- Mã đơn anh nhập khi đối soát là ghi nhận thủ công, không giả là đã xác minh qua API. Mở lượt mới cần xác nhận đã kiểm tra giỏ/đơn.
- SID/recipient/address ID chỉ ở `storage.session`; đóng Chrome sẽ xóa. Local storage chỉ có lựa chọn vé, UI settings và metadata journal không PII. Không ghi raw request/response/HAR/header vào log.
- Profile Maiseat chỉ dùng để xác minh phiên/hiển thị account hiện tại; không có file profile, key hay chức năng tự điền recipient từ profile. `accountId` lấy từ `mixId`, chỉ trong bộ nhớ/runtime message, không ghi journal hoặc diagnostics. Email mã hóa không lưu vào profile hay tự giải mã; email thuần chỉ là thông tin hiển thị tùy chọn. Đổi tài khoản (so ID, không so email) sẽ xóa recipient/địa chỉ đang chọn; thiếu ID cũng phải đặt lại để an toàn.
- Autosave, save ngay sau tải sự kiện và save trước Start được nối hàng để bản lưu chậm không vượt qua bản lưu mới. Draft lỗi không bị tự thay bằng cấu hình rỗng rồi ghi đè.
- Cache sự kiện chỉ giữ một bộ metadata công khai (project/performs), chỉ trong bộ nhớ offscreen. Không lưu giá/tồn kho, SID, recipient hoặc checkpoint mua vào cache. UI chỉ đọc lại đúng ID; không tự gọi API hoặc resume giao dịch. Engine vẫn kiểm tra lại dữ liệu hiện tại trước khi giữ vé/tạo đơn.

### Quyền Chrome

`storage`, `offscreen`, `tabs`, `alarms`, `webRequest`, `declarativeNetRequestWithHostAccess`. Chỉ host Maiseat/www và REST Maiseat.

`webRequest` chỉ quan sát SID của request first-party do tab gửi, không lấy body/cookie/token risk. `Tải phiên` mới dùng SID quan sát; không tự đổi phiên trong lượt mua. SID chỉ được chuyển vào engine qua lệnh nội bộ background, UI không còn lệnh CONNECT/import.

Chrome không cho fetch tự đặt Cookie/Origin/Referer; session DNR rule giới hạn initiator là chính extension và REST `/api/` để gửi cặp CSRF. Không sửa cookie của tab hoặc request website, không thay token chống bot. Không có quyền cookies.

## Giới hạn / kiểm chứng

Chỉ vé điện tử GA không chọn ghế, một hạng trong một đơn, không attendee/real-name form. Chọn được hạng chưa mở bán để cấu hình trước, nhưng engine vẫn kiểm sale status/giới hạn/giá mới trước mutation. Không tự thanh toán hoặc cam kết mua được vé.

Maiseat tải giá theo từng suất: mở suất mới lấy giá, không quét tự động hàng trăm suất. Chỉ sắp theo giá khi mọi lựa chọn có giá dạng số đọc được và cùng tiền tệ; không đoán từ chuỗi giá định dạng. Lỗi tải giá không làm mất ưu tiên cũ.

Kết quả kiểm tra cụ thể nằm trong [VERIFICATION.md](VERIFICATION.md). **Không chạy UI/browser test, dev server hoặc thử mua thật trong lượt refactor này.** Unit mocks/typecheck/build không chứng minh runtime Chrome/CSRF/đặt vé thật thành công.

`resources/` là dữ liệu nghiên cứu của anh, giữ nguyên, không làm output và không đưa vào ZIP. Source/ZIP `0.2.0` trước refactor đã sao lưu ngoài project tại `D:/Dev/tools/_maiseat-backup-0.2.0-before-cticket-refactor`.
