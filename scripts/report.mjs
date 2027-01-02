// Where players report other players: a mail address that is given to the build, and never to the repository. Without one
// nothing of it is shown.
export function reportTo(given = process.env.GUANDAN_REPORT_TO) {
  const address = given?.trim() ?? '';
  if (address && !/^[\w.+-]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(address)) throw new Error('GUANDAN_REPORT_TO is not a mail address');
  return address;
}
