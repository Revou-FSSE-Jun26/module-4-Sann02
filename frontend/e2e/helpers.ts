import { expect, type Page } from '@playwright/test';

export interface TestUser {
  name: string;
  email: string;
  password: string;
}

/** A unique account per test run so the suite can run repeatedly against production. */
export function newUser(prefix = 'e2e'): TestUser {
  const unique = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  return { name: `E2E ${prefix}`, email: `${prefix}.${unique}@example.com`, password: 'Passw0rd!123' };
}

export async function registerViaUi(page: Page, user: TestUser): Promise<void> {
  await page.goto('/register');
  await page.getByLabel('Name').fill(user.name);
  await page.getByLabel('Email').fill(user.email);
  await page.getByLabel('Password').fill(user.password);
  await page.getByRole('button', { name: 'Register' }).click();
  await expect(page).toHaveURL(/\/login$/);
}

export async function loginViaUi(page: Page, user: TestUser): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Email').fill(user.email);
  await page.getByLabel('Password').fill(user.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: 'My Boards' })).toBeVisible();
}

export async function registerAndLogin(page: Page, prefix = 'e2e'): Promise<TestUser> {
  const user = newUser(prefix);
  await registerViaUi(page, user);
  await loginViaUi(page, user);
  return user;
}
