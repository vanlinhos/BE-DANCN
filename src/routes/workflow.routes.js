import express from 'express';
import { ACTOR_CODES, PERMISSIONS } from '../config/permissions.js';
import {
  findAll,
  findOne,
  insertRow,
  nextSequentialIdAsync,
  updateRows,
  upsertRow,
} from '../database/store.js';
import { authenticate, requireActors, requirePermissions } from '../middlewares/auth.middleware.js';
import {
  assertCanAccessApplication,
  enrichApplication,
  toCamelRow,
  toCamelRows,
} from '../utils/mappers.js';
import { AppError, sendSuccess } from '../utils/response.js';

const router = express.Router();

router.use(authenticate);

async function getAssessmentRecord(requestId) {
  const row = await findOne('THAMDINH_DIEUKIEN', { MaHoSoLC: requestId });
  return {
    conditionCheck: row?.ConditionCheckJson ? JSON.parse(row.ConditionCheckJson) : null,
    collateralAssessment: row?.CollateralAssessmentJson ? JSON.parse(row.CollateralAssessmentJson) : null,
  };
}

async function upsertAssessmentRecord(requestId, { conditionCheck, collateralAssessment }) {
  const existing = await getAssessmentRecord(requestId);
  const nextCondition = conditionCheck !== undefined ? conditionCheck : existing.conditionCheck;
  const nextCollateral = collateralAssessment !== undefined ? collateralAssessment : existing.collateralAssessment;

  await upsertRow(
    'THAMDINH_DIEUKIEN',
    {
      MaHoSoLC: requestId,
      ConditionCheckJson: nextCondition ? JSON.stringify(nextCondition) : null,
      CollateralAssessmentJson: nextCollateral ? JSON.stringify(nextCollateral) : null,
      UpdatedAt: new Date().toISOString(),
    },
    ['MaHoSoLC']
  );
}

async function getOrBuildDraft(application) {
  const savedRow = await findOne('THUTINDUNG_DRAFT', { MaHoSoLC: application.MaHoSoLC });
  if (savedRow) {
    const parsed = JSON.parse(savedRow.DraftJson);
    if (savedRow.ValidatedAt) parsed.__validatedAt = savedRow.ValidatedAt;
    return parsed;
  }

  const issuedRow = await findOne('THUTINDUNG', { MaHoSoLC: application.MaHoSoLC });
  if (issuedRow) {
    const mapped = toCamelRow(issuedRow);
    const bankLinks = await findAll('THAMGIANNGANHANGLC', { where: { MaThuTinDung: issuedRow.MaThuTinDung } });
    mapped.participatingBanks = toCamelRows(bankLinks).map((b) => ({
      bankId: b.maNganHang,
      bankRole: b.vaiTroNganHang,
      executionMethod: b.phuongThucThucHien,
    }));
    return mapped;
  }

  return {
    maHoSoLC: application.MaHoSoLC,
    soLC: '',
    quyTacApDung: '',
    ngayPhatHanh: '',
    ngayHetHan: '',
    noiHetHan: '',
    soTien: Number(application.SoTienDeNghi),
    loaiTien: application.LoaiTien,
    dungSaiSoTien: '',
    gioiHanTienToiDa: '',
    soTienBoSung: '',
    dieuKhoanThanhToan: '',
    nguoiBiKyPhat: '',
    chiTietThanhToanHonHop: '',
    chiTietTraCham: '',
    choPhepGiaoHangTungPhan: false,
    choPhepChuyenTai: false,
    diaDiemNhanHang: '',
    cangXepHang: '',
    cangDoHang: '',
    diaDiemGiaoHang: '',
    ngayGiaoHangMuonNhat: '',
    thoiHanGiaoHang: '',
    moTaHangHoa: application.MoTaHangHoa,
    chungTuYeuCau: '',
    dieuKienBoSungKhac: '',
    thoiHanXuatTrinh: '',
    phanBoChiPhi: '',
    huongDanNganHang: '',
    thongTinGuiNhan: '',
    ghiChu: '',
    participatingBanks: [],
  };
}

/**
 * POST /api/v1/lc-applications/:applicationId/receive
 */
router.post(
  '/lc-applications/:applicationId/receive',
  requireActors(ACTOR_CODES.TRADE_OPS),
  requirePermissions(PERMISSIONS.LC_INTAKE),
  async (req, res, next) => {
    try {
      const application = await findOne('HOSOLC', { MaHoSoLC: req.params.applicationId });
      if (!application) {
        throw new AppError({ httpStatus: 404, code: 'NOT_FOUND', message: 'Không tìm thấy hồ sơ mở L/C.' });
      }
      if (application.MaTrangThai !== 'TT02') {
        throw new AppError({ httpStatus: 409, code: 'CONFLICT', message: 'Chỉ hồ sơ đã nộp mới có thể tiếp nhận.' });
      }

      const assigneeId = req.body?.employeeId || req.user.entityId;
      const staff = await findOne('NHANVIEN', { MaNV: assigneeId });
      if (!staff) {
        throw new AppError({
          httpStatus: 422,
          code: 'VALIDATION_ERROR',
          message: 'Nhân viên phụ trách không hợp lệ.',
        });
      }

      const nowIso = new Date().toISOString();
      const historyId = await nextSequentialIdAsync('LICHSUXULY', 'MaLichSu', 'LS', 3);

      const [updated] = await updateRows(
        'HOSOLC',
        { MaHoSoLC: application.MaHoSoLC },
        { MaNVPhuTrach: assigneeId, MaTrangThai: 'TT03' }
      );
      await insertRow('LICHSUXULY', {
        MaLichSu: historyId,
        MaHoSoLC: application.MaHoSoLC,
        MaNV: req.user.entityId,
        MaKHDN: null,
        MaTrangThaiCu: 'TT02',
        MaTrangThaiMoi: 'TT03',
        HanhDong: 'TIEP_NHAN_HO_SO',
        NoiDung: `Trade Ops tiếp nhận hồ sơ và phân công cho ${staff.HoTen}.`,
        ThoiGian: nowIso,
      });

      return sendSuccess(res, await enrichApplication(updated), 'Tiếp nhận hồ sơ thành công.');
    } catch (err) {
      next(err);
    }
  }
);

