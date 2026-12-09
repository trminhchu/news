import { expect, test } from '@playwright/test';

test('reader navigates from home to category to article', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('region', { name: 'Featured story' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Latest News' })).toBeVisible();

  const nav = page.getByRole('navigation', { name: 'Primary categories' });
  const techLink = nav.getByRole('link', { name: 'Technology' });
  await techLink.click();

  await expect(page).toHaveURL(/\/category\/technology/);
  await expect(page.getByRole('heading', { level: 1, name: 'Technology' })).toBeVisible();

  const firstArticleLink = page.locator('article h3 a').first();
  const articleTitle = await firstArticleLink.innerText();
  await firstArticleLink.click();

  await expect(page).toHaveURL(/\/article\//);
  await expect(page.getByRole('heading', { level: 1, name: articleTitle })).toBeVisible();
});
