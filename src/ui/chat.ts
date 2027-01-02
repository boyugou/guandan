/** The browser inside a chat app closes or stops its page when one goes back to the chat. A room has to go on. */
export const inChat = (agent = navigator.userAgent) => /MicroMessenger|\sQQ\/\d|Weibo/i.test(agent);

/** Where an invitation leads that stands somewhere in a text: to a room on the web, or to a device of the local network. */
export function invitationIn(text: string): { hash: string } | { href: string } | null {
  const web = /#r=([\w-]{22})(?![\w-])/.exec(text);
  if (web) return { hash: `#r=${web[1]}` };
  const lan = /\bhttp:\/\/(?:10|127|192\.168|169\.254|172\.(?:1[6-9]|2\d|3[01])|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7]))(?:\.\d{1,3}){1,3}(?::\d{1,5})?\/?(?=#join|$|\s)/.exec(text);
  return lan && !window.guandanApp && !window.guandanLan ? { href: `${lan[0].replace(/\/$/, '')}/#join` } : null;
}
