const request = require('supertest');
const { describeDb, connect, disconnect } = require('./helpers');

describeDb('auth-service: login, refresh-token rotation and reuse detection', () => {
  let app;
  let seed;
  beforeAll(async () => {
    ({ app, seed } = require('../../auth-service/src/index'));
    await connect('medihome_test_auth');
    await seed();
  });
  afterAll(disconnect);

  const cookieOf = (res) => (res.headers['set-cookie'] || []).find((c) => c.startsWith('mh_refresh='))?.split(';')[0];

  test('admin logs in with the seeded account and gets an access token + httpOnly refresh cookie', async () => {
    const res = await request(app).post('/login/admin').send({ username: 'admin', password: 'admin123' });
    expect(res.status).toBe(200);
    expect(res.body.data.token).toEqual(expect.any(String));
    expect(res.body.data.user.role).toBe('admin');
    const raw = res.headers['set-cookie'].find((c) => c.startsWith('mh_refresh='));
    expect(raw).toMatch(/HttpOnly/i);
    expect(raw).toMatch(/Path=\/api/);
  });

  test('wrong password is rejected without saying which part was wrong', async () => {
    const res = await request(app).post('/login/admin').send({ username: 'admin', password: 'nope' });
    expect(res.status).toBe(401);
    expect(res.body.message).toMatch(/username or password/);
  });

  test('a staff account cannot log in through another portal', async () => {
    const res = await request(app).post('/login/doctor').send({ username: 'admin', password: 'admin123' });
    expect(res.status).toBe(401);
  });

  test('refresh rotates the token; replaying the old one revokes the whole session family', async () => {
    const login = await request(app).post('/login/op').send({ email: 'reception@medihome.in', password: 'password' });
    expect(login.status).toBe(200);
    const first = cookieOf(login);

    const r1 = await request(app).post('/refresh').set('Cookie', first);
    expect(r1.status).toBe(200);
    const second = cookieOf(r1);
    expect(second).not.toEqual(first);

    const replay = await request(app).post('/refresh').set('Cookie', first); // stolen old token
    expect(replay.status).toBe(401);

    const afterTheft = await request(app).post('/refresh').set('Cookie', second); // legit token now revoked too
    expect(afterTheft.status).toBe(401);
  });

  test('five wrong passwords lock the account', async () => {
    for (let i = 0; i < 5; i++) await request(app).post('/login/lab').send({ email: 'lab@medihome.in', password: 'wrong' });
    const res = await request(app).post('/login/lab').send({ email: 'lab@medihome.in', password: 'password' });
    expect(res.status).toBe(429);
  });

  test('public tenant list exposes only name and city', async () => {
    const res = await request(app).get('/tenants/public');
    expect(res.status).toBe(200);
    expect(res.body.data[0]).toEqual({ _id: 'main', name: 'Medihome Main Hospital', city: 'Kochi' });
  });
});
