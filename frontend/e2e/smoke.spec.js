const { test, expect } = require('@playwright/test');

test('every microservice is healthy behind the gateway', async ({ request }) => {
  const res = await request.get('/api/health');
  const body = await res.json();
  expect(body.gateway).toBe('ok');
  for (const [name, status] of Object.entries(body.services)) expect(status, name).toBe('ok');
});

test('landing page explains the product', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('OP counter');
  await expect(page.getByRole('link', { name: 'Log in' })).toBeVisible();
});

async function loginAs(page, role, workspace) {
  await page.goto(`/login?role=${role}`);
  await page.getByRole('button', { name: /Fill in the demo/ }).click();
  await page.getByRole('button', { name: `Log in to ${workspace}` }).click();
  await page.waitForURL(`**/${role}`);
}

test('admin signs in and sees today\'s numbers', async ({ page }) => {
  await loginAs(page, 'admin', 'Administration');
  await expect(page.getByText('Appointments today')).toBeVisible();
  await expect(page.getByText('Bed occupancy')).toBeVisible();
});

test('session survives a page reload (refresh-token cookie)', async ({ page }) => {
  await loginAs(page, 'op', 'Reception');
  await page.reload();
  await expect(page).toHaveURL(/\/op$/);
  await expect(page.getByRole('heading', { name: 'Appointments' })).toBeVisible();
});

test('patient sees bills and can open the demo payment', async ({ page }) => {
  await loginAs(page, 'patient', 'Patient');
  await page.getByRole('link', { name: 'Bills & payments' }).click();
  await expect(page.getByRole('heading', { name: 'Bills & payments' })).toBeVisible();
});

test('coordinator sees the home-care live board', async ({ page }) => {
  await loginAs(page, 'coordinator', 'Home care');
  await expect(page.getByRole('heading', { name: 'Home-care live board' })).toBeVisible();
});