/**
 * GET /api/v1/lc-applications/:applicationId/opening-conditions
 */
router.get(
  '/lc-applications/:applicationId/opening-conditions',
  requireActors(ACTOR_CODES.TRADE_OPS, ACTOR_CODES.CREDIT),
  async (req, res, next) => {
    try {
      const application = await findOne('HOSOLC', { MaHoSoLC: req.params.applicationId });
      assertCanAccessApplication(req.user, application);
      const detail = await enrichApplication(application);
      return sendSuccess(
        res,
        {
          application: detail,
          creditLimit: detail.creditLimit,
          conditionCheck: detail.conditionCheck,
          collateralAssessment: detail.collateralAssessment,
          collateralRequired: Number(application.TyLeKyQuyDeNghi) < 100,
        },
        'Lấy điều kiện mở L/C thành công.'
      );
    } catch (err) {
      next(err);
    }
  }
);

/**
 * POST /api/v1/lc-applications/:applicationId/collateral-assessment
 */
router.post(
  '/lc-applications/:applicationId/collateral-assessment',
  requireActors(ACTOR_CODES.CREDIT),
  requirePermissions(PERMISSIONS.COLLATERAL_ASSESS),
  async (req, res, next) => {
    try {
      const application = await findOne('HOSOLC', { MaHoSoLC: req.params.applicationId });
      if (!application) {
        throw new AppError({ httpStatus: 404, code: 'NOT_FOUND', message: 'Không tìm thấy hồ sơ mở L/C.' });
      }
      if (Number(application.TyLeKyQuyDeNghi) >= 100) {
        throw new AppError({
          httpStatus: 409,
          code: 'BUSINESS_RULE_VIOLATION',
          message: 'Hồ sơ ký quỹ 100% không cần thẩm định tài sản bảo đảm.',
        });
      }
      if (!['TT05', 'TT06'].includes(application.MaTrangThai)) {
        throw new AppError({
          httpStatus: 409,
          code: 'CONFLICT',
          message: 'Hồ sơ chưa ở bước thẩm định tín dụng.',
        });
      }

      const conclusion = String(req.body?.conclusion || '').trim();
      const assessmentNote = String(req.body?.assessmentNote || '').trim();
      if (!conclusion || !assessmentNote) {
        throw new AppError({
          httpStatus: 422,
          code: 'VALIDATION_ERROR',
          message: 'Thông tin thẩm định chưa đầy đủ.',
          details: [
            ...(!conclusion ? [{ field: 'conclusion', code: 'REQUIRED', message: 'Vui lòng nhập kết luận thẩm định.' }] : []),
            ...(!assessmentNote ? [{ field: 'assessmentNote', code: 'REQUIRED', message: 'Vui lòng nhập ý kiến thẩm định.' }] : []),
          ],
        });
      }

      const assessedAt = req.body?.assessedAt || new Date().toISOString();
      const assessment = { conclusion, assessmentNote, assessedAt, employeeId: req.user.entityId };
      const historyId = await nextSequentialIdAsync('LICHSUXULY', 'MaLichSu', 'LS', 3);

      await upsertAssessmentRecord(application.MaHoSoLC, { collateralAssessment: assessment });
      await insertRow('LICHSUXULY', {
        MaLichSu: historyId,
        MaHoSoLC: application.MaHoSoLC,
        MaNV: req.user.entityId,
        MaKHDN: null,
        MaTrangThaiCu: application.MaTrangThai,
        MaTrangThaiMoi: application.MaTrangThai,
        HanhDong: 'THAM_DINH_TAI_SAN_BAO_DAM',
        NoiDung: `${conclusion}: ${assessmentNote}`,
        ThoiGian: assessedAt,
      });

      return sendSuccess(res, assessment, 'Ghi nhận thẩm định tài sản bảo đảm thành công.');
    } catch (err) {
      next(err);
    }
  }
);

/**
 * POST /api/v1/lc-applications/:applicationId/condition-check
 */
