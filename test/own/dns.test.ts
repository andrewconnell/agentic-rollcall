import { createSocket, type Socket } from 'node:dgram';
import { subscribe, unsubscribe } from 'node:diagnostics_channel';
import { getServers } from 'node:dns';
import { once } from 'node:events';
import { createServer, type AddressInfo } from 'node:net';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { createLookup, decodeAnswer, encodeQuery, liveTransport, type DnsTransport } from '../../src/own/dns.ts';
import type { DnsType } from '../../src/types.ts';

const NAME = '_index._agents.a.test';
const TYPE = { CNAME: 5, TXT: 16, SVCB: 64, HTTPS: 65 };
const QUESTION = [0xc0, 12];                // a pointer to the name of the question

const u16 = (value: number): number[] => [value >> 8, value & 0xff];
const name = (text: string): number[] => [...text.split('.').flatMap((label) => [label.length, ...Buffer.from(label)]), 0];
const record = (type: number, data: number[], { owner = QUESTION, length = data.length, inClass = 1 } = {}): number[] =>
  [...owner, ...u16(type), ...u16(inClass), 0, 0, 0, 60, ...u16(length), ...data];

interface Message { id?: number; flags?: number; questions?: number; question?: number[]; count?: number }

// an answer to the question for `NAME` and `type`, with what `over` changes
function message(type: DnsType, records: number[][], over: Message = {}): Uint8Array {
  const { id = 7, flags = 0x8180, questions = 1, count = records.length } = over;
  const question = over.question ?? [...name(NAME), ...u16(TYPE[type]), 0, 1];
  return Uint8Array.from([...u16(id), ...u16(flags), ...u16(questions), ...u16(count), 0, 0, 0, 0, ...question, ...records.flat()]);
}
const decode = (type: DnsType, records: number[][], over?: Message) => decodeAnswer(message(type, records, over), 7, NAME, type);

describe('encodeQuery', () => {
  it('writes one question, for the resolver to follow up', () => {
    expect([...encodeQuery(0x1234, `${NAME.toUpperCase()}.`, 'SVCB')]).toEqual([
      0x12, 0x34, 0x01, 0x00, 0, 1, 0, 0, 0, 0, 0, 0,
      6, ...Buffer.from('_index'), 7, ...Buffer.from('_agents'), 1, 97, 4, ...Buffer.from('test'), 0,
      0, 64, 0, 1,
    ]);
  });

  it.each([['HTTPS', 65], ['TXT', 16]] as const)('asks for %s as type %i', (type, code) => {
    expect([...encodeQuery(0, 'a.test', type).slice(-4)]).toEqual([0, code, 0, 1]);
  });

  it('takes the longest name that DNS holds, and no longer one', () => {
    const longest = `${'a.'.repeat(126)}a`;
    expect(encodeQuery(0, longest, 'TXT')).toHaveLength(12 + 255 + 4);
    expect(() => encodeQuery(0, `a${longest}`, 'TXT')).toThrow('is not a name to look up');
  });

  it.each(['', 'a..test', `${'a'.repeat(64)}.test`, 'é.test', 'a b'])('refuses the name %j', (bad) => {
    expect(() => encodeQuery(0, bad, 'TXT')).toThrow('is not a name to look up');
  });
});

