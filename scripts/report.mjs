// Where players report others: the page of services/support, once it runs somewhere. Its address is given to the build. Without
// one nothing of it is shown.
export function reportTo(given = process.env.GUANDAN_SUPPORT) {
  const address = given?.trim() ?? '';
  if (address && !/^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)+\/$/.test(address)) throw new Error('GUANDAN_SUPPORT has to be https://…/');
  return address;
}
