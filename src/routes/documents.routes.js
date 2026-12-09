import express from 'express';
import path from 'node:path';
import multer from 'multer';
import { ENV } from '../config/env.js';
import { ACTOR_CODES, PERMISSIONS } from '../config/permissions.js';
import {
  findAll,
  findOne,
  insertRow,
  nextSequentialIdAsync,
  readUploadedFileBuffer,
  saveUploadedFile,
  updateRows,
} from '../database/store.js';
import { authenticate, requireActors, requirePermissions } from '../middlewares/auth.middleware.js';
import { assertCanAccessApplication } from '../utils/mappers.js';
import { AppError, sendSuccess } from '../utils/response.js';

const router = express.Router();

const ALLOWED_MIME_TYPES = new Set(['application/pdf', 'image/png', 'image/jpeg']);
const ALLOWED_EXTENSIONS = new Set(['.pdf', '.png', '.jpg', '.jpeg']);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: ENV.UPLOAD_MAX_BYTES },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const mimeOk = !file.mimetype || ALLOWED_MIME_TYPES.has(file.mimetype);
    if (!ALLOWED_EXTENSIONS.has(ext) || !mimeOk) {
      return cb(
        new AppError({
          httpStatus: 415,
          code: 'UNSUPPORTED_MEDIA_TYPE',
          message: 'Định dạng file không được hỗ trợ. Chỉ chấp nhận PDF, PNG hoặc JPG/JPEG.',
        })
      );
    }
    return cb(null, true);
  },
});

router.use(authenticate);

/**
 * GET /api/v1/customer/documents
 */
