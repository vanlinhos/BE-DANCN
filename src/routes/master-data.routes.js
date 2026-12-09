import express from 'express';
import { ACTOR_CODES } from '../config/permissions.js';
import { findAll, findOne } from '../database/store.js';
import { authenticate, requireActors } from '../middlewares/auth.middleware.js';
import { toCamelRow, toCamelRows } from '../utils/mappers.js';
import { sendSuccess } from '../utils/response.js';

const router = express.Router();

router.use(authenticate);

/**
 * GET /api/v1/master-data/options
 */
router.get('/master-data/options', async (req, res, next) => {
  try {
    const isStaff = req.user.actorCode !== ACTOR_CODES.CUSTOMER;
    const [statusRows, lcTypeRows, docTypeRows, beneficiaryRows, bankRows] = await Promise.all([
      findAll('TRANGTHAI', { orderBy: { column: 'ThuTu', ascending: true } }),
      findAll('LOAILC', { orderBy: { column: 'MaLoaiLC', ascending: true } }),
      findAll('LOAICHUNGTU', { orderBy: { column: 'MaLoaiChungTu', ascending: true } }),
      findAll('BENTHUHUONG', { orderBy: { column: 'MaBTH', ascending: true } }),
      findAll('NGANHANGLIENQUAN', { orderBy: { column: 'MaNganHang', ascending: true } }),
    ]);

    const [employeeRows, departmentRows, roleRows] = isStaff
      ? await Promise.all([
          findAll('NHANVIEN', { orderBy: { column: 'MaNV', ascending: true } }),
          findAll('BOPHAN', { orderBy: { column: 'MaBoPhan', ascending: true } }),
          findAll('VAITRO', { orderBy: { column: 'MaVaiTro', ascending: true } }),
        ])
      : [[], [], []];

    let customerRows = [];
    if (req.user.actorCode === ACTOR_CODES.ADMIN || req.user.actorCode === ACTOR_CODES.CREDIT) {
      customerRows = await findAll('KHACHHANGDN', { orderBy: { column: 'MaKHDN', ascending: true } });
    } else if (req.user.actorCode === ACTOR_CODES.CUSTOMER) {
      customerRows = await findAll('KHACHHANGDN', { where: { MaKHDN: req.user.entityId } });
    }

    return sendSuccess(
      res,
      {
        statuses: toCamelRows(statusRows),
        lcTypes: toCamelRows(lcTypeRows),
        documentTypes: toCamelRows(docTypeRows),
        beneficiaries: toCamelRows(beneficiaryRows),
        banks: toCamelRows(bankRows),
        employees: toCamelRows(employeeRows),
        departments: toCamelRows(departmentRows),
        roles: toCamelRows(roleRows),
        customers: toCamelRows(customerRows),
        currencies: ['USD', 'EUR', 'VND', 'JPY'],
      },
      'Lấy danh mục dùng chung thành công.'
    );
  } catch (err) {
    next(err);
  }
});

router.get('/lc-types', async (_req, res, next) => {
  try {
    const rows = toCamelRows(await findAll('LOAILC', { orderBy: { column: 'MaLoaiLC', ascending: true } }));
    return sendSuccess(res, rows, 'Lấy danh sách loại L/C thành công.');
  } catch (err) {
    next(err);
  }
});

router.get('/statuses', async (_req, res, next) => {
  try {
    const rows = toCamelRows(await findAll('TRANGTHAI', { orderBy: { column: 'ThuTu', ascending: true } }));
    return sendSuccess(res, rows, 'Lấy danh sách trạng thái thành công.');
  } catch (err) {
    next(err);
  }
});

router.get('/document-types', async (_req, res, next) => {
  try {
    const rows = toCamelRows(await findAll('LOAICHUNGTU', { orderBy: { column: 'MaLoaiChungTu', ascending: true } }));
    return sendSuccess(res, rows, 'Lấy danh sách loại chứng từ thành công.');
  } catch (err) {
    next(err);
  }
});

router.get('/beneficiaries', async (req, res, next) => {
  try {
    const keyword = String(req.query.keyword || '').trim().toLowerCase();
    let rows = toCamelRows(await findAll('BENTHUHUONG', { orderBy: { column: 'MaBTH', ascending: true } }));
    if (keyword) {
      rows = rows.filter((b) =>
        `${b.maBTH} ${b.tenBenThuHuong} ${b.quocGia} ${b.maSWIFTNganHang || ''}`
          .toLowerCase()
          .includes(keyword)
      );
    }
    return sendSuccess(res, rows, 'Lấy danh sách bên thụ hưởng thành công.');
  } catch (err) {
    next(err);
  }
});

router.get('/banks', async (req, res, next) => {
  try {
    const keyword = String(req.query.keyword || '').trim().toLowerCase();
    let rows = toCamelRows(await findAll('NGANHANGLIENQUAN', { orderBy: { column: 'MaNganHang', ascending: true } }));
    if (keyword) {
      rows = rows.filter((b) =>
        `${b.maNganHang} ${b.tenNganHang} ${b.maSWIFT} ${b.quocGia || ''}`
          .toLowerCase()
          .includes(keyword)
      );
    }
    return sendSuccess(res, rows, 'Lấy danh sách ngân hàng liên quan thành công.');
  } catch (err) {
    next(err);
  }
});

router.get('/customers/me', requireActors(ACTOR_CODES.CUSTOMER), async (req, res, next) => {
  try {
    const row = await findOne('KHACHHANGDN', { MaKHDN: req.user.entityId });
    return sendSuccess(res, toCamelRow(row), 'Lấy thông tin doanh nghiệp thành công.');
  } catch (err) {
    next(err);
  }
});

export default router;
