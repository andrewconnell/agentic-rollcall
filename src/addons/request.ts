// The one request an add-on makes with its key, and the key itself. Node's
// error for a header that is not valid quotes the header, key included, so
// every reason here is in our own words and no caught error is passed on.
import { isObject } from '../adapters/shared.ts';
import { readBody, withinSeconds } from '../own/fetcher.ts';
import type { Deps } from '../types.ts';
import type { ReadEnv } from './addon.ts';

const LIMIT_SECONDS = 30;           // headers and body together
const MAX_MB = 2;
const MAX_BYTES = MAX_MB * 1024 * 1024;
const KEY = /^[\x21-\x7e]+$/;

// what Node says of a connection that failed; no other code is passed on
const NETWORK_CODES: readonly unknown[] = [
  'ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ECONNRESET', 'EHOSTUNREACH', 'ENETUNREACH', 'EPIPE', 'ETIMEDOUT',
  'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_BODY_TIMEOUT', 'UND_ERR_SOCKET',
  'CERT_HAS_EXPIRED', 'DEPTH_ZERO_SELF_SIGNED_CERT', 'SELF_SIGNED_CERT_IN_CHAIN',
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY', 'ERR_TLS_CERT_ALTNAME_INVALID',
];

export type JsonAnswer = { data: unknown } | { reason: string };

/** The key in the environment variable `name`, without the white space around it. */
export function readKey(name: string, env: ReadEnv): { key: string } | { reason: string } {
  const key = (env(name) ?? '').trim();
  if (key === '') return { reason: `${name} is not set` };
  return KEY.test(key) ? { key } : { reason: `${name} holds a character that a key cannot have` };
}

const inBrackets = (code: unknown): string => (typeof code === 'string' ? ` (${code})` : '');

function networkCode(error: unknown): unknown {
  const code = isObject(error) && isObject(error.cause) ? error.cause.code : undefined;
  return NETWORK_CODES.includes(code) ? code : undefined;
}

const PIECE = 4;

// whether a word holds the key, or any 4 characters of it, as a masked key does
function tells(word: string, key: string): boolean {
  const [said, secret] = [word.toLowerCase(), key.toLowerCase()];
  if (said.includes(secret) || secret.includes(said)) return true;
  for (let at = 0; at + PIECE <= said.length; at += 1) {
    if (secret.includes(said.slice(at, at + PIECE))) return true;
  }
  return false;
}

// a rejection is an outcome here: a status is worth saying without its body
async function readText(response: Response): Promise<{ text: string } | { tooLarge: true } | { error: unknown }> {
  try {
    const { body, truncated } = await readBody(response, MAX_BYTES);
    return truncated ? { tooLarge: true } : { text: body };
  } catch (error) {
    return { error };
  }
}

function parsed(text: string): JsonAnswer {
  try {
    return { data: JSON.parse(text) as unknown };
  } catch {
    return { reason: 'not JSON' };
  }
}

// The service's own word for an error, when it is one word and no part of the key.
function serviceCode(text: string, key: string): string | undefined {
  const answer = parsed(text);
  if (!('data' in answer) || !isObject(answer.data)) return undefined;
  const { code, error } = answer.data;
  const word = typeof code === 'string' ? code : error;
  return typeof word === 'string' && /^[A-Za-z][A-Za-z0-9_]{2,39}$/.test(word) && !tells(word, key) ? word : undefined;
}

/**
 * One authorized GET for JSON, whose redirect is a refusal. `url` is on the add-on's own host, never one
 * that an answer names. `hints` says what to do about a status. Never rejects, and a reason never holds
 * the key.
 */
export async function askJson(
  url: string, key: string, deps: Deps, hints: Readonly<Record<number, string>>,
): Promise<JsonAnswer> {
  if (!KEY.test(key)) return { reason: 'the key is empty or holds a character that a key cannot have' };
  const { host } = new URL(url);
  const unreached = (error: unknown): JsonAnswer => ({ reason: `${host} could not be reached${inBrackets(networkCode(error))}` });

  // turns each failure into a reason, so that it never rejects
  const ask = async (signal: AbortSignal): Promise<JsonAnswer> => {
    let response: Response;
    try {
      const headers = { accept: 'application/json', authorization: `Bearer ${key}` };
      response = await deps.fetch(url, { headers, redirect: 'manual', signal });
    } catch (error) {
      return unreached(error);
    }
    const { status } = response;
    const read = await readText(response);
    if (status !== 200) {
      const hint = hints[status];
      const code = 'text' in read ? serviceCode(read.text, key) : undefined;
      return { reason: `${host} answered ${status}${inBrackets(code)}${hint === undefined ? '' : `: ${hint}`}` };
    }
    if ('error' in read) return unreached(read.error);
    if ('tooLarge' in read) return { reason: `the answer of ${host} is larger than ${MAX_MB} MB` };
    const answer = parsed(read.text);
    return 'data' in answer ? answer : { reason: `the answer of ${host} is not JSON` };
  };

  const late = `no answer from ${host} within ${LIMIT_SECONDS} seconds`;
  try {
    return await withinSeconds(LIMIT_SECONDS, late, deps.startTimer, ask);
  } catch {
    return { reason: late };        // `ask` never rejects
  }
}
