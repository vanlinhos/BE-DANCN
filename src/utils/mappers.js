import { findAll, findOne } from '../database/store.js';
import { ACTOR_CODES, ACTOR_VISIBLE_STATUSES } from '../config/permissions.js';
import { AppError } from './response.js';

const EXACT_CAMEL_MAP = {
  MaBoPhan: 'maBoPhan',
  TenBoPhan: 'tenBoPhan',
  MoTa: 'moTa',
  TrangThai: 'trangThai',
  MaVaiTro: 'maVaiTro',
  TenVaiTro: 'tenVaiTro',
  QuyenHan: 'quyenHan',
  MaNV: 'maNV',
  HoTen: 'hoTen',
  NgaySinh: 'ngaySinh',
  GioiTinh: 'gioiTinh',
  SoDienThoai: 'soDienThoai',
  Email: 'email',
  DiaChi: 'diaChi',
  NgayVaoLam: 'ngayVaoLam',
  TrangThaiLamViec: 'trangThaiLamViec',
  MaKHDN: 'maKHDN',
  TenDoanhNghiep: 'tenDoanhNghiep',
  MaSoThue: 'maSoThue',
  SoGiayPhepThanhLap: 'soGiayPhepThanhLap',
  SoGiayDKKD: 'soGiayDKKD',
  NgayCapDKKD: 'ngayCapDKKD',
  NoiCapDKKD: 'noiCapDKKD',
  DiaChiTruSo: 'diaChiTruSo',
  QuocGia: 'quocGia',
  HoTenNguoiDaiDien: 'hoTenNguoiDaiDien',
  ChucVuNguoiDaiDien: 'chucVuNguoiDaiDien',
  NgayTao: 'ngayTao',
  MaBTH: 'maBTH',
  TenBenThuHuong: 'tenBenThuHuong',
  SoTaiKhoan: 'soTaiKhoan',
  TenNganHangThuHuong: 'tenNganHangThuHuong',
  MaSWIFTNganHang: 'maSWIFTNganHang',
  MaNganHang: 'maNganHang',
  TenNganHang: 'tenNganHang',
  MaSWIFT: 'maSWIFT',
  TenChiNhanh: 'tenChiNhanh',
  MaLoaiLC: 'maLoaiLC',
  TenLoaiLC: 'tenLoaiLC',
  MaTrangThai: 'maTrangThai',
  TenTrangThai: 'tenTrangThai',
  ThuTu: 'thuTu',
  NhomTrangThai: 'nhomTrangThai',
  LaTrangThaiKetThuc: 'laTrangThaiKetThuc',
  MaHanMuc: 'maHanMuc',
  SoTienHanMuc: 'soTienHanMuc',
  LoaiTien: 'loaiTien',
  NgayHieuLuc: 'ngayHieuLuc',
  NgayHetHan: 'ngayHetHan',
  DieuKienKyQuy: 'dieuKienKyQuy',
  TrangThaiHanMuc: 'trangThaiHanMuc',
  MaLoaiChungTu: 'maLoaiChungTu',
  TenLoaiChungTu: 'tenLoaiChungTu',
  NhomChungTu: 'nhomChungTu',
  BatBuoc: 'batBuoc',
  DieuKienApDung: 'dieuKienApDung',
  MaHoSoLC: 'maHoSoLC',
  MaNVPhuTrach: 'maNVPhuTrach',
  SoHopDongNgoaiThuong: 'soHopDongNgoaiThuong',
  NgayKyHopDong: 'ngayKyHopDong',
  MucDichNhapKhau: 'mucDichNhapKhau',
  MoTaHangHoa: 'moTaHangHoa',
  SoTienDeNghi: 'soTienDeNghi',
  TyLeKyQuyDeNghi: 'tyLeKyQuyDeNghi',
  GhiChu: 'ghiChu',
  NgayNop: 'ngayNop',
  MaChungTu: 'maChungTu',
  SoHieuChungTu: 'soHieuChungTu',
  TenChungTu: 'tenChungTu',
  TenFile: 'tenFile',
  DuongDanLuuTru: 'duongDanLuuTru',
  DinhDangFile: 'dinhDangFile',
  DungLuongFile: 'dungLuongFile',
  PhienBan: 'phienBan',
  TrangThaiKiemTra: 'trangThaiKiemTra',
  KetQuaKiemTra: 'ketQuaKiemTra',
  NgayTaiLen: 'ngayTaiLen',
  MaYeuCauBS: 'maYeuCauBS',
  NgayYeuCau: 'ngayYeuCau',
  NoiDungYeuCau: 'noiDungYeuCau',
  HanBoSung: 'hanBoSung',
  NgayPhanHoi: 'ngayPhanHoi',
  NoiDungPhanHoi: 'noiDungPhanHoi',
  TrangThaiPhanHoi: 'trangThaiPhanHoi',
  MaKyQuy: 'maKyQuy',
  SoTienKyQuy: 'soTienKyQuy',
  TyLeKyQuy: 'tyLeKyQuy',
  PhuongThucNop: 'phuongThucNop',
  MaPhi: 'maPhi',
  LoaiPhi: 'loaiPhi',
  SoTien: 'soTien',
  NgayThu: 'ngayThu',
  TrangThaiThu: 'trangThaiThu',
  MaPheDuyet: 'maPheDuyet',
  CapPheDuyet: 'capPheDuyet',
  LanPheDuyet: 'lanPheDuyet',
  KetQua: 'ketQua',
  NgayPheDuyet: 'ngayPheDuyet',
  YKien: 'yKien',
  LyDoTuChoi: 'lyDoTuChoi',
  MaThuTinDung: 'maThuTinDung',
  SoLC: 'soLC',
  QuyTacApDung: 'quyTacApDung',
  NgayPhatHanh: 'ngayPhatHanh',
  NoiHetHan: 'noiHetHan',
  DungSaiSoTien: 'dungSaiSoTien',
  GioiHanTienToiDa: 'gioiHanTienToiDa',
  SoTienBoSung: 'soTienBoSung',
  DieuKhoanThanhToan: 'dieuKhoanThanhToan',
  NguoiBiKyPhat: 'nguoiBiKyPhat',
  ChiTietThanhToanHonHop: 'chiTietThanhToanHonHop',
  ChiTietTraCham: 'chiTietTraCham',
  ChoPhepGiaoHangTungPhan: 'choPhepGiaoHangTungPhan',
  ChoPhepChuyenTai: 'choPhepChuyenTai',
  DiaDiemNhanHang: 'diaDiemNhanHang',
  CangXepHang: 'cangXepHang',
  CangDoHang: 'cangDoHang',
  DiaDiemGiaoHang: 'diaDiemGiaoHang',
  NgayGiaoHangMuonNhat: 'ngayGiaoHangMuonNhat',
  ThoiHanGiaoHang: 'thoiHanGiaoHang',
  ChungTuYeuCau: 'chungTuYeuCau',
  DieuKienBoSungKhac: 'dieuKienBoSungKhac',
  ThoiHanXuatTrinh: 'thoiHanXuatTrinh',
  PhanBoChiPhi: 'phanBoChiPhi',
  HuongDanNganHang: 'huongDanNganHang',
  ThongTinGuiNhan: 'thongTinGuiNhan',
  MaLichSu: 'maLichSu',
  MaTrangThaiCu: 'maTrangThaiCu',
  MaTrangThaiMoi: 'maTrangThaiMoi',
  HanhDong: 'hanhDong',
  NoiDung: 'noiDung',
  ThoiGian: 'thoiGian',
  VaiTroNganHang: 'vaiTroNganHang',
  PhuongThucThucHien: 'phuongThucThucHien',
};

