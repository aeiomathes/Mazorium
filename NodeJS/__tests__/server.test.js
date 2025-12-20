'use strict';
const request = require('supertest');
const { createApp } = require('../server');

describe('API: GET /api/hello', () => {
  let app;
  beforeAll(() => {
    app = createApp();
  });

  it('returns a friendly greeting', async () => {
    const res = await request(app).get('/api/hello');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/json/);
    expect(res.body).toEqual({ message: 'Hello from the Express server \uD83D\uDC4B' });
  });
});
