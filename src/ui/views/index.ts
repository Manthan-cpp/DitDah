import type { RouteId } from '../router/routes';
import { aboutView } from './about';
import { calibrateView } from './calibrate';
import { landingView } from './landing';
import { settingsView } from './settings';
import { talkView } from './talk';

/**
 * View templates. Each returns static, trusted markup (no user data is interpolated) whose
 * single `<h1 id="{route}-title" tabindex="-1">` receives focus on navigation.
 */
export const VIEWS: Readonly<Record<RouteId, () => string>> = {
  landing: landingView,
  calibrate: calibrateView,
  talk: talkView,
  settings: settingsView,
  about: aboutView,
};
