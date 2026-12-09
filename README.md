# IS063 Backend – Hệ thống Quản lý Hồ sơ Mở L/C Nhập khẩu (`BE-DANCN`)

Backend RESTful API + Database cho dự án IS063, tách biệt hoàn toàn khỏi Frontend (`FE-DANCN`).

## 1. Kiến trúc & Thư mục

```text
BE-DANCN/
├── database/
│   ├── schema.postgres.sql    # DDL chuẩn PostgreSQL (19 bảng nghiệp vụ + 4 bảng auth/workflow)
│   ├── schema.sqlite.sql      # DDL SQLite chạy cục bộ ngay lập tức
│   └── is063.sqlite           # File CSDL tự khởi tạo & seed khi chạy lần đầu
├── uploads/                   # Lưu trữ file vật lý chứng từ tải lên (multipart/form-data)
└── src/
    ├── config/
    │   ├── env.js             # Cấu hình cổng, JWT, đường dẫn DB/Upload
    │   └── permissions.js     # Ma trận phân quyền 5 Actor & Row-level Scope
    ├── database/
    │   ├── db.js              # Kết nối SQLite (sql.js) & transaction helper
    │   ├── seed-data.js       # Dữ liệu khởi tạo 19 bảng + tài khoản bcrypt
    │   └── reset.js           # Script reset & seed lại CSDL
    ├── middlewares/
    │   └── auth.middleware.js # Xác thực JWT Bearer, kiểm tra blacklist & phân quyền
    ├── routes/
    │   ├── auth.routes.js
    │   ├── master-data.routes.js
    │   ├── dashboard.routes.js
    │   ├── lc-applications.routes.js
    │   ├── documents.routes.js
    │   ├── workflow.routes.js
    │   └── admin.routes.js
    ├── utils/
    │   ├── mappers.js
    │   └── response.js        # Chuẩn Response envelope & Error handler
    ├── app.js
    └── server.js
```

## 2. Phân quyền 5 Actor (RBAC & Data Scope)

| Actor | Mã vai trò (`VAITRO`) | Quyền chính | Ràng buộc dữ liệu phía Server |
|---|---|---|---|
| `KHACH_HANG_DN` | Nguồn `KHACHHANGDN` | Tạo nháp, sửa (`TT01`/`TT04`), upload chứng từ, phản hồi bổ sung, nộp hồ sơ (`TT01 -> TT02`) | Chỉ được xem/thao tác hồ sơ có `HOSOLC.MaKHDN = req.user.entityId` (`403` nếu truy cập doanh nghiệp khác) |
| `TRADE_OPS` | `VT02` | Tiếp nhận (`TT02 -> TT03`), kiểm tra chứng từ, tạo yêu cầu bổ sung (`TT03 -> TT04`), hoàn tất kiểm tra (`TT03 -> TT05`), thu ký quỹ/phí, soạn & phát hành L/C (`TT07 -> TT08`) | Không thấy hồ sơ Nháp (`TT01`) của khách hàng |
| `TIN_DUNG` | `VT03` | Quản lý `HANMUC`, thẩm định tài sản bảo đảm, trình phê duyệt (`TT05 -> TT06`) | Chỉ truy cập hồ sơ luồng thẩm định (`TT05..TT09`) |
| `CAP_QUAN_LY` | `VT04` | Phê duyệt / từ chối đề xuất (`TT06 -> TT07` / `TT09`), xem báo cáo | Chỉ truy cập hồ sơ luồng phê duyệt (`TT06..TT09`) |
| `QUAN_TRI_VIEN` | `VT05` | Quản trị `BOPHAN`, `VAITRO`, `NHANVIEN`, danh mục chuẩn, tra cứu `LICHSUXULY`, báo cáo | Không thực hiện thao tác nghiệp vụ workflow |

## 3. Tài khoản mặc định (Mật khẩu: `Password@123`)

- Khách hàng DN: `khachhang@minhphat.vn` (`KHACH_HANG_DN`)
- Trade Ops: `tradeops@bank-is063.vn` (`TRADE_OPS`)
- Tín dụng: `tindung@bank-is063.vn` (`TIN_DUNG`)
- Cấp quản lý: `quanly@bank-is063.vn` (`CAP_QUAN_LY`)
- Quản trị viên: `admin@bank-is063.vn` (`QUAN_TRI_VIEN`)

## 4. Kết nối Supabase & Cách chạy

1. Mở **Supabase Dashboard** → **SQL Editor**, copy toàn bộ nội dung file [supabase_setup.sql](database/supabase_setup.sql) và bấm **Run** để tạo 24 bảng (19 bảng chuẩn + 5 bảng auth/workflow), bật RLS, tạo Storage bucket `lc-documents` và nạp sẵn dữ liệu mẫu (mật khẩu mặc định `Password@123`).
2. Cấu hình kết nối đã được đặt sẵn trong file `.env` (dùng `DB_DRIVER=supabase`, `SUPABASE_URL` và `SUPABASE_SECRET_KEY` chỉ lưu ở Backend).
3. Chạy Backend:

```bash
npm install
npm start
# Hoặc dev watch mode:
npm run dev
# Chạy kiểm thử RBAC & quy trình nghiệp vụ (SQLite độc lập):
npm test
```

Mặc định Backend lắng nghe tại `http://localhost:3001/api/v1`.
