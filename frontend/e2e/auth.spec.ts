import { expect, test } from '@playwright/test';

import { loginViaUi, newUser, registerViaUi } from './helpers';

test.describe('auth flow', () => {
  test('successful login redirects to the Dashboard', async ({ page }) => {
    const user = newUser('login');
    await registerViaUi(page, user);
    await loginViaUi(page, user);
    await expect(page).toHaveURL('/');
    await expect(page.getByRole('heading', { name: 'My Boards' })).toBeVisible();
  });

  test('invalid credentials show an error message', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Email').fill('nobody@example.com');
    await page.getByLabel('Password').fill('wrong-password');
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(page.getByTestId('login-error')).toBeVisible();
    await expect(page.getByTestId('login-error')).toHaveText('Invalid email or password');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('unauthenticated access to a board redirects to /login', async ({ page }) => {
    await page.goto('/boards/00000000-0000-0000-0000-000000000000');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('after logout, the Dashboard redirects to /login', async ({ page }) => {
    const user = newUser('logout');
    await registerViaUi(page, user);
    await loginViaUi(page, user);
    await page.getByRole('button', { name: 'Log out' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.goto('/');
    await expect(page).toHaveURL(/\/login$/);
  });
});
