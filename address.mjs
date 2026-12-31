// Where a service is: at the name of a host, over HTTPS alone, since a token goes there, or on this
// computer itself. People copy it with more around it, or without the https://.
export function addressOf(given) {
  const { protocol, hostname, origin } = URL.parse(given.includes('://') ? given : `https://${given.trim()}`) ?? {};
  if (['localhost', '127.0.0.1', '[::1]'].includes(hostname)) return /^https?:$/.test(protocol) ? origin : undefined;
  return protocol === 'https:' && /^[a-z\d-]+(\.[a-z\d-]+)+$/.test(hostname) ? origin : undefined;
}
