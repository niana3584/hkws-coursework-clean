import { RequestHandler } from 'express';

export const getHealth: RequestHandler = (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
};