router.get('/customer/documents', requireActors(ACTOR_CODES.CUSTOMER), async (req, res, next) => {
  try {
    const customerId = req.user.entityId;
    const requestId = String(req.query.requestId || 'ALL');

    const [ownRequests, docTypes, allDocs, allSups, employees] = await Promise.all([
      findAll('HOSOLC', { where: { MaKHDN: customerId }, orderBy: { column: 'NgayTao', ascending: false } }),
      findAll('LOAICHUNGTU', { orderBy: { column: 'MaLoaiChungTu', ascending: true } }),
      findAll('CHUNGTU', { orderBy: { column: 'NgayTaiLen', ascending: false } }),
      findAll('YEUCAUBOSUNG', { orderBy: { column: 'NgayYeuCau', ascending: false } }),
      findAll('NHANVIEN'),
    ]);

    const ownIds = new Set(ownRequests.map((r) => r.MaHoSoLC));
    const docTypeMap = new Map(docTypes.map((t) => [t.MaLoaiChungTu, t]));
    const empMap = new Map(employees.map((e) => [e.MaNV, e.HoTen]));

    const docRows = allDocs.filter(
      (d) => ownIds.has(d.MaHoSoLC) && (requestId === 'ALL' || d.MaHoSoLC === requestId)
    );
    const supRows = allSups.filter(
      (y) => ownIds.has(y.MaHoSoLC) && (requestId === 'ALL' || y.MaHoSoLC === requestId)
    );

    return sendSuccess(
      res,
      {
        requests: ownRequests.map((r) => ({
          requestId: r.MaHoSoLC,
          contractNumber: r.SoHopDongNgoaiThuong,
          statusId: r.MaTrangThai,
        })),
        documentTypes: docTypes.map((t) => ({
          documentTypeId: t.MaLoaiChungTu,
          name: t.TenLoaiChungTu,
          group: t.NhomChungTu,
          isMandatory: Boolean(t.BatBuoc),
          condition: t.DieuKienApDung,
        })),
        documents: docRows.map((d) => ({
          documentId: d.MaChungTu,
          requestId: d.MaHoSoLC,
          documentTypeId: d.MaLoaiChungTu,
          documentTypeName: docTypeMap.get(d.MaLoaiChungTu)?.TenLoaiChungTu || d.MaLoaiChungTu,
          documentNumber: d.SoHieuChungTu,
          documentName: d.TenChungTu,
          fileName: d.TenFile,
          storagePath: d.DuongDanLuuTru,
          mimeType: d.DinhDangFile,
          fileSize: Number(d.DungLuongFile),
          uploadedAt: d.NgayTaiLen,
          version: d.PhienBan,
          checkStatus: d.TrangThaiKiemTra,
          checkResult: d.KetQuaKiemTra,
          note: d.GhiChu,
        })),
        supplements: supRows.map((y) => ({
          supplementId: y.MaYeuCauBS,
          requestId: y.MaHoSoLC,
          officerName: empMap.get(y.MaNV) || y.MaNV,
          requestedAt: y.NgayYeuCau,
          requestContent: y.NoiDungYeuCau,
          dueDate: y.HanBoSung,
          respondedAt: y.NgayPhanHoi,
          responseContent: y.NoiDungPhanHoi,
          responseStatus: y.TrangThaiPhanHoi,
        })),
      },
      'Lấy danh sách chứng từ và yêu cầu bổ sung thành công.'
    );
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/v1/lc-applications/:applicationId/documents
 */
router.post(
  '/lc-applications/:applicationId/documents',
  requireActors(ACTOR_CODES.CUSTOMER),
  requirePermissions(PERMISSIONS.DOC_UPLOAD_OWN),
  async (req, res, next) => {
    let raw;
    try {
      raw = await findOne('HOSOLC', { MaHoSoLC: req.params.applicationId });
      assertCanAccessApplication(req.user, raw);
      if (!['TT01', 'TT04'].includes(raw.MaTrangThai)) {
        throw new AppError({
          httpStatus: 409,
          code: 'CONFLICT',
          message: 'Chỉ được tải thêm chứng từ khi hồ sơ ở trạng thái Nháp hoặc Yêu cầu bổ sung.',
        });
      }
    } catch (err) {
      return next(err);
    }

    upload.single('file')(req, res, async (uploadErr) => {
      if (uploadErr) return next(uploadErr);

      try {
        const file = req.file;
        const documentTypeId = String(req.body.documentTypeId || '').trim();
        const documentNumber = String(req.body.documentNumber || '').trim();
        const documentName = String(req.body.documentName || '').trim();
        const note = String(req.body.note || '').trim();

        const details = [];
        const docType = documentTypeId ? await findOne('LOAICHUNGTU', { MaLoaiChungTu: documentTypeId }) : null;
        if (!documentTypeId || !docType) {
          details.push({ field: 'documentTypeId', code: 'REQUIRED', message: 'Vui lòng chọn loại chứng từ.' });
        }
        if (!documentNumber) {
          details.push({ field: 'documentNumber', code: 'REQUIRED', message: 'Số hiệu chứng từ không được để trống.' });
        }
        if (!documentName) {
          details.push({ field: 'documentName', code: 'REQUIRED', message: 'Tên chứng từ không được để trống.' });
        }
        if (!file) {
          details.push({ field: 'file', code: 'REQUIRED', message: 'Vui lòng chọn tệp chứng từ để tải lên.' });
        }

        if (details.length > 0) {
          throw new AppError({
            httpStatus: 422,
            code: 'VALIDATION_ERROR',
            message: 'Thông tin chứng từ chưa hợp lệ.',
            details,
          });
        }

        const existingSameType = await findAll('CHUNGTU', {
          where: { MaHoSoLC: raw.MaHoSoLC, MaLoaiChungTu: documentTypeId },
        });
        const nextVersion = existingSameType.length + 1;
        const newDocId = await nextSequentialIdAsync('CHUNGTU', 'MaChungTu', 'CT', 3);
        const nowIso = new Date().toISOString();

        const storagePath = await saveUploadedFile({
          applicationId: raw.MaHoSoLC,
          originalName: file.originalname,
          buffer: file.buffer,
          mimeType: file.mimetype,
        });

        await insertRow('CHUNGTU', {
          MaChungTu: newDocId,
          MaHoSoLC: raw.MaHoSoLC,
          MaLoaiChungTu: documentTypeId,
          SoHieuChungTu: documentNumber,
          TenChungTu: documentName,
          TenFile: file.originalname,
          DuongDanLuuTru: storagePath,
          DinhDangFile: file.mimetype || 'application/octet-stream',
          DungLuongFile: file.size,
          PhienBan: nextVersion,
          TrangThaiKiemTra: 'CHO_KIEM_TRA',
          KetQuaKiemTra: null,
          GhiChu: note || null,
          NgayTaiLen: nowIso,
        });

        return sendSuccess(
          res,
          {
            documentId: newDocId,
            requestId: raw.MaHoSoLC,
            documentTypeId,
            fileName: file.originalname,
            storagePath,
            mimeType: file.mimetype || 'application/octet-stream',
            fileSize: file.size,
            version: nextVersion,
            uploadedAt: nowIso,
            checkStatus: 'CHO_KIEM_TRA',
          },
          'Tải lên chứng từ thành công.',
          null,
          201
        );
      } catch (err) {
        next(err);
      }
    });
  }
);

/**
 * GET /api/v1/documents/:documentId/download
 */
router.get('/documents/:documentId/download', async (req, res, next) => {
  try {
    const doc = await findOne('CHUNGTU', { MaChungTu: req.params.documentId });
    if (!doc) {
      throw new AppError({ httpStatus: 404, code: 'NOT_FOUND', message: 'Không tìm thấy chứng từ.' });
    }
    const application = await findOne('HOSOLC', { MaHoSoLC: doc.MaHoSoLC });
    assertCanAccessApplication(req.user, application);

    const fileBuffer = await readUploadedFileBuffer(doc.DuongDanLuuTru);
    if (!fileBuffer) {
      throw new AppError({
        httpStatus: 404,
        code: 'FILE_NOT_AVAILABLE',
        message: 'Tệp mẫu seed chỉ chứa metadata; các chứng từ do người dùng tải lên mới có file vật lý để tải xuống.',
      });
    }

    res.setHeader('Content-Type', doc.DinhDangFile || 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(doc.TenFile)}"`);
    return res.send(fileBuffer);
  } catch (err) {
    next(err);
  }
});

/**
 * PATCH /api/v1/documents/:documentId/check-result
 */
router.patch(
  '/documents/:documentId/check-result',
  requireActors(ACTOR_CODES.TRADE_OPS),
  requirePermissions(PERMISSIONS.DOC_CHECK),
  async (req, res, next) => {
    try {
      const doc = await findOne('CHUNGTU', { MaChungTu: req.params.documentId });
      if (!doc) {
        throw new AppError({ httpStatus: 404, code: 'NOT_FOUND', message: 'Không tìm thấy chứng từ.' });
      }
      const application = await findOne('HOSOLC', { MaHoSoLC: doc.MaHoSoLC });
      if (!application || application.MaTrangThai !== 'TT03') {
        throw new AppError({
          httpStatus: 409,
          code: 'CONFLICT',
          message: 'Hồ sơ không ở bước kiểm tra chứng từ.',
        });
      }

      const { checkStatus, checkResult, note = '' } = req.body || {};
      if (!['HOP_LE', 'KHONG_HOP_LE', 'CAN_BO_SUNG'].includes(checkStatus) || !String(checkResult || '').trim()) {
        throw new AppError({
          httpStatus: 422,
          code: 'VALIDATION_ERROR',
          message: 'Kết quả kiểm tra chưa hợp lệ.',
          details: [{ field: 'checkResult', code: 'REQUIRED', message: 'Hãy nhập kết quả kiểm tra chứng từ.' }],
        });
      }

      const nowIso = new Date().toISOString();
      const historyId = await nextSequentialIdAsync('LICHSUXULY', 'MaLichSu', 'LS', 3);

      const [updated] = await updateRows(
        'CHUNGTU',
        { MaChungTu: doc.MaChungTu },
        {
          TrangThaiKiemTra: checkStatus,
          KetQuaKiemTra: String(checkResult).trim(),
          GhiChu: String(note).trim() || null,
        }
      );

      await insertRow('LICHSUXULY', {
        MaLichSu: historyId,
        MaHoSoLC: application.MaHoSoLC,
        MaNV: req.user.entityId,
        MaKHDN: null,
        MaTrangThaiCu: application.MaTrangThai,
        MaTrangThaiMoi: application.MaTrangThai,
        HanhDong: 'KIEM_TRA_CHUNG_TU',
        NoiDung: `Cập nhật kiểm tra ${doc.TenChungTu}: ${String(checkResult).trim()}`,
        ThoiGian: nowIso,
      });

      return sendSuccess(
        res,
        {
          maChungTu: updated.MaChungTu,
          maHoSoLC: updated.MaHoSoLC,
          trangThaiKiemTra: updated.TrangThaiKiemTra,
          ketQuaKiemTra: updated.KetQuaKiemTra,
          ghiChu: updated.GhiChu,
        },
        'Cập nhật kết quả kiểm tra chứng từ thành công.'
      );
    } catch (err) {
      next(err);
    }
  }
);

/**
 * POST /api/v1/lc-applications/:applicationId/supplement-requests
 */
router.post(
  '/lc-applications/:applicationId/supplement-requests',
  requireActors(ACTOR_CODES.TRADE_OPS),
  requirePermissions(PERMISSIONS.SUPPLEMENT_CREATE),
  async (req, res, next) => {
    try {
      const application = await findOne('HOSOLC', { MaHoSoLC: req.params.applicationId });
      if (!application) {
        throw new AppError({ httpStatus: 404, code: 'NOT_FOUND', message: 'Không tìm thấy hồ sơ mở L/C.' });
      }
      if (application.MaTrangThai !== 'TT03') {
        throw new AppError({
          httpStatus: 409,
          code: 'CONFLICT',
          message: 'Chỉ có thể yêu cầu bổ sung khi đang kiểm tra hồ sơ.',
        });
      }

      const { content, dueDate } = req.body || {};
      const cleanContent = String(content || '').trim();
      if (cleanContent.length < 10 || !dueDate) {
        throw new AppError({
          httpStatus: 422,
          code: 'VALIDATION_ERROR',
          message: 'Thông tin yêu cầu bổ sung chưa hợp lệ.',
          details: [
            ...(cleanContent.length < 10
              ? [{ field: 'content', code: 'MIN_LENGTH', message: 'Nội dung cần tối thiểu 10 ký tự.' }]
              : []),
            ...(!dueDate ? [{ field: 'dueDate', code: 'REQUIRED', message: 'Vui lòng chọn hạn bổ sung.' }] : []),
          ],
        });
      }

      const nowIso = new Date().toISOString();
      const supId = await nextSequentialIdAsync('YEUCAUBOSUNG', 'MaYeuCauBS', 'YCBS', 3);
      const historyId = await nextSequentialIdAsync('LICHSUXULY', 'MaLichSu', 'LS', 3);

      await insertRow('YEUCAUBOSUNG', {
        MaYeuCauBS: supId,
        MaHoSoLC: application.MaHoSoLC,
        MaNV: req.user.entityId,
        NgayYeuCau: nowIso,
        NoiDungYeuCau: cleanContent,
        HanBoSung: dueDate,
        NgayPhanHoi: null,
        NoiDungPhanHoi: null,
        TrangThaiPhanHoi: 'CHO_BO_SUNG',
      });
      await updateRows('HOSOLC', { MaHoSoLC: application.MaHoSoLC }, { MaTrangThai: 'TT04' });
      await insertRow('LICHSUXULY', {
        MaLichSu: historyId,
        MaHoSoLC: application.MaHoSoLC,
        MaNV: req.user.entityId,
        MaKHDN: null,
        MaTrangThaiCu: 'TT03',
        MaTrangThaiMoi: 'TT04',
        HanhDong: 'YEU_CAU_BO_SUNG',
        NoiDung: cleanContent,
        ThoiGian: nowIso,
      });

      return sendSuccess(
        res,
        {
          maYeuCauBS: supId,
          maHoSoLC: application.MaHoSoLC,
          maNV: req.user.entityId,
          ngayYeuCau: nowIso,
          noiDungYeuCau: cleanContent,
          hanBoSung: dueDate,
          trangThaiPhanHoi: 'CHO_BO_SUNG',
        },
        'Tạo yêu cầu bổ sung hồ sơ thành công.',
        null,
        201
      );
    } catch (err) {
      next(err);
    }
  }
);

/**
 * POST /api/v1/supplement-requests/:supplementId/respond
 */
router.post(
  '/supplement-requests/:supplementId/respond',
  requireActors(ACTOR_CODES.CUSTOMER),
  requirePermissions(PERMISSIONS.SUPPLEMENT_RESPOND_OWN),
  async (req, res, next) => {
    try {
      const sup = await findOne('YEUCAUBOSUNG', { MaYeuCauBS: req.params.supplementId });
      if (!sup) {
        throw new AppError({ httpStatus: 404, code: 'NOT_FOUND', message: 'Không tìm thấy yêu cầu bổ sung.' });
      }
      const application = await findOne('HOSOLC', { MaHoSoLC: sup.MaHoSoLC });
      assertCanAccessApplication(req.user, application);

      if (sup.TrangThaiPhanHoi === 'DA_PHAN_HOI') {
        throw new AppError({
          httpStatus: 409,
          code: 'CONFLICT',
          message: 'Yêu cầu bổ sung này đã được phản hồi trước đó.',
        });
      }

      const clean = String(req.body?.responseContent || '').trim();
      if (clean.length < 10) {
        throw new AppError({
          httpStatus: 422,
          code: 'VALIDATION_ERROR',
          message: 'Nội dung giải trình bổ sung chưa đầy đủ.',
          details: [
            {
              field: 'responseContent',
              code: 'MIN_LENGTH',
              message: 'Vui lòng nhập nội dung phản hồi tối thiểu 10 ký tự.',
            },
          ],
        });
      }

      const nowIso = new Date().toISOString();
      const newStatus = application.MaTrangThai === 'TT04' ? 'TT03' : application.MaTrangThai;
      const historyId = await nextSequentialIdAsync('LICHSUXULY', 'MaLichSu', 'LS', 3);

      await updateRows(
        'YEUCAUBOSUNG',
        { MaYeuCauBS: sup.MaYeuCauBS },
        { NgayPhanHoi: nowIso, NoiDungPhanHoi: clean, TrangThaiPhanHoi: 'DA_PHAN_HOI' }
      );
      if (newStatus !== application.MaTrangThai) {
        await updateRows('HOSOLC', { MaHoSoLC: application.MaHoSoLC }, { MaTrangThai: newStatus });
      }
      await insertRow('LICHSUXULY', {
        MaLichSu: historyId,
        MaHoSoLC: application.MaHoSoLC,
        MaNV: null,
        MaKHDN: req.user.entityId,
        MaTrangThaiCu: application.MaTrangThai,
        MaTrangThaiMoi: newStatus,
        HanhDong: 'PHAN_HOI_BO_SUNG',
        NoiDung: `Khách hàng gửi phản hồi bổ sung (${sup.MaYeuCauBS}): ${clean}`,
        ThoiGian: nowIso,
      });

      return sendSuccess(
        res,
        {
          supplementId: sup.MaYeuCauBS,
          requestId: application.MaHoSoLC,
          responseStatus: 'DA_PHAN_HOI',
          respondedAt: nowIso,
          newRequestStatusId: newStatus,
        },
        'Gửi phản hồi bổ sung hồ sơ thành công.'
      );
    } catch (err) {
      next(err);
    }
  }
);

/**
 * POST /api/v1/lc-applications/:applicationId/complete-document-check
 */
router.post(
  '/lc-applications/:applicationId/complete-document-check',
  requireActors(ACTOR_CODES.TRADE_OPS),
  requirePermissions(PERMISSIONS.DOC_CHECK),
  async (req, res, next) => {
    try {
      const application = await findOne('HOSOLC', { MaHoSoLC: req.params.applicationId });
      if (!application) {
        throw new AppError({ httpStatus: 404, code: 'NOT_FOUND', message: 'Không tìm thấy hồ sơ mở L/C.' });
      }
      if (application.MaTrangThai !== 'TT03') {
        throw new AppError({
          httpStatus: 409,
          code: 'CONFLICT',
          message: 'Hồ sơ không ở bước kiểm tra chứng từ.',
        });
      }

      const [documents, requiredTypes] = await Promise.all([
        findAll('CHUNGTU', { where: { MaHoSoLC: application.MaHoSoLC } }),
        findAll('LOAICHUNGTU'),
      ]);
      const mandatory = requiredTypes.filter((t) => Boolean(t.BatBuoc));
      const missing = mandatory.filter((t) => !documents.some((d) => d.MaLoaiChungTu === t.MaLoaiChungTu));
      const unresolved = documents.filter((d) => d.TrangThaiKiemTra !== 'HOP_LE');

      if (missing.length || unresolved.length) {
        throw new AppError({
          httpStatus: 409,
          code: 'BUSINESS_RULE_VIOLATION',
          message: 'Chưa thể hoàn tất kiểm tra: còn chứng từ bắt buộc thiếu hoặc chưa đạt.',
        });
      }

      const { conclusion = 'HOP_LE', note = '' } = req.body || {};
      const nowIso = new Date().toISOString();
      const historyId = await nextSequentialIdAsync('LICHSUXULY', 'MaLichSu', 'LS', 3);

      await updateRows('HOSOLC', { MaHoSoLC: application.MaHoSoLC }, { MaTrangThai: 'TT05' });
      await insertRow('LICHSUXULY', {
        MaLichSu: historyId,
        MaHoSoLC: application.MaHoSoLC,
        MaNV: req.user.entityId,
        MaKHDN: null,
        MaTrangThaiCu: 'TT03',
        MaTrangThaiMoi: 'TT05',
        HanhDong: 'HOAN_TAT_KIEM_TRA_CHUNG_TU',
        NoiDung: `${String(conclusion).trim()}${String(note).trim() ? ` — ${String(note).trim()}` : ''}`,
        ThoiGian: nowIso,
      });

      return sendSuccess(
        res,
        { requestId: application.MaHoSoLC, statusId: 'TT05' },
        'Hoàn tất kiểm tra hồ sơ thành công.'
      );
    } catch (err) {
      next(err);
    }
  }
);

export default router;
