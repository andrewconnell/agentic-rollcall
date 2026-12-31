// The one request an add-on makes with its key, the key itself, and what an
// add-on may keep and say of an answer. Node's error for a header that is
// not valid quotes the header, key included, so every reason here is in our
// own words and no caught error is passed on.
import { isObject } from '../adapters/shared.ts';
import { loadCatalog } from '../catalog.ts';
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

// `status` is there when the service refused
export type JsonAnswer = { data: unknown } | { reason: string; status?: number };

const MIN_KEY = 20;

// What a finding can well say: our own words, and the names of issues that the
// catalog maps. A key with a piece of them would take ordinary findings away.
const ordinaryText = (): string => [
  'AI discoverability', ...Object.values(NOTES),
  ...loadCatalog().rules.flatMap(({ title, description, judging, checks }) => [title, description, judging, ...Object.values(checks).flat()]),
].join('\n');

/** The key in the environment variable `name`, without the white space around it. */
export function readKey(name: string, env: ReadEnv): { key: string } | { reason: string } {
  const key = (env(name) ?? '').trim();
  if (key === '') return { reason: `${name} is not set` };
  if (!KEY.test(key)) return { reason: `${name} holds a character that a key cannot have` };
  if (key.length < MIN_KEY || keyFinder(key)(ordinaryText())) {
    return { reason: `${name} is shorter than ${MIN_KEY} characters or holds common words, so it is not used` };
  }
  return { key };
}

const PIECE = 8;

// the base64 of the key at each of the three places it can have in a longer
// text, without the characters at its ends that the text around it decides
const base64Of = (key: string): string[] => [0, 1, 2].map((before) => {
  const bytes = Buffer.concat([Buffer.alloc(before), Buffer.from(key)]);
  return bytes.toString('base64').slice(Math.ceil((before * 8) / 6), Math.floor((bytes.length * 8) / 6));
});

// A key has no white space, control character or character that is not shown,
// so one inside it only splits it.
const joined = (text: string): string => text.replace(/[\s\p{C}\p{Default_Ignorable_Code_Point}]/gu, '').toLowerCase();
const percentDecoded = (text: string): string =>
  text.replace(/(?:%[0-9a-f]{2})+/g, (bytes) => Buffer.from(bytes.replaceAll('%', ''), 'hex').toString());

/**
 * Says whether a text holds the key, or any 8 characters in a row of it: as it is, reversed, in base64,
 * base64url or hex, or percent-encoded, in any letter case, also with characters between that are not
 * shown. It is a precaution against an API that repeats the key, and no proof that a text holds none.
 */
export function keyFinder(key: string): (text: string) => boolean {
  const encoded = base64Of(key);
  const forms = [
    key, [...key].reverse().join(''), ...encoded,
    ...encoded.map((form) => form.replaceAll('+', '-').replaceAll('/', '_')), Buffer.from(key).toString('hex'),
  ].map((form) => form.toLowerCase());
  const pieces = new Set(forms.flatMap((form) =>
    Array.from({ length: Math.max(0, form.length - PIECE + 1) }, (_, at) => form.slice(at, at + PIECE))));
  // a form too short for a piece counts only whole
  const short = forms.filter((form) => form !== '' && form.length < PIECE);
  const isIn = (said: string): boolean => {
    if (short.some((form) => said.includes(form))) return true;
    for (let at = 0; at + PIECE <= said.length; at += 1) {
      if (pieces.has(said.slice(at, at + PIECE))) return true;
    }
    return false;
  };
  return (text) => {
    const said = joined(text);
    return isIn(said) || (said.includes('%') && isIn(joined(percentDecoded(said))));
  };
}

/** The closed list of what a report says of an answer that may not hold everything. */
export const NOTES = {
  noIssue: 'the answer held no issue at all',
  noCategory: 'the answer had no issue of the category this add-on reads',
  unknownFields: 'the answer had fields this add-on does not know',
  cutShort: 'the list may be cut short',
  unreadable: 'some entries of the answer could not be read',      // with how many
  heldKey: 'some text held the key and is left out',
} as const;

const REFUSALS: Readonly<Record<number, string>> = {
  401: 'the key was refused',
  403: 'the key, its plan or the project does not allow this',
  404: 'what was asked for was not found',
  429: 'too many requests, or nothing left of the quota',
};

/** What to say of a refusal when the service's own word, or the whole reason, holds a piece of the key. */
export const refusedWords = (status: number): string => `${REFUSALS[status] ?? 'the service refused the request'} (${status})`;

const inBrackets = (code: unknown): string => (typeof code === 'string' ? ` (${code})` : '');

function networkCode(error: unknown): unknown {
  const code = isObject(error) && isObject(error.cause) ? error.cause.code : undefined;
  return NETWORK_CODES.includes(code) ? code : undefined;
}

const MASKED_PIECE = 4;

// A word is held to more than other text, as a service may name a key by its
// start and stars: no 4 characters of the key, nor a shorter word out of it.
function tells(word: string, key: string): boolean {
  if (keyFinder(key)(word)) return true;
  const [said, secret] = [word.toLowerCase(), key.toLowerCase()];
  if (secret.includes(said)) return true;
  for (let at = 0; at + MASKED_PIECE <= said.length; at += 1) {
    if (secret.includes(said.slice(at, at + MASKED_PIECE))) return true;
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

// The service's own word for an error, when it is one word; null when that is a part of the key.
function serviceCode(text: string, key: string): string | null | undefined {
  const answer = parsed(text);
  if (!('data' in answer) || !isObject(answer.data)) return undefined;
  const { code, error } = answer.data;
  const word = typeof code === 'string' ? code : error;
  if (typeof word !== 'string' || !/^[A-Za-z][A-Za-z0-9_]{2,39}$/.test(word)) return undefined;
  return tells(word, key) ? null : word;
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

  let late: { reason: string; status?: number } = { reason: `no answer from ${host} within ${LIMIT_SECONDS} seconds` };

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
    const hint = hints[status] === undefined ? '' : `: ${hints[status]}`;
    const refused = (code?: string): string => `${host} answered ${status}${inBrackets(code)}${hint}`;
    // says more than the time does, when only the body of a refusal stalls
    if (status !== 200) late = { reason: refused(), status };
    const read = await readText(response);
    if (status !== 200) {
      const code = 'text' in read ? serviceCode(read.text, key) : undefined;
      return { reason: code === null ? refusedWords(status) : refused(code), status };
    }
    if ('error' in read) return unreached(read.error);
    if ('tooLarge' in read) return { reason: `the answer of ${host} is larger than ${MAX_MB} MB` };
    const answer = parsed(read.text);
    return 'data' in answer ? answer : { reason: `the answer of ${host} is not JSON` };
  };

  try {
    return await withinSeconds(LIMIT_SECONDS, late.reason, deps.startTimer, ask);
  } catch {
    return late;        // `ask` never rejects
  }
}