const BOOLEAN_COLS = new Set([
  'LaTrangThaiKetThuc',
  'BatBuoc',
  'ChoPhepGiaoHangTungPhan',
  'ChoPhepChuyenTai',
]);

const NUMERIC_COLS = new Set([
  'SoTienHanMuc',
  'SoTienDeNghi',
  'TyLeKyQuyDeNghi',
  'SoTienKyQuy',
  'TyLeKyQuy',
  'SoTien',
  'DungLuongFile',
  'GioiHanTienToiDa',
  'SoTienBoSung',
]);

export function toCamelRow(row) {
  if (!row) return null;
  const out = {};
  for (const [k, v] of Object.entries(row)) {
    const camelKey = EXACT_CAMEL_MAP[k] || `${k[0].toLowerCase()}${k.slice(1)}`;
    if (BOOLEAN_COLS.has(k)) {
      out[camelKey] = Boolean(v);
    } else if (NUMERIC_COLS.has(k) && v !== null && v !== undefined) {
      out[camelKey] = Number(v);
    } else {
      out[camelKey] = v;
    }
  }
  return out;
}

export function toCamelRows(rows) {
  return (rows || []).map(toCamelRow);
}

export async function loadLcLookupMaps() {
  const [customers, beneficiaries, lcTypes, statuses, creditLimits, employees] = await Promise.all([
    findAll('KHACHHANGDN'),
    findAll('BENTHUHUONG'),
    findAll('LOAILC'),
    findAll('TRANGTHAI', { orderBy: { column: 'ThuTu', ascending: true } }),
    findAll('HANMUC'),
    findAll('NHANVIEN'),
  ]);

  return {
    customerMap: new Map(customers.map((c) => [c.MaKHDN, c])),
    beneficiaryMap: new Map(beneficiaries.map((b) => [b.MaBTH, b])),
    lcTypeMap: new Map(lcTypes.map((t) => [t.MaLoaiLC, t])),
    statusMap: new Map(statuses.map((s) => [s.MaTrangThai, s])),
    creditLimitMap: new Map(creditLimits.map((h) => [h.MaHanMuc, h])),
    employeeMap: new Map(employees.map((e) => [e.MaNV, e])),
  };
}

