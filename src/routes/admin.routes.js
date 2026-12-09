import express from 'express';
import { ENV } from '../config/env.js';
import { ACTOR_CODES, ACTOR_VISIBLE_STATUSES, PERMISSIONS } from '../config/permissions.js';
import {
  findAll,
  findOne,
  insertRow,
  nextSequentialIdAsync,
  updateRows,
  upsertRow,
} from '../database/store.js';
import { authenticate, requireActors, requirePermissions } from '../middlewares/auth.middleware.js';
import { enrichApplication, loadLcLookupMaps, toCamelRow, toCamelRows } from '../utils/mappers.js';
import { AppError, sendSuccess } from '../utils/response.js';

const router = express.Router();

router.use(authenticate);

const RESOURCE_CONFIG = {
  employees: {
    table: 'NHANVIEN',
    pk: 'MaNV',
    prefix: 'NV',
    pad: 3,
    statusCol: 'TrangThaiLamViec',
    allowedCols: ['MaBoPhan', 'MaVaiTro', 'HoTen', 'NgaySinh', 'GioiTinh', 'SoDienThoai', 'Email', 'DiaChi', 'NgayVaoLam', 'TrangThaiLamViec'],
    required: [['hoTen', 'Họ tên'], ['email', 'Email'], ['maBoPhan', 'Bộ phận'], ['maVaiTro', 'Vai trò']],
  },
  departments: {
    table: 'BOPHAN',
    pk: 'MaBoPhan',
    prefix: 'BP',
    pad: 2,
    statusCol: 'TrangThai',
    allowedCols: ['TenBoPhan', 'MoTa', 'TrangThai'],
    required: [['tenBoPhan', 'Tên bộ phận']],
  },
  roles: {
    table: 'VAITRO',
    pk: 'MaVaiTro',
    prefix: 'VT',
    pad: 2,
    statusCol: 'TrangThai',
    allowedCols: ['TenVaiTro', 'MoTa', 'QuyenHan', 'TrangThai'],
    required: [['tenVaiTro', 'Tên vai trò']],
  },
  'document-types': {
    table: 'LOAICHUNGTU',
    pk: 'MaLoaiChungTu',
    prefix: 'LCT',
    pad: 2,
    statusCol: null,
    allowedCols: ['TenLoaiChungTu', 'NhomChungTu', 'MoTa', 'BatBuoc', 'DieuKienApDung'],
    required: [['tenLoaiChungTu', 'Tên loại chứng từ'], ['nhomChungTu', 'Nhóm chứng từ']],
  },
  statuses: {
    table: 'TRANGTHAI',
    pk: 'MaTrangThai',
    prefix: 'TT',
    pad: 2,
    statusCol: null,
    allowedCols: ['TenTrangThai', 'MoTa', 'ThuTu', 'NhomTrangThai', 'LaTrangThaiKetThuc'],
    required: [['tenTrangThai', 'Tên trạng thái'], ['nhomTrangThai', 'Nhóm trạng thái']],
  },
  'lc-types': {
    table: 'LOAILC',
    pk: 'MaLoaiLC',
    prefix: 'LC',
    pad: 2,
    statusCol: null,
    allowedCols: ['TenLoaiLC', 'MoTa'],
    required: [['tenLoaiLC', 'Tên loại L/C']],
  },
  customers: {
    table: 'KHACHHANGDN',
    pk: 'MaKHDN',
    prefix: 'KHDN',
    pad: 3,
    statusCol: 'TrangThai',
    allowedCols: ['TenDoanhNghiep', 'MaSoThue', 'SoGiayPhepThanhLap', 'SoGiayDKKD', 'NgayCapDKKD', 'NoiCapDKKD', 'DiaChiTruSo', 'QuocGia', 'SoDienThoai', 'Email', 'HoTenNguoiDaiDien', 'ChucVuNguoiDaiDien', 'TrangThai', 'NgayTao'],
    required: [['tenDoanhNghiep', 'Tên doanh nghiệp'], ['maSoThue', 'Mã số thuế'], ['email', 'Email']],
  },
  beneficiaries: {
    table: 'BENTHUHUONG',
    pk: 'MaBTH',
    prefix: 'BTH',
    pad: 3,
    statusCol: null,
    allowedCols: ['TenBenThuHuong', 'DiaChi', 'QuocGia', 'SoTaiKhoan', 'TenNganHangThuHuong', 'MaSWIFTNganHang'],
    required: [['tenBenThuHuong', 'Tên bên thụ hưởng'], ['quocGia', 'Quốc gia']],
  },
  banks: {
    table: 'NGANHANGLIENQUAN',
    pk: 'MaNganHang',
    prefix: 'NH',
    pad: 3,
    statusCol: null,
    allowedCols: ['TenNganHang', 'MaSWIFT', 'TenChiNhanh', 'DiaChi', 'QuocGia', 'SoDienThoai', 'Email'],
    required: [['tenNganHang', 'Tên ngân hàng'], ['maSWIFT', 'Mã SWIFT']],
  },
  'credit-limits': {
    table: 'HANMUC',
    pk: 'MaHanMuc',
    prefix: 'HM',
    pad: 3,
    statusCol: 'TrangThaiHanMuc',
    allowedCols: ['MaKHDN', 'SoTienHanMuc', 'LoaiTien', 'NgayHieuLuc', 'NgayHetHan', 'DieuKienKyQuy', 'TrangThaiHanMuc'],
    required: [['maKHDN', 'Khách hàng'], ['soTienHanMuc', 'Số tiền hạn mức'], ['loaiTien', 'Loại tiền']],
  },
};

