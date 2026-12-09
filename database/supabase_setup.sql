-- ============================================================================
-- IS063 – HỆ THỐNG QUẢN LÝ HỒ SƠ MỞ L/C NHẬP KHẨU
-- File chạy trên Supabase SQL Editor (Schema 19 bảng chuẩn + Auth/Workflow + RLS + Seed Data)
-- Hướng dẫn: Copy toàn bộ nội dung file này -> Supabase Dashboard -> SQL Editor -> Run
-- ============================================================================

-- ============================================================================
-- PHẦN 1: TẠO CẤU TRÚC 19 BẢNG NGHIỆP VỤ CHUẨN
-- ============================================================================

CREATE TABLE IF NOT EXISTS "BOPHAN" (
  "MaBoPhan" VARCHAR(20) PRIMARY KEY,
  "TenBoPhan" VARCHAR(200) NOT NULL,
  "MoTa" TEXT,
  "TrangThai" VARCHAR(30) NOT NULL DEFAULT 'HOAT_DONG'
);

CREATE TABLE IF NOT EXISTS "VAITRO" (
  "MaVaiTro" VARCHAR(20) PRIMARY KEY,
  "TenVaiTro" VARCHAR(150) NOT NULL,
  "MoTa" TEXT,
  "QuyenHan" TEXT NOT NULL,
  "TrangThai" VARCHAR(30) NOT NULL DEFAULT 'HOAT_DONG'
);

CREATE TABLE IF NOT EXISTS "NHANVIEN" (
  "MaNV" VARCHAR(20) PRIMARY KEY,
  "MaBoPhan" VARCHAR(20) NOT NULL REFERENCES "BOPHAN"("MaBoPhan"),
  "MaVaiTro" VARCHAR(20) NOT NULL REFERENCES "VAITRO"("MaVaiTro"),
  "HoTen" VARCHAR(150) NOT NULL,
  "NgaySinh" DATE,
  "GioiTinh" VARCHAR(20),
  "SoDienThoai" VARCHAR(30),
  "Email" VARCHAR(150) NOT NULL UNIQUE,
  "DiaChi" TEXT,
  "NgayVaoLam" DATE,
  "TrangThaiLamViec" VARCHAR(30) NOT NULL DEFAULT 'DANG_LAM_VIEC'
);

