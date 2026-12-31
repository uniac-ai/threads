// What the service answers when it does not do what was asked. `status` is the
// HTTP status, `code` a word a program can act on, and `details` its facts.
export class Refusal extends Error {
  constructor(status, code, message, details = {}) {
    super(message);
    Object.assign(this, { status, code, details });
  }
}

export const invalid = (message) => new Refusal(422, 'invalid', message);
export const notFound = (message) => new Refusal(404, 'not_found', message);
export const conflict = (message, details) => new Refusal(409, 'conflict', message, details);
export const taken = (message, holders) => new Refusal(409, 'taken', message, { holders });
export const outdated = (version) => new Refusal(409, 'outdated', `This service is ${version}, and what asks it another one that doesn't fit.`, { version });
export const locked = () => new Refusal(401, 'locked', 'The service doesn\'t know this computer, or no longer. "Connect a computer" on the page of the person lets it in.');
