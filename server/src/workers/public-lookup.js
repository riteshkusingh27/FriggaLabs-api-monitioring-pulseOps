import { lookup } from 'node:dns';
import { BlockList, isIP } from 'node:net';

const specialAddresses = new BlockList();
for (const [address, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
]) {
  specialAddresses.addSubnet(address, prefix, 'ipv4');
}
for (const [address, prefix] of [
  ['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20],
]) {
  specialAddresses.addSubnet(address, prefix, 'ipv6');
}
const globalIpv6 = new BlockList();
globalIpv6.addSubnet('2000::', 3, 'ipv6');

function isPublicAddress({ address, family }) {
  if (family === 4 && isIP(address) === 4) return !specialAddresses.check(address, 'ipv4');
  return family === 6 && isIP(address) === 6
    && globalIpv6.check(address, 'ipv6') && !specialAddresses.check(address, 'ipv6');
}

export function createPublicLookup(resolve = lookup) {
  return (hostname, options, callback) => {
    resolve(hostname, { all: true }, (error, addresses) => {
      if (error || !addresses.length) {
        return callback(Object.assign(new Error('DNS lookup failed', { cause: error }), { code: 'PULSEOPS_DNS' }));
      }
      if (!addresses.every(isPublicAddress)) {
        return callback(Object.assign(new Error('DNS returned a non-public address'), { code: 'PULSEOPS_BLOCKED' }));
      }

      // The connector consumes these exact addresses and does not resolve the hostname again.
      const candidates = options.family ? addresses.filter(({ family }) => family === options.family) : addresses;
      if (!candidates.length) {
        return callback(Object.assign(new Error('DNS returned no address in the requested family'), { code: 'PULSEOPS_DNS' }));
      }
      if (options.all) return callback(null, candidates);
      return callback(null, candidates[0].address, candidates[0].family);
    });
  };
}
