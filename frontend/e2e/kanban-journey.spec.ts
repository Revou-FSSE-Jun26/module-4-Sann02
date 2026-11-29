import { expect, test } from '@playwright/test';

import { createBoardWithCard, registerAndLogin } from './helpers';

test('kanban journey: board, columns, card, comments, drag, persistence, delete', async ({ page }) => {
  await registerAndLogin(page, 'kanban');

  // 1. create a board
  await page.getByLabel('New board name').fill('Product Launch');
  await page.getByRole('button', { name: 'Create board' }).click();
  await expect(page).toHaveURL(/\/boards\/[0-9a-f-]+$/);
  await expect(page.getByRole('heading', { name: 'Product Launch' })).toBeVisible();

  // 2. add two columns
  await page.getByPlaceholder('Column name').fill('To Do');
  await page.getByRole('button', { name: 'Add column' }).click();
  await expect(page.getByRole('region', { name: 'To Do' })).toBeVisible();
  await page.getByPlaceholder('Column name').fill('Done');
  await page.getByRole('button', { name: 'Add column' }).click();
  await expect(page.getByRole('region', { name: 'Done' })).toBeVisible();

  const todo = page.getByRole('region', { name: 'To Do' });
  const done = page.getByRole('region', { name: 'Done' });

  // 3. add a card to the first column
  await todo.getByPlaceholder('Add a card').fill('Write landing copy');
  await todo.getByRole('button', { name: 'Add card to To Do' }).click();
  const card = todo.locator('[data-testid^="card-"]').filter({ hasText: 'Write landing copy' });
  await expect(card).toBeVisible();
  const cardTestId = await card.getAttribute('data-testid');

  // 4. open the CardDetailModal
  await card.getByRole('button', { name: 'Write landing copy' }).click();
  const modal = page.getByTestId('card-detail-modal');
  await expect(modal).toBeVisible();

  // 5. add a comment, it appears in CommentList
  await modal.getByRole('textbox', { name: 'Comment' }).fill('First note');
  await modal.getByRole('button', { name: 'Post' }).click();
  const comment = modal.locator('[data-testid^="comment-"]').first();
  await expect(comment).toContainText('First note');

  // 6. edit the comment, updated_at changes
  const before = await comment.getAttribute('data-updated-at');
  await comment.getByRole('button', { name: 'Edit' }).click();
  await comment.getByRole('textbox', { name: 'Edit comment' }).fill('Edited note');
  await comment.getByRole('button', { name: 'Save' }).click();
  await expect(comment).toContainText('Edited note');
  await expect(comment).not.toHaveAttribute('data-updated-at', before ?? '');

  // search finds the card (300ms debounce, web-first assertion retries)
  await page.keyboard.press('Escape');
  await expect(modal).toBeHidden();
  await page.getByRole('searchbox', { name: 'Search cards' }).fill('landing');
  await expect(page.getByTestId('search-results')).toContainText('Write landing copy');
  await page.getByRole('searchbox', { name: 'Search cards' }).fill('');

  // notification bell shows the welcome notification as unread
  await expect(page.getByTestId('notification-count')).toHaveText('1');

  // 7. drag the card to the second column
  await card.dragTo(done);
  await expect(done.getByTestId(cardTestId ?? '')).toBeVisible();
  await expect(todo.getByTestId(cardTestId ?? '')).toHaveCount(0);

  // 8. the new position survives a reload
  await page.reload();
  await expect(page.getByRole('region', { name: 'Done' }).getByTestId(cardTestId ?? '')).toBeVisible();

  // 7 (cont). delete the comment, then the card behind a confirmation dialog
  await page.getByRole('region', { name: 'Done' }).getByTestId(cardTestId ?? '').getByRole('button', { name: 'Write landing copy' }).click();
  const reopened = page.getByTestId('card-detail-modal');
  await reopened.locator('[data-testid^="comment-"]').first().getByRole('button', { name: 'Delete' }).click();
  await expect(reopened.locator('[data-testid^="comment-"]')).toHaveCount(0);

  page.once('dialog', (dialog) => dialog.accept());
  await reopened.getByTestId('delete-card').click();
  await expect(page.getByTestId(cardTestId ?? '')).toHaveCount(0);
});

test('my tasks groups cards by board, and profile saves', async ({ page }) => {
  await registerAndLogin(page, 'pages');
  await createBoardWithCard(page, 'Alpha Board', 'Alpha task');
  await createBoardWithCard(page, 'Beta Board', 'Beta task');

  await page.getByRole('link', { name: 'My Tasks' }).click();
  await expect(page.getByRole('heading', { name: 'My Tasks' })).toBeVisible();
  const alpha = page.getByRole('region', { name: 'Alpha Board' });
  const beta = page.getByRole('region', { name: 'Beta Board' });
  await expect(alpha.getByText('Alpha task')).toBeVisible();
  await expect(alpha.getByText('Beta task')).toHaveCount(0);
  await expect(beta.getByText('Beta task')).toBeVisible();
  await expect(beta.getByText('Alpha task')).toHaveCount(0);

  await page.getByRole('link', { name: 'Profile' }).click();
  await page.getByLabel('Name').fill('Renamed User');
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.getByText('Profile updated')).toBeVisible();
});
