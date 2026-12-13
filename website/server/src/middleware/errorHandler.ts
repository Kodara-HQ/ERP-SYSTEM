import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { env } from '../config/env';
import { logger } from '../utils/logger';
import { HttpError } from '../utils/httpError';

export function errorHandler(error: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (error instanceof ZodError) {
    res.status(422).json({
      error: {
        message: 'The submitted data is not valid.',
        code: 'VALIDATION_ERROR',
        details: error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
      },
    });
    return;
  }
  if (error instanceof HttpError) {
    res.status(error.status).json({ error: { message: error.message, code: error.code ?? 'REQUEST_ERROR', ...(error.details ? { details: error.details } : {}) } });
    return;
  }
  const failure = error as { code?: string; message?: string; type?: string; status?: number };
  if (failure.type === 'entity.too.large') {
    res.status(413).json({ error: { message: 'The upload is too large.', code: 'TOO_LARGE' } });
    return;
  }
  if (failure.code === 'ER_DUP_ENTRY') {
    res.status(409).json({ error: { message: 'That already exists. Use a different name or address.', code: 'DUPLICATE' } });
    return;
  }
  if (failure.code === 'ER_ROW_IS_REFERENCED_2') {
    res.status(409).json({ error: { message: 'This record is still in use.', code: 'CONFLICT' } });
    return;
  }
  if (failure.code === 'ER_NO_REFERENCED_ROW_2') {
    res.status(422).json({ error: { message: 'A related record does not exist.', code: 'INVALID_REFERENCE' } });
    return;
  }
  logger.error('Unhandled error.', { message: failure.message ?? 'Unknown error' });
  res.status(500).json({ error: { message: env.isProduction ? 'Something went wrong.' : failure.message ?? 'Something went wrong.', code: 'SERVER_ERROR' } });
}
