// What a session is known by: its agent's token, or else the id that its agent
// program gave it. The service keeps only these hashes of them. The page of a person
// has neither: it is known by the port where it comes in, and no hash is its key.
import { createHash } from 'node:crypto';

const sha256 = (data) => createHash('sha256').update(data).digest('hex');

export const ofToken = (token) => sha256(token);
export const PAGE = 'page';
export const ofId = (id) => sha256(`session ${id}`);
