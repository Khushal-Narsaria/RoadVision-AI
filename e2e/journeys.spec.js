import { expect, test } from '@playwright/test';

// Journeys run against the demo build (no server). The API is covered by pytest.
const errors = [];
test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !/tile\.openstreetmap|ERR_|Failed to load resource/.test(m.text()) && errors.push(m.text()));
  // Keep tests offline and deterministic: no third-party tiles.
  await page.route(/tile\.openstreetmap\.org/, (r) => r.fulfill({ status: 204 }));
});
test.afterEach(() => expect(errors).toEqual([]));

async function signIn(page, who) {
  await page.goto('./#/login');
  await page.getByRole('button', { name: `Continue as ${who}` }).click();
  await expect(page.getByRole('navigation', { name: 'Main' }).first()).toBeVisible();
}

test('guest is redirected to sign in and wrong password is rejected', async ({ page }) => {
  await page.goto('./#/queue');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await page.getByLabel('Email').fill('citizen@example.com');
  await page.getByLabel('Password').fill('wrong-password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText(/incorrect/);
});

test('citizen registers, files a report with photo and location, and sees it', async ({ page }) => {
  await page.goto('./#/register');
  await page.getByLabel('Name').fill('Test Rider');
  await page.getByLabel('Email').fill('rider@example.com');
  await page.getByLabel('Password').fill('longenough1');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Hello, Test' })).toBeVisible();

  await page.getByRole('link', { name: 'Report damage' }).first().click();
  await page.locator('input[type=file]').setInputFiles('e2e/fixtures/road.jpg');
  await expect(page.getByText(/No road damage found|confidence|Detection unavailable/)).toBeVisible({ timeout: 45_000 });
  await page.getByRole('region', { name: 'Tap to set the damage location' }).click({ position: { x: 200, y: 150 } });
  await expect(page.getByText(/Pinned at/)).toBeVisible();
  await page.getByLabel('Street or landmark').fill('Test Street');
  await page.getByLabel('Damage type').selectOption('pothole');
  await page.getByRole('radio', { name: /^Severe/ }).check();
  await page.getByRole('button', { name: 'Submit report' }).click();
  await expect(page.getByRole('heading', { name: /Report RV-00025 filed/ })).toBeVisible();
  await page.getByRole('link', { name: 'View report' }).click();
  await expect(page.getByRole('img', { name: /Photo for report RV-00025/ })).toBeVisible();
  await expect(page.getByText('Report submitted')).toBeVisible();
});

test('report form validates before submitting', async ({ page }) => {
  await signIn(page, 'Citizen');
  await page.goto('./#/report');
  await page.getByRole('button', { name: 'Submit report' }).click();
  await expect(page.getByRole('alert')).toHaveText('Add a photo of the damage.');
});

test('authority triages a report through the workflow', async ({ page }) => {
  await signIn(page, 'Road authority');
  await expect(page.getByText('Open reports')).toBeVisible();
  await page.getByRole('link', { name: 'Work queue' }).first().click();
  await page.getByLabel('Status').selectOption('reported');
  await page.getByRole('row').nth(1).getByRole('link').click();
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(page.getByText('Verified', { exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Start repair' }).click();
  await expect(page.getByRole('alert')).toHaveText(/Assign a crew/);
  await page.getByLabel('Assigned crew').fill('Crew 7');
  await page.getByRole('button', { name: 'Start repair' }).click();
  await expect(page.getByRole('button', { name: 'Mark resolved' })).toBeEnabled();
  await page.getByLabel('Note for the reporter').fill('Patched with cold mix');
  await page.getByRole('button', { name: 'Mark resolved' }).click();
  await expect(page.getByText('Patched with cold mix')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reopen' })).toBeVisible();
});

test('authority sees derived alerts and analytics', async ({ page }) => {
  await signIn(page, 'Road authority');
  await page.getByRole('link', { name: 'Alerts' }).first().click();
  await expect(page.getByText(/Overdue (critical|severe) report/).first()).toBeVisible();
  await page.getByRole('link', { name: 'Analytics' }).first().click();
  await expect(page.getByRole('heading', { name: 'Hotspots' })).toBeVisible();
});

test('citizen cannot open authority pages', async ({ page }) => {
  await signIn(page, 'Citizen');
  await page.goto('./#/queue');
  await expect(page.getByRole('heading', { name: /Hello/ })).toBeVisible();
});

test('safer route ranks OSRM routes against open reports', async ({ page }) => {
  // Stub OSRM so the test is offline: a direct route through the Anna Salai cluster and a detour.
  await page.route(/router\.project-osrm\.org/, (route) => {
    const direct = [[80.2400, 13.0600], [80.2452, 13.0634], [80.2478, 13.0651], [80.2500, 13.0700]];
    const detour = [[80.2400, 13.0600], [80.2400, 13.0700], [80.2500, 13.0700]];
    const via = route.request().url().split(';').length === 3;
    const r = (c, d) => ({ geometry: { coordinates: c }, duration: d, distance: d * 8 });
    route.fulfill({ json: { code: 'Ok', routes: via ? [r(detour, 500)] : [r(direct, 420)] } });
  });
  await signIn(page, 'Citizen');
  await page.getByRole('link', { name: 'Safer route' }).first().click();
  const map = page.getByRole('region', { name: /Route map/ });
  await map.click({ position: { x: 100, y: 100 } });
  await map.click({ position: { x: 300, y: 300 } });
  await page.getByRole('button', { name: 'Find the safer route' }).click();
  const options = page.getByRole('list', { name: 'Routes, safest first' }).getByRole('button');
  await expect(options.first()).toContainText('No open reports on route');
  await expect(options.nth(1)).toContainText(/reported hazards on route/);
});

test('theme toggle and demo reset work', async ({ page }) => {
  test.skip(Boolean(process.env.E2E_API_URL), 'demo reset only exists in demo mode');
  await signIn(page, 'Citizen');
  await page.getByRole('button', { name: 'Switch to light theme' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.goto('./#/settings');
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Reset demo data' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
});
