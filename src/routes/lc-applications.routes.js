import express from 'express';
import { ACTOR_CODES, ACTOR_VISIBLE_STATUSES, PERMISSIONS } from '../config/permissions.js';
import { findAll, findOne, insertRow, nextSequentialIdAsync, updateRows } from '../database/store.js';
import { authenticate, requireActors, requirePermissions } from '../middlewares/auth.middleware.js';
import {
  assertCanAccessApplication,
  enrichApplication,
  loadLcLookupMaps,
  mapLcRecord,
} from '../utils/mappers.js';
import { AppError, sendSuccess } from '../utils/response.js';

const router = express.Router();

router.use(authenticate);

async function validateLcPayload(payload, customerId) {
  const details = [];
  const [beneficiaryExists, lcTypeExists] = await Promise.all([
    payload.beneficiaryId ? findOne('BENTHUHUONG', { MaBTH: payload.beneficiaryId }) : null,
    payload.lcTypeId ? findOne('LOAILC', { MaLoaiLC: payload.lcTypeId }) : null,
  ]);

  if (!payload.beneficiaryId || !beneficiaryExists) {
    details.push({ field: 'beneficiaryId', code: 'REQUIRED', message: 'Vui lòng chọn bên thụ hưởng hợp lệ.' });
  }
  if (!payload.lcTypeId || !lcTypeExists) {
    details.push({ field: 'lcTypeId', code: 'REQUIRED', message: 'Vui lòng chọn loại L/C.' });
  }

  if (payload.creditLimitId) {
    const limit = await findOne('HANMUC', { MaHanMuc: payload.creditLimitId, MaKHDN: customerId });
    if (!limit) {
      details.push({
        field: 'creditLimitId',
        code: 'INVALID_REFERENCE',
        message: 'Hạn mức không thuộc doanh nghiệp hiện tại.',
      });
    }
  }

  if (!payload.contractNumber || !String(payload.contractNumber).trim()) {
    details.push({
      field: 'contractNumber',
      code: 'REQUIRED',
      message: 'Số hợp đồng ngoại thương không được để trống.',
    });
  }
  if (!payload.contractSigningDate) {
    details.push({
      field: 'contractSigningDate',
      code: 'REQUIRED',
      message: 'Ngày ký hợp đồng không được để trống.',
    });
  }
  if (!payload.importPurpose || String(payload.importPurpose).trim().length < 5) {
    details.push({
      field: 'importPurpose',
      code: 'MIN_LENGTH',
      message: 'Mục đích nhập khẩu phải có ít nhất 5 ký tự.',
    });
  }
  if (!payload.goodsDescription || String(payload.goodsDescription).trim().length < 5) {
    details.push({
      field: 'goodsDescription',
      code: 'MIN_LENGTH',
      message: 'Mô tả hàng hóa phải có ít nhất 5 ký tự.',
    });
  }

  const amount = Number(payload.requestedAmount);
  if (Number.isNaN(amount) || amount <= 0) {
    details.push({
      field: 'requestedAmount',
      code: 'MUST_BE_POSITIVE',
      message: 'Số tiền đề nghị mở L/C phải lớn hơn 0.',
    });
  }
  if (!['USD', 'EUR', 'VND', 'JPY'].includes(payload.currency)) {
    details.push({ field: 'currency', code: 'INVALID_ENUM', message: 'Loại tiền tệ không được hỗ trợ.' });
  }

  const rate = Number(payload.requestedDepositRate);
  if (Number.isNaN(rate) || rate < 0 || rate > 100) {
    details.push({
      field: 'requestedDepositRate',
      code: 'OUT_OF_RANGE',
      message: 'Tỷ lệ ký quỹ đề nghị phải nằm trong khoảng 0% đến 100%.',
    });
  }

  return details;
}

/**
 * GET /api/v1/lc-applications/create-options
 */
