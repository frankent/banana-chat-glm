import { expect, test } from '@playwright/test';
import { installCardsFixture, installMeetingsFixture, MEET_NEVER, meetingArticle, openChat, T_ORIGIN } from './fixtures';
import th from '../../../../packages/shared/i18n/th.json' with { type: 'json' };

// FR-MEET-001 / DEC-112 — permanent ("never expires") meeting links on web.
// The meetings API is mocked by installMeetingsFixture (stateful, in fixtures.ts);
// everything else comes from the shared chat fixture (session, workspaces, Reverb).

test.describe('meetings page expiry controls (FR-MEET-001 / DEC-112)', () => {
  test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 1440, height: 900 }); });

  test('TC-MEET-WEB-001 create form defaults to 168h and sends null for Never expires', async ({ page }) => {
    await installMeetingsFixture(page);
    await page.goto('/meetings');
    const form = page.locator('.bc-meeting-create');
    const expirySelect = form.locator('select');
    await expect(expirySelect).toHaveValue('168');
    await form.locator('input').fill('First room');
    await form.getByRole('button', { name: /Create meeting/ }).click();
    await expect.poll(async () => (await page.locator('.bc-meeting-list article').count())).toBe(5);

    await expirySelect.selectOption('null');
    await form.locator('input').fill('Second room');
    await form.getByRole('button', { name: /Create meeting/ }).click();
    await expect(meetingArticle(page, 'Second room')).toContainText('Never expires');
  });

  test('TC-MEET-WEB-002 card states: permanent, expired and ended render distinct affordances', async ({ page }) => {
    await installMeetingsFixture(page);
    await page.goto('/meetings');
    const perm = meetingArticle(page, 'Company meeting room');
    await expect(perm).toContainText('Never expires');
    await expect(perm.getByLabel('Meeting link for Company meeting room')).toBeVisible();
    await expect(perm.getByRole('link', { name: 'Open meeting' })).toBeVisible();

    const expired = meetingArticle(page, 'Old review');
    await expect(expired).toContainText('Expired');
    await expect(expired.getByLabel('Meeting link for Old review')).toHaveCount(0);
    await expect(expired.getByRole('link', { name: 'Open meeting' })).toHaveCount(0);
    await expect(expired.getByLabel('Change expiration for Old review')).toBeVisible();

    const ended = meetingArticle(page, 'Finished standup');
    await expect(ended).toContainText('Ended');
    await expect(ended.locator('select')).toHaveCount(0);
    await expect(ended.getByLabel('Meeting link for Finished standup')).toHaveCount(0);
  });

  test('TC-MEET-WEB-003 the expiry select converts a meeting to permanent and the card follows', async ({ page }) => {
    const server = await installMeetingsFixture(page);
    await page.goto('/meetings');
    await page.getByLabel('Change expiration for Sprint planning').selectOption('null');
    await expect.poll(() => server.expiryPuts).toEqual([{ id: 'm-live', expires_in_hours: null }]);
    await expect(meetingArticle(page, 'Sprint planning')).toContainText('Never expires');
    await expect(page.getByLabel('Change expiration for Sprint planning')).toHaveValue('');
  });

  test('TC-MEET-WEB-004 the expiry select shortens a meeting to an explicit hour count', async ({ page }) => {
    const server = await installMeetingsFixture(page);
    await page.goto('/meetings');
    await page.getByLabel('Change expiration for Sprint planning').selectOption('24');
    await expect.poll(() => server.expiryPuts).toEqual([{ id: 'm-live', expires_in_hours: 24 }]);
    await expect(meetingArticle(page, 'Sprint planning')).toContainText('Expires');
  });

  test('TC-MEET-WEB-005 a failing expiry update shows the error and resets the select', async ({ page }) => {
    const server = await installMeetingsFixture(page);
    await page.goto('/meetings');
    server.expiryFailure = { status: 409 };
    await page.getByLabel('Change expiration for Sprint planning').selectOption('24');
    await expect(page.getByRole('alert')).toContainText('Could not update the meeting expiration');
    await expect(page.getByLabel('Change expiration for Sprint planning')).toHaveValue('');
    expect(server.expiryPuts).toHaveLength(0);
  });
});

test.describe('meeting link card for a permanent meeting (FR-MEET-001 / DEC-112)', () => {
  test('TC-MEET-WEB-006 a null-expiry lobby renders the no-expiration label, not a date', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await installCardsFixture(page, { messages: { 40: { body: `${T_ORIGIN}/meet/${MEET_NEVER}` } } });
    await page.route(/\/api\/v1\/public-meetings\/[0-9a-f]{64}$/, route => {
      const code = new URL(route.request().url()).pathname.match(/public-meetings\/([0-9a-f]{64})/)![1]!;
      if (code !== MEET_NEVER) return route.fallback();
      return route.fulfill({ json: { data: { title: 'Standing room', expires_at: null, capacity: 8, identity: null } } });
    });
    await openChat(page);
    const mc = page.locator('[data-seq="40"]').getByTestId('meeting-link-card');
    await expect(mc).toHaveAttribute('data-state', 'live');
    await expect(mc).toContainText(th['chat.meetingCardNever']);
    await expect(mc).not.toContainText('2099');
  });
});