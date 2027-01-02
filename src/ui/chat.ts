/** The browser inside a chat app closes or stops its page when one goes back to the chat. A room has to go on. */
export const inChat = (agent = navigator.userAgent) => /MicroMessenger|\sQQ\/\d|Weibo/i.test(agent);
