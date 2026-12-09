import crypto from 'node:crypto';

export class AppError extends Error {
  constructor({ httpStatus = 400, code = 'VALIDATION_ERROR', message = 'Dữ liệu không hợp lệ.', details = [] }) {
    super(message);
    this.httpStatus = httpStatus;
    this.code = code;
    this.details = details;
  }
}

export function sendSuccess(res, data, message = 'Thao tác thành công.', meta = null, statusCode = 200) {
  return res.status(statusCode).json({
    success: true,
    message,
    data,
    meta,
  });
}

export function errorHandler(err, req, res, _next) {
  const traceId = `req-${crypto.randomUUID().slice(0, 8)}`;

  if (err instanceof AppError) {
    return res.status(err.httpStatus).json({
      success: false,
      message: err.message,
      error: {
        code: err.code,
        details: err.details || [],
      },
      traceId,
    });
  }

  if (err?.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({
      success: false,
      message: 'File vượt quá dung lượng cho phép (tối đa 10 MB).',
      error: { code: 'FILE_TOO_LARGE', details: [] },
      traceId,
    });
  }

  console.error(`[${traceId}] Unhandled error:`, err);
  return res.status(500).json({
    success: false,
    message: 'Hệ thống đang xảy ra lỗi. Vui lòng thử lại sau.',
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      details: [],
    },
    traceId,
  });
}