export function mapLcRecordWithMaps(row, maps) {
  const customer = maps.customerMap.get(row.MaKHDN);
  const beneficiary = maps.beneficiaryMap.get(row.MaBTH);
  const lcType = maps.lcTypeMap.get(row.MaLoaiLC);
  const status = maps.statusMap.get(row.MaTrangThai);
  const creditLimit = row.MaHanMuc ? maps.creditLimitMap.get(row.MaHanMuc) : null;
  const officer = row.MaNVPhuTrach ? maps.employeeMap.get(row.MaNVPhuTrach) : null;

  return {
    requestId: row.MaHoSoLC,
    customerId: row.MaKHDN,
    customerName: customer ? customer.TenDoanhNghiep : row.MaKHDN,
    beneficiaryId: row.MaBTH,
    beneficiaryName: beneficiary ? beneficiary.TenBenThuHuong : row.MaBTH,
    beneficiaryCountry: beneficiary ? beneficiary.QuocGia : '—',
    beneficiaryBank: beneficiary ? beneficiary.TenNganHangThuHuong : '—',
    beneficiarySwift: beneficiary ? beneficiary.MaSWIFTNganHang : '—',
    lcTypeId: row.MaLoaiLC,
    lcTypeName: lcType ? lcType.TenLoaiLC : row.MaLoaiLC,
    statusId: row.MaTrangThai,
    statusName: status ? status.TenTrangThai : row.MaTrangThai,
    creditLimitId: row.MaHanMuc,
    creditLimitAmount: creditLimit ? Number(creditLimit.SoTienHanMuc) : null,
    creditLimitCurrency: creditLimit ? creditLimit.LoaiTien : row.LoaiTien,
    creditLimitCondition: creditLimit ? creditLimit.DieuKienKyQuy : null,
    assignedOfficerId: row.MaNVPhuTrach,
    assignedOfficerName: officer ? officer.HoTen : 'Chưa phân công',
    contractNumber: row.SoHopDongNgoaiThuong,
    contractSigningDate: row.NgayKyHopDong,
    importPurpose: row.MucDichNhapKhau,
    goodsDescription: row.MoTaHangHoa,
    requestedAmount: Number(row.SoTienDeNghi),
    currency: row.LoaiTien,
    requestedDepositRate: Number(row.TyLeKyQuyDeNghi),
    createdAt: row.NgayTao,
    submittedAt: row.NgayNop,
    note: row.GhiChu,
  };
}