router.post(
  '/lc-applications/:applicationId/condition-check',
  requireActors(ACTOR_CODES.TRADE_OPS, ACTOR_CODES.CREDIT),
  async (req, res, next) => {
    try {
      const application = await findOne('HOSOLC', { MaHoSoLC: req.params.applicationId });
      if (!application) {
        throw new AppError({ httpStatus: 404, code: 'NOT_FOUND', message: 'Không tìm thấy hồ sơ mở L/C.' });
      }
      if (application.MaTrangThai !== 'TT05') {
        throw new AppError({
          httpStatus: 409,
          code: 'CONFLICT',
          message: 'Hồ sơ chưa ở bước thẩm định điều kiện mở L/C.',
        });
      }

      const input = req.body || {};
      const requiredFields = ['creditLimitCheck', 'depositRatioCheck', 'lcConditionsCheck', 'conclusion'];
      const missing = requiredFields.filter((f) => !String(input[f] || '').trim());
      if (missing.length) {
        throw new AppError({
          httpStatus: 422,
          code: 'VALIDATION_ERROR',
          message: 'Vui lòng hoàn tất các nội dung thẩm định.',
          details: missing.map((field) => ({ field, code: 'REQUIRED', message: 'Trường này không được để trống.' })),
        });
      }

      const assessment = await getAssessmentRecord(application.MaHoSoLC);
      if (Number(application.TyLeKyQuyDeNghi) < 100 && assessment.collateralAssessment?.conclusion !== 'DAP_UNG') {
        throw new AppError({
          httpStatus: 409,
          code: 'BUSINESS_RULE_VIOLATION',
          message: 'Tỷ lệ ký quỹ dưới 100%: cần hoàn tất thẩm định tài sản bảo đảm đạt yêu cầu trước khi lưu kết quả.',
        });
      }

      const nowIso = new Date().toISOString();
      const result = {
        creditLimitCheck: String(input.creditLimitCheck).trim(),
        depositRatioCheck: String(input.depositRatioCheck).trim(),
        lcConditionsCheck: String(input.lcConditionsCheck).trim(),
        conclusion: String(input.conclusion).trim(),
        note: String(input.note || '').trim(),
        checkedAt: nowIso,
        employeeId: req.user.entityId,
      };
      const historyId = await nextSequentialIdAsync('LICHSUXULY', 'MaLichSu', 'LS', 3);

      await upsertAssessmentRecord(application.MaHoSoLC, { conditionCheck: result });
      await insertRow('LICHSUXULY', {
        MaLichSu: historyId,
        MaHoSoLC: application.MaHoSoLC,
        MaNV: req.user.entityId,
        MaKHDN: null,
        MaTrangThaiCu: 'TT05',
        MaTrangThaiMoi: 'TT05',
        HanhDong: 'THAM_DINH_DIEU_KIEN_MO_LC',
        NoiDung: `${result.conclusion}: ${result.note || 'Hoàn tất thẩm định điều kiện mở L/C.'}`,
        ThoiGian: nowIso,
      });

      return sendSuccess(res, result, 'Lưu kết quả thẩm định điều kiện thành công.');
    } catch (err) {
      next(err);
    }
  }
);

async function handleSubmitProposal(req, res) {
  const application = await findOne('HOSOLC', { MaHoSoLC: req.params.applicationId });
  if (!application) {
    throw new AppError({ httpStatus: 404, code: 'NOT_FOUND', message: 'Không tìm thấy hồ sơ mở L/C.' });
  }
  const assessment = await getAssessmentRecord(application.MaHoSoLC);
  if (application.MaTrangThai !== 'TT05' || assessment.conditionCheck?.conclusion !== 'DAP_UNG') {
    throw new AppError({
      httpStatus: 409,
      code: 'BUSINESS_RULE_VIOLATION',
      message: 'Cần hoàn tất thẩm định điều kiện đạt yêu cầu trước khi trình phê duyệt.',
    });
  }
  if (Number(application.TyLeKyQuyDeNghi) < 100 && assessment.collateralAssessment?.conclusion !== 'DAP_UNG') {
    throw new AppError({
      httpStatus: 409,
      code: 'BUSINESS_RULE_VIOLATION',
      message: 'Cần thẩm định tài sản bảo đảm đạt yêu cầu khi tỷ lệ ký quỹ dưới 100%.',
    });
  }

  const opinion = String(req.body?.opinion || '').trim();
  if (!opinion) {
    throw new AppError({
      httpStatus: 422,
      code: 'VALIDATION_ERROR',
      message: 'Ý kiến đề xuất không được để trống.',
      details: [{ field: 'opinion', code: 'REQUIRED', message: 'Vui lòng nhập ý kiến trình duyệt.' }],
    });
  }

  const existingApprovals = await findAll('PHEDUYET', { where: { MaHoSoLC: application.MaHoSoLC } });
  const round = existingApprovals.length + 1;
  const approvalId = await nextSequentialIdAsync('PHEDUYET', 'MaPheDuyet', 'PD', 3);
  const historyId = await nextSequentialIdAsync('LICHSUXULY', 'MaLichSu', 'LS', 3);
  const nowIso = new Date().toISOString();

  const created = await insertRow('PHEDUYET', {
    MaPheDuyet: approvalId,
    MaHoSoLC: application.MaHoSoLC,
    MaNV: req.user.entityId,
    CapPheDuyet: 'Trưởng phòng / Ban Phê duyệt',
    LanPheDuyet: round,
    KetQua: 'CHO_XU_LY',
    NgayPheDuyet: null,
    YKien: opinion,
    LyDoTuChoi: null,
  });
  await updateRows('HOSOLC', { MaHoSoLC: application.MaHoSoLC }, { MaTrangThai: 'TT06' });
  await insertRow('LICHSUXULY', {
    MaLichSu: historyId,
    MaHoSoLC: application.MaHoSoLC,
    MaNV: req.user.entityId,
    MaKHDN: null,
    MaTrangThaiCu: 'TT05',
    MaTrangThaiMoi: 'TT06',
    HanhDong: 'TRINH_PHE_DUYET',
    NoiDung: opinion,
    ThoiGian: nowIso,
  });

  return sendSuccess(res, toCamelRow(created), 'Trình đề xuất mở L/C thành công.', null, 201);
}

