// Checks that the custom domain points at GitHub Pages:  npm run check:dns
import { Resolver } from 'node:dns/promises';
import { pathToFileURL } from 'node:url';
import { PROJECT } from './project.config.mjs';
import { bold, fail, ok, title, warn } from './lib/cli.mjs';

export const EXPECTED = {
  A: ['185.199.108.153', '185.199.109.153', '185.199.110.153', '185.199.111.153'],
  AAAA: ['2606:50c0:8000::153', '2606:50c0:8001::153', '2606:50c0:8002::153', '2606:50c0:8003::153'],
  wwwCname: `${PROJECT.githubOwner}.github.io`,
};

async function lookup(resolver, method, name) {
  try {
    return (await resolver[method](name)).map((value) => String(value).toLowerCase().replace(/\.$/, ''));
  } catch {
    return [];
  }
}

/** Returns true when the apex A records are right (enough for the site to work). */
export async function checkDns(domain = PROJECT.domain) {
  const resolver = new Resolver();
  resolver.setServers(['1.1.1.1', '8.8.8.8']); // public DNS, so you see what the world sees
  const [a, aaaa, www] = await Promise.all([
    lookup(resolver, 'resolve4', domain),
    lookup(resolver, 'resolve6', domain),
    lookup(resolver, 'resolveCname', `www.${domain}`),
  ]);

  title(`DNS for ${domain}`);
  const aOk = EXPECTED.A.every((ip) => a.includes(ip)) && a.every((ip) => EXPECTED.A.includes(ip));
  const aaaaOk = EXPECTED.AAAA.every((ip) => aaaa.includes(ip));
  const wwwOk = www.includes(EXPECTED.wwwCname);
  (aOk ? ok : fail)(`A     @    → ${a.join(', ') || 'none'}`);
  (aaaaOk ? ok : warn)(`AAAA  @    → ${aaaa.join(', ') || 'none'}${aaaaOk ? '' : ' (optional, for IPv6)'}`);
  (wwwOk ? ok : warn)(`CNAME www  → ${www.join(', ') || 'none'}${wwwOk ? '' : ` (should be ${EXPECTED.wwwCname})`}`);

  if (!aOk) {
    console.log(`\n${bold('Add these records at your domain registrar (and remove other @ A/AAAA records):')}`);
    EXPECTED.A.forEach((ip) => console.log(`  A      @     ${ip}`));
    EXPECTED.AAAA.forEach((ip) => console.log(`  AAAA   @     ${ip}`));
    console.log(`  CNAME  www   ${EXPECTED.wwwCname}`);
    console.log('\nDNS changes can take from a few minutes up to 24 hours to show up.');
  }
  return aOk;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const good = await checkDns();
  if (good) {
    try {
      const response = await fetch(PROJECT.siteUrl, { redirect: 'manual' });
      ok(`${PROJECT.siteUrl} answers with HTTP ${response.status}`);
    } catch (error) {
      warn(`${PROJECT.siteUrl} isn’t reachable over HTTPS yet (${error.cause?.code ?? error.message}). The certificate can take up to a day.`);
    }
  }
  process.exitCode = good ? 0 : 1;
}