export async function mapLcRecord(row) {
  const maps = await loadLcLookupMaps();
  return mapLcRecordWithMaps(row, maps);
}

export async function enrichApplication(row, sharedMaps = null) {
  const maps = sharedMaps || (await loadLcLookupMaps());
  const mapped = mapLcRecordWithMaps(row, maps);
  const creditLimitRaw = row.MaHanMuc ? maps.creditLimitMap.get(row.MaHanMuc) : null;
  const creditLimit = creditLimitRaw ? toCamelRow(creditLimitRaw) : null;

  const [docRows, supRows, appRows, depRows, feeRows, letterRow, assessmentRow] = await Promise.all([
    findAll('CHUNGTU', { where: { MaHoSoLC: row.MaHoSoLC }, orderBy: { column: 'NgayTaiLen', ascending: false } }),
    findAll('YEUCAUBOSUNG', { where: { MaHoSoLC: row.MaHoSoLC }, orderBy: { column: 'NgayYeuCau', ascending: false } }),
    findAll('PHEDUYET', { where: { MaHoSoLC: row.MaHoSoLC }, orderBy: { column: 'LanPheDuyet', ascending: false } }),
    findAll('KYQUY', { where: { MaHoSoLC: row.MaHoSoLC }, orderBy: { column: 'MaKyQuy', ascending: false } }),
    findAll('PHIMOLC', { where: { MaHoSoLC: row.MaHoSoLC }, orderBy: { column: 'MaPhi', ascending: false } }),
    findOne('THUTINDUNG', { MaHoSoLC: row.MaHoSoLC }),
    findOne('THAMDINH_DIEUKIEN', { MaHoSoLC: row.MaHoSoLC }),
  ]);

  const letterOfCredit = letterRow ? toCamelRow(letterRow) : null;
  if (letterOfCredit) {
    const bankLinks = await findAll('THAMGIANNGANHANGLC', { where: { MaThuTinDung: letterRow.MaThuTinDung } });
    letterOfCredit.participatingBanks = toCamelRows(bankLinks).map((b) => ({
      bankId: b.maNganHang,
      bankRole: b.vaiTroNganHang,
      executionMethod: b.phuongThucThucHien,
    }));
  }

  const approvals = toCamelRows(appRows);
  const conditionCheck = assessmentRow?.ConditionCheckJson ? JSON.parse(assessmentRow.ConditionCheckJson) : null;
  const collateralAssessment = assessmentRow?.CollateralAssessmentJson
    ? JSON.parse(assessmentRow.CollateralAssessmentJson)
    : null;

  return {
    ...mapped,
    creditLimit,
    documents: toCamelRows(docRows),
    supplements: toCamelRows(supRows),
    approvals,
    deposits: toCamelRows(depRows),
    fees: toCamelRows(feeRows),
    letterOfCredit,
    latestApproval: approvals[0] || null,
    conditionCheck,
    collateralAssessment,
  };
}

export function assertCanAccessApplication(user, applicationRow) {
  if (!applicationRow) {
    throw new AppError({
      httpStatus: 404,
      code: 'NOT_FOUND',
      message: 'Không tìm thấy hồ sơ mở L/C yêu cầu.',
    });
  }

  if (user.actorCode === ACTOR_CODES.CUSTOMER) {
    if (applicationRow.MaKHDN !== user.entityId) {
      throw new AppError({
        httpStatus: 403,
        code: 'FORBIDDEN',
        message: 'Bạn không có quyền truy cập hồ sơ của doanh nghiệp khác.',
      });
    }
    return;
  }

  const visibleStatuses = ACTOR_VISIBLE_STATUSES[user.actorCode];
  if (Array.isArray(visibleStatuses) && !visibleStatuses.includes(applicationRow.MaTrangThai)) {
    throw new AppError({
      httpStatus: 403,
      code: 'FORBIDDEN',
      message: 'Vai trò của bạn chưa được phép truy cập hồ sơ ở trạng thái hiện tại.',
    });
  }
}