describe('decodeAnswer', () => {
  it('reads SVCB and HTTPS records, with compressed names', () => {
    // the target ends in a pointer to `a.test` in the question
    const target = [7, ...Buffer.from('Catalog'), 0xc0, 12 + 7 + 8];
    expect(decode('SVCB', [record(64, [0, 1, ...target, 0, 1, 0, 3, 2, 104, 50])])).toEqual({
      truncated: false, code: 0, records: [{ type: 'SVCB', priority: 1, target: 'catalog.a.test' }],
    });
    expect(decode('HTTPS', [record(65, [1, 0, 0])]).records).toEqual([{ type: 'HTTPS', priority: 256, target: '' }]);
  });

  it('joins the strings of a TXT record', () => {
    const [first, second] = [Buffer.from('proto=é'), Buffer.from(' b')];
    expect(decode('TXT', [record(16, [first.length, ...first, 0, second.length, ...second]), record(16, [])]).records)
      .toEqual([{ type: 'TXT', text: 'proto=é b' }, { type: 'TXT', text: '' }]);
  });

  it('passes over records of another type or class', () => {
    const records = [
      record(5, name('b.test')), record(64, [0, 9, 0], { inClass: 3 }), record(64, [0, 1, ...name('c.test')], { owner: name('b.test') }),
    ];
    expect(decode('SVCB', records).records).toEqual([{ type: 'SVCB', priority: 1, target: 'c.test' }]);
  });

  it('escapes what is not plain text in a name', () => {
    expect(decode('SVCB', [record(64, [0, 1, 5, 97, 46, 92, 10, 200, 0])]).records)
      .toEqual([{ type: 'SVCB', priority: 1, target: 'a\\.\\\\\\010\\200' }]);
  });

  it('keeps an escaped dot at the end of a name, and puts it in lower case', () => {
    expect(decode('SVCB', [record(64, [0, 1, 2, 65, 46, 0])]).records).toEqual([{ type: 'SVCB', priority: 1, target: 'a\\.' }]);
  });

  it('follows 20 pointers in one name, and no more', () => {
    // the data of the first record is a chain of pointers, whose last leads to the question
    const chain = (length: number) => {
      const data = message('SVCB', []).length + 12;
      const pointers = Array.from({ length }, (_, index) => [0xc0, index === length - 1 ? 12 : data + 2 * (index + 1)]);
      return decode('SVCB', [record(5, pointers.flat()), record(64, [0, 1, 0], { owner: [0xc0, data] })]);
    };
    expect(chain(19).records).toHaveLength(1);
    expect(() => chain(20)).toThrow('does not end');
  });

  it('gives the code, and says when the answer is truncated', () => {
    expect(decode('TXT', [], { flags: 0x8183 })).toEqual({ truncated: false, code: 3, records: [] });
    expect(decode('TXT', [], { flags: 0x8182, questions: 0, question: [] })).toEqual({ truncated: false, code: 2, records: [] });
    expect(decode('TXT', [[1, 2, 3]], { flags: 0x8380 })).toEqual({ truncated: true, code: 0, records: [] });
  });

  it('reads a message that is part of a larger buffer', () => {
    const whole = message('TXT', [record(16, [1, 97])]);
    expect(decodeAnswer(Uint8Array.from([9, 9, ...whole]).subarray(2), 7, NAME, 'TXT').records).toEqual([{ type: 'TXT', text: 'a' }]);
  });

  it.each<[string, Message, string]>([
    ['another id', { id: 8 }, 'not the answer'],
    ['a query', { flags: 0x0100 }, 'not the answer'],
    ['no question', { questions: 0, question: [] }, 'without its question'],
    ['another name', { question: [...name('_index._agents.b.test'), 0, 64, 0, 1] }, 'another question'],
    ['another type', { question: [...name(NAME), 0, 16, 0, 1] }, 'another question'],
    ['another class', { question: [...name(NAME), 0, 64, 0, 3] }, 'another question'],
  ])('refuses %s', (_, over, reason) => {
    expect(() => decode('SVCB', [record(64, [0, 1, 0])], over)).toThrow(reason);
  });

  const start = message('SVCB', []).length;    // of the first record
  it.each<[string, number[][], Message, string]>([
    ['a pointer to itself', [record(64, [0, 1, 0], { owner: [0xc0, start] })], {}, 'does not end'],
    ['two pointers to each other', [record(64, [0, 1, 0], { owner: [0xc0, start + 2, 0xc0, start] })], {}, 'does not end'],
    ['a loop that grows the name', [record(64, [0, 1, 0], { owner: [63, ...Array<number>(63).fill(97), 0xc0, start] })], {}, 'too long'],
    ['a pointer past the end', [record(64, [0, 1, 0], { owner: [0xff, 0xff] })], {}, 'message that is cut off'],
    ['a label of a form never used', [record(64, [0, 1, 0], { owner: [0x80, 0] })], {}, 'cannot be read'],
    ['a label past the end', [[63, 97]], { count: 1 }, 'too long'],
    ['a record past the end', [record(64, [0, 1, 0], { length: 4 })], {}, 'cut off'],
    ['a target past its record', [record(64, [0, 1, 0], { length: 2 })], {}, 'cut off'],
    ['fewer records than it says', [record(64, [0, 1, 0])], { count: 65535 }, 'message that is cut off'],
    ['a record without its data', [[...QUESTION, 0, 64]], {}, 'message that is cut off'],
  ])('refuses %s', (_, records, over, reason) => {
    expect(() => decode('SVCB', records, over)).toThrow(reason);
  });

  it('refuses a text past its record, and a message without a header', () => {
    expect(() => decode('TXT', [record(16, [5, 97])])).toThrow('cut off');
    expect(() => decodeAnswer(new Uint8Array(3), 0, NAME, 'TXT')).toThrow('message that is cut off');
  });
});

