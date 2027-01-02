import { supportOrigin } from '../src/net/service.ts';

// Validate the base address of the support page before including it in a build.
export function reportTo(given = process.env.GUANDAN_SUPPORT ?? supportOrigin + '/') {
  const address = given?.trim() ?? '';
  if (address && !/^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)+\/$/.test(address)) throw new Error('GUANDAN_SUPPORT has to be https://…/');
  return address;
}
