import { Request, Response, NextFunction } from 'express';
import { AppError } from '../config/errors';

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
      code: err.code,
      message: err.message,
      requestId: req.requestId
    });
    return;
  }

  console.error(`[${req.requestId || 'NO_REQ_ID'}] Unhandled error:`, err);
  res.status(500).json({
    success: false,
    code: 'INTERNAL_SERVER_ERROR',
    message: 'An unexpected error occurred while processing the request.',
    requestId: req.requestId
  });
}