async function handleDecideApproval(req, res) {
  const application = await findOne('HOSOLC', { MaHoSoLC: req.params.applicationId });
  if (!application) {
    throw new AppError({ httpStatus: 404, code: 'NOT_FOUND', message: 'Không tìm thấy hồ sơ mở L/C.' });
  }
  const latest = await findOne(
    'PHEDUYET',
    { MaHoSoLC: application.MaHoSoLC },
    { column: 'LanPheDuyet', ascending: false }
  );
  if (application.MaTrangThai !== 'TT06' || !latest || latest.KetQua !== 'CHO_XU_LY') {
    throw new AppError({
      httpStatus: 409,
      code: 'CONFLICT',
      message: 'Hồ sơ không ở trạng thái chờ phê duyệt.',
    });
  }

  const decision = String(req.body?.decision || '');
  const opinion = String(req.body?.opinion || '').trim();
  const rejectionReason = String(req.body?.rejectionReason || '').trim();

  if (!['approve', 'reject'].includes(decision) || !opinion || (decision === 'reject' && !rejectionReason)) {
    throw new AppError({
      httpStatus: 422,
      code: 'VALIDATION_ERROR',
      message: 'Thông tin phê duyệt chưa hợp lệ.',
      details: [
        ...(!['approve', 'reject'].includes(decision)
          ? [{ field: 'decision', code: 'REQUIRED', message: 'Chọn phê duyệt hoặc từ chối.' }]
          : []),
        ...(!opinion ? [{ field: 'opinion', code: 'REQUIRED', message: 'Ý kiến phê duyệt không được để trống.' }] : []),
        ...(decision === 'reject' && !rejectionReason
          ? [{ field: 'rejectionReason', code: 'REQUIRED', message: 'Lý do từ chối không được để trống.' }]
          : []),
      ],
    });
  }

  const ketQua = decision === 'approve' ? 'PHE_DUYET' : 'TU_CHOI';
  const newStatus = decision === 'approve' ? 'TT07' : 'TT09';
  const nowIso = new Date().toISOString();
  const historyId = await nextSequentialIdAsync('LICHSUXULY', 'MaLichSu', 'LS', 3);

  const [updated] = await updateRows(
    'PHEDUYET',
    { MaPheDuyet: latest.MaPheDuyet },
    {
      MaNV: req.user.entityId,
      KetQua: ketQua,
      NgayPheDuyet: nowIso,
      YKien: opinion,
      LyDoTuChoi: decision === 'reject' ? rejectionReason : null,
    }
  );
  await updateRows('HOSOLC', { MaHoSoLC: application.MaHoSoLC }, { MaTrangThai: newStatus });
  await insertRow('LICHSUXULY', {
    MaLichSu: historyId,
    MaHoSoLC: application.MaHoSoLC,
    MaNV: req.user.entityId,
    MaKHDN: null,
    MaTrangThaiCu: 'TT06',
    MaTrangThaiMoi: newStatus,
    HanhDong: decision === 'approve' ? 'PHE_DUYET_HO_SO' : 'TU_CHOI_HO_SO',
    NoiDung: decision === 'approve' ? opinion : `${rejectionReason} — ${opinion}`,
    ThoiGian: nowIso,
  });

  return sendSuccess(
    res,
    toCamelRow(updated),
    decision === 'approve' ? 'Phê duyệt hồ sơ thành công.' : 'Từ chối hồ sơ thành công.'
  );
}

