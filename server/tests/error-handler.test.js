// The error handler: body-parser errors keep their own 4xx status, and unexpected errors are always logged.
import { describe, it, expect, vi, afterEach } from 'vitest';
import request from 'supertest';

process.env.JWT_SECRET = 'test-secret-test-secret-test-secret';

const { createApp } = await import('../src/app.js');
const { errorHandler } = await import('../src/middleware/errorHandler.js');

afterEach(() => vi.restoreAllMocks());

const fakeRes = () => {
  const res = { statusCode: 0, body: null };
  res.status = (c) => ((res.statusCode = c), res);
  res.json = (b) => ((res.body = b), res);
  return res;
};

describe('body errors through the real app', () => {
  it('answers 413 in the API shape when the JSON body is over the 100kb limit', async () => {
    const res = await request(createApp()).post('/api/auth/login').send({ username: 'a', password: 'x'.repeat(150_000) });
    expect(res.status).toBe(413);
    expect(res.body).toEqual({ message: 'That request is too large.', errors: [] });
  });

  it('still answers 400 for malformed JSON', async () => {
    const res = await request(createApp()).post('/api/auth/login').set('Content-Type', 'application/json').send('{"username": ');
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Request body is not valid JSON.');
  });
});

describe('errorHandler', () => {
  const req = { method: 'POST', originalUrl: '/api/things' };

  it('maps a 4xx error that is safe to expose (e.g. unsupported encoding) to its own status, without logging', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = fakeRes();
    errorHandler(Object.assign(new Error('unsupported charset "X"'), { status: 415, expose: true }), req, res, () => {});
    expect(res.statusCode).toBe(415);
    expect(res.body).toEqual({ message: 'The request could not be read.', errors: [] });
    expect(log).not.toHaveBeenCalled();
  });

  it('answers 500 with a generic message and logs method, url and error, in production too', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = fakeRes();
    const boom = new Error('db password is hunter2');
    errorHandler(boom, req, res, () => {});
    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ message: 'Something went wrong on the server.', errors: [] });
    expect(JSON.stringify(res.body)).not.toContain('hunter2');
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0][0]).toContain('POST /api/things');
    expect(log.mock.calls[0][1]).toBe(boom);
  });

  it('does not treat a 5xx or a hidden 4xx as safe to show', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = fakeRes();
    errorHandler(Object.assign(new Error('secret'), { status: 400, expose: false }), req, res, () => {});
    expect(res.statusCode).toBe(500);
  });
});
