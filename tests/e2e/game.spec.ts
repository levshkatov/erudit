import type { Browser, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';

type Players = { guest: Page; host: Page };

const cell = (page: Page, row: number, col: number) =>
  page.locator(`[data-action="cell"][data-row="${row}"][data-col="${col}"]`);

/** Host creates a game with the given UI clicks, guest joins by the link */
const setup = async (
  browser: Browser,
  configure?: (host: Page) => Promise<void>
): Promise<Players> => {
  const host = await (await browser.newContext()).newPage();
  const guest = await (await browser.newContext()).newPage();
  await host.goto('/');
  await host.getByLabel('Ваше имя').fill('Аня');
  await configure?.(host);
  await host.getByRole('button', { name: 'Создать игру' }).click();
  await expect(host).toHaveURL(/\/g\/[a-z0-9]{6}$/);
  await expect(host.getByText('Игроки 1/2')).toBeVisible();

  await guest.goto(host.url());
  await expect(guest.getByText('Аня зовёт вас в игру')).toBeVisible();
  await guest.getByLabel('Ваше имя').fill('Боря');
  await guest.getByRole('button', { name: 'Войти в игру' }).click();
  await expect(host.getByText('Игроки 2/2')).toBeVisible();
  return { guest, host };
};

const start = async ({ guest, host }: Players): Promise<{ first: Page; second: Page }> => {
  await host.getByRole('button', { name: 'Начать игру' }).click();
  await expect(host.locator('.status')).toBeVisible();
  await expect(guest.locator('.status')).toBeVisible();
  const hostFirst = await host.locator('.status.mine').isVisible();
  return hostFirst ? { first: host, second: guest } : { first: guest, second: host };
};

/** Puts `count` rack tiles to the right of the rightmost tile in the center row (or the center) */
const placeTiles = async (page: Page, count: number) => {
  let col = 7;
  for (let c = 14; c >= 0; c--) {
    if ((await cell(page, 7, c).locator('.tile').count()) > 0) {
      col = c + 1;
      break;
    }
  }
  for (let i = 0; i < count; i++) {
    const tile = page.locator('[data-rack] .tile').first();
    const isJoker = ((await tile.getAttribute('class')) ?? '').split(' ').includes('joker');
    await tile.click();
    await cell(page, 7, col + i).click();
    if (isJoker) await page.locator('[data-action="joker-letter"]').first().click();
  }
};

const voteForDraft = async (page: Page) => {
  await page.locator('[data-action="submit"]').click();
  await expect(page.locator('[data-unknown]')).toBeVisible();
  await page.locator('[data-action="vote-request"]').click();
};

test('full game between two players: votes, exchange, pass, surrender, reload', async ({
  browser,
}) => {
  const players = await setup(browser, async (host) => {
    await host.getByRole('radio', { name: /Обычный/ }).click();
  });
  // Host switches to crossword in the lobby: the guest sees it
  await players.host.getByRole('radio', { name: /Кроссворд/ }).click();
  await expect(players.guest.getByRole('radio', { name: /Кроссворд/ })).toHaveAttribute(
    'aria-checked',
    'true'
  );
  await expect(players.guest.getByRole('radio', { name: /Кроссворд/ })).toBeDisabled();

  const { first, second } = await start(players);
  await expect(first.locator('.status')).toContainText('Ваш ход');
  await expect(second.locator('.status')).toContainText('Ходит');

  // First move: unknown word, accepted by vote
  await placeTiles(first, 2);
  await expect(first.locator('.tile.draft')).toHaveCount(2);
  await expect(first.locator('[data-action="submit"]')).toContainText('+');
  await voteForDraft(first);
  await expect(second.locator('.vote-panel')).toBeVisible();
  await expect(second.locator('.tile.pending')).toHaveCount(2);
  await second.getByRole('button', { name: 'Засчитать', exact: true }).click();
  await expect(first.locator('.moves li')).toHaveCount(1);
  await expect(second.locator('.moves li').first()).toContainText('голос.');
  await expect(cell(second, 7, 7).locator('.tile')).toHaveCount(1);
  await expect(second.locator('.status')).toContainText('Ваш ход');

  // Second player exchanges two tiles
  const bag = await second.locator('[data-bag]').innerText();
  await second.locator('[data-action="exchange-start"]').click();
  await second.locator('[data-rack] .tile').nth(0).click();
  await second.locator('[data-rack] .tile').nth(1).click();
  await second.locator('[data-action="exchange-confirm"]').click();
  await expect(second.locator('.moves li').first()).toContainText('поменял фишки (2)');
  await expect(first.locator('[data-bag]')).toHaveText(bag);

  // A rejected vote keeps the turn; then the player recalls tiles and passes
  await placeTiles(first, 1);
  await voteForDraft(first);
  await second.getByRole('button', { name: 'Не засчитывать' }).click();
  await expect(first.locator('.toast')).toContainText('не засчитано');
  await expect(first.locator('.status')).toContainText('Ваш ход');
  await first.locator('[data-action="recall"]').click();
  await expect(first.locator('.tile.draft')).toHaveCount(0);
  await first.locator('[data-action="pass"]').click();
  await expect(second.locator('.moves li').first()).toContainText('пропустил ход');

  // Reload keeps everything
  await second.reload();
  // vote-accepted move, exchange, pass (a rejected vote is not a move)
  await expect(second.locator('.moves li')).toHaveCount(3);
  await expect(second.locator('.status')).toContainText('Ваш ход');
  // The opponent passed: one more pass would end the game
  await expect(second.locator('[data-pass-ends]')).toBeVisible();
  await expect(first.locator('[data-pass-ends]')).toHaveCount(0);

  // Surrender ends the game for both
  await second.locator('[data-action="surrender-ask"]').click();
  await second.locator('.dialog [data-action="surrender"]').click();
  await expect(second.locator('.result-title')).toHaveText('Поражение');
  await expect(first.locator('.result-title')).toHaveText('Победа!');
  await first.getByRole('button', { name: 'Посмотреть доску' }).click();
  await expect(first.locator('.result-title')).toHaveCount(0);
});

test('turn timer passes the turn when time is up', async ({ browser }) => {
  const players = await setup(browser, async (host) => {
    await host.getByRole('button', { name: 'Своё' }).click();
    // 60 s -> step down to 10 s
    for (let i = 0; i < 10; i++) await host.getByRole('button', { name: 'Меньше' }).click();
    await expect(host.locator('.setting-value').first()).toHaveText('10 с');
  });
  const { first, second } = await start(players);
  await placeTiles(first, 1);
  await expect(second.locator('.moves li').first()).toContainText('время вышло', {
    timeout: 15_000,
  });
  await expect(second.locator('.status')).toContainText('Ваш ход');
  await expect(first.locator('.tile.draft')).toHaveCount(0);
});

test('a stranger sees the game read-only once it started', async ({ browser }) => {
  const players = await setup(browser);
  await start(players);
  const stranger = await (await browser.newContext()).newPage();
  await stranger.goto(players.host.url());
  await expect(stranger.getByText('Вы наблюдаете за игрой')).toBeVisible();
  await expect(stranger.locator('[data-rack]')).toHaveCount(0);
});

for (const mode of ['Обычный', 'Кроссворд'] as const) {
  test(`tiles in two places at once: ${mode}`, async ({ browser }) => {
    const players = await setup(browser, async (host) => {
      await host.getByRole('radio', { name: new RegExp(mode) }).click();
    });
    const { first, second } = await start(players);
    await placeTiles(first, 2); // (7,7) and (7,8)
    await voteForDraft(first);
    await second.getByRole('button', { name: 'Засчитать', exact: true }).click();
    await expect(second.locator('.status')).toContainText('Ваш ход');

    // One tile under the first letter, one above the second: two separate words
    for (const [row, col] of [
      [8, 7],
      [6, 8],
    ] as const) {
      await second.locator('[data-rack] .tile').first().click();
      await cell(second, row, col).click();
      if (await second.locator('.letter-grid').count()) {
        await second.locator('[data-action="joker-letter"]').first().click();
      }
    }
    if (mode === 'Обычный') {
      await expect(second.locator('[data-action="submit"]')).toContainText('+');
      await voteForDraft(second);
      await expect(first.locator('.vote-panel')).toBeVisible();
      await expect(first.locator('.tile.pending')).toHaveCount(2);
    } else {
      await expect(second.locator('.actions .hint')).toContainText('в одну линию');
      await expect(second.locator('[data-action="submit"]')).toBeDisabled();
    }
  });
}

test('game with the computer: starts at once, thinks ~5 s, no voting', async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  await page.goto('/');
  await page.getByLabel('Ваше имя').fill('Аня');
  await page.getByRole('radio', { name: /Компьютер/ }).click();
  await page.getByRole('radio', { name: /Лёгкий/ }).click();
  await expect(page.locator('[data-submit]')).toHaveText('Начать игру');
  await page.locator('[data-submit]').click();
  await expect(page).toHaveURL(/\/g\/[a-z0-9]{6}$/);
  await expect(page.locator('.players')).toContainText('Компьютер · лёгкий');
  await expect(page.locator('[data-action="copy-link"]')).toHaveCount(0);

  // Whoever starts, the computer plays its turn after "thinking"
  if (await page.locator('.status.mine').isVisible())
    await page.locator('[data-action=pass]').click();
  await expect(page.locator('.bot-thinking [data-bot-phrase]')).not.toBeEmpty();
  const started = Date.now();
  await expect(page.locator('.status.mine')).toBeVisible({ timeout: 15_000 });
  expect(Date.now() - started).toBeGreaterThan(3_000);
  await expect(page.locator('.moves li').first()).toContainText('Компьютер');

  // The e2e dictionary is empty: any word is unknown, and there is no vote with the computer
  await placeTiles(page, 2);
  await page.locator('[data-action="submit"]').click();
  await expect(page.locator('[data-unknown]')).toContainText('голосования нет');
  await expect(page.locator('[data-action="vote-request"]')).toHaveCount(0);
});