const found = record(16, [1, 97]);

// A transport whose servers answer in turn, with the id of the query.
function lookupWith(
  udp: Array<Message & { records?: number[][] } | Error | null>, tcp: Message & { records?: number[][] } = {}, servers = ['1.1.1.1', '2.2.2.2', '3.3.3.3'],
) {
  const asked: string[] = [];
  const timers: Array<{ ms: number; expire: () => void; cancelled: boolean }> = [];
  const signals: AbortSignal[] = [];
  const answer = (query: Uint8Array, { records = [], ...over }: Message & { records?: number[][] }): Uint8Array =>
    message('TXT', records, { id: query[0]! * 256 + query[1]!, ...over });
  const transport: DnsTransport = {
    servers: () => servers,
    udp: async (server, query, signal) => {
      asked.push(`udp ${server}`);
      signals.push(signal);
      const next = udp.shift()!;
      if (next instanceof Error) throw next;
      return next === null ? new Promise(() => {}) : answer(query, next);
    },
    tcp: async (server, query) => {
      asked.push(`tcp ${server}`);
      return answer(query, tcp);
    },
  };
  const lookup = createLookup(transport, (ms, expire) => {
    const timer = { ms, expire, cancelled: false };
    timers.push(timer);
    return () => { timer.cancelled = true; };
  });
  return { asked, timers, signals, look: () => lookup(NAME, 'TXT') };
}

describe('createLookup', () => {
  it('gives the records of the first server', async () => {
    const { look, asked, timers } = lookupWith([{ records: [found] }]);
    expect(await look()).toEqual([{ type: 'TXT', text: 'a' }]);
    expect(asked).toEqual(['udp 1.1.1.1']);
    expect(timers).toMatchObject([{ ms: 5000, cancelled: true }]);
  });

  it('finds nothing where the name or the type does not exist', async () => {
    expect(await lookupWith([{ flags: 0x8183 }]).look()).toEqual([]);
    expect(await lookupWith([{}]).look()).toEqual([]);
  });

  it.each<[string, Message | Error]>([
    ['a failure', { flags: 0x8182 }], ['a wrong id', { id: 70000 }], ['an error', new Error('refused')],
  ])('asks the second server after %s', async (_, first) => {
    const { look, asked } = lookupWith([first, { records: [found] }]);
    expect(await look()).toHaveLength(1);
    expect(asked).toEqual(['udp 1.1.1.1', 'udp 2.2.2.2']);
  });

  it('asks again over TCP for a truncated answer', async () => {
    const { look, asked, timers } = lookupWith([{ flags: 0x8380 }], { records: [found] });
    expect(await look()).toHaveLength(1);
    expect(asked).toEqual(['udp 1.1.1.1', 'tcp 1.1.1.1']);
    expect(timers).toHaveLength(1);
  });

  it('does not take an answer that is cut off over TCP too for one without records', async () => {
    const cutOff = { flags: 0x8380 };
    await expect(lookupWith([cutOff, cutOff], cutOff).look()).rejects.toMatchObject({
      cause: new Error('the DNS answer is cut off'),
    });
  });

  it('rejects when two servers gave no answer, with the last reason', async () => {
    const { look, asked } = lookupWith([new Error('refused'), { flags: 0x8185 }]);
    await expect(look()).rejects.toMatchObject({
      message: `no DNS answer for ${NAME} (TXT)`, cause: new Error('the resolver answered with code 5'),
    });
    expect(asked).toHaveLength(2);
  });

  it('names a system error by its code, as its text has the address of the resolver', async () => {
    const error = Object.assign(new Error('connect ECONNREFUSED 10.0.0.2:53'), { code: 'ECONNREFUSED' });
    await expect(lookupWith([error, error]).look()).rejects.toMatchObject({ cause: new Error('ECONNREFUSED') });
  });

  it('gives a server 5 seconds', async () => {
    const { look, timers, signals } = lookupWith([null, null]);
    const failed = expect(look()).rejects.toMatchObject({ cause: new Error('no answer within 5 seconds') });
    for (const index of [0, 1]) {
      await new Promise((resolve) => setImmediate(resolve));
      timers[index]!.expire();
    }
    await failed;
    expect(signals.map(({ aborted }) => aborted)).toEqual([true, true]);
  });

  it('rejects when the machine names no resolver', async () => {
    await expect(lookupWith([], {}, []).look()).rejects.toMatchObject({ cause: new Error('this machine names no resolver') });
  });
});