router.get('/lc-applications/create-options', requireActors(ACTOR_CODES.CUSTOMER), async (req, res, next) => {
  try {
    const customerId = req.user.entityId;
    const [limitsRows, lcTypeRows, beneficiaryRows] = await Promise.all([
      findAll('HANMUC', { where: { MaKHDN: customerId }, orderBy: { column: 'MaHanMuc', ascending: true } }),
      findAll('LOAILC', { orderBy: { column: 'MaLoaiLC', ascending: true } }),
      findAll('BENTHUHUONG', { orderBy: { column: 'MaBTH', ascending: true } }),
    ]);

    return sendSuccess(
      res,
      {
        lcTypes: lcTypeRows.map((t) => ({ lcTypeId: t.MaLoaiLC, name: t.TenLoaiLC, description: t.MoTa })),
        beneficiaries: beneficiaryRows.map((b) => ({
          beneficiaryId: b.MaBTH,
          name: b.TenBenThuHuong,
          address: b.DiaChi,
          country: b.QuocGia,
          accountNumber: b.SoTaiKhoan,
          bankName: b.TenNganHangThuHuong,
          swiftCode: b.MaSWIFTNganHang,
        })),
        creditLimits: limitsRows.map((h) => ({
          creditLimitId: h.MaHanMuc,
          amount: Number(h.SoTienHanMuc),
          currency: h.LoaiTien,
          validFrom: h.NgayHieuLuc,
          validTo: h.NgayHetHan,
          depositCondition: h.DieuKienKyQuy,
          status: h.TrangThaiHanMuc,
        })),
        currencies: ['USD', 'EUR', 'VND', 'JPY'],
      },
      'Lấy dữ liệu khởi tạo biểu mẫu thành công.'
    );
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/v1/lc-applications
 */
router.get('/lc-applications', async (req, res, next) => {
  try {
    const {
      keyword = '',
      statusId = 'ALL',
      lcTypeId = 'ALL',
      assigneeId = 'ALL',
      fromDate = '',
      toDate = '',
      currency = 'ALL',
      page = 1,
      size = 20,
      pageSize,
    } = req.query;

    const limitSize = Math.min(100, Math.max(1, Number(pageSize || size) || 20));
    const visibleStatuses = ACTOR_VISIBLE_STATUSES[req.user.actorCode];

    let rows =
      req.user.actorCode === ACTOR_CODES.CUSTOMER
        ? await findAll('HOSOLC', { where: { MaKHDN: req.user.entityId }, orderBy: { column: 'NgayTao', ascending: false } })
        : await findAll('HOSOLC', { orderBy: { column: 'NgayTao', ascending: false } });

    if (Array.isArray(visibleStatuses)) {
      const allowed = new Set(visibleStatuses);
      rows = rows.filter((r) => allowed.has(r.MaTrangThai));
    }

    const maps = await loadLcLookupMaps();
    const enrichedList = await Promise.all(rows.map((r) => enrichApplication(r, maps)));

    const query = String(keyword || '').trim().toLowerCase();
    const filtered = enrichedList.filter((item) => {
      if (statusId && statusId !== 'ALL' && item.statusId !== statusId) return false;
      if (lcTypeId && lcTypeId !== 'ALL' && item.lcTypeId !== lcTypeId) return false;
      if (assigneeId && assigneeId !== 'ALL' && item.assignedOfficerId !== assigneeId) return false;
      if (currency && currency !== 'ALL' && item.currency !== currency) return false;
      const dateValue = (item.submittedAt || item.createdAt || '').slice(0, 10);
      if (fromDate && dateValue < fromDate) return false;
      if (toDate && dateValue > toDate) return false;
      if (!query) return true;
      return [
        item.requestId,
        item.customerName,
        item.beneficiaryName,
        item.contractNumber,
        item.goodsDescription,
        item.importPurpose,
        item.letterOfCredit?.soLC,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(query);
    });

    const totalItems = filtered.length;
    const totalPages = totalItems === 0 ? 0 : Math.ceil(totalItems / limitSize);
    const safePage = totalPages === 0 ? 1 : Math.min(Math.max(1, Number(page) || 1), totalPages);
    const items = filtered.slice((safePage - 1) * limitSize, safePage * limitSize);

    return sendSuccess(res, items, 'Lấy danh sách hồ sơ L/C thành công.', {
      page: safePage,
      pageSize: limitSize,
      size: limitSize,
      totalItems,
      total: totalItems,
      totalPages,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/v1/lc-applications/:applicationId
 */
router.get('/lc-applications/:applicationId', async (req, res, next) => {
  try {
    const raw = await findOne('HOSOLC', { MaHoSoLC: req.params.applicationId });
    assertCanAccessApplication(req.user, raw);
    const detail = await enrichApplication(raw);
    return sendSuccess(res, detail, 'Lấy chi tiết hồ sơ mở L/C thành công.');
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/v1/lc-applications/:applicationId/history
 */
router.get('/lc-applications/:applicationId/history', async (req, res, next) => {
  try {
    const raw = await findOne('HOSOLC', { MaHoSoLC: req.params.applicationId });
    assertCanAccessApplication(req.user, raw);

    const [logs, maps] = await Promise.all([
      findAll('LICHSUXULY', { where: { MaHoSoLC: raw.MaHoSoLC }, orderBy: { column: 'ThoiGian', ascending: false } }),
      loadLcLookupMaps(),
    ]);

    const history = logs.map((l) => {
      const staff = l.MaNV ? maps.employeeMap.get(l.MaNV) : null;
      const cust = l.MaKHDN ? maps.customerMap.get(l.MaKHDN) : null;
      const oldS = l.MaTrangThaiCu ? maps.statusMap.get(l.MaTrangThaiCu) : null;
      const newS = maps.statusMap.get(l.MaTrangThaiMoi);
      return {
        maLichSu: l.MaLichSu,
        historyId: l.MaLichSu,
        maHoSoLC: l.MaHoSoLC,
        maNV: l.MaNV,
        maKHDN: l.MaKHDN,
        maTrangThaiCu: l.MaTrangThaiCu,
        maTrangThaiMoi: l.MaTrangThaiMoi,
        hanhDong: l.HanhDong,
        action: l.HanhDong,
        noiDung: l.NoiDung,
        content: l.NoiDung,
        thoiGian: l.ThoiGian,
        timestamp: l.ThoiGian,
        actorName: staff?.HoTen || cust?.TenDoanhNghiep || 'Hệ thống',
        actorDisplay: staff?.HoTen || cust?.TenDoanhNghiep || 'Hệ thống',
        oldStatusName: oldS?.TenTrangThai || '—',
        newStatusName: newS?.TenTrangThai || l.MaTrangThaiMoi,
      };
    });

    return sendSuccess(res, history, 'Lấy lịch sử xử lý hồ sơ thành công.');
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/v1/lc-applications
 */
router.post(
  '/lc-applications',
  requireActors(ACTOR_CODES.CUSTOMER),
  requirePermissions(PERMISSIONS.LC_CREATE),
  async (req, res, next) => {
    try {
      const customerId = req.user.entityId;
      const payload = req.body || {};
      const details = await validateLcPayload(payload, customerId);
      if (details.length > 0) {
        throw new AppError({
          httpStatus: 422,
          code: 'VALIDATION_ERROR',
          message: 'Dữ liệu yêu cầu mở L/C chưa hợp lệ.',
          details,
        });
      }

      const nowIso = new Date().toISOString();
      const newId = await nextSequentialIdAsync('HOSOLC', 'MaHoSoLC', 'HS-LC-2026-', 3);
      const historyId = await nextSequentialIdAsync('LICHSUXULY', 'MaLichSu', 'LS', 3);

      await insertRow('HOSOLC', {
        MaHoSoLC: newId,
        MaKHDN: customerId,
        MaBTH: payload.beneficiaryId,
        MaLoaiLC: payload.lcTypeId,
        MaHanMuc: payload.creditLimitId || null,
        MaNVPhuTrach: null,
        MaTrangThai: 'TT01',
        SoHopDongNgoaiThuong: String(payload.contractNumber).trim(),
        NgayKyHopDong: payload.contractSigningDate,
        MucDichNhapKhau: String(payload.importPurpose).trim(),
        MoTaHangHoa: String(payload.goodsDescription).trim(),
        SoTienDeNghi: Number(payload.requestedAmount),
        LoaiTien: payload.currency,
        TyLeKyQuyDeNghi: Number(payload.requestedDepositRate),
        GhiChu: payload.note ? String(payload.note).trim() : null,
        NgayTao: nowIso,
        NgayNop: null,
      });

      await insertRow('LICHSUXULY', {
        MaLichSu: historyId,
        MaHoSoLC: newId,
        MaNV: null,
        MaKHDN: customerId,
        MaTrangThaiCu: null,
        MaTrangThaiMoi: 'TT01',
        HanhDong: 'TAO_BAN_NHAP',
        NoiDung: 'Khách hàng doanh nghiệp khởi tạo bản nháp hồ sơ mở L/C.',
        ThoiGian: nowIso,
      });

      return sendSuccess(
        res,
        {
          requestId: newId,
          status: { id: 'TT01', name: 'Nháp' },
          createdAt: nowIso,
        },
        'Tạo yêu cầu mở L/C (bản nháp) thành công.',
        null,
        201
      );
    } catch (err) {
      next(err);
    }
  }
);

/**
 * PATCH /api/v1/lc-applications/:applicationId
 */
router.patch(
  '/lc-applications/:applicationId',
  requireActors(ACTOR_CODES.CUSTOMER),
  requirePermissions(PERMISSIONS.LC_EDIT_OWN),
  async (req, res, next) => {
    try {
      const customerId = req.user.entityId;
      const raw = await findOne('HOSOLC', { MaHoSoLC: req.params.applicationId });
      assertCanAccessApplication(req.user, raw);

      if (!['TT01', 'TT04'].includes(raw.MaTrangThai)) {
        throw new AppError({
          httpStatus: 409,
          code: 'CONFLICT',
          message: 'Chỉ được chỉnh sửa hồ sơ khi đang ở trạng thái Nháp hoặc Yêu cầu bổ sung.',
        });
      }

      const payload = req.body || {};
      const details = await validateLcPayload(payload, customerId);
      if (details.length > 0) {
        throw new AppError({
          httpStatus: 422,
          code: 'VALIDATION_ERROR',
          message: 'Dữ liệu cập nhật chưa hợp lệ.',
          details,
        });
      }

      const updatedRows = await updateRows(
        'HOSOLC',
        { MaHoSoLC: raw.MaHoSoLC },
        {
          MaBTH: payload.beneficiaryId,
          MaLoaiLC: payload.lcTypeId,
          MaHanMuc: payload.creditLimitId || null,
          SoHopDongNgoaiThuong: String(payload.contractNumber).trim(),
          NgayKyHopDong: payload.contractSigningDate,
          MucDichNhapKhau: String(payload.importPurpose).trim(),
          MoTaHangHoa: String(payload.goodsDescription).trim(),
          SoTienDeNghi: Number(payload.requestedAmount),
          LoaiTien: payload.currency,
          TyLeKyQuyDeNghi: Number(payload.requestedDepositRate),
          GhiChu: payload.note ? String(payload.note).trim() : null,
        }
      );

      return sendSuccess(res, await mapLcRecord(updatedRows[0]), 'Cập nhật hồ sơ mở L/C thành công.');
    } catch (err) {
      next(err);
    }
  }
);

/**
 * POST /api/v1/lc-applications/:applicationId/submit
 */
router.post(
  '/lc-applications/:applicationId/submit',
  requireActors(ACTOR_CODES.CUSTOMER),
  requirePermissions(PERMISSIONS.LC_SUBMIT_OWN),
  async (req, res, next) => {
    try {
      const customerId = req.user.entityId;
      const raw = await findOne('HOSOLC', { MaHoSoLC: req.params.applicationId });
      assertCanAccessApplication(req.user, raw);

      if (raw.MaTrangThai !== 'TT01') {
        throw new AppError({
          httpStatus: 409,
          code: 'CONFLICT',
          message: 'Chỉ hồ sơ ở trạng thái Nháp mới có thể thực hiện nộp lên ngân hàng.',
        });
      }

      const [docs, mandatoryTypes] = await Promise.all([
        findAll('CHUNGTU', { where: { MaHoSoLC: raw.MaHoSoLC } }),
        findAll('LOAICHUNGTU'),
      ]);
      const attachedTypes = new Set(docs.map((d) => d.MaLoaiChungTu));
      const missingMandatory = mandatoryTypes.filter((t) => Boolean(t.BatBuoc) && !attachedTypes.has(t.MaLoaiChungTu));

      if (missingMandatory.length > 0) {
        throw new AppError({
          httpStatus: 422,
          code: 'BUSINESS_RULE_VIOLATION',
          message: `Hồ sơ cần tải lên đủ chứng từ bắt buộc trước khi nộp: ${missingMandatory
            .map((m) => m.TenLoaiChungTu)
            .join(', ')}.`,
        });
      }

      const nowIso = new Date().toISOString();
      const historyId = await nextSequentialIdAsync('LICHSUXULY', 'MaLichSu', 'LS', 3);

      await updateRows('HOSOLC', { MaHoSoLC: raw.MaHoSoLC }, { MaTrangThai: 'TT02', NgayNop: nowIso });
      await insertRow('LICHSUXULY', {
        MaLichSu: historyId,
        MaHoSoLC: raw.MaHoSoLC,
        MaNV: null,
        MaKHDN: customerId,
        MaTrangThaiCu: 'TT01',
        MaTrangThaiMoi: 'TT02',
        HanhDong: 'NOP_HO_SO',
        NoiDung: 'Khách hàng doanh nghiệp chính thức nộp hồ sơ mở L/C lên ngân hàng.',
        ThoiGian: nowIso,
      });

      return sendSuccess(
        res,
        {
          requestId: raw.MaHoSoLC,
          status: { id: 'TT02', name: 'Đã nộp – Chờ tiếp nhận' },
          submittedAt: nowIso,
        },
        'Nộp hồ sơ mở L/C lên ngân hàng thành công.'
      );
    } catch (err) {
      next(err);
    }
  }
);

export default router;
