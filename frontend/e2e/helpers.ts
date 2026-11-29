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

/** Creates a board with a "To Do" column holding one card, and leaves the page on that board. */
export async function createBoardWithCard(page: Page, boardName: string, cardTitle: string): Promise<void> {
  await page.goto('/');
  await page.getByLabel('New board name').fill(boardName);
  await page.getByRole('button', { name: 'Create board' }).click();
  await expect(page.getByRole('heading', { name: boardName })).toBeVisible();
  await page.getByPlaceholder('Column name').fill('To Do');
  await page.getByRole('button', { name: 'Add column' }).click();
  const todo = page.getByRole('region', { name: 'To Do' });
  await todo.getByPlaceholder('Add a card').fill(cardTitle);
  await todo.getByRole('button', { name: 'Add card to To Do' }).click();
  await expect(todo.getByText(cardTitle)).toBeVisible();
}