describe('liveTransport', () => {
  const never = new AbortController().signal;
  const query = Uint8Array.of(1, 2, 3);

  // sends each of `before`, then the query and a 9
  async function udpServer(answers: boolean, before: number[][] = []): Promise<number> {
    const server = createSocket('udp4');
    onTestFinished(() => { server.close(); });
    if (answers) server.on('message', (asked, from) => {
      for (const packet of [...before, [...asked, 9]]) server.send(Uint8Array.from(packet), from.port, from.address);
    });
    await new Promise<void>((resolve) => server.bind(0, '127.0.0.1', resolve));
    return server.address().port;
  }

  // sends each piece on its own, then closes when `closes`
  async function tcpServer(pieces: number[][], closes = false) {
    const asked: number[] = [];
    const state = { closed: false };
    const server = createServer((socket) => {
      socket.on('error', () => {});
      socket.on('close', () => { state.closed = true; });
      socket.once('data', async (data: Buffer) => {
        asked.push(...data);
        for (const piece of pieces) {
          socket.write(Uint8Array.from(piece));
          await new Promise((resolve) => setTimeout(resolve, 10));
        }
        if (closes) socket.end();
      });
    });
    onTestFinished(() => { server.close(); });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    return { port: (server.address() as AddressInfo).port, asked, state };
  }

  it('asks the resolver of the machine', () => {
    expect(liveTransport.servers()).toEqual(getServers());
  });

  it('sends a query over UDP and gives the answer', async () => {
    expect([...await liveTransport.udp(`127.0.0.1:${await udpServer(true)}`, query, never)]).toEqual([1, 2, 3, 9]);
  });

  it('passes over UDP packets with another id', async () => {
    const port = await udpServer(true, [[9, 9, 9], [1]]);
    expect([...await liveTransport.udp(`127.0.0.1:${port}`, query, never)]).toEqual([1, 2, 3, 9]);
  });

  it('closes its UDP socket after an answer', async () => {
    const port = await udpServer(true);
    const sockets: Socket[] = [];
    const note = (message: unknown): void => { sockets.push((message as { socket: Socket }).socket); };
    subscribe('udp.socket', note);
    onTestFinished(() => { unsubscribe('udp.socket', note); });
    const answer = liveTransport.udp(`127.0.0.1:${port}`, query, never);
    expect(sockets).toHaveLength(1);
    const closed = once(sockets[0]!, 'close');
    await answer;
    await closed;
  });

  it('gives up over UDP when told to', async () => {
    const stop = new AbortController();
    const failed = expect(liveTransport.udp(`127.0.0.1:${await udpServer(false)}`, query, stop.signal))
      .rejects.toThrow('the connection closed before the DNS answer was whole');
    stop.abort();
    await failed;
  });

  it('reads an address without a port, and an IPv6 one with a port', async () => {
    const stopped = AbortSignal.abort();
    await expect(liveTransport.udp('127.0.0.1', query, stopped)).rejects.toThrow();
    await expect(liveTransport.udp('::1', query, stopped)).rejects.toThrow();
    await expect(liveTransport.tcp('[::1]:5353', query, stopped)).rejects.toThrow();
  });

  it('sends a query over TCP with its length, and puts the answer together', async () => {
    const { port, asked, state } = await tcpServer([[0], [4, 5], [6, 7], [8, 99]]);
    expect([...await liveTransport.tcp(`127.0.0.1:${port}`, query, never)]).toEqual([5, 6, 7, 8]);
    expect(asked).toEqual([0, 3, 1, 2, 3]);
    await vi.waitFor(() => expect(state.closed).toBe(true));
  });

  it('rejects when the TCP connection closes early, fails or is given up', async () => {
    const { port } = await tcpServer([[0, 9, 1]], true);
    await expect(liveTransport.tcp(`127.0.0.1:${port}`, query, never)).rejects.toThrow('closed before');
    const silent = await tcpServer([]);
    const stop = new AbortController();
    const failed = expect(liveTransport.tcp(`127.0.0.1:${silent.port}`, query, stop.signal)).rejects.toThrow();
    stop.abort();
    await failed;
  });
});
