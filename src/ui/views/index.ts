import type { RouteId } from '../router/routes';
import { aboutView } from './about';
import { calibrateView } from './calibrate';
import { landingView } from './landing';
import { settingsView } from './settings';
import { mountTalk, talkView } from './talk';
import type { ViewDefinition } from './types';

export type { MountContext, ViewDefinition } from './types';

/** View table. Templates interpolate no user data; behaviour is attached in `mount`. */
export const VIEWS: Readonly<Record<RouteId, ViewDefinition>> = {
  landing: { render: landingView },
  calibrate: { render: calibrateView },
  talk: { render: talkView, mount: mountTalk },
  settings: { render: settingsView },
  about: { render: aboutView },
};
