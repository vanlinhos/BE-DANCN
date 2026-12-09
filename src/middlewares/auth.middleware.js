import jwt from 'jsonwebtoken';
import { ENV } from '../config/env.js';
import { ACTOR_CODES, resolvePermissionsForActor, ROLE_TO_ACTOR } from '../config/permissions.js';
import { findOne } from '../database/store.js';
import { AppError } from '../utils/response.js';

export async function buildUserContextFromAccount(account) {
  if (!account) return null;

  if (account.ActorType === ACTOR_CODES.CUSTOMER) {
    const customer = await findOne('KHACHHANGDN', { MaKHDN: account.MaKHDN });
    if (!customer || customer.TrangThai !== 'HOAT_DONG') {
      return { blocked: true, reason: 'Tài khoản doanh nghiệp hiện đang ngừng hoạt động.' };
    }
    return {
      accountId: account.MaTaiKhoan,
      entityId: customer.MaKHDN,
      username: account.TenDangNhap,
      displayName: customer.HoTenNguoiDaiDien || customer.TenDoanhNghiep,
      email: customer.Email,
      orgName: customer.TenDoanhNghiep,
      department: 'Khách hàng Doanh nghiệp',
      actorCode: ACTOR_CODES.CUSTOMER,
      actorLabel: 'Khách hàng doanh nghiệp',
      roleId: null,
      permissions: resolvePermissionsForActor(ACTOR_CODES.CUSTOMER),
    };
  }

  const staff = await findOne('NHANVIEN', { MaNV: account.MaNV });
  if (!staff || staff.TrangThaiLamViec !== 'DANG_LAM_VIEC') {
    return { blocked: true, reason: 'Tài khoản nhân viên hiện đang tạm ngưng hoặc không hoạt động.' };
  }

  const [dept, role] = await Promise.all([
    findOne('BOPHAN', { MaBoPhan: staff.MaBoPhan }),
    findOne('VAITRO', { MaVaiTro: staff.MaVaiTro }),
  ]);

  if (!role || role.TrangThai !== 'HOAT_DONG') {
    return { blocked: true, reason: 'Vai trò của nhân viên hiện đang ngừng hoạt động.' };
  }

  const derivedActor = ROLE_TO_ACTOR[staff.MaVaiTro] || account.ActorType;
  const actorLabelMap = {
    [ACTOR_CODES.TRADE_OPS]: 'Nhân viên Trade Ops',
    [ACTOR_CODES.CREDIT]: 'Nhân viên Tín dụng',
    [ACTOR_CODES.MANAGER]: 'Cấp quản lý',
    [ACTOR_CODES.ADMIN]: 'Quản trị viên',
  };

  return {
    accountId: account.MaTaiKhoan,
    entityId: staff.MaNV,
    username: account.TenDangNhap,
    displayName: staff.HoTen,
    email: staff.Email,
    orgName: dept?.TenBoPhan || staff.MaBoPhan,
    department: `${staff.MaBoPhan} – ${dept?.TenBoPhan || ''}`.trim(),
    actorCode: derivedActor,
    actorLabel: actorLabelMap[derivedActor] || role.TenVaiTro,
    roleId: staff.MaVaiTro,
    permissions: resolvePermissionsForActor(derivedActor, role.QuyenHan),
  };
}

export async function authenticate(req, _res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      throw new AppError({
        httpStatus: 401,
        code: 'UNAUTHENTICATED',
        message: 'Phiên đăng nhập đã hết hạn hoặc chưa đăng nhập.',
      });
    }

    const token = match[1].trim();
    const revoked = await findOne('TOKEN_BLACKLIST', { Token: token });
    if (revoked) {
      throw new AppError({
        httpStatus: 401,
        code: 'UNAUTHENTICATED',
        message: 'Phiên đăng nhập đã bị thu hồi. Vui lòng đăng nhập lại.',
      });
    }

    let decoded;
    try {
      decoded = jwt.verify(token, ENV.JWT_SECRET);
    } catch {
      throw new AppError({
        httpStatus: 401,
        code: 'UNAUTHENTICATED',
        message: 'Phiên đăng nhập đã hết hạn hoặc token không hợp lệ.',
      });
    }

    const account = await findOne('TAIKHOAN', { MaTaiKhoan: decoded.accountId });
    if (!account || account.TrangThai !== 'HOAT_DONG') {
      throw new AppError({
        httpStatus: 403,
        code: 'FORBIDDEN',
        message: 'Tài khoản đã bị khóa hoặc ngừng hoạt động.',
      });
    }

    const userContext = await buildUserContextFromAccount(account);
    if (!userContext || userContext.blocked) {
      throw new AppError({
        httpStatus: 403,
        code: 'FORBIDDEN',
        message: userContext?.reason || 'Tài khoản không đủ điều kiện truy cập.',
      });
    }

    req.authToken = token;
    req.user = userContext;
    next();
  } catch (err) {
    next(err);
  }
}

export function requireActors(...allowedActors) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(
        new AppError({
          httpStatus: 401,
          code: 'UNAUTHENTICATED',
          message: 'Phiên đăng nhập đã hết hạn hoặc chưa đăng nhập.',
        })
      );
    }
    if (!allowedActors.includes(req.user.actorCode)) {
      return next(
        new AppError({
          httpStatus: 403,
          code: 'FORBIDDEN',
          message: 'Bạn không có quyền thực hiện thao tác này.',
        })
      );
    }
    return next();
  };
}

export function requirePermissions(...requiredPerms) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(
        new AppError({
          httpStatus: 401,
          code: 'UNAUTHENTICATED',
          message: 'Phiên đăng nhập đã hết hạn hoặc chưa đăng nhập.',
        })
      );
    }
    const userPerms = new Set(req.user.permissions || []);
    const hasAll = requiredPerms.every((p) => userPerms.has(p));
    if (!hasAll) {
      return next(
        new AppError({
          httpStatus: 403,
          code: 'FORBIDDEN',
          message: 'Vai trò của bạn không có quyền thực hiện chức năng này.',
        })
      );
    }
    return next();
  };
}
