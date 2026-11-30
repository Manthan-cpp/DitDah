import type { RouteId } from '../router/routes';
import { aboutView } from './about';
import { calibrateView, mountCalibrate } from './calibrate';
import { landingView, mountLanding } from './landing';
import { mountReceive, receiveView } from './receive';
import { mountSettings, settingsView } from './settings';
import { mountTalk, talkView } from './talk';
import { mountTransmit, transmitView } from './transmit';
import type { ViewDefinition } from './types';

export type { MountContext, ViewDefinition } from './types';

/** View table. Templates interpolate no user data; behaviour is attached in `mount`. */
export const VIEWS: Readonly<Record<RouteId, ViewDefinition>> = {
  landing: { render: landingView, mount: mountLanding },
  calibrate: { render: calibrateView, mount: (root, ctx) => mountCalibrate(root, ctx) },
  transmit: { render: transmitView, mount: mountTransmit },
  receive: { render: receiveView, mount: mountReceive },
  talk: { render: talkView, mount: mountTalk },
  settings: { render: settingsView, mount: mountSettings },
  about: { render: aboutView },
};
