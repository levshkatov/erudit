import { DEFAULT_SETTINGS } from '../game/settings.ts';
import type { PageContext } from '../types/api/pages.ts';
import { homePage } from '../views/home.ts';

export const url = '/';

export default async ({ assetVersion }: PageContext): Promise<string> =>
  homePage(assetVersion, DEFAULT_SETTINGS);
