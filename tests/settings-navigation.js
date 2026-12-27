// Navigate through the same contextual settings entrance as a user.
export async function openSettings(page) {
  if (await page.locator('#settings-view').isVisible()) return;
  if (await page.locator('#open-records').isVisible()) await page.locator('#open-records').tap();
  await page.locator('#open-settings').tap();
  await page.locator('#settings-view:visible').waitFor();
}
