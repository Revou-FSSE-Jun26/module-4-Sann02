import { expect, test, type Page } from '@playwright/test';

import { createBoardWithCard, registerAndLogin } from './helpers';

/** NFR4: at 390 px nothing may overflow sideways. */
async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

test('mobile 390px: pages fit, modal fits, Column select moves a card (NFR4, R5.9)', async ({ page }) => {
  await registerAndLogin(page, 'mobile');
  await expectNoHorizontalOverflow(page);

  await createBoardWithCard(page, 'Phone Board', 'Tap me');
  await page.getByPlaceholder('Column name').fill('Done');
  await page.getByRole('button', { name: 'Add column' }).click();
  await expect(page.getByRole('region', { name: 'Done' })).toBeVisible();
  await expectNoHorizontalOverflow(page);

  await page.getByRole('button', { name: 'Tap me' }).click();
  const modal = page.getByTestId('card-detail-modal');
  await expect(modal).toBeVisible();
  const box = await modal.boundingBox();
  const viewport = page.viewportSize();
  expect(box && viewport).toBeTruthy();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(viewport!.width);
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height).toBeLessThanOrEqual(viewport!.height);

  // Touch fallback for drag and drop: move via the Column select.
  await modal.getByLabel('Column').selectOption({ label: 'Done' });
  await page.keyboard.press('Escape');
  await expect(page.getByRole('region', { name: 'Done' }).getByText('Tap me')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('region', { name: 'Done' }).getByText('Tap me')).toBeVisible();

  for (const path of ['/my-tasks', '/profile']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expectNoHorizontalOverflow(page);
  }
});
