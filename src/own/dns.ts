// A small DNS client for the record types that Node's resolver functions refuse.
// It asks the resolver of the machine, which does the searching.
import { randomInt } from 'node:crypto';
import { createSocket } from 'node:dgram';
import { getServers } from 'node:dns';
import { connect, isIP } from 'node:net';
import type { Deps, DnsRecord, DnsType } from '../types.ts';

const SERVERS = 2;                  // asked at most
const LIMIT_SECONDS = 5;            // for one server, TCP included
const TYPES: Record<DnsType, number> = { SVCB: 64, HTTPS: 65, TXT: 16 };
const IN = 1;                       // the class of internet records
const HEADER = 12;                  // bytes
const MAX_NAME = 255;               // bytes, as sent
const MAX_POINTERS = 20;            // followed in one name
const IS_ANSWER = 0x8000;
const IS_TRUNCATED = 0x0200;
const RECURSE = 0x0100;
const NO_SUCH_NAME = 3;

export interface DnsTransport {
  servers(): string[];              // as node:dns getServers() writes them
  udp(server: string, query: Uint8Array, signal: AbortSignal): Promise<Uint8Array>;
  tcp(server: string, query: Uint8Array, signal: AbortSignal): Promise<Uint8Array>;   // without the length in front
}

// as names are compared: in lower case, without the final dot
const plain = (name: string): string => name.toLowerCase().replace(/\.$/, '');

/** True for a name that a lookup can ask for: labels of letters, digits, `-` and `_`. */
export function isDnsName(name: string): boolean {
  const labels = plain(name).split('.');
  // with the length in front of each label, and the root at the end
  return labels.every((label) => /^[a-z0-9_-]{1,63}$/.test(label))
    && labels.reduce((sum, label) => sum + label.length + 1, 1) <= MAX_NAME;
}

/** One question, for the resolver to follow up. Throws on a name that DNS cannot hold. */
export function encodeQuery(id: number, name: string, type: DnsType): Uint8Array {
  if (!isDnsName(name)) throw new Error(`${name} is not a name to look up`);
  const labels = plain(name).split('.');
  const header = Buffer.alloc(HEADER);
  header.writeUInt16BE(id, 0);
  header.writeUInt16BE(RECURSE, 2);
  header.writeUInt16BE(1, 4);       // questions
  const end = Buffer.alloc(5);      // the root, the type and the class
  end.writeUInt16BE(TYPES[type], 1);
  end.writeUInt16BE(IN, 3);
  return Buffer.concat([header, ...labels.flatMap((label) => [Buffer.of(label.length), Buffer.from(label)]), end]);
}

// A character that is not plain text, or that separates labels, is written
// as in a zone file.
const escaped = (label: string): string => label
  .replace(/[.\\]/g, '\\$&')
  .replace(/[^!-~]/g, (char) => `\\${String(char.charCodeAt(0)).padStart(3, '0')}`);

// The name at `at`, and where what follows it starts. A name can end in a
// pointer to another, so both the pointers and the length are bounded. Reading
// past the end of the message throws, as everywhere here.
function readName(message: Buffer, at: number): { name: string; next: number } {
  const labels: string[] = [];
  let size = 0;
  let pointers = 0;
  let next: number | null = null;   // set at the first pointer
  let here = at;
  for (;;) {
    const length = message.readUInt8(here);
    if (length >= 0xc0) {
      pointers += 1;
      if (pointers > MAX_POINTERS) throw new Error('a DNS name that does not end');
      next ??= here + 2;
      here = message.readUInt16BE(here) & 0x3fff;
      continue;
    }
    // the two other forms were never put to use
    if (length > 63) throw new Error('a DNS name that cannot be read');
    here += 1;
    if (length === 0) return { name: labels.join('.').toLowerCase(), next: next ?? here };
    size += length + 1;
    if (size >= MAX_NAME || here + length > message.length) throw new Error('a DNS name that is too long');
    labels.push(escaped(message.toString('latin1', here, here + length)));
    here += length;
  }
}

function readTexts(data: Buffer): string {
  const strings: Buffer[] = [];
  for (let at = 0; at < data.length;) {
    const end = at + 1 + data.readUInt8(at);
    if (end > data.length) throw new Error('a DNS text that is cut off');
    strings.push(data.subarray(at + 1, end));
    at = end;
  }
  return Buffer.concat(strings).toString();
}

interface Decoded { truncated: boolean; code: number; records: DnsRecord[] }

function readAnswer(message: Buffer, id: number, name: string, type: DnsType): Decoded {
  const flags = message.readUInt16BE(2);
  if (message.readUInt16BE(0) !== id || (flags & IS_ANSWER) === 0) throw new Error('not the answer to this DNS query');
  const code = flags & 0xf;
  // a server that could not read the question may leave it out
  if (code !== 0 && code !== NO_SUCH_NAME) return { truncated: false, code, records: [] };
  if (message.readUInt16BE(4) !== 1) throw new Error('a DNS answer without its question');
  const question = readName(message, HEADER);
  if (question.name !== plain(name) || message.readUInt16BE(question.next) !== TYPES[type]
    || message.readUInt16BE(question.next + 2) !== IN) {
    throw new Error('a DNS answer to another question');
  }
  if ((flags & IS_TRUNCATED) !== 0) return { truncated: true, code, records: [] };

  const records: DnsRecord[] = [];
  let at = question.next + 4;
  for (let left = message.readUInt16BE(6); left > 0; left -= 1) {
    const { next } = readName(message, at);
    const start = next + 10;        // after the type, class, lifetime and length
    const end = start + message.readUInt16BE(next + 8);
    if (end > message.length) throw new Error('a DNS record that is cut off');
    // others are passed over, such as the CNAMEs that lead to the name
    if (message.readUInt16BE(next) === TYPES[type] && message.readUInt16BE(next + 2) === IN) {
      if (type === 'TXT') {
        records.push({ type, text: readTexts(message.subarray(start, end)) });
      } else {
        const target = readName(message, start + 2);
        if (target.next > end) throw new Error('a DNS record that is cut off');
        records.push({ type, priority: message.readUInt16BE(start), target: target.name });
      }
    }
    at = end;
  }
  return { truncated: false, code, records };
}