router.post(
  '/lc-applications/:applicationId/proposals',
  requireActors(ACTOR_CODES.CREDIT),
  requirePermissions(PERMISSIONS.PROPOSAL_CREATE),
  async (req, res, next) => {
    try {
      await handleSubmitProposal(req, res);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/lc-applications/:applicationId/approvals',
  requireActors(ACTOR_CODES.CREDIT, ACTOR_CODES.MANAGER),
  async (req, res, next) => {
    try {
      if (req.user.actorCode === ACTOR_CODES.CREDIT) {
        await handleSubmitProposal(req, res);
      } else {
        await handleDecideApproval(req, res);
      }
    } catch (err) {
      next(err);
    }
  }
);

router.get('/lc-applications/:applicationId/payments', async (req, res, next) => {
  try {
    const application = await findOne('HOSOLC', { MaHoSoLC: req.params.applicationId });
    assertCanAccessApplication(req.user, application);
    const [deposits, fees] = await Promise.all([
      findAll('KYQUY', { where: { MaHoSoLC: application.MaHoSoLC }, orderBy: { column: 'MaKyQuy', ascending: false } }),
      findAll('PHIMOLC', { where: { MaHoSoLC: application.MaHoSoLC }, orderBy: { column: 'MaPhi', ascending: false } }),
    ]);
    return sendSuccess(
      res,
      { deposits: toCamelRows(deposits), fees: toCamelRows(fees) },
      'Lấy thông tin ký quỹ và phí mở L/C thành công.'
    );
  } catch (err) {
    next(err);
  }
});

router.post(
  '/lc-applications/:applicationId/deposits',
  requireActors(ACTOR_CODES.TRADE_OPS),
  requirePermissions(PERMISSIONS.PAYMENT_MANAGE),
  async (req, res, next) => {
    try {
      const application = await findOne('HOSOLC', { MaHoSoLC: req.params.applicationId });
      if (!application) {
        throw new AppError({ httpStatus: 404, code: 'NOT_FOUND', message: 'Không tìm thấy hồ sơ mở L/C.' });
      }
      if (application.MaTrangThai !== 'TT07') {
        throw new AppError({
          httpStatus: 409,
          code: 'CONFLICT',
          message: 'Chỉ ghi nhận ký quỹ sau khi hồ sơ được phê duyệt.',
        });
      }

      const input = req.body || {};
      const amount = Number(input.amount);
      const paymentMethod = String(input.paymentMethod || '').trim();
      if (!Number.isFinite(amount) || amount <= 0 || !input.currency || !paymentMethod) {
        throw new AppError({
          httpStatus: 422,
          code: 'VALIDATION_ERROR',
          message: 'Thông tin ký quỹ chưa hợp lệ.',
          details: [
            ...(!Number.isFinite(amount) || amount <= 0
              ? [{ field: 'amount', code: 'MUST_BE_POSITIVE', message: 'Số tiền phải lớn hơn 0.' }]
              : []),
            ...(!input.currency ? [{ field: 'currency', code: 'REQUIRED', message: 'Chọn loại tiền.' }] : []),
            ...(!paymentMethod ? [{ field: 'paymentMethod', code: 'REQUIRED', message: 'Nhập phương thức nộp.' }] : []),
          ],
        });
      }

      const newId = await nextSequentialIdAsync('KYQUY', 'MaKyQuy', 'KQ', 3);
      const paidAt = input.paidAt || null;
      const created = await insertRow('KYQUY', {
        MaKyQuy: newId,
        MaHoSoLC: application.MaHoSoLC,
        SoTienKyQuy: amount,
        LoaiTien: input.currency,
        TyLeKyQuy: Number(input.depositRatio || application.TyLeKyQuyDeNghi),
        NgayNop: paidAt,
        PhuongThucNop: paymentMethod,
        TrangThai: paidAt ? 'DA_THU' : 'CHO_THU',
        GhiChu: String(input.note || '').trim() || null,
      });

      return sendSuccess(res, toCamelRow(created), 'Ghi nhận khoản ký quỹ thành công.', null, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/deposits/:depositId',
  requireActors(ACTOR_CODES.TRADE_OPS),
  requirePermissions(PERMISSIONS.PAYMENT_MANAGE),
  async (req, res, next) => {
    try {
      const record = await findOne('KYQUY', { MaKyQuy: req.params.depositId });
      if (!record) {
        throw new AppError({ httpStatus: 404, code: 'NOT_FOUND', message: 'Không tìm thấy khoản ký quỹ.' });
      }
      const { status, paidAt, note } = req.body || {};
      const [updated] = await updateRows(
        'KYQUY',
        { MaKyQuy: record.MaKyQuy },
        {
          TrangThai: status || record.TrangThai,
          NgayNop: paidAt !== undefined ? paidAt : record.NgayNop,
          GhiChu: note !== undefined ? String(note).trim() || null : record.GhiChu,
        }
      );
      return sendSuccess(res, toCamelRow(updated), 'Cập nhật khoản ký quỹ thành công.');
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/lc-applications/:applicationId/fees',
  requireActors(ACTOR_CODES.TRADE_OPS),
  requirePermissions(PERMISSIONS.PAYMENT_MANAGE),
  async (req, res, next) => {
    try {
      const application = await findOne('HOSOLC', { MaHoSoLC: req.params.applicationId });
      if (!application) {
        throw new AppError({ httpStatus: 404, code: 'NOT_FOUND', message: 'Không tìm thấy hồ sơ mở L/C.' });
      }
      if (application.MaTrangThai !== 'TT07') {
        throw new AppError({
          httpStatus: 409,
          code: 'CONFLICT',
          message: 'Chỉ ghi nhận phí sau khi hồ sơ được phê duyệt.',
        });
      }

      const input = req.body || {};
      const feeType = String(input.feeType || '').trim();
      const amount = Number(input.amount);
      if (!feeType || !Number.isFinite(amount) || amount <= 0 || !input.currency) {
        throw new AppError({
          httpStatus: 422,
          code: 'VALIDATION_ERROR',
          message: 'Thông tin phí chưa hợp lệ.',
          details: [
            ...(!feeType ? [{ field: 'feeType', code: 'REQUIRED', message: 'Nhập loại phí.' }] : []),
            ...(!Number.isFinite(amount) || amount <= 0
              ? [{ field: 'amount', code: 'MUST_BE_POSITIVE', message: 'Số tiền phải lớn hơn 0.' }]
              : []),
            ...(!input.currency ? [{ field: 'currency', code: 'REQUIRED', message: 'Chọn loại tiền.' }] : []),
          ],
        });
      }

      const newId = await nextSequentialIdAsync('PHIMOLC', 'MaPhi', 'PHI', 3);
      const collectedAt = input.collectedAt || null;
      const created = await insertRow('PHIMOLC', {
        MaPhi: newId,
        MaHoSoLC: application.MaHoSoLC,
        LoaiPhi: feeType,
        SoTien: amount,
        LoaiTien: input.currency,
        NgayThu: collectedAt,
        TrangThaiThu: collectedAt ? 'DA_THU' : 'CHUA_THU',
        GhiChu: String(input.note || '').trim() || null,
      });

      return sendSuccess(res, toCamelRow(created), 'Ghi nhận phí mở L/C thành công.', null, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/fees/:feeId',
  requireActors(ACTOR_CODES.TRADE_OPS),
  requirePermissions(PERMISSIONS.PAYMENT_MANAGE),
  async (req, res, next) => {
    try {
      const record = await findOne('PHIMOLC', { MaPhi: req.params.feeId });
      if (!record) {
        throw new AppError({ httpStatus: 404, code: 'NOT_FOUND', message: 'Không tìm thấy khoản phí.' });
      }
      const { status, collectedAt, note } = req.body || {};
      const [updated] = await updateRows(
        'PHIMOLC',
        { MaPhi: record.MaPhi },
        {
          TrangThaiThu: status || record.TrangThaiThu,
          NgayThu: collectedAt !== undefined ? collectedAt : record.NgayThu,
          GhiChu: note !== undefined ? String(note).trim() || null : record.GhiChu,
        }
      );
      return sendSuccess(res, toCamelRow(updated), 'Cập nhật khoản phí thành công.');
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/lc-applications/:applicationId/letter-of-credit/draft-data',
  requireActors(ACTOR_CODES.TRADE_OPS),
  requirePermissions(PERMISSIONS.LC_DRAFT),
  async (req, res, next) => {
    try {
      const application = await findOne('HOSOLC', { MaHoSoLC: req.params.applicationId });
      if (!application) {
        throw new AppError({ httpStatus: 404, code: 'NOT_FOUND', message: 'Không tìm thấy hồ sơ mở L/C.' });
      }
      const draft = await getOrBuildDraft(application);
      return sendSuccess(res, draft, 'Lấy dữ liệu soạn thảo L/C thành công.');
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/lc-applications/:applicationId/letter-of-credit/validate-draft',
  requireActors(ACTOR_CODES.TRADE_OPS),
  requirePermissions(PERMISSIONS.LC_DRAFT),
  async (req, res, next) => {
    try {
      const application = await findOne('HOSOLC', { MaHoSoLC: req.params.applicationId });
      if (!application) {
        throw new AppError({ httpStatus: 404, code: 'NOT_FOUND', message: 'Không tìm thấy hồ sơ mở L/C.' });
      }
      if (application.MaTrangThai !== 'TT07') {
        throw new AppError({
          httpStatus: 409,
          code: 'CONFLICT',
          message: 'Chỉ hồ sơ đã được phê duyệt mới được soạn thư tín dụng.',
        });
      }

      const draftInput = req.body || {};
      const required = ['quyTacApDung', 'ngayHetHan', 'noiHetHan', 'dieuKhoanThanhToan', 'moTaHangHoa', 'chungTuYeuCau'];
      const details = required
        .filter((key) => !String(draftInput[key] || '').trim())
        .map((field) => ({ field, code: 'REQUIRED', message: 'Trường này cần được điền trước khi kiểm tra.' }));

      if (!draftInput.participatingBanks?.length) {
        details.push({
          field: 'participatingBanks',
          code: 'REQUIRED',
          message: 'Cần khai báo ít nhất một ngân hàng tham gia.',
        });
      }

      for (const [index, bank] of (draftInput.participatingBanks || []).entries()) {
        const bankRow = bank.bankId ? await findOne('NGANHANGLIENQUAN', { MaNganHang: bank.bankId }) : null;
        if (!bankRow) {
          details.push({
            field: 'participatingBanks',
            code: 'INVALID_REFERENCE',
            message: `Ngân hàng tham gia thứ ${index + 1} không hợp lệ.`,
          });
        }
        if (!String(bank.bankRole || '').trim() || !String(bank.executionMethod || '').trim()) {
          details.push({
            field: 'participatingBanks',
            code: 'REQUIRED',
            message: `Vui lòng nhập vai trò và phương thức cho ngân hàng tham gia thứ ${index + 1}.`,
          });
        }
      }

      if (draftInput.ngayPhatHanh && draftInput.ngayHetHan && draftInput.ngayHetHan < draftInput.ngayPhatHanh) {
        details.push({
          field: 'ngayHetHan',
          code: 'INVALID_DATE_RANGE',
          message: 'Ngày hết hạn phải bằng hoặc sau ngày phát hành.',
        });
      }

      if (details.length) {
        throw new AppError({
          httpStatus: 422,
          code: 'VALIDATION_ERROR',
          message: 'Nội dung thư tín dụng chưa hợp lệ.',
          details,
        });
      }

      const nowIso = new Date().toISOString();
      const saved = {
        ...draftInput,
        maHoSoLC: application.MaHoSoLC,
        soTien: Number(application.SoTienDeNghi),
        loaiTien: application.LoaiTien,
        __validatedAt: nowIso,
      };

      await upsertRow(
        'THUTINDUNG_DRAFT',
        {
          MaHoSoLC: application.MaHoSoLC,
          DraftJson: JSON.stringify(saved),
          ValidatedAt: nowIso,
          UpdatedAt: nowIso,
        },
        ['MaHoSoLC']
      );

      return sendSuccess(
        res,
        { draft: saved, validation: { valid: true, errors: [] } },
        'Kiểm tra và lưu bản nháp nội dung L/C thành công.'
      );
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/lc-applications/:applicationId/issuance-readiness',
  requireActors(ACTOR_CODES.TRADE_OPS),
  requirePermissions(PERMISSIONS.LC_ISSUE),
  async (req, res, next) => {
    try {
      const application = await findOne('HOSOLC', { MaHoSoLC: req.params.applicationId });
      if (!application) {
        throw new AppError({ httpStatus: 404, code: 'NOT_FOUND', message: 'Không tìm thấy hồ sơ mở L/C.' });
      }

      const [deposits, fees, draft, assessment, issuedRow] = await Promise.all([
        findAll('KYQUY', { where: { MaHoSoLC: application.MaHoSoLC } }),
        findAll('PHIMOLC', { where: { MaHoSoLC: application.MaHoSoLC } }),
        getOrBuildDraft(application),
        getAssessmentRecord(application.MaHoSoLC),
        findOne('THUTINDUNG', { MaHoSoLC: application.MaHoSoLC }),
      ]);

      const requiredDeposit = (Number(application.SoTienDeNghi) * Number(application.TyLeKyQuyDeNghi || 0)) / 100;
      const collectedDeposit = deposits
        .filter((d) => d.TrangThai === 'DA_THU' && d.LoaiTien === application.LoaiTien)
        .reduce((sum, d) => sum + Number(d.SoTienKyQuy || 0), 0);
      const unpaidFees = fees.filter((f) => f.TrangThaiThu !== 'DA_THU');
      const banks = draft.participatingBanks || [];
      const collateralRequired = Number(application.TyLeKyQuyDeNghi) < 100;

      const checks = [
        { key: 'approval', label: 'Hồ sơ đã được phê duyệt', passed: ['TT07', 'TT08'].includes(application.MaTrangThai) },
        { key: 'conditions', label: 'Thẩm định điều kiện mở L/C đạt yêu cầu', passed: assessment.conditionCheck?.conclusion === 'DAP_UNG' },
        { key: 'collateral', label: 'Điều kiện thẩm định tài sản bảo đảm', passed: !collateralRequired || assessment.collateralAssessment?.conclusion === 'DAP_UNG' },
        { key: 'deposit', label: `Đã thu đủ ký quỹ (${requiredDeposit} ${application.LoaiTien})`, passed: collectedDeposit >= requiredDeposit },
        { key: 'fees', label: 'Đã thu các khoản phí đã ghi nhận', passed: fees.length > 0 && unpaidFees.length === 0 },
        { key: 'letter', label: 'Nội dung LC đã kiểm tra', passed: Boolean(draft.__validatedAt) },
        { key: 'banks', label: 'Đã khai báo ngân hàng tham gia', passed: banks.length > 0 },
        { key: 'notIssued', label: 'Chưa có L/C phát hành cho hồ sơ', passed: !issuedRow },
      ];

      return sendSuccess(
        res,
        {
          requestId: application.MaHoSoLC,
          ready: checks.every((c) => c.passed),
          checks,
          requiredDeposit,
          collectedDeposit,
          currency: application.LoaiTien,
        },
        'Kiểm tra điều kiện phát hành L/C thành công.'
      );
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/lc-applications/:applicationId/issue',
  requireActors(ACTOR_CODES.TRADE_OPS),
  requirePermissions(PERMISSIONS.LC_ISSUE),
  async (req, res, next) => {
    try {
      const application = await findOne('HOSOLC', { MaHoSoLC: req.params.applicationId });
      if (!application) {
        throw new AppError({ httpStatus: 404, code: 'NOT_FOUND', message: 'Không tìm thấy hồ sơ mở L/C.' });
      }
      if (!req.body?.confirm) {
        throw new AppError({
          httpStatus: 422,
          code: 'VALIDATION_ERROR',
          message: 'Cần xác nhận phát hành thư tín dụng.',
        });
      }

      const [deposits, fees, draft, assessment, issuedRow] = await Promise.all([
        findAll('KYQUY', { where: { MaHoSoLC: application.MaHoSoLC } }),
        findAll('PHIMOLC', { where: { MaHoSoLC: application.MaHoSoLC } }),
        getOrBuildDraft(application),
        getAssessmentRecord(application.MaHoSoLC),
        findOne('THUTINDUNG', { MaHoSoLC: application.MaHoSoLC }),
      ]);

      const requiredDeposit = (Number(application.SoTienDeNghi) * Number(application.TyLeKyQuyDeNghi || 0)) / 100;
      const collectedDeposit = deposits
        .filter((d) => d.TrangThai === 'DA_THU' && d.LoaiTien === application.LoaiTien)
        .reduce((sum, d) => sum + Number(d.SoTienKyQuy || 0), 0);

      const ready =
        application.MaTrangThai === 'TT07' &&
        assessment.conditionCheck?.conclusion === 'DAP_UNG' &&
        (Number(application.TyLeKyQuyDeNghi) >= 100 || assessment.collateralAssessment?.conclusion === 'DAP_UNG') &&
        collectedDeposit >= requiredDeposit &&
        fees.length > 0 &&
        fees.every((f) => f.TrangThaiThu === 'DA_THU') &&
        Boolean(draft.__validatedAt) &&
        Boolean(draft.participatingBanks?.length) &&
        !issuedRow;

      if (!ready) {
        throw new AppError({
          httpStatus: 409,
          code: 'BUSINESS_RULE_VIOLATION',
          message: 'Chưa đáp ứng đủ điều kiện phát hành. Hãy xem checklist trước phát hành.',
        });
      }

      const issueDate = new Date().toISOString().slice(0, 10);
      const nowIso = new Date().toISOString();
      const ttdId = await nextSequentialIdAsync('THUTINDUNG', 'MaThuTinDung', 'TTD', 3);
      const soLC = `LC-063-${issueDate.slice(2, 4)}-${ttdId.replace(/\D+/g, '').padStart(5, '0')}`;
      const historyId = await nextSequentialIdAsync('LICHSUXULY', 'MaLichSu', 'LS', 3);

      const letter = await insertRow('THUTINDUNG', {
        MaThuTinDung: ttdId,
        MaHoSoLC: application.MaHoSoLC,
        SoLC: soLC,
        QuyTacApDung: draft.quyTacApDung,
        NgayPhatHanh: draft.ngayPhatHanh || issueDate,
        NgayHetHan: draft.ngayHetHan,
        NoiHetHan: draft.noiHetHan,
        SoTien: Number(application.SoTienDeNghi),
        LoaiTien: application.LoaiTien,
        DungSaiSoTien: draft.dungSaiSoTien || null,
        GioiHanTienToiDa: draft.gioiHanTienToiDa ? Number(draft.gioiHanTienToiDa) : null,
        SoTienBoSung: draft.soTienBoSung ? Number(draft.soTienBoSung) : null,
        DieuKhoanThanhToan: draft.dieuKhoanThanhToan,
        NguoiBiKyPhat: draft.nguoiBiKyPhat || null,
        ChiTietThanhToanHonHop: draft.chiTietThanhToanHonHop || null,
        ChiTietTraCham: draft.chiTietTraCham || null,
        ChoPhepGiaoHangTungPhan: Boolean(draft.choPhepGiaoHangTungPhan),
        ChoPhepChuyenTai: Boolean(draft.choPhepChuyenTai),
        DiaDiemNhanHang: draft.diaDiemNhanHang || null,
        CangXepHang: draft.cangXepHang || null,
        CangDoHang: draft.cangDoHang || null,
        DiaDiemGiaoHang: draft.diaDiemGiaoHang || null,
        NgayGiaoHangMuonNhat: draft.ngayGiaoHangMuonNhat || null,
        ThoiHanGiaoHang: draft.thoiHanGiaoHang || null,
        MoTaHangHoa: draft.moTaHangHoa,
        ChungTuYeuCau: draft.chungTuYeuCau,
        DieuKienBoSungKhac: draft.dieuKienBoSungKhac || null,
        ThoiHanXuatTrinh: draft.thoiHanXuatTrinh || null,
        PhanBoChiPhi: draft.phanBoChiPhi || null,
        HuongDanNganHang: draft.huongDanNganHang || null,
        ThongTinGuiNhan: draft.thongTinGuiNhan || null,
        NgayTao: nowIso,
        GhiChu: draft.ghiChu || 'Đã phát hành L/C chính thức.',
      });

      for (const bank of draft.participatingBanks) {
        await insertRow('THAMGIANNGANHANGLC', {
          MaThuTinDung: ttdId,
          MaNganHang: bank.bankId,
          VaiTroNganHang: bank.bankRole,
          PhuongThucThucHien: bank.executionMethod,
        });
      }

      await updateRows('HOSOLC', { MaHoSoLC: application.MaHoSoLC }, { MaTrangThai: 'TT08' });
      await insertRow('LICHSUXULY', {
        MaLichSu: historyId,
        MaHoSoLC: application.MaHoSoLC,
        MaNV: req.user.entityId,
        MaKHDN: null,
        MaTrangThaiCu: 'TT07',
        MaTrangThaiMoi: 'TT08',
        HanhDong: 'PHAT_HANH_LC',
        NoiDung: `Phát hành thư tín dụng số ${soLC}.`,
        ThoiGian: nowIso,
      });

      return sendSuccess(
        res,
        { letterOfCredit: toCamelRow(letter), participatingBanks: draft.participatingBanks },
        'Phát hành thư tín dụng thành công.',
        null,
        201
      );
    } catch (err) {
      next(err);
    }
  }
);

export default router;
