import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { ENV } from '../config/env.js';
import { ACTOR_CODES } from '../config/permissions.js';
import { findAll, updateRows, upsertRow } from '../database/store.js';
import { authenticate, buildUserContextFromAccount } from '../middlewares/auth.middleware.js';
import { AppError, sendSuccess } from '../utils/response.js';

const router = express.Router();

/**
 * POST /api/v1/auth/login
 */
router.post('/login', async (req, res, next) => {
  try {
    const { username, password, actorCode } = req.body || {};
    const cleanUser = String(username || '').trim();
    const details = [];

    if (!cleanUser) {
      details.push({
        field: 'username',
        code: 'REQUIRED',
        message: 'Tên đăng nhập hoặc email không được để trống.',
      });
    }
    if (!password || String(password).length < 6) {
      details.push({
        field: 'password',
        code: 'MIN_LENGTH',
        message: 'Mật khẩu phải có ít nhất 6 ký tự.',
      });
    }
    if (!actorCode || !Object.values(ACTOR_CODES).includes(actorCode)) {
      details.push({
        field: 'actorCode',
        code: 'INVALID_ENUM',
        message: 'Vui lòng chọn vai trò đăng nhập hợp lệ.',
      });
    }

    if (details.length > 0) {
      throw new AppError({
        httpStatus: 422,
        code: 'VALIDATION_ERROR',
        message: 'Thông tin đăng nhập chưa hợp lệ.',
        details,
      });
    }

    const accounts = await findAll('TAIKHOAN', { where: { ActorType: actorCode } });
    const account = accounts.find((a) => String(a.TenDangNhap || '').toLowerCase() === cleanUser.toLowerCase());

    if (!account || !bcrypt.compareSync(String(password), account.MatKhauHash)) {
      throw new AppError({
        httpStatus: 401,
        code: 'UNAUTHENTICATED',
        message: 'Thông tin đăng nhập không chính xác.',
      });
    }

    if (account.TrangThai !== 'HOAT_DONG') {
      throw new AppError({
        httpStatus: 403,
        code: 'FORBIDDEN',
        message: 'Tài khoản hiện đang bị khóa hoặc ngừng hoạt động.',
      });
    }

    const userContext = await buildUserContextFromAccount(account);
    if (!userContext || userContext.blocked) {
      throw new AppError({
        httpStatus: 403,
        code: 'FORBIDDEN',
        message: userContext?.reason || 'Tài khoản không đủ điều kiện đăng nhập.',
      });
    }

    const accessToken = jwt.sign(
      {
        accountId: account.MaTaiKhoan,
        entityId: userContext.entityId,
        actorCode: userContext.actorCode,
        roleId: userContext.roleId,
      },
      ENV.JWT_SECRET,
      { expiresIn: ENV.JWT_EXPIRES_IN }
    );

    await updateRows('TAIKHOAN', { MaTaiKhoan: account.MaTaiKhoan }, { LanDangNhapCuoi: new Date().toISOString() });

    return sendSuccess(
      res,
      {
        accessToken,
        tokenType: 'Bearer',
        expiresIn: ENV.JWT_EXPIRES_IN,
        user: userContext,
      },
      'Đăng nhập hệ thống thành công.'
    );
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/v1/auth/me
 */
router.get('/me', authenticate, (req, res) => {
  return sendSuccess(
    res,
    {
      accessToken: req.authToken,
      tokenType: 'Bearer',
      expiresIn: ENV.JWT_EXPIRES_IN,
      user: req.user,
    },
    'Lấy thông tin phiên làm việc thành công.'
  );
});

/**
 * POST /api/v1/auth/logout
 */
router.post('/logout', authenticate, async (req, res, next) => {
  try {
    await upsertRow(
      'TOKEN_BLACKLIST',
      { Token: req.authToken, RevokedAt: new Date().toISOString() },
      ['Token']
    );
    return sendSuccess(res, { loggedOut: true }, 'Đã đăng xuất khỏi hệ thống.');
  } catch (err) {
    next(err);
  }
});

export default router;