/**
 * Reads the answer to the question that `encodeQuery` wrote. A truncated one gives no records.
 * Throws on a message that cannot be read, or that answers something else.
 */
export function decodeAnswer(bytes: Uint8Array, id: number, name: string, type: DnsType): Decoded {
  try {
    return readAnswer(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength), id, name, type);
  } catch (error) {
    // what a buffer throws for a read past its end
    if (error instanceof RangeError) throw new Error('a DNS message that is cut off');
    throw error;
  }
}

// `1.1.1.1`, `1.1.1.1:53`, `2001:db8::1` or `[2001:db8::1]:53`
function addressOf(server: string): { host: string; port: number } {
  if (isIP(server) !== 0) return { host: server, port: 53 };
  const colon = server.lastIndexOf(':');
  return { host: server.slice(0, colon).replace(/^\[|\]$/g, ''), port: Number(server.slice(colon + 1)) };
}

const NOT_FINISHED = 'the connection closed before the DNS answer was whole';

export const liveTransport: DnsTransport = {
  servers: getServers,

  udp(server, query, signal) {
    const { host, port } = addressOf(server);
    const finished = new AbortController();     // closes the socket
    return new Promise<Uint8Array>((resolve, reject) => {
      const socket = createSocket({
        type: isIP(host) === 6 ? 'udp6' : 'udp4', signal: AbortSignal.any([signal, finished.signal]),
      });
      socket.on('message', (answer) => {
        // anything else is a stray packet, and the answer may still come
        if (answer.subarray(0, 2).equals(query.subarray(0, 2))) resolve(answer);
      });
      socket.on('error', reject);
      socket.on('close', () => reject(new Error(NOT_FINISHED)));
      socket.on('connect', () => socket.send(query));
      socket.connect(port, host);               // takes answers from this server only
    }).finally(() => finished.abort());
  },

  tcp(server, query, signal) {
    const { host, port } = addressOf(server);
    return new Promise<Uint8Array>((resolve, reject) => {
      const socket = connect({ host, port, signal });
      const pieces: Buffer[] = [];
      let size = 0;
      let whole: number | null = null;          // set once the length has arrived
      socket.on('data', (piece: Buffer) => {
        pieces.push(piece);
        size += piece.length;
        if (whole === null && size >= 2) whole = 2 + Buffer.concat(pieces).readUInt16BE(0);
        if (whole === null || size < whole) return;
        resolve(Buffer.concat(pieces).subarray(2, whole));
        socket.destroy();
      });
      socket.on('error', reject);
      socket.on('close', () => reject(new Error(NOT_FINISHED)));
      const length = Buffer.alloc(2);
      length.writeUInt16BE(query.length);
      socket.write(Buffer.concat([length, query]));
    });
  },
};

// A system error's text names the address of the resolver, and a reason is
// published with the report.
function withoutAddress(error: unknown): unknown {
  return error instanceof Error && 'code' in error && typeof error.code === 'string' ? new Error(error.code) : error;
}

export function createLookup(transport: DnsTransport, startTimer: Deps['startTimer']): Deps['lookup'] {
  const ask = async (server: string, name: string, type: DnsType, signal: AbortSignal): Promise<DnsRecord[]> => {
    const id = randomInt(0x10000);
    const query = encodeQuery(id, name, type);
    let answer = decodeAnswer(await transport.udp(server, query, signal), id, name, type);
    if (answer.truncated) {
      answer = decodeAnswer(await transport.tcp(server, query, signal), id, name, type);
      if (answer.truncated) throw new Error('the DNS answer is cut off');
    }
    if (answer.code !== 0 && answer.code !== NO_SUCH_NAME) {
      throw new Error(`the resolver answered with code ${answer.code}`);
    }
    return answer.records;
  };

  const limited = async (server: string, name: string, type: DnsType): Promise<DnsRecord[]> => {
    const controller = new AbortController();
    let cancel!: () => void;        // set by the executor below, which runs at once
    const expired = new Promise<never>((_, reject) => {
      cancel = startTimer(LIMIT_SECONDS * 1000, () => {
        reject(new Error(`no answer within ${LIMIT_SECONDS} seconds`));
        controller.abort();
      });
    });
    try {
      return await Promise.race([ask(server, name, type, controller.signal), expired]);
    } finally {
      cancel();
    }
  };

  return async (name, type) => {
    let cause: unknown = new Error('this machine names no resolver');
    for (const server of transport.servers().slice(0, SERVERS)) {
      try {
        return await limited(server, name, type);
      } catch (error) {
        cause = withoutAddress(error);
      }
    }
    throw new Error(`no DNS answer for ${name} (${type})`, { cause });
  };
}
