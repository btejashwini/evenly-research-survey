// The one delivery object the app uses, built from the runtime configuration.
import { config } from '../config';
import { createDelivery } from './delivery';
import { createOutbox, type KeyValueStore } from './outbox';
import { sendResponse } from './submit';
import { saveResponse } from './storage';

function deviceStore(): KeyValueStore {
  try {
    return window.localStorage;
  } catch {
    // No usable storage at all: behave as an always-empty, always-failing store.
    return { getItem: () => null, setItem: () => { throw new Error('no storage'); }, removeItem: () => undefined };
  }
}

export const outbox = createOutbox(deviceStore());

export const delivery = createDelivery({
  transport: config.transport,
  mode: config.mode,
  url: config.submitUrl,
  send: (url, payload) => sendResponse(url, payload),
  outbox,
  saveLocalCopy: (payload) => { saveResponse(payload); },
});