function pascalToCamel(col) {
  const mapped = {
    MaBoPhan: 'maBoPhan',
    MaVaiTro: 'maVaiTro',
    MaNV: 'maNV',
    MaKHDN: 'maKHDN',
    MaBTH: 'maBTH',
    MaNganHang: 'maNganHang',
    MaLoaiLC: 'maLoaiLC',
    MaTrangThai: 'maTrangThai',
    MaLoaiChungTu: 'maLoaiChungTu',
    MaHanMuc: 'maHanMuc',
    MaSoThue: 'maSoThue',
    MaSWIFT: 'maSWIFT',
    MaSWIFTNganHang: 'maSWIFTNganHang',
  };
  return mapped[col] || `${col[0].toLowerCase()}${col.slice(1)}`;
}

async function validateAdminPayload(resourceSlug, input, existingId = null) {
  const cfg = RESOURCE_CONFIG[resourceSlug];
  const errors = cfg.required
    .filter(([field]) => input[field] === undefined || input[field] === null || String(input[field]).trim() === '')
    .map(([field, label]) => ({ field, code: 'REQUIRED', message: `${label} không được để trống.` }));

  if ((resourceSlug === 'employees' || resourceSlug === 'customers') && input.email) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(input.email))) {
      errors.push({ field: 'email', code: 'INVALID_FORMAT', message: 'Email không đúng định dạng.' });
    }
  }
  if (resourceSlug === 'employees') {
    if (input.maBoPhan && !(await findOne('BOPHAN', { MaBoPhan: input.maBoPhan }))) {
      errors.push({ field: 'maBoPhan', code: 'INVALID_REFERENCE', message: 'Bộ phận không hợp lệ.' });
    }
    if (input.maVaiTro && !(await findOne('VAITRO', { MaVaiTro: input.maVaiTro }))) {
      errors.push({ field: 'maVaiTro', code: 'INVALID_REFERENCE', message: 'Vai trò không hợp lệ.' });
    }
  }
  if (resourceSlug === 'customers' && input.maSoThue) {
    const dup = await findOne('KHACHHANGDN', { MaSoThue: input.maSoThue });
    if (dup && dup.MaKHDN !== existingId) {
      errors.push({ field: 'maSoThue', code: 'DUPLICATE', message: 'Mã số thuế đã tồn tại trong hệ thống.' });
    }
  }
  if (resourceSlug === 'credit-limits') {
    if (input.maKHDN && !(await findOne('KHACHHANGDN', { MaKHDN: input.maKHDN }))) {
      errors.push({ field: 'maKHDN', code: 'INVALID_REFERENCE', message: 'Khách hàng doanh nghiệp không tồn tại.' });
    }
    if (input.soTienHanMuc !== undefined && Number(input.soTienHanMuc) <= 0) {
      errors.push({ field: 'soTienHanMuc', code: 'MUST_BE_POSITIVE', message: 'Số tiền hạn mức phải lớn hơn 0.' });
    }
  }
  if (errors.length) {
    throw new AppError({ httpStatus: 422, code: 'VALIDATION_ERROR', message: 'Thông tin chưa hợp lệ.', details: errors });
  }
}

