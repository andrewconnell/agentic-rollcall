// What checks do with a list of links: read the addresses, and test a part of them.

/** The http(s) addresses of a list, resolved against `base`, without their fragment and without repeats. */
export function webAddresses(addresses: string[], base: string): string[] {
  const found = addresses.flatMap((address) => {
    const url = URL.parse(address, base);
    if (url === null || (url.protocol !== 'http:' && url.protocol !== 'https:')) return [];
    url.hash = '';
    return [url.href];
  });
  return [...new Set(found)];
}

/** At most `limit` of the items, evenly spread over the list and the same on every run. */
export const evenly = <T>(items: T[], limit: number): T[] => (items.length <= limit
  ? items : Array.from({ length: limit }, (_, index) => items[Math.floor((index * items.length) / limit)]!));

/** An address without its fragment and closing slash, to compare two of them. */
export const plainAddress = (address: string): string => address.replace(/#.*$/, '').replace(/\/$/, '');
