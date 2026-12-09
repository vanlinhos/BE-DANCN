import express from 'express';
import cors from 'cors';
import { ENV } from './config/env.js';
import authRoutes from './routes/auth.routes.js';
import masterDataRoutes from './routes/master-data.routes.js';
import dashboardRoutes from './routes/dashboard.routes.js';
import lcApplicationRoutes from './routes/lc-applications.routes.js';
import documentRoutes from './routes/documents.routes.js';
import workflowRoutes from './routes/workflow.routes.js';
import adminRoutes from './routes/admin.routes.js';
import { AppError, errorHandler, sendSuccess } from './utils/response.js';

export function createApp() {
  const app = express();

  app.use(
    cors({
      origin: ENV.CORS_ORIGIN.split(',').map((s) => s.trim()),
      credentials: true,
    })
  );
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/v1/health', (_req, res) => {
    return sendSuccess(
      res,
      { status: 'UP', service: 'is063-lc-backend', driver: ENV.DB_DRIVER },
      'Backend API đang hoạt động.'
    );
  });

  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1', masterDataRoutes);
  app.use('/api/v1', dashboardRoutes);
  app.use('/api/v1', lcApplicationRoutes);
  app.use('/api/v1', documentRoutes);
  app.use('/api/v1', workflowRoutes);
  app.use('/api/v1', adminRoutes);

  app.use((req, _res, next) => {
    next(
      new AppError({
        httpStatus: 404,
        code: 'NOT_FOUND',
        message: `Endpoint không tồn tại: ${req.method} ${req.originalUrl}`,
      })
    );
  });

  app.use(errorHandler);
  return app;
}