router.get('/search/lc-applications', async (req, res, next) => {
  try {
    const { keyword = '', statusId = 'ALL', fromDate = '', toDate = '', page = 1, size = 20 } = req.query;
    const safeSize = Math.min(100, Math.max(1, Number(size) || 20));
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
      if (statusId !== 'ALL' && item.statusId !== statusId) return false;
      const d = (item.submittedAt || item.createdAt || '').slice(0, 10);
      if (fromDate && d < fromDate) return false;
      if (toDate && d > toDate) return false;
      if (!query) return true;
      return [item.requestId, item.customerName, item.beneficiaryName, item.contractNumber, item.letterOfCredit?.soLC]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(query);
    });

    const totalItems = filtered.length;
    const totalPages = totalItems === 0 ? 0 : Math.ceil(totalItems / safeSize);
    const safePage = totalPages === 0 ? 1 : Math.min(Math.max(1, Number(page) || 1), totalPages);
    return sendSuccess(res, filtered.slice((safePage - 1) * safeSize, safePage * safeSize), 'Tra cứu hồ sơ thành công.', {
      page: safePage,
      size: safeSize,
      total: totalItems,
      totalItems,
      totalPages,
    });
  } catch (err) {
    next(err);
  }
});

router.get(
  '/reports',
  requireActors(ACTOR_CODES.MANAGER, ACTOR_CODES.ADMIN),
  requirePermissions(PERMISSIONS.REPORT_VIEW),
  async (req, res, next) => {
    try {
      const { fromDate = '', toDate = '', statusId = 'ALL', lcTypeId = 'ALL', employeeId = 'ALL', currency = 'ALL' } =
        req.query;

      const [allRequests, statuses, employees, allFees, allDeposits, allLetters] = await Promise.all([
        findAll('HOSOLC'),
        findAll('TRANGTHAI', { orderBy: { column: 'ThuTu', ascending: true } }),
        findAll('NHANVIEN', { orderBy: { column: 'MaNV', ascending: true } }),
        findAll('PHIMOLC', { where: { TrangThaiThu: 'DA_THU' } }),
        findAll('KYQUY', { where: { TrangThai: 'DA_THU' } }),
        findAll('THUTINDUNG'),
      ]);

      const requests = allRequests.filter((r) => {
        const d = (r.NgayNop || r.NgayTao || '').slice(0, 10);
        return (
          (!fromDate || d >= fromDate) &&
          (!toDate || d <= toDate) &&
          (statusId === 'ALL' || r.MaTrangThai === statusId) &&
          (lcTypeId === 'ALL' || r.MaLoaiLC === lcTypeId) &&
          (employeeId === 'ALL' || r.MaNVPhuTrach === employeeId)
        );
      });

      const requestIds = new Set(requests.map((r) => r.MaHoSoLC));
      const withinRange = (val) => {
        if (!val) return false;
        const d = String(val).slice(0, 10);
        return (!fromDate || d >= fromDate) && (!toDate || d <= toDate);
      };

      const byStatus = statuses
        .map((s) => ({
          statusId: s.MaTrangThai,
          statusName: s.TenTrangThai,
          count: requests.filter((r) => r.MaTrangThai === s.MaTrangThai).length,
        }))
        .filter((item) => item.count > 0);

      const currencySet = new Set(requests.map((r) => r.LoaiTien));
      allFees
        .filter((f) => requestIds.has(f.MaHoSoLC) && withinRange(f.NgayThu))
        .forEach((f) => currencySet.add(f.LoaiTien));
      allDeposits
        .filter((d) => requestIds.has(d.MaHoSoLC) && withinRange(d.NgayNop))
        .forEach((d) => currencySet.add(d.LoaiTien));

      const currencies = [...currencySet].filter((c) => currency === 'ALL' || c === currency);
      const rangeIssued = allLetters.filter(
        (l) => requestIds.has(l.MaHoSoLC) && (currency === 'ALL' || l.LoaiTien === currency) && withinRange(l.NgayPhatHanh)
      );
      const rangeFees = allFees.filter(
        (f) => requestIds.has(f.MaHoSoLC) && withinRange(f.NgayThu) && (currency === 'ALL' || f.LoaiTien === currency)
      );
      const rangeDeposits = allDeposits.filter(
        (d) => requestIds.has(d.MaHoSoLC) && withinRange(d.NgayNop) && (currency === 'ALL' || d.LoaiTien === currency)
      );

      const amountsByCurrency = currencies.map((curr) => ({
        currency: curr,
        requestedAmount: requests
          .filter((r) => r.LoaiTien === curr)
          .reduce((sum, r) => sum + Number(r.SoTienDeNghi || 0), 0),
        issuedAmount: rangeIssued
          .filter((l) => l.LoaiTien === curr)
          .reduce((sum, l) => sum + Number(l.SoTien || 0), 0),
        feesCollected: rangeFees
          .filter((f) => f.LoaiTien === curr)
          .reduce((sum, f) => sum + Number(f.SoTien || 0), 0),
        depositsCollected: rangeDeposits
          .filter((d) => d.LoaiTien === curr)
          .reduce((sum, d) => sum + Number(d.SoTienKyQuy || 0), 0),
      }));

      return sendSuccess(
        res,
        {
          overview: {
            totalApplications: requests.length,
            issuedCount: requests.filter((r) => r.MaTrangThai === 'TT08').length,
            rejectedCount: requests.filter((r) => r.MaTrangThai === 'TT09').length,
            pendingCount: requests.filter((r) => !['TT08', 'TT09'].includes(r.MaTrangThai)).length,
          },
          byStatus,
          amountsByCurrency,
          staffWorkload: employees.map((staff) => ({
            employeeId: staff.MaNV,
            employeeName: staff.HoTen,
            assignedCount: requests.filter((r) => r.MaNVPhuTrach === staff.MaNV).length,
          })),
        },
        'Lấy dữ liệu báo cáo thành công.'
      );
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/audit-logs',
  requireActors(ACTOR_CODES.ADMIN),
  requirePermissions(PERMISSIONS.AUDIT_VIEW),
  async (req, res, next) => {
    try {
      const keyword = String(req.query.keyword || '').trim().toLowerCase();
      const rows = toCamelRows(
        await findAll('LICHSUXULY', { orderBy: { column: 'ThoiGian', ascending: false } })
      ).filter((item) => {
        if (!keyword) return true;
        return `${item.maHoSoLC} ${item.hanhDong} ${item.noiDung}`.toLowerCase().includes(keyword);
      });
      return sendSuccess(res, rows, 'Lấy nhật ký xử lý thành công.');
    } catch (err) {
      next(err);
    }
  }
);

router.get('/notifications', async (req, res, next) => {
  try {
    const filterType = String(req.query.filterType || 'ALL');
    const [readRows, allLogs, maps] = await Promise.all([
      findAll('THONGBAO_DADOC', { where: { MaTaiKhoan: req.user.accountId } }),
      findAll('LICHSUXULY', { orderBy: { column: 'ThoiGian', ascending: false } }),
      loadLcLookupMaps(),
    ]);
    const readSet = new Set(readRows.map((r) => r.NotificationId));

    let historyRows = allLogs;
    if (req.user.actorCode === ACTOR_CODES.CUSTOMER) {
      const ownApps = await findAll('HOSOLC', { where: { MaKHDN: req.user.entityId } });
      const ownIds = new Set(ownApps.map((a) => a.MaHoSoLC));
      historyRows = allLogs.filter((l) => ownIds.has(l.MaHoSoLC));
    } else {
      const visible = ACTOR_VISIBLE_STATUSES[req.user.actorCode];
      if (Array.isArray(visible)) {
        const allowed = new Set(visible);
        historyRows = allLogs.filter((l) => allowed.has(l.MaTrangThaiMoi));
      }
    }

    let items = historyRows.map((l) => {
      const staff = l.MaNV ? maps.employeeMap.get(l.MaNV) : null;
      const st = maps.statusMap.get(l.MaTrangThaiMoi);
      return {
        id: l.MaLichSu,
        notificationId: l.MaLichSu,
        sourceType: l.MaTrangThaiMoi === 'TT04' ? 'SUPPLEMENT' : 'STATUS_CHANGE',
        requestId: l.MaHoSoLC,
        action: l.HanhDong,
        title: st ? `Cập nhật: ${st.TenTrangThai}` : l.HanhDong,
        content: l.NoiDung,
        actorName: staff?.HoTen || 'Hệ thống / Doanh nghiệp',
        timestamp: l.ThoiGian,
        statusId: l.MaTrangThaiMoi,
        requiresAction: l.MaTrangThaiMoi === 'TT04',
        read: readSet.has(l.MaLichSu),
      };
    });

    if (filterType === 'ACTION_REQUIRED') items = items.filter((i) => i.requiresAction);
    if (filterType === 'STATUS_CHANGE') items = items.filter((i) => i.sourceType === 'STATUS_CHANGE');

    return sendSuccess(
      res,
      {
        summary: {
          total: items.length,
          unreadCount: items.filter((i) => !i.read).length,
          actionRequiredCount: items.filter((i) => i.requiresAction).length,
        },
        items,
      },
      'Lấy danh sách thông báo xử lý thành công.'
    );
  } catch (err) {
    next(err);
  }
});

router.patch('/notifications/:notificationId/read', async (req, res, next) => {
  try {
    await upsertRow(
      'THONGBAO_DADOC',
      {
        MaTaiKhoan: req.user.accountId,
        NotificationId: req.params.notificationId,
        ReadAt: new Date().toISOString(),
      },
      ['MaTaiKhoan', 'NotificationId']
    );
    return sendSuccess(
      res,
      { notificationId: req.params.notificationId, read: true },
      'Đã đánh dấu thông báo đã đọc.'
    );
  } catch (err) {
    next(err);
  }
});

function guardResourceAccess(resourceSlug, method) {
  return (req, _res, next) => {
    if (resourceSlug === 'credit-limits') {
      if (![ACTOR_CODES.CREDIT, ACTOR_CODES.ADMIN].includes(req.user.actorCode)) {
        return next(
          new AppError({
            httpStatus: 403,
            code: 'FORBIDDEN',
            message: 'Chỉ Nhân viên Tín dụng hoặc Quản trị viên mới có quyền thao tác Hạn mức tín dụng.',
          })
        );
      }
      return next();
    }

    if (req.user.actorCode !== ACTOR_CODES.ADMIN) {
      return next(
        new AppError({
          httpStatus: 403,
          code: 'FORBIDDEN',
          message: `Chỉ Quản trị viên mới có quyền ${method === 'GET' ? 'xem' : 'cập nhật'} danh mục này.`,
        })
      );
    }
    return next();
  };
}

for (const [slug, cfg] of Object.entries(RESOURCE_CONFIG)) {
  router.get(`/${slug}`, guardResourceAccess(slug, 'GET'), async (req, res, next) => {
    try {
      const keyword = String(req.query.keyword || '').trim().toLowerCase();
      const status = String(req.query.status || 'ALL');
      const page = Number(req.query.page || 1);
      const size = Math.min(100, Math.max(1, Number(req.query.size || 100)));

      const rows = toCamelRows(await findAll(cfg.table, { orderBy: { column: cfg.pk, ascending: true } }));
      const filtered = rows.filter((record) => {
        if (status !== 'ALL' && cfg.statusCol) {
          const camelStatus = pascalToCamel(cfg.statusCol);
          if (String(record[camelStatus] || '') !== status) return false;
        }
        if (!keyword) return true;
        return Object.values(record)
          .filter((v) => v !== null && v !== undefined)
          .join(' ')
          .toLowerCase()
          .includes(keyword);
      });

      const total = filtered.length;
      const totalPages = Math.ceil(total / size);
      const safePage = totalPages === 0 ? 1 : Math.min(Math.max(1, page), totalPages);
      return sendSuccess(
        res,
        filtered.slice((safePage - 1) * size, safePage * size),
        `Lấy danh sách ${slug} thành công.`,
        { page: safePage, size, total, totalItems: total, totalPages }
      );
    } catch (err) {
      next(err);
    }
  });

  router.post(`/${slug}`, guardResourceAccess(slug, 'POST'), async (req, res, next) => {
    try {
      const input = req.body || {};
      await validateAdminPayload(slug, input, null);
      const newId = await nextSequentialIdAsync(cfg.table, cfg.pk, cfg.prefix, cfg.pad || 3);

      const newRow = { [cfg.pk]: newId };
      for (const col of cfg.allowedCols) {
        const camel = pascalToCamel(col);
        let v = input[camel];
        if (col === 'NgayTao' && !v) v = new Date().toISOString();
        if (col === 'BatBuoc' || col === 'LaTrangThaiKetThuc') {
          v = ENV.DB_DRIVER === 'supabase' ? Boolean(v) : v ? 1 : 0;
        }
        if (col === 'ThuTu') v = Number(v || 0);
        if (col === 'SoTienHanMuc') v = Number(v);
        newRow[col] = v === undefined || v === '' ? null : v;
      }

      const created = await insertRow(cfg.table, newRow);
      return sendSuccess(res, toCamelRow(created), 'Tạo bản ghi thành công.', null, 201);
    } catch (err) {
      next(err);
    }
  });

  router.patch(`/${slug}/:id`, guardResourceAccess(slug, 'PATCH'), async (req, res, next) => {
    try {
      const existingRow = await findOne(cfg.table, { [cfg.pk]: req.params.id });
      if (!existingRow) {
        throw new AppError({ httpStatus: 404, code: 'NOT_FOUND', message: 'Không tìm thấy bản ghi cần cập nhật.' });
      }
      const existingCamel = toCamelRow(existingRow);
      const merged = { ...existingCamel, ...(req.body || {}) };
      await validateAdminPayload(slug, merged, req.params.id);

      const patch = {};
      for (const col of cfg.allowedCols) {
        const camel = pascalToCamel(col);
        if (req.body && camel in req.body) {
          let v = req.body[camel];
          if (col === 'BatBuoc' || col === 'LaTrangThaiKetThuc') {
            v = ENV.DB_DRIVER === 'supabase' ? Boolean(v) : v ? 1 : 0;
          }
          if (col === 'ThuTu') v = Number(v || 0);
          if (col === 'SoTienHanMuc') v = Number(v);
          patch[col] = v === undefined || v === '' ? null : v;
        }
      }

      const updated = Object.keys(patch).length
        ? (await updateRows(cfg.table, { [cfg.pk]: req.params.id }, patch))[0]
        : existingRow;

      return sendSuccess(res, toCamelRow(updated), 'Cập nhật thông tin thành công.');
    } catch (err) {
      next(err);
    }
  });
}

export default router;
