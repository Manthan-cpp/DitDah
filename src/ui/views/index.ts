import type { RouteId } from '../router/routes';
import { historyView, mountHistory } from './history';
import { landingView, mountLanding } from './landing';
import { mountReceive, receiveView } from './receive';
import { mountTransmit, transmitView } from './transmit';
import type { ViewDefinition } from './types';

export type { MountContext, ViewDefinition } from './types';

/** View table. Templates interpolate no user data; behaviour is attached in `mount`. */
export const VIEWS: Readonly<Record<RouteId, ViewDefinition>> = {
  landing: { render: landingView, mount: mountLanding },
  transmit: { render: transmitView, mount: mountTransmit },
  receive: { render: receiveView, mount: mountReceive },
  history: { render: historyView, mount: mountHistory },
};