CREATE TABLE IF NOT EXISTS "KHACHHANGDN" (
  "MaKHDN" VARCHAR(20) PRIMARY KEY,
  "TenDoanhNghiep" VARCHAR(255) NOT NULL,
  "MaSoThue" VARCHAR(50) NOT NULL UNIQUE,
  "SoGiayPhepThanhLap" VARCHAR(80),
  "SoGiayDKKD" VARCHAR(80),
  "NgayCapDKKD" DATE,
  "NoiCapDKKD" VARCHAR(200),
  "DiaChiTruSo" TEXT,
  "QuocGia" VARCHAR(100),
  "SoDienThoai" VARCHAR(30),
  "Email" VARCHAR(150) NOT NULL UNIQUE,
  "HoTenNguoiDaiDien" VARCHAR(150),
  "ChucVuNguoiDaiDien" VARCHAR(100),
  "TrangThai" VARCHAR(30) NOT NULL DEFAULT 'HOAT_DONG',
  "NgayTao" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "BENTHUHUONG" (
  "MaBTH" VARCHAR(20) PRIMARY KEY,
  "TenBenThuHuong" VARCHAR(255) NOT NULL,
  "DiaChi" TEXT,
  "QuocGia" VARCHAR(100) NOT NULL,
  "SoTaiKhoan" VARCHAR(80),
  "TenNganHangThuHuong" VARCHAR(200),
  "MaSWIFTNganHang" VARCHAR(30)
);

CREATE TABLE IF NOT EXISTS "NGANHANGLIENQUAN" (
  "MaNganHang" VARCHAR(20) PRIMARY KEY,
  "TenNganHang" VARCHAR(200) NOT NULL,
  "MaSWIFT" VARCHAR(30) NOT NULL,
  "TenChiNhanh" VARCHAR(200),
  "DiaChi" TEXT,
  "QuocGia" VARCHAR(100),
  "SoDienThoai" VARCHAR(30),
  "Email" VARCHAR(150)
);

CREATE TABLE IF NOT EXISTS "LOAILC" (
  "MaLoaiLC" VARCHAR(20) PRIMARY KEY,
  "TenLoaiLC" VARCHAR(200) NOT NULL,
  "MoTa" TEXT
);

CREATE TABLE IF NOT EXISTS "TRANGTHAI" (
  "MaTrangThai" VARCHAR(20) PRIMARY KEY,
  "TenTrangThai" VARCHAR(150) NOT NULL,
  "MoTa" TEXT,
  "ThuTu" INTEGER NOT NULL DEFAULT 0,
  "NhomTrangThai" VARCHAR(50) NOT NULL,
  "LaTrangThaiKetThuc" BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS "HANMUC" (
  "MaHanMuc" VARCHAR(20) PRIMARY KEY,
  "MaKHDN" VARCHAR(20) NOT NULL REFERENCES "KHACHHANGDN"("MaKHDN"),
  "SoTienHanMuc" NUMERIC(18,2) NOT NULL CHECK ("SoTienHanMuc" > 0),
  "LoaiTien" VARCHAR(10) NOT NULL,
  "NgayHieuLuc" DATE,
  "NgayHetHan" DATE,
  "DieuKienKyQuy" TEXT,
  "TrangThaiHanMuc" VARCHAR(30) NOT NULL DEFAULT 'CON_HIEU_LUC'
);

CREATE TABLE IF NOT EXISTS "LOAICHUNGTU" (
  "MaLoaiChungTu" VARCHAR(20) PRIMARY KEY,
  "TenLoaiChungTu" VARCHAR(200) NOT NULL,
  "NhomChungTu" VARCHAR(50) NOT NULL,
  "MoTa" TEXT,
  "BatBuoc" BOOLEAN NOT NULL DEFAULT FALSE,
  "DieuKienApDung" TEXT
);

CREATE TABLE IF NOT EXISTS "HOSOLC" (
  "MaHoSoLC" VARCHAR(30) PRIMARY KEY,
  "MaKHDN" VARCHAR(20) NOT NULL REFERENCES "KHACHHANGDN"("MaKHDN"),
  "MaBTH" VARCHAR(20) NOT NULL REFERENCES "BENTHUHUONG"("MaBTH"),
  "MaLoaiLC" VARCHAR(20) NOT NULL REFERENCES "LOAILC"("MaLoaiLC"),
  "MaHanMuc" VARCHAR(20) REFERENCES "HANMUC"("MaHanMuc"),
  "MaNVPhuTrach" VARCHAR(20) REFERENCES "NHANVIEN"("MaNV"),
  "MaTrangThai" VARCHAR(20) NOT NULL REFERENCES "TRANGTHAI"("MaTrangThai"),
  "SoHopDongNgoaiThuong" VARCHAR(100) NOT NULL,
  "NgayKyHopDong" DATE NOT NULL,
  "MucDichNhapKhau" TEXT NOT NULL,
  "MoTaHangHoa" TEXT NOT NULL,
  "SoTienDeNghi" NUMERIC(18,2) NOT NULL CHECK ("SoTienDeNghi" > 0),
  "LoaiTien" VARCHAR(10) NOT NULL,
  "TyLeKyQuyDeNghi" NUMERIC(5,2) NOT NULL CHECK ("TyLeKyQuyDeNghi" >= 0 AND "TyLeKyQuyDeNghi" <= 100),
  "GhiChu" TEXT,
  "NgayTao" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "NgayNop" TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS "CHUNGTU" (
  "MaChungTu" VARCHAR(20) PRIMARY KEY,
  "MaHoSoLC" VARCHAR(30) NOT NULL REFERENCES "HOSOLC"("MaHoSoLC"),
  "MaLoaiChungTu" VARCHAR(20) NOT NULL REFERENCES "LOAICHUNGTU"("MaLoaiChungTu"),
  "SoHieuChungTu" VARCHAR(100) NOT NULL,
  "TenChungTu" VARCHAR(255) NOT NULL,
  "TenFile" VARCHAR(255) NOT NULL,
  "DuongDanLuuTru" TEXT NOT NULL,
  "DinhDangFile" VARCHAR(100) NOT NULL,
  "DungLuongFile" BIGINT NOT NULL,
  "PhienBan" INTEGER NOT NULL DEFAULT 1,
  "TrangThaiKiemTra" VARCHAR(30) NOT NULL DEFAULT 'CHO_KIEM_TRA',
  "KetQuaKiemTra" TEXT,
  "GhiChu" TEXT,
  "NgayTaiLen" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "YEUCAUBOSUNG" (
  "MaYeuCauBS" VARCHAR(20) PRIMARY KEY,
  "MaHoSoLC" VARCHAR(30) NOT NULL REFERENCES "HOSOLC"("MaHoSoLC"),
  "MaNV" VARCHAR(20) NOT NULL REFERENCES "NHANVIEN"("MaNV"),
  "NgayYeuCau" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "NoiDungYeuCau" TEXT NOT NULL,
  "HanBoSung" TIMESTAMPTZ NOT NULL,
  "NgayPhanHoi" TIMESTAMPTZ,
  "NoiDungPhanHoi" TEXT,
  "TrangThaiPhanHoi" VARCHAR(30) NOT NULL DEFAULT 'CHO_BO_SUNG'
);

CREATE TABLE IF NOT EXISTS "KYQUY" (
  "MaKyQuy" VARCHAR(20) PRIMARY KEY,
  "MaHoSoLC" VARCHAR(30) NOT NULL REFERENCES "HOSOLC"("MaHoSoLC"),
  "SoTienKyQuy" NUMERIC(18,2) NOT NULL CHECK ("SoTienKyQuy" > 0),
  "LoaiTien" VARCHAR(10) NOT NULL,
  "TyLeKyQuy" NUMERIC(5,2) NOT NULL,
  "NgayNop" TIMESTAMPTZ,
  "PhuongThucNop" VARCHAR(150) NOT NULL,
  "TrangThai" VARCHAR(30) NOT NULL DEFAULT 'CHO_THU',
  "GhiChu" TEXT
);

CREATE TABLE IF NOT EXISTS "PHIMOLC" (
  "MaPhi" VARCHAR(20) PRIMARY KEY,
  "MaHoSoLC" VARCHAR(30) NOT NULL REFERENCES "HOSOLC"("MaHoSoLC"),
  "LoaiPhi" VARCHAR(150) NOT NULL,
  "SoTien" NUMERIC(18,2) NOT NULL CHECK ("SoTien" > 0),
  "LoaiTien" VARCHAR(10) NOT NULL,
  "NgayThu" TIMESTAMPTZ,
  "TrangThaiThu" VARCHAR(30) NOT NULL DEFAULT 'CHUA_THU',
  "GhiChu" TEXT
);

CREATE TABLE IF NOT EXISTS "PHEDUYET" (
  "MaPheDuyet" VARCHAR(20) PRIMARY KEY,
  "MaHoSoLC" VARCHAR(30) NOT NULL REFERENCES "HOSOLC"("MaHoSoLC"),
  "MaNV" VARCHAR(20) NOT NULL REFERENCES "NHANVIEN"("MaNV"),
  "CapPheDuyet" VARCHAR(150) NOT NULL,
  "LanPheDuyet" INTEGER NOT NULL DEFAULT 1,
  "KetQua" VARCHAR(30) NOT NULL DEFAULT 'CHO_XU_LY',
  "NgayPheDuyet" TIMESTAMPTZ,
  "YKien" TEXT NOT NULL,
  "LyDoTuChoi" TEXT
);

CREATE TABLE IF NOT EXISTS "THUTINDUNG" (
  "MaThuTinDung" VARCHAR(20) PRIMARY KEY,
  "MaHoSoLC" VARCHAR(30) NOT NULL UNIQUE REFERENCES "HOSOLC"("MaHoSoLC"),
  "SoLC" VARCHAR(50) NOT NULL UNIQUE,
  "QuyTacApDung" VARCHAR(150) NOT NULL,
  "NgayPhatHanh" DATE NOT NULL,
  "NgayHetHan" DATE NOT NULL,
  "NoiHetHan" VARCHAR(200) NOT NULL,
  "SoTien" NUMERIC(18,2) NOT NULL,
  "LoaiTien" VARCHAR(10) NOT NULL,
  "DungSaiSoTien" VARCHAR(50),
  "GioiHanTienToiDa" NUMERIC(18,2),
  "SoTienBoSung" NUMERIC(18,2),
  "DieuKhoanThanhToan" TEXT NOT NULL,
  "NguoiBiKyPhat" VARCHAR(150),
  "ChiTietThanhToanHonHop" TEXT,
  "ChiTietTraCham" TEXT,
  "ChoPhepGiaoHangTungPhan" BOOLEAN NOT NULL DEFAULT FALSE,
  "ChoPhepChuyenTai" BOOLEAN NOT NULL DEFAULT FALSE,
  "DiaDiemNhanHang" VARCHAR(255),
  "CangXepHang" VARCHAR(200),
  "CangDoHang" VARCHAR(200),
  "DiaDiemGiaoHang" VARCHAR(255),
  "NgayGiaoHangMuonNhat" DATE,
  "ThoiHanGiaoHang" VARCHAR(200),
  "MoTaHangHoa" TEXT NOT NULL,
  "ChungTuYeuCau" TEXT NOT NULL,
  "DieuKienBoSungKhac" TEXT,
  "ThoiHanXuatTrinh" VARCHAR(200),
  "PhanBoChiPhi" TEXT,
  "HuongDanNganHang" TEXT,
  "ThongTinGuiNhan" TEXT,
  "NgayTao" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "GhiChu" TEXT
);

CREATE TABLE IF NOT EXISTS "LICHSUXULY" (
  "MaLichSu" VARCHAR(30) PRIMARY KEY,
  "MaHoSoLC" VARCHAR(30) NOT NULL REFERENCES "HOSOLC"("MaHoSoLC"),
  "MaNV" VARCHAR(20) REFERENCES "NHANVIEN"("MaNV"),
  "MaKHDN" VARCHAR(20) REFERENCES "KHACHHANGDN"("MaKHDN"),
  "MaTrangThaiCu" VARCHAR(20) REFERENCES "TRANGTHAI"("MaTrangThai"),
  "MaTrangThaiMoi" VARCHAR(20) NOT NULL REFERENCES "TRANGTHAI"("MaTrangThai"),
  "HanhDong" VARCHAR(80) NOT NULL,
  "NoiDung" TEXT NOT NULL,
  "ThoiGian" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "THAMGIANNGANHANGLC" (
  "MaThuTinDung" VARCHAR(20) NOT NULL REFERENCES "THUTINDUNG"("MaThuTinDung"),
  "MaNganHang" VARCHAR(20) NOT NULL REFERENCES "NGANHANGLIENQUAN"("MaNganHang"),
  "VaiTroNganHang" VARCHAR(100) NOT NULL,
  "PhuongThucThucHien" VARCHAR(100) NOT NULL,
  PRIMARY KEY ("MaThuTinDung", "MaNganHang", "VaiTroNganHang")
);

-- ============================================================================
-- PHẦN 2: BẢNG XÁC THỰC, PHÂN QUYỀN & LƯU TRỮ WORKFLOW
-- ============================================================================

CREATE TABLE IF NOT EXISTS "TAIKHOAN" (
  "MaTaiKhoan" VARCHAR(20) PRIMARY KEY,
  "TenDangNhap" VARCHAR(150) NOT NULL UNIQUE,
  "MatKhauHash" VARCHAR(255) NOT NULL,
  "ActorType" VARCHAR(30) NOT NULL CHECK ("ActorType" IN ('KHACH_HANG_DN', 'TRADE_OPS', 'TIN_DUNG', 'CAP_QUAN_LY', 'QUAN_TRI_VIEN')),
  "MaNV" VARCHAR(20) UNIQUE REFERENCES "NHANVIEN"("MaNV"),
  "MaKHDN" VARCHAR(20) UNIQUE REFERENCES "KHACHHANGDN"("MaKHDN"),
  "TrangThai" VARCHAR(30) NOT NULL DEFAULT 'HOAT_DONG',
  "LanDangNhapCuoi" TIMESTAMPTZ,
  "NgayTao" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "THAMDINH_DIEUKIEN" (
  "MaHoSoLC" VARCHAR(30) PRIMARY KEY REFERENCES "HOSOLC"("MaHoSoLC"),
  "ConditionCheckJson" TEXT,
  "CollateralAssessmentJson" TEXT,
  "UpdatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "THUTINDUNG_DRAFT" (
  "MaHoSoLC" VARCHAR(30) PRIMARY KEY REFERENCES "HOSOLC"("MaHoSoLC"),
  "DraftJson" TEXT NOT NULL,
  "ValidatedAt" TIMESTAMPTZ,
  "UpdatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "THONGBAO_DADOC" (
  "MaTaiKhoan" VARCHAR(20) NOT NULL REFERENCES "TAIKHOAN"("MaTaiKhoan"),
  "NotificationId" VARCHAR(50) NOT NULL,
  "ReadAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY ("MaTaiKhoan", "NotificationId")
);

CREATE TABLE IF NOT EXISTS "TOKEN_BLACKLIST" (
  "Token" TEXT PRIMARY KEY,
  "RevokedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- PHẦN 3: BẬT ROW LEVEL SECURITY (RLS) ĐỂ BẢO VỆ DỮ LIỆU KHỎI PUBLISHABLE KEY
-- Lưu ý: Chỉ Backend (BE-DANCN dùng sb_secret_...) mới được quyền đọc/ghi và kiểm soát RBAC 5 Actor.
-- ============================================================================

ALTER TABLE "BOPHAN" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "VAITRO" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "NHANVIEN" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "KHACHHANGDN" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "BENTHUHUONG" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "NGANHANGLIENQUAN" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "LOAILC" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TRANGTHAI" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "HANMUC" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "LOAICHUNGTU" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "HOSOLC" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CHUNGTU" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "YEUCAUBOSUNG" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "KYQUY" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PHIMOLC" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PHEDUYET" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "THUTINDUNG" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "LICHSUXULY" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "THAMGIANNGANHANGLC" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TAIKHOAN" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "THAMDINH_DIEUKIEN" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "THUTINDUNG_DRAFT" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "THONGBAO_DADOC" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TOKEN_BLACKLIST" ENABLE ROW LEVEL SECURITY;

-- Cấp quyền cho Backend (service_role / sb_secret_...) đọc ghi toàn bộ bảng & sequence trong public
GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;

-- Thu hồi quyền trực tiếp từ anon/authenticated để không thể dùng publishable key vượt qua Backend RBAC
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;

-- Tạo Storage Bucket riêng tư để lưu chứng từ upload
INSERT INTO storage.buckets (id, name, public)
VALUES ('lc-documents', 'lc-documents', false)
ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- PHẦN 4: SEED DATA MẪU CHO TOÀN BỘ 19 BẢNG & TÀI KHOẢN 5 ACTOR
-- Mật khẩu mặc định của tất cả tài khoản bên dưới là: Password@123
-- ============================================================================

INSERT INTO "BOPHAN" ("MaBoPhan", "TenBoPhan", "MoTa", "TrangThai") VALUES
('BP01', 'Phòng Thanh toán Quốc tế (Trade Ops)', 'Tiếp nhận, kiểm tra chứng từ và phát hành L/C', 'HOAT_DONG'),
('BP02', 'Phòng Tín dụng Doanh nghiệp', 'Thẩm định hạn mức, ký quỹ và lập đề xuất tín dụng L/C', 'HOAT_DONG'),
('BP03', 'Ban Phê duyệt Tín dụng & Thanh toán QT', 'Phê duyệt đề xuất mở L/C và giám sát rủi ro', 'HOAT_DONG'),
('BP04', 'Phòng Quản trị Hệ thống CNTT', 'Quản trị danh mục, phân quyền và nhật ký hệ thống', 'HOAT_DONG')
ON CONFLICT ("MaBoPhan") DO NOTHING;

INSERT INTO "VAITRO" ("MaVaiTro", "TenVaiTro", "MoTa", "QuyenHan", "TrangThai") VALUES
('VT02', 'Nhân viên Trade Ops', 'Xử lý tác nghiệp L/C', 'LC_VIEW_SUBMITTED,LC_INTAKE,LC_ASSIGN,DOC_CHECK,SUPPLEMENT_CREATE,CONDITION_CHECK,PAYMENT_MANAGE,LC_DRAFT,LC_ISSUE', 'HOAT_DONG'),
('VT03', 'Nhân viên Tín dụng', 'Thẩm định hạn mức và lập đề xuất', 'LC_VIEW_CREDIT_FLOW,CREDIT_LIMIT_MANAGE,COLLATERAL_ASSESS,PROPOSAL_CREATE', 'HOAT_DONG'),
('VT04', 'Cấp quản lý', 'Phê duyệt hoặc từ chối đề xuất L/C', 'LC_VIEW_APPROVAL_FLOW,LC_APPROVE,LC_REJECT,REPORT_VIEW', 'HOAT_DONG'),
('VT05', 'Quản trị viên', 'Quản trị hệ thống và danh mục', 'LC_VIEW_ALL,ADMIN_ORG,ADMIN_EMPLOYEE,ADMIN_CATALOG,ADMIN_PARTIES,AUDIT_VIEW,REPORT_VIEW', 'HOAT_DONG')
ON CONFLICT ("MaVaiTro") DO NOTHING;

INSERT INTO "NHANVIEN" ("MaNV", "MaBoPhan", "MaVaiTro", "HoTen", "NgaySinh", "GioiTinh", "SoDienThoai", "Email", "DiaChi", "NgayVaoLam", "TrangThaiLamViec") VALUES
('NV001', 'BP01', 'VT02', 'Nguyễn Thị Minh Thư', '1993-05-14', 'Nữ', '0908112233', 'thu.ntm@bank-is063.vn', 'Quận 1, TP. Hồ Chí Minh', '2020-03-01', 'DANG_LAM_VIEC'),
('NV002', 'BP02', 'VT03', 'Trần Quốc Bảo', '1991-11-22', 'Nam', '0919334455', 'bao.tq@bank-is063.vn', 'Quận 3, TP. Hồ Chí Minh', '2019-08-15', 'DANG_LAM_VIEC'),
('NV003', 'BP03', 'VT04', 'Lê Hoàng Phương Nam', '1985-02-09', 'Nam', '0988776655', 'nam.lhp@bank-is063.vn', 'Quận 7, TP. Hồ Chí Minh', '2015-01-10', 'DANG_LAM_VIEC'),
('NV004', 'BP04', 'VT05', 'Phạm Gia Huy', '1990-07-30', 'Nam', '0933557799', 'huy.pg@bank-is063.vn', 'Quận Phú Nhuận, TP. Hồ Chí Minh', '2021-06-01', 'DANG_LAM_VIEC')
ON CONFLICT ("MaNV") DO NOTHING;

INSERT INTO "KHACHHANGDN" ("MaKHDN", "TenDoanhNghiep", "MaSoThue", "SoGiayPhepThanhLap", "SoGiayDKKD", "NgayCapDKKD", "NoiCapDKKD", "DiaChiTruSo", "QuocGia", "SoDienThoai", "Email", "HoTenNguoiDaiDien", "ChucVuNguoiDaiDien", "TrangThai", "NgayTao") VALUES
('KHDN001', 'Công ty TNHH Thương mại Xuất nhập khẩu Minh Phát', '0312456789', 'GP-41020394', '0312456789', '2018-04-12', 'Sở KH&ĐT TP. Hồ Chí Minh', '128 Nguyễn Thị Minh Khai, Quận 3, TP. HCM', 'Việt Nam', '02838221199', 'import@minhphat-logistics.vn', 'Võ Thành Long', 'Tổng Giám đốc', 'HOAT_DONG', '2023-01-15T09:00:00+07:00'),
('KHDN002', 'Công ty Cổ phần Thiết bị Công nghiệp Đông Dương', '0108992233', 'GP-01089922', '0108992233', '2019-09-20', 'Sở KH&ĐT TP. Hà Nội', '56 Lý Thường Kiệt, Quận Hoàn Kiếm, Hà Nội', 'Việt Nam', '02439445566', 'finance@dongduong-ind.vn', 'Nguyễn Lan Anh', 'Giám đốc Tài chính', 'HOAT_DONG', '2023-06-10T10:30:00+07:00'),
('KHDN003', 'Công ty TNHH Vật tư Y tế An Bình', '0315678123', 'GP-31567812', '0315678123', '2020-11-05', 'Sở KH&ĐT TP. Hồ Chí Minh', '215 Điện Biên Phủ, Quận Bình Thạnh, TP. HCM', 'Việt Nam', '02835112244', 'procurement@anbinhmed.vn', 'Đặng Hữu Phước', 'Giám đốc', 'HOAT_DONG', '2024-02-18T14:15:00+07:00')
ON CONFLICT ("MaKHDN") DO NOTHING;

INSERT INTO "BENTHUHUONG" ("MaBTH", "TenBenThuHuong", "DiaChi", "QuocGia", "SoTaiKhoan", "TenNganHangThuHuong", "MaSWIFTNganHang") VALUES
('BTH001', 'Shenzhen Pacific Electronics Co., Ltd', 'Nanshan District, Shenzhen, Guangdong', 'Trung Quốc', '7559012348801', 'Bank of China, Shenzhen Branch', 'BKCHCNBJ45A'),
('BTH002', 'Osaka Precision Machinery K.K.', 'Chuo-ku, Osaka 541-0041', 'Nhật Bản', '4029182736', 'MUFG Bank, Ltd., Osaka Branch', 'BOTKJPJT'),
('BTH003', 'Siemens Healthcare Diagnostics GmbH', 'Henkestrasse 127, 91052 Erlangen', 'Đức', 'DE89370400440532013000', 'Deutsche Bank AG, Frankfurt', 'DEUTDEFF')
ON CONFLICT ("MaBTH") DO NOTHING;

INSERT INTO "NGANHANGLIENQUAN" ("MaNganHang", "TenNganHang", "MaSWIFT", "TenChiNhanh", "DiaChi", "QuocGia", "SoDienThoai", "Email") VALUES
('NH001', 'Bank of China', 'BKCHCNBJ45A', 'Shenzhen Branch', 'Shenzhen, China', 'Trung Quốc', '+86-755-2233-8888', 'tradefinance.sz@boc.cn'),
('NH002', 'MUFG Bank, Ltd.', 'BOTKJPJT', 'Osaka Corporate Branch', 'Osaka, Japan', 'Nhật Bản', '+81-6-6206-8111', 'lc.osaka@mufg.jp'),
('NH003', 'Deutsche Bank AG', 'DEUTDEFF', 'Frankfurt Trade Center', 'Frankfurt am Main, Germany', 'Đức', '+49-69-910-00', 'gtb.frankfurt@db.com')
ON CONFLICT ("MaNganHang") DO NOTHING;

INSERT INTO "LOAILC" ("MaLoaiLC", "TenLoaiLC", "MoTa") VALUES
('LC01', 'Irrevocable L/C trả ngay (At Sight)', 'Thư tín dụng không hủy ngang thanh toán ngay khi xuất trình bộ chứng từ hợp lệ'),
('LC02', 'Irrevocable Usance L/C (Trả chậm)', 'Thư tín dụng không hủy ngang thanh toán theo kỳ hạn hối phiếu'),
('LC03', 'UPAS L/C (Thanh toán ngay cho người thụ hưởng)', 'L/C trả chậm nhưng ngân hàng tài trợ thanh toán ngay')
ON CONFLICT ("MaLoaiLC") DO NOTHING;

INSERT INTO "TRANGTHAI" ("MaTrangThai", "TenTrangThai", "MoTa", "ThuTu", "NhomTrangThai", "LaTrangThaiKetThuc") VALUES
('TT01', 'Nháp', 'Hồ sơ đang được doanh nghiệp soạn thảo', 1, 'KHOI_TAO', FALSE),
('TT02', 'Đã nộp – Chờ tiếp nhận', 'Khách hàng đã nộp hồ sơ lên ngân hàng', 2, 'TIEP_NHAN', FALSE),
('TT03', 'Đang kiểm tra chứng từ', 'Trade Ops đang đối chiếu tính hợp lệ chứng từ', 3, 'KIEM_TRA', FALSE),
('TT04', 'Yêu cầu bổ sung', 'Hồ sơ cần khách hàng bổ sung hoặc giải trình', 4, 'BO_SUNG', FALSE),
('TT05', 'Đang thẩm định tín dụng', 'Nhân viên Tín dụng thẩm định hạn mức và ký quỹ', 5, 'THAM_DINH', FALSE),
('TT06', 'Chờ cấp quản lý phê duyệt', 'Đề xuất đã trình cấp có thẩm quyền phê duyệt', 6, 'PHE_DUYET', FALSE),
('TT07', 'Đã phê duyệt – Chờ ký quỹ & phí', 'Đã duyệt phát hành, chờ thu ký quỹ và phí mở L/C', 7, 'KY_QUY_PHI', FALSE),
('TT08', 'Đã phát hành L/C', 'Thư tín dụng đã được phát hành qua SWIFT', 8, 'HOAN_TAT', TRUE),
('TT09', 'Từ chối', 'Hồ sơ bị từ chối phát hành', 9, 'KET_THUC', TRUE)
ON CONFLICT ("MaTrangThai") DO NOTHING;

INSERT INTO "HANMUC" ("MaHanMuc", "MaKHDN", "SoTienHanMuc", "LoaiTien", "NgayHieuLuc", "NgayHetHan", "DieuKienKyQuy", "TrangThaiHanMuc") VALUES
('HM001', 'KHDN001', 2500000, 'USD', '2026-01-01', '2026-12-31', 'Tối thiểu 15% giá trị L/C bằng tiền gửi có kỳ hạn hoặc VND quy đổi', 'CON_HIEU_LUC'),
('HM002', 'KHDN002', 4000000, 'USD', '2026-02-01', '2027-01-31', 'Tối thiểu 20% giá trị L/C; tài sản bảo đảm bổ sung theo HĐTC-2026', 'CON_HIEU_LUC'),
('HM003', 'KHDN003', 1200000, 'EUR', '2026-03-01', '2026-12-20', 'Ký quỹ tối thiểu 30% trước khi phát hành điện MT700', 'SAP_HET_HAN')
ON CONFLICT ("MaHanMuc") DO NOTHING;

INSERT INTO "LOAICHUNGTU" ("MaLoaiChungTu", "TenLoaiChungTu", "NhomChungTu", "MoTa", "BatBuoc", "DieuKienApDung") VALUES
('LCT01', 'Đơn đề nghị mở L/C', 'PHAP_LY', 'Đơn theo mẫu ngân hàng có chữ ký người đại diện', TRUE, 'Mọi hồ sơ'),
('LCT02', 'Hợp đồng ngoại thương (Sales Contract)', 'THUONG_MAI', 'Hợp đồng mua bán hàng hóa quốc tế', TRUE, 'Mọi hồ sơ'),
('LCT03', 'Hóa đơn chiếu lệ (Proforma Invoice)', 'THUONG_MAI', 'Chứng từ xác nhận giá trị và điều kiện giao hàng', FALSE, 'Nếu chưa có hợp đồng chi tiết'),
('LCT04', 'Giấy phép nhập khẩu chuyên ngành', 'CHUYEN_NGANH', 'Áp dụng cho mặt hàng quản lý đặc biệt (thiết bị y tế, hóa chất)', FALSE, 'Hàng thuộc danh mục cấp phép')
ON CONFLICT ("MaLoaiChungTu") DO NOTHING;

INSERT INTO "HOSOLC" ("MaHoSoLC", "MaKHDN", "MaBTH", "MaLoaiLC", "MaHanMuc", "MaNVPhuTrach", "MaTrangThai", "SoHopDongNgoaiThuong", "NgayKyHopDong", "MucDichNhapKhau", "MoTaHangHoa", "SoTienDeNghi", "LoaiTien", "TyLeKyQuyDeNghi", "GhiChu", "NgayTao", "NgayNop") VALUES
('HS-LC-2026-001', 'KHDN001', 'BTH001', 'LC01', 'HM001', 'NV001', 'TT06', 'HDNK-MP-2026/018', '2026-11-18', 'Nhập khẩu bộ điều khiển tự động hóa và cảm biến công nghiệp', 'Industrial PLC Controllers & Optical Sensors (HS Code 8537.10)', 185000, 'USD', 15, 'Ưu tiên giao hàng đợt 1 qua cảng Cát Lái trước 25/12/2026.', '2026-12-01T09:15:00+07:00', '2026-12-01T14:20:00+07:00'),
('HS-LC-2026-002', 'KHDN001', 'BTH002', 'LC02', 'HM001', 'NV001', 'TT04', 'HDNK-MP-2026/021', '2026-11-26', 'Nhập khẩu dây chuyền đóng gói tự động phục vụ kho vận', 'Automated Carton Packaging Line Model OP-400', 320000, 'USD', 20, 'Cần bổ sung phụ lục điều chỉnh cảng dỡ hàng tại hợp đồng.', '2026-12-03T10:00:00+07:00', '2026-12-03T11:30:00+07:00'),
('HS-LC-2026-003', 'KHDN002', 'BTH002', 'LC03', 'HM002', 'NV002', 'TT05', 'SC-DD-2026-089', '2026-11-29', 'Nhập khẩu máy CNC 5 trục cho nhà máy cơ khí chính xác', '5-Axis CNC Machining Center Series M700', 640000, 'USD', 20, 'Đang thẩm định khả năng đáp ứng hạn mức tổng và tỷ lệ ký quỹ.', '2026-12-04T08:40:00+07:00', '2026-12-04T15:10:00+07:00'),
('HS-LC-2026-004', 'KHDN003', 'BTH003', 'LC01', 'HM003', 'NV001', 'TT07', 'ABM-DE-2026/004', '2026-11-15', 'Nhập khẩu hệ thống xét nghiệm sinh hóa tự động', 'Automated Clinical Chemistry Analyzer & Reagents', 275000, 'EUR', 30, 'Đã được Ban phê duyệt thông qua, chờ khách hàng nộp đủ ký quỹ.', '2026-11-28T13:20:00+07:00', '2026-11-28T16:45:00+07:00'),
('HS-LC-2026-005', 'KHDN001', 'BTH001', 'LC01', 'HM001', 'NV001', 'TT08', 'HDNK-MP-2026/011', '2026-11-02', 'Nhập khẩu thiết bị quét mã vạch công nghiệp cho trung tâm phân phối', 'Industrial Barcode Scanners & RFID Gateways', 92000, 'USD', 15, 'Đã phát hành điện MT700 thành công.', '2026-11-10T09:00:00+07:00', '2026-11-10T10:25:00+07:00'),
('HS-LC-2026-006', 'KHDN002', 'BTH001', 'LC01', 'HM002', 'NV001', 'TT02', 'SC-DD-2026-094', '2026-12-05', 'Nhập khẩu biến tần trung thế và tủ đóng cắt', 'Medium Voltage Variable Frequency Drives', 210000, 'USD', 20, 'Hồ sơ mới nộp cuối ngày, chờ Trade Ops tiếp nhận.', '2026-12-07T14:10:00+07:00', '2026-12-07T16:50:00+07:00'),
('HS-LC-2026-007', 'KHDN001', 'BTH003', 'LC02', 'HM001', NULL, 'TT01', 'HDNK-MP-2026/029', '2026-12-06', 'Nhập khẩu xe nâng điện kho lạnh', 'Cold-Storage Electric Reach Trucks 2.0T', 145000, 'USD', 15, 'Bản nháp chờ rà soát danh mục chứng từ trước khi nộp.', '2026-12-08T08:30:00+07:00', NULL),
('HS-LC-2026-008', 'KHDN003', 'BTH001', 'LC01', 'HM003', 'NV003', 'TT09', 'ABM-CN-2026/019', '2026-11-12', 'Nhập khẩu vật tư tiêu hao phòng xét nghiệm', 'Diagnostic Consumables & Sterile Pipette Tips', 480000, 'USD', 10, 'Không đạt tỷ lệ ký quỹ tối thiểu 30% và chưa có giấy phép lưu hành.', '2026-11-20T09:30:00+07:00', '2026-11-20T11:00:00+07:00')
ON CONFLICT ("MaHoSoLC") DO NOTHING;

INSERT INTO "CHUNGTU" ("MaChungTu", "MaHoSoLC", "MaLoaiChungTu", "SoHieuChungTu", "TenChungTu", "TenFile", "DuongDanLuuTru", "DinhDangFile", "DungLuongFile", "PhienBan", "TrangThaiKiemTra", "KetQuaKiemTra", "GhiChu", "NgayTaiLen") VALUES
('CT001', 'HS-LC-2026-001', 'LCT01', 'DNLC-MP-2026-018', 'Đơn đề nghị mở L/C nhập khẩu bộ điều khiển PLC', 'don-de-nghi-mo-lc-001.pdf', '/storage/lc/HS-LC-2026-001/don-de-nghi-mo-lc-001.pdf', 'application/pdf', 1248500, 1, 'HOP_LE', 'Đầy đủ chữ ký và con dấu người đại diện pháp luật.', 'Bản scan màu độ phân giải 300dpi.', '2026-12-01T14:05:00+07:00'),
('CT002', 'HS-LC-2026-001', 'LCT02', 'HDNK-MP-2026/018', 'Hợp đồng ngoại thương ký với Shenzhen Pacific', 'sales-contract-018.pdf', '/storage/lc/HS-LC-2026-001/sales-contract-018.pdf', 'application/pdf', 2840120, 1, 'HOP_LE', 'Khớp giá trị 185.000 USD và điều kiện CIF Cat Lai.', NULL, '2026-12-01T14:10:00+07:00'),
('CT003', 'HS-LC-2026-002', 'LCT01', 'DNLC-MP-2026-021', 'Đơn đề nghị mở L/C trả chậm dây chuyền đóng gói', 'don-de-nghi-mo-lc-002.pdf', '/storage/lc/HS-LC-2026-002/don-de-nghi-mo-lc-002.pdf', 'application/pdf', 980400, 1, 'HOP_LE', 'Hợp lệ về hình thức.', NULL, '2026-12-03T11:15:00+07:00'),
('CT004', 'HS-LC-2026-002', 'LCT02', 'HDNK-MP-2026/021', 'Hợp đồng ngoại thương Osaka Precision', 'contract-osaka-021.pdf', '/storage/lc/HS-LC-2026-002/contract-osaka-021.pdf', 'application/pdf', 3150200, 1, 'CAN_BO_SUNG', 'Chưa thể hiện rõ tên cảng dỡ hàng Cat Lai Port tại điều khoản giao hàng.', 'Cần bổ sung phụ lục hợp đồng.', '2026-12-03T11:20:00+07:00'),
('CT005', 'HS-LC-2026-005', 'LCT01', 'DNLC-MP-2026-011', 'Đơn đề nghị mở L/C thiết bị quét mã vạch', 'don-de-nghi-011.pdf', '/storage/lc/HS-LC-2026-005/don-de-nghi-011.pdf', 'application/pdf', 1120000, 1, 'HOP_LE', 'Đã đối chiếu và lưu trữ hoàn tất.', NULL, '2026-11-10T10:15:00+07:00')
ON CONFLICT ("MaChungTu") DO NOTHING;

INSERT INTO "YEUCAUBOSUNG" ("MaYeuCauBS", "MaHoSoLC", "MaNV", "NgayYeuCau", "NoiDungYeuCau", "HanBoSung", "NgayPhanHoi", "NoiDungPhanHoi", "TrangThaiPhanHoi") VALUES
('YCBS001', 'HS-LC-2026-002', 'NV001', '2026-12-04T15:00:00+07:00', 'Bổ sung phụ lục hợp đồng xác nhận cảng dỡ hàng (Cat Lai Port) và bản sao Proforma Invoice có đóng dấu giáp lai.', '2026-12-10T17:00:00+07:00', NULL, NULL, 'CHO_BO_SUNG')
ON CONFLICT ("MaYeuCauBS") DO NOTHING;

INSERT INTO "KYQUY" ("MaKyQuy", "MaHoSoLC", "SoTienKyQuy", "LoaiTien", "TyLeKyQuy", "NgayNop", "PhuongThucNop", "TrangThai", "GhiChu") VALUES
('KQ001', 'HS-LC-2026-005', 13800, 'USD', 15, '2026-11-14T10:00:00+07:00', 'Trích tài khoản thanh toán USD', 'DA_THU', 'Đã phong tỏa ký quỹ'),
('KQ002', 'HS-LC-2026-004', 82500, 'EUR', 30, NULL, 'Chuyển khoản ký quỹ ngoại tệ', 'CHO_THU', 'Chờ khách hàng chuyển đủ số tiền ký quỹ')
ON CONFLICT ("MaKyQuy") DO NOTHING;

INSERT INTO "PHIMOLC" ("MaPhi", "MaHoSoLC", "LoaiPhi", "SoTien", "LoaiTien", "NgayThu", "TrangThaiThu", "GhiChu") VALUES
('PHI001', 'HS-LC-2026-005', 'Phí phát hành L/C & Điện SWIFT', 276, 'USD', '2026-11-14T10:15:00+07:00', 'DA_THU', '0.15% giá trị L/C + phí điện MT700'),
('PHI002', 'HS-LC-2026-004', 'Phí phát hành L/C', 412.5, 'EUR', NULL, 'CHUA_THU', 'Thu đồng thời khi khách hàng nộp ký quỹ')
ON CONFLICT ("MaPhi") DO NOTHING;

INSERT INTO "PHEDUYET" ("MaPheDuyet", "MaHoSoLC", "MaNV", "CapPheDuyet", "LanPheDuyet", "KetQua", "NgayPheDuyet", "YKien", "LyDoTuChoi") VALUES
('PD001', 'HS-LC-2026-001', 'NV003', 'Trưởng phòng / Ban Phê duyệt', 1, 'CHO_XU_LY', NULL, 'Đã đủ điều kiện hạn mức HM001 và tỷ lệ ký quỹ 15%. Chờ phê duyệt phát hành.', NULL),
('PD002', 'HS-LC-2026-004', 'NV003', 'Trưởng phòng / Ban Phê duyệt', 1, 'PHE_DUYET', '2026-12-05T15:30:00+07:00', 'Đồng ý cấp L/C với điều kiện thu đủ ký quỹ 30% trước khi phát hành MT700.', NULL),
('PD003', 'HS-LC-2026-008', 'NV003', 'Trưởng phòng / Ban Phê duyệt', 1, 'TU_CHOI', '2026-11-25T16:10:00+07:00', 'Hồ sơ không đáp ứng điều kiện hạn mức và giấy phép chuyên ngành.', 'Tỷ lệ ký quỹ đề nghị 10% thấp hơn mức tối thiểu 30% của hạn mức HM003; thiếu giấy phép nhập khẩu.')
ON CONFLICT ("MaPheDuyet") DO NOTHING;

INSERT INTO "THUTINDUNG" ("MaThuTinDung", "MaHoSoLC", "SoLC", "QuyTacApDung", "NgayPhatHanh", "NgayHetHan", "NoiHetHan", "SoTien", "LoaiTien", "DungSaiSoTien", "GioiHanTienToiDa", "SoTienBoSung", "DieuKhoanThanhToan", "NguoiBiKyPhat", "ChiTietThanhToanHonHop", "ChiTietTraCham", "ChoPhepGiaoHangTungPhan", "ChoPhepChuyenTai", "DiaDiemNhanHang", "CangXepHang", "CangDoHang", "DiaDiemGiaoHang", "NgayGiaoHangMuonNhat", "ThoiHanGiaoHang", "MoTaHangHoa", "ChungTuYeuCau", "DieuKienBoSungKhac", "ThoiHanXuatTrinh", "PhanBoChiPhi", "HuongDanNganHang", "ThongTinGuiNhan", "NgayTao", "GhiChu") VALUES
('TTD001', 'HS-LC-2026-005', 'LC-063-26-00018', 'UCP Latest Version (UCP 600)', '2026-11-15', '2027-02-15', 'Tại ngân hàng thông báo – Trung Quốc', 92000, 'USD', '+/- 5%', 96600, 0, 'At Sight', 'Issuing Bank', NULL, NULL, TRUE, FALSE, 'Shenzhen, China', 'Shenzhen Port', 'Cat Lai Port, Ho Chi Minh City', 'KCN Tân Bình, TP. HCM', '2027-01-25', '45 ngày kể từ ngày phát hành L/C', 'Industrial Barcode Scanners & RFID Gateways', 'Signed Commercial Invoice, Full set Clean On Board B/L, Packing List, C/O Form E', 'Tất cả chứng từ phải thể hiện số L/C LC-063-26-00018', '21 ngày sau ngày giao hàng nhưng trong thời hạn hiệu lực L/C', 'All banking charges outside Vietnam are for beneficiary account', 'Confirm authenticity via SWIFT RMA before advising', 'MT700 sent via SWIFT BIC BKCHCNBJ45A', '2026-11-15T11:20:00+07:00', 'Đã phát hành điện MT700 chính thức.')
ON CONFLICT ("MaThuTinDung") DO NOTHING;

INSERT INTO "LICHSUXULY" ("MaLichSu", "MaHoSoLC", "MaNV", "MaKHDN", "MaTrangThaiCu", "MaTrangThaiMoi", "HanhDong", "NoiDung", "ThoiGian") VALUES
('LS001', 'HS-LC-2026-001', 'NV002', NULL, 'TT05', 'TT06', 'TRINH_PHE_DUYET', 'Hoàn tất thẩm định hạn mức HM001 và trình Cấp quản lý phê duyệt.', '2026-12-07T16:45:00+07:00'),
('LS002', 'HS-LC-2026-002', 'NV001', NULL, 'TT03', 'TT04', 'YEU_CAU_BO_SUNG', 'Gửi yêu cầu bổ sung phụ lục cảng dỡ hàng cho Công ty Minh Phát.', '2026-12-04T15:05:00+07:00'),
('LS003', 'HS-LC-2026-004', 'NV003', NULL, 'TT06', 'TT07', 'PHE_DUYET_HO_SO', 'Ban phê duyệt thông qua hồ sơ mở L/C trị giá 275.000 EUR.', '2026-12-05T15:30:00+07:00'),
('LS004', 'HS-LC-2026-006', NULL, 'KHDN002', 'TT01', 'TT02', 'NOP_HO_SO', 'Khách hàng Cổ phần Thiết bị Công nghiệp Đông Dương nộp hồ sơ mới.', '2026-12-07T16:50:00+07:00'),
('LS005', 'HS-LC-2026-005', 'NV001', NULL, 'TT07', 'TT08', 'PHAT_HANH_LC', 'Phát hành thư tín dụng số LC-063-26-00018 gửi Bank of China (BKCHCNBJ45A).', '2026-11-15T11:25:00+07:00')
ON CONFLICT ("MaLichSu") DO NOTHING;

INSERT INTO "TAIKHOAN" ("MaTaiKhoan", "TenDangNhap", "MatKhauHash", "ActorType", "MaNV", "MaKHDN", "TrangThai", "NgayTao") VALUES
('TK001', 'khachhang@minhphat.vn', '$2a$10$2WzQGTSZRXHkDUx0DNe.1O7krMDwshdm8oer7rYYypf7lq5bJRj4C', 'KHACH_HANG_DN', NULL, 'KHDN001', 'HOAT_DONG', '2026-12-01T08:00:00+07:00'),
('TK002', 'tradeops@bank-is063.vn', '$2a$10$2WzQGTSZRXHkDUx0DNe.1O7krMDwshdm8oer7rYYypf7lq5bJRj4C', 'TRADE_OPS', 'NV001', NULL, 'HOAT_DONG', '2026-12-01T08:00:00+07:00'),
('TK003', 'tindung@bank-is063.vn', '$2a$10$2WzQGTSZRXHkDUx0DNe.1O7krMDwshdm8oer7rYYypf7lq5bJRj4C', 'TIN_DUNG', 'NV002', NULL, 'HOAT_DONG', '2026-12-01T08:00:00+07:00'),
('TK004', 'quanly@bank-is063.vn', '$2a$10$2WzQGTSZRXHkDUx0DNe.1O7krMDwshdm8oer7rYYypf7lq5bJRj4C', 'CAP_QUAN_LY', 'NV003', NULL, 'HOAT_DONG', '2026-12-01T08:00:00+07:00'),
('TK005', 'admin@bank-is063.vn', '$2a$10$2WzQGTSZRXHkDUx0DNe.1O7krMDwshdm8oer7rYYypf7lq5bJRj4C', 'QUAN_TRI_VIEN', 'NV004', NULL, 'HOAT_DONG', '2026-12-01T08:00:00+07:00'),
('TK006', 'dongduong@dongduong-ind.vn', '$2a$10$2WzQGTSZRXHkDUx0DNe.1O7krMDwshdm8oer7rYYypf7lq5bJRj4C', 'KHACH_HANG_DN', NULL, 'KHDN002', 'HOAT_DONG', '2026-12-01T08:00:00+07:00')
ON CONFLICT ("MaTaiKhoan") DO NOTHING;

-- Làm mới schema cache của Supabase PostgREST
NOTIFY pgrst, 'reload schema';
