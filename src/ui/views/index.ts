import type { RouteId } from '../router/routes';
import { aboutView } from './about';
import { calibrateView, mountCalibrate } from './calibrate';
import { landingView } from './landing';
import { mountSettings, settingsView } from './settings';
import { mountTalk, talkView } from './talk';
import type { ViewDefinition } from './types';

export type { MountContext, ViewDefinition } from './types';

/** View table. Templates interpolate no user data; behaviour is attached in `mount`. */
export const VIEWS: Readonly<Record<RouteId, ViewDefinition>> = {
  landing: { render: landingView },
  calibrate: { render: calibrateView, mount: (root, ctx) => mountCalibrate(root, ctx) },
  talk: { render: talkView, mount: mountTalk },
  settings: { render: settingsView, mount: mountSettings },
  about: { render: aboutView },
};
