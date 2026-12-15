// HTTP tests that do not touch the database: validation, auth guards and the error shape.
import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';

process.env.JWT_SECRET = 'test-secret-test-secret-test-secret';

let app;
beforeAll(async () => {
  const { createApp } = await import('../src/app.js');
  app = createApp();
});

describe('API without a database', () => {
  it('health check works', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
  });

  it('rejects protected routes without a token (401)', async () => {
    const res = await request(app).get('/api/courts');
    expect(res.status).toBe(401);
    expect(res.body).toHaveProperty('message');
    expect(res.body).toHaveProperty('errors');
  });

  it('rejects a garbage token (401)', async () => {
    const res = await request(app).get('/api/courts').set('Authorization', 'Bearer not-a-token');
    expect(res.status).toBe(401);
  });

  it('validates the login body before touching the database (400)', async () => {
    const res = await request(app).post('/api/auth/login').send({ username: '', password: '' });
    expect(res.status).toBe(400);
    expect(res.body.errors.length).toBeGreaterThan(0);
    expect(res.body.errors[0]).toHaveProperty('path');
  });

  it('returns the standard error shape for unknown routes (404)', async () => {
    // Unknown /api routes hit the login check first (401), so test a path outside /api.
    const res = await request(app).get('/nope');
    expect(res.status).toBe(404);
    expect(res.body).toHaveProperty('errors');
  });

  it('returns 400 for malformed JSON', async () => {
    const res = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{bad');
    expect(res.status).toBe(400);
  });
});
