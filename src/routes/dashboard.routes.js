import express from 'express';
import { ACTOR_CODES } from '../config/permissions.js';
import { findAll, findOne } from '../database/store.js';
import { authenticate, requireActors } from '../middlewares/auth.middleware.js';
import { loadLcLookupMaps, mapLcRecordWithMaps, toCamelRows } from '../utils/mappers.js';
import { sendSuccess } from '../utils/response.js';

const router = express.Router();

router.use(authenticate);

function paginateAndFilter(items, { search = '', statusId = 'ALL', page = 1, pageSize = 5 } = {}) {
  const safePageSize = Math.min(100, Math.max(1, Number(pageSize) || 5));
  const normalizedSearch = String(search || '').trim().toLowerCase();

  const filtered = items.filter((row) => {
    const matchStatus = !statusId || statusId === 'ALL' || row.statusId === statusId;
    if (!matchStatus) return false;
    if (!normalizedSearch) return true;
    const haystack = [
      row.requestId,
      row.customerName,
      row.beneficiaryName,
      row.contractNumber,
      row.goodsDescription,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return haystack.includes(normalizedSearch);
  });

  const totalItems = filtered.length;
  const totalPages = totalItems === 0 ? 0 : Math.ceil(totalItems / safePageSize);
  const safePage = totalPages === 0 ? 1 : Math.min(Math.max(1, Number(page) || 1), totalPages);
  const start = (safePage - 1) * safePageSize;

  return {
    items: filtered.slice(start, start + safePageSize),
    meta: {
      page: safePage,
      pageSize: safePageSize,
      totalItems,
      totalPages,
    },
  };
}

/**
 * KH-DASH-01: GET /api/v1/customer/dashboard
 */
router.get('/customer/dashboard', requireActors(ACTOR_CODES.CUSTOMER), async (req, res, next) => {
  try {
    const { search = '', statusId = 'ALL', page = 1, pageSize = 5 } = req.query;
    const customerId = req.user.entityId;

    const [customer, customerLimits, rawRecords, maps, allSupplements] = await Promise.all([
      findOne('KHACHHANGDN', { MaKHDN: customerId }),
      findAll('HANMUC', { where: { MaKHDN: customerId }, orderBy: { column: 'MaHanMuc', ascending: true } }),
      findAll('HOSOLC', { where: { MaKHDN: customerId }, orderBy: { column: 'NgayTao', ascending: false } }),
      loadLcLookupMaps(),
      findAll('YEUCAUBOSUNG', { where: { TrangThaiPhanHoi: 'CHO_BO_SUNG' }, orderBy: { column: 'NgayYeuCau', ascending: false } }),
    ]);

    const ownRecords = rawRecords.map((r) => mapLcRecordWithMaps(r, maps));
    const ownIds = new Set(ownRecords.map((r) => r.requestId));
    const statuses = toCamelRows(Array.from(maps.statusMap.values()));

    const activeLimit = customerLimits[0] || null;
    const limitCurrency = activeLimit ? activeLimit.LoaiTien : 'USD';
    const totalUsed = ownRecords
      .filter((r) => !['TT01', 'TT09'].includes(r.statusId) && r.currency === limitCurrency)
      .reduce((sum, r) => sum + Number(r.requestedAmount || 0), 0);

    const kpis = {
      totalRequests: ownRecords.length,
      inProgressCount: ownRecords.filter((r) => ['TT02', 'TT03', 'TT05', 'TT06', 'TT07'].includes(r.statusId)).length,
      supplementRequiredCount: ownRecords.filter((r) => r.statusId === 'TT04').length,
      issuedCount: ownRecords.filter((r) => r.statusId === 'TT08').length,
      creditLimitTotal: activeLimit ? Number(activeLimit.SoTienHanMuc) : 0,
      creditLimitRemaining: activeLimit ? Math.max(0, Number(activeLimit.SoTienHanMuc) - totalUsed) : 0,
      creditLimitCurrency: limitCurrency,
    };

    const pendingSupplements = toCamelRows(allSupplements.filter((y) => ownIds.has(y.MaHoSoLC)));
    const table = paginateAndFilter(ownRecords, { search, statusId, page, pageSize });

    return sendSuccess(
      res,
      {
        customer: {
          customerId: customer.MaKHDN,
          companyName: customer.TenDoanhNghiep,
          taxCode: customer.MaSoThue,
          representativeName: customer.HoTenNguoiDaiDien,
        },
        kpis,
        pendingSupplements,
        statuses,
        items: table.items,
      },
      'Lấy dữ liệu tổng quan Khách hàng doanh nghiệp thành công.',
      table.meta
    );
  } catch (err) {
    next(err);
  }
});

/**
 * TO-DASH-01: GET /api/v1/trade-ops/dashboard
 */
router.get('/trade-ops/dashboard', requireActors(ACTOR_CODES.TRADE_OPS), async (req, res, next) => {
  try {
    const { search = '', statusId = 'ALL', page = 1, pageSize = 5 } = req.query;
    const [rawRecords, maps] = await Promise.all([
      findAll('HOSOLC', { orderBy: { column: 'NgayTao', ascending: false } }),
      loadLcLookupMaps(),
    ]);

    const allRecords = rawRecords
      .filter((h) => h.MaTrangThai !== 'TT01')
      .map((h) => mapLcRecordWithMaps(h, maps));
    const statuses = toCamelRows(Array.from(maps.statusMap.values()).filter((s) => s.MaTrangThai !== 'TT01'));

    const kpis = {
      waitingIntakeCount: allRecords.filter((r) => r.statusId === 'TT02').length,
      checkingDocsCount: allRecords.filter((r) => r.statusId === 'TT03').length,
      supplementWaitingCount: allRecords.filter((r) => r.statusId === 'TT04').length,
      readyToIssueCount: allRecords.filter((r) => r.statusId === 'TT07').length,
      issuedCount: allRecords.filter((r) => r.statusId === 'TT08').length,
    };

    const table = paginateAndFilter(allRecords, { search, statusId, page, pageSize });
    return sendSuccess(res, { kpis, statuses, items: table.items }, 'Lấy dữ liệu tổng quan Trade Ops thành công.', table.meta);
  } catch (err) {
    next(err);
  }
});

/**
 * TD-DASH-01: GET /api/v1/credit/dashboard
 */
router.get('/credit/dashboard', requireActors(ACTOR_CODES.CREDIT), async (req, res, next) => {
  try {
    const { search = '', statusId = 'ALL', page = 1, pageSize = 5 } = req.query;
    const [rawRecords, limits, maps] = await Promise.all([
      findAll('HOSOLC', {
        where: { MaTrangThai: ['TT05', 'TT06', 'TT07', 'TT09'] },
        orderBy: { column: 'NgayTao', ascending: false },
      }),
      findAll('HANMUC', { orderBy: { column: 'MaHanMuc', ascending: true } }),
      loadLcLookupMaps(),
    ]);

    const creditRecords = rawRecords.map((h) => mapLcRecordWithMaps(h, maps));
    const kpis = {
      pendingAppraisalCount: creditRecords.filter((r) => r.statusId === 'TT05').length,
      submittedForApprovalCount: creditRecords.filter((r) => r.statusId === 'TT06').length,
      approvedCount: creditRecords.filter((r) => r.statusId === 'TT07').length,
      activeLimitsCount: limits.filter((h) => h.TrangThaiHanMuc === 'CON_HIEU_LUC').length,
      expiringLimitsCount: limits.filter((h) => h.TrangThaiHanMuc === 'SAP_HET_HAN').length,
    };

    const table = paginateAndFilter(creditRecords, { search, statusId, page, pageSize });
    return sendSuccess(
      res,
      {
        kpis,
        creditLimits: limits.map((h) => ({
          creditLimitId: h.MaHanMuc,
          customerId: h.MaKHDN,
          customerName: maps.customerMap.get(h.MaKHDN)?.TenDoanhNghiep || h.MaKHDN,
          amount: Number(h.SoTienHanMuc),
          currency: h.LoaiTien,
          validFrom: h.NgayHieuLuc,
          validTo: h.NgayHetHan,
          depositCondition: h.DieuKienKyQuy,
          status: h.TrangThaiHanMuc,
        })),
        statuses: toCamelRows(
          Array.from(maps.statusMap.values()).filter((s) => ['TT05', 'TT06', 'TT07', 'TT09'].includes(s.MaTrangThai))
        ),
        items: table.items,
      },
      'Lấy dữ liệu tổng quan Tín dụng thành công.',
      table.meta
    );
  } catch (err) {
    next(err);
  }
});

/**
 * QL-DASH-01: GET /api/v1/manager/dashboard
 */
router.get('/manager/dashboard', requireActors(ACTOR_CODES.MANAGER), async (req, res, next) => {
  try {
    const { search = '', statusId = 'ALL', page = 1, pageSize = 5 } = req.query;
    const [rawRecords, allApprovals, maps] = await Promise.all([
      findAll('HOSOLC', {
        where: { MaTrangThai: ['TT06', 'TT07', 'TT08', 'TT09'] },
        orderBy: { column: 'NgayTao', ascending: false },
      }),
      findAll('PHEDUYET', { orderBy: { column: 'LanPheDuyet', ascending: false } }),
      loadLcLookupMaps(),
    ]);

    const managerRecords = rawRecords.map((row) => {
      const enriched = mapLcRecordWithMaps(row, maps);
      const approval = allApprovals.find((p) => p.MaHoSoLC === row.MaHoSoLC);
      return {
        ...enriched,
        approvalId: approval ? approval.MaPheDuyet : null,
        approvalRound: approval ? approval.LanPheDuyet : 1,
        approvalResult: approval ? approval.KetQua : 'CHO_XU_LY',
        approvalOpinion: approval ? approval.YKien : 'Chờ Ban phê duyệt xem xét.',
      };
    });

    const kpis = {
      pendingApprovalCount: managerRecords.filter((r) => r.statusId === 'TT06').length,
      approvedAwaitingIssueCount: managerRecords.filter((r) => r.statusId === 'TT07').length,
      issuedTotalCount: managerRecords.filter((r) => r.statusId === 'TT08').length,
      rejectedCount: managerRecords.filter((r) => r.statusId === 'TT09').length,
      pendingVolumeUsd: managerRecords
        .filter((r) => r.statusId === 'TT06' && r.currency === 'USD')
        .reduce((sum, r) => sum + Number(r.requestedAmount || 0), 0),
    };

    const table = paginateAndFilter(managerRecords, { search, statusId, page, pageSize });
    return sendSuccess(
      res,
      {
        kpis,
        statuses: toCamelRows(
          Array.from(maps.statusMap.values()).filter((s) => ['TT06', 'TT07', 'TT08', 'TT09'].includes(s.MaTrangThai))
        ),
        items: table.items,
      },
      'Lấy dữ liệu tổng quan Cấp quản lý thành công.',
      table.meta
    );
  } catch (err) {
    next(err);
  }
});

/**
 * QT-DASH-01: GET /api/v1/admin/dashboard
 */
router.get('/admin/dashboard', requireActors(ACTOR_CODES.ADMIN), async (req, res, next) => {
  try {
    const { search = '', page = 1, pageSize = 5 } = req.query;
    const safePageSize = Math.min(100, Math.max(1, Number(pageSize) || 5));

    const [departments, roles, logsRows, maps] = await Promise.all([
      findAll('BOPHAN', { orderBy: { column: 'MaBoPhan', ascending: true } }),
      findAll('VAITRO', { orderBy: { column: 'MaVaiTro', ascending: true } }),
      findAll('LICHSUXULY', { orderBy: { column: 'ThoiGian', ascending: false } }),
      loadLcLookupMaps(),
    ]);

    const logs = logsRows.map((log) => {
      const staff = log.MaNV ? maps.employeeMap.get(log.MaNV) : null;
      const cust = log.MaKHDN ? maps.customerMap.get(log.MaKHDN) : null;
      const oldSt = log.MaTrangThaiCu ? maps.statusMap.get(log.MaTrangThaiCu) : null;
      const newSt = maps.statusMap.get(log.MaTrangThaiMoi);

      return {
        historyId: log.MaLichSu,
        requestId: log.MaHoSoLC,
        actorDisplay: staff
          ? `${staff.HoTen} (${staff.MaNV})`
          : cust
            ? `${cust.TenDoanhNghiep} (${cust.MaKHDN})`
            : 'Hệ thống',
        oldStatusId: log.MaTrangThaiCu,
        oldStatusName: oldSt ? oldSt.TenTrangThai : '—',
        newStatusId: log.MaTrangThaiMoi,
        newStatusName: newSt ? newSt.TenTrangThai : log.MaTrangThaiMoi,
        action: log.HanhDong,
        content: log.NoiDung,
        timestamp: log.ThoiGian,
      };
    });

    const normalizedSearch = String(search || '').trim().toLowerCase();
    const filteredLogs = normalizedSearch
      ? logs.filter((l) =>
          `${l.historyId} ${l.requestId} ${l.actorDisplay} ${l.action} ${l.content}`
            .toLowerCase()
            .includes(normalizedSearch)
        )
      : logs;

    const totalItems = filteredLogs.length;
    const totalPages = totalItems === 0 ? 0 : Math.ceil(totalItems / safePageSize);
    const safePage = totalPages === 0 ? 1 : Math.min(Math.max(1, Number(page) || 1), totalPages);
    const start = (safePage - 1) * safePageSize;

    return sendSuccess(
      res,
      {
        kpis: {
          departmentCount: departments.length,
          roleCount: roles.length,
          staffCount: maps.employeeMap.size,
          corporateCustomerCount: maps.customerMap.size,
          lcTypeCount: maps.lcTypeMap.size,
          statusCount: maps.statusMap.size,
        },
        departments: toCamelRows(departments),
        roles: toCamelRows(roles),
        items: filteredLogs.slice(start, start + safePageSize),
      },
      'Lấy dữ liệu tổng quan Quản trị hệ thống thành công.',
      {
        page: safePage,
        pageSize: safePageSize,
        totalItems,
        totalPages,
      }
    );
  } catch (err) {
    next(err);
  }
});

export default router;
