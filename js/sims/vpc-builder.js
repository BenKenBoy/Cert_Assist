// VPC builder: fix route tables, gateways, endpoints and security groups for a three-tier app,
// then check connectivity with reasons (like VPC Reachability Analyzer).

import { h, clear, put } from '../core/dom.js';
import { simFrame, simLog, challenges } from './index.js';
import * as V from './vpc-model.js';

export function mount(host, props = {}, ctx) {
  const { frame, body } = simFrame('Amazon VPC — Build a three-tier network', 'VPC', 'Simulated · fix the network, then Check connectivity');
  const log = simLog();
  let s = V.threeTierScenario();
  let tab = 'map';
  const flags = {};
  const ch = challenges([
    { id: 'public', text: 'Make web-1 reachable on HTTPS from the internet (IGW, route, public IP, security group).', done: (f) => f.public },
    { id: 'tiers', text: 'Chain security groups so only web → app → db traffic is allowed (reference SGs, not CIDRs).', done: (f) => f.tiers },
    { id: 'nat', text: 'Give the private app tier outbound internet access through a NAT gateway.', done: (f) => f.nat },
    { id: 'all', text: 'Pass every requirement, including private S3 access through a gateway endpoint.', done: (f) => f.all },
  ], ctx, 'vpc-builder');

  const view = h('div');
  const results = h('div');
  put(body, view,
    h('div', { class: 'row', style: { marginTop: '12px' } },
      h('button', { class: 'btn primary sm', onclick: check }, 'Check connectivity'),
      h('button', { class: 'btn sm', onclick: () => { s = V.threeTierScenario(); clear(results); log.info('Scenario reset'); render(); } }, 'Reset scenario')),
    results, log.el, ch.el);

  const subnetStatus = (sub) => {
    const rt = s.routeTables.find((r) => r.id === sub.routeTable);
    const def = V.lookup(rt, V.INTERNET_DEST);
    if (def?.target === 'igw') return h('span', { class: 'badge good' }, 'public');
    if (def?.target?.startsWith('nat-')) return h('span', { class: 'badge accent' }, 'private + NAT');
    return h('span', { class: 'badge' }, 'private (isolated)');
  };

  function render() {
    clear(view);
    const tabs = [['map', 'Network map'], ['routes', 'Route tables'], ['gw', 'Gateways & endpoints'], ['sg', 'Security groups'], ['inst', 'Instances']];
    put(view,
      h('p', { class: 'small' }, 'Requirement: a three-tier app in ', h('code', {}, s.vpc.cidr), '. Internet users reach web on HTTPS only; web talks to app on 8080; app talks to db on 5432; app needs outbound patching and private S3 access; db must have no internet path.'),
      h('div', { class: 'tabs' }, tabs.map(([id, label]) => h('button', { class: tab === id ? 'on' : '', onclick: () => { tab = id; render(); } }, label))));
    ({ map: tabMap, routes: tabRoutes, gw: tabGw, sg: tabSg, inst: tabInst })[tab]();
  }

  function tabMap() {
    put(view,
      h('table', { class: 'data' },
        h('thead', {}, h('tr', {}, ['Subnet', 'CIDR', 'AZ', 'Route table', 'Type', 'Instances'].map((t) => h('th', {}, t)))),
        h('tbody', {}, s.subnets.map((sub) => h('tr', {},
          h('td', {}, sub.name), h('td', { class: 'mono' }, sub.cidr), h('td', {}, sub.az),
          h('td', {}, h('select', { onchange: (e) => { sub.routeTable = e.target.value; log.info(`AssociateRouteTable ${e.target.value} ↔ ${sub.name}`); render(); } },
            s.routeTables.map((r) => h('option', { value: r.id, selected: r.id === sub.routeTable }, `${r.id} (${r.name})`)))),
          h('td', {}, subnetStatus(sub)),
          h('td', { class: 'small' }, s.instances.filter((i) => i.subnet === sub.id).map((i) => `${i.name} ${i.ip}${i.publicIp ? ' + public IP' : ''}`).join(', ')))))),
      h('p', { class: 'small muted' }, 'A subnet’s type comes only from its route table: 0.0.0.0/0 → igw makes it public; → nat-… makes it private with outbound access; no default route makes it isolated. Subnets without an explicit association use the main route table.'),
      h('p', { class: 'small' }, 'Internet gateway: ', h('span', { class: `badge ${s.igwAttached ? 'good' : 'bad'}` }, s.igwAttached ? 'attached' : 'not attached'),
        ' · NAT gateways: ', s.natGateways.length ? s.natGateways.map((n) => `${n.id} in ${V.subnetOf(s, n.subnet).name}`).join(', ') : 'none'));
  }

  function tabRoutes() {
    const targets = () => ['local', 'igw', ...s.natGateways.map((n) => n.id), 'vpce-s3'];
    for (const rt of s.routeTables) {
      const dest = h('input', { type: 'text', placeholder: '0.0.0.0/0 or s3', style: { width: '140px', fontFamily: 'var(--mono)', fontSize: '.8rem' } });
      const tgt = h('select', {}, targets().map((t) => h('option', {}, t)));
      put(view, h('div', { class: 'card' },
        h('div', { class: 'row between' }, h('strong', {}, `${rt.id} (${rt.name})`), h('span', { class: 'small muted' }, `Associated: ${s.subnets.filter((x) => x.routeTable === rt.id).map((x) => x.name).join(', ') || 'none'}`)),
        h('table', { class: 'data' }, h('thead', {}, h('tr', {}, h('th', {}, 'Destination'), h('th', {}, 'Target'), h('th', {}, ''))),
          h('tbody', {}, rt.routes.map((r, i) => h('tr', {},
            h('td', { class: 'mono' }, r.dest === 's3' ? 'pl-s3 (S3 prefix list)' : r.dest), h('td', { class: 'mono' }, r.target),
            h('td', {}, r.target === 'local' ? h('span', { class: 'small muted' }, 'cannot delete') : h('button', { class: 'btn sm danger', onclick: () => { rt.routes.splice(i, 1); log.info(`DeleteRoute ${rt.id} ${r.dest}`); render(); } }, 'Delete')))))),
        h('div', { class: 'row small' }, 'Add route:', dest, '→', tgt,
          h('button', { class: 'btn sm', onclick: () => {
            const r = { dest: dest.value.trim(), target: tgt.value };
            const errs = V.validateRoute(s, r);
            if (rt.routes.some((x) => x.dest === r.dest)) errs.push(`${rt.id} already has a route for ${r.dest}.`);
            if (errs.length) { errs.forEach((e) => log.err(`CreateRoute: ${e}`)); return; }
            rt.routes.push(r); log.ok(`CreateRoute ${rt.id} ${r.dest} → ${r.target}`); render();
          } }, 'Add'))));
    }
    put(view, h('p', { class: 'small muted' }, 'Routing uses the most specific (longest prefix) match. For the S3 gateway endpoint, enter destination "s3" with target vpce-s3.'));
  }

  function tabGw() {
    const natSubnet = h('select', {}, s.subnets.map((x) => h('option', { value: x.id }, x.name)));
    put(view,
      h('div', { class: 'card' }, h('h3', {}, 'Internet gateway'),
        h('label', { class: 'toggle' }, h('input', { type: 'checkbox', checked: s.igwAttached, onchange: (e) => { s.igwAttached = e.target.checked; log.info(`${s.igwAttached ? 'Attach' : 'Detach'}InternetGateway`); render(); } }), 'igw-main attached to VPC'),
        h('p', { class: 'small muted' }, 'One per VPC, highly available. It does nothing until route tables point at it.')),
      h('div', { class: 'card' }, h('h3', {}, 'NAT gateways'),
        s.natGateways.length ? h('ul', {}, s.natGateways.map((n, i) => h('li', {}, `${n.id} in ${V.subnetOf(s, n.subnet).name} `, h('button', { class: 'btn sm danger', onclick: () => { s.natGateways.splice(i, 1); s.routeTables.forEach((rt) => { rt.routes = rt.routes.filter((r) => r.target !== n.id); }); log.info(`DeleteNatGateway ${n.id} (routes to it removed)`); render(); } }, 'Delete')))) : h('p', { class: 'small muted' }, 'None.'),
        h('div', { class: 'row small' }, 'Create in subnet', natSubnet, h('button', { class: 'btn sm', onclick: () => {
          const id = `nat-${s.natGateways.length + 1}`;
          s.natGateways.push({ id, subnet: natSubnet.value });
          const sub = V.subnetOf(s, natSubnet.value);
          log.ok(`CreateNatGateway ${id} in ${sub.name} (with an Elastic IP)`);
          if (V.lookup(s.routeTables.find((r) => r.id === sub.routeTable), V.INTERNET_DEST)?.target !== 'igw') log.err(`Warning: ${sub.name} is not a public subnet — a NAT gateway there can't reach the internet.`);
          render();
        } }, 'Create NAT gateway')),
        h('p', { class: 'small muted' }, 'Put NAT gateways in a public subnet, then route private subnets’ 0.0.0.0/0 to them. In production, one per AZ.')),
      h('div', { class: 'card' }, h('h3', {}, 'Gateway endpoint: com.amazonaws.us-east-1.s3'),
        h('p', { class: 'small muted' }, 'Free. Add a route with destination "s3" and target vpce-s3 to any route table that needs private S3 access (Route tables tab).')));
  }

  function tabSg() {
    for (const g of s.securityGroups) {
      const proto = h('select', {}, ['tcp', 'udp', 'all'].map((p) => h('option', {}, p)));
      const port = h('input', { type: 'text', placeholder: '443', style: { width: '70px' } });
      const src = h('input', { type: 'text', placeholder: '0.0.0.0/0 or sg-web', style: { width: '150px', fontFamily: 'var(--mono)', fontSize: '.8rem' } });
      put(view, h('div', { class: 'card' },
        h('strong', {}, `${g.id} (${g.name})`), h('span', { class: 'small muted' }, `  attached to: ${s.instances.filter((i) => i.sgs.includes(g.id)).map((i) => i.name).join(', ')}`),
        h('table', { class: 'data' }, h('thead', {}, h('tr', {}, ['Inbound proto', 'Port', 'Source', ''].map((t) => h('th', {}, t)))),
          h('tbody', {}, g.inbound.length ? g.inbound.map((r, i) => h('tr', {},
            h('td', {}, r.proto), h('td', {}, r.proto === 'all' ? 'all' : r.port),
            h('td', { class: 'mono' }, r.source, r.source === '0.0.0.0/0' && ['22', '3389'].includes(String(r.port)) ? h('span', { class: 'badge bad', style: { marginLeft: '6px' } }, 'open to world') : null),
            h('td', {}, h('button', { class: 'btn sm danger', onclick: () => { g.inbound.splice(i, 1); log.info(`RevokeSecurityGroupIngress ${g.id}`); render(); } }, 'Delete'))))
            : h('tr', {}, h('td', { colspan: 4, class: 'muted small' }, 'No inbound rules — all inbound traffic denied.')))),
        h('div', { class: 'row small' }, 'Add inbound:', proto, port, 'from', src, h('button', { class: 'btn sm', onclick: () => {
          const r = { proto: proto.value, port: port.value.trim() || 'all', source: src.value.trim() };
          const errs = V.validateSgRule(r);
          if (r.source.startsWith('sg-') && !V.sg(s, r.source)) errs.push(`No security group ${r.source}.`);
          if (errs.length) { errs.forEach((e) => log.err(`AuthorizeSecurityGroupIngress: ${e}`)); return; }
          g.inbound.push(r); log.ok(`AuthorizeSecurityGroupIngress ${g.id} ${r.proto}/${r.port} from ${r.source}`); render();
        } }, 'Add'))));
    }
    put(view, h('p', { class: 'small muted' }, 'Security groups are stateful (replies are allowed automatically) and allow-only. Referencing another security group (e.g. source sg-web) allows any instance carrying that group, which survives IP changes and Auto Scaling.'));
  }

  function tabInst() {
    put(view, h('table', { class: 'data' },
      h('thead', {}, h('tr', {}, ['Instance', 'Subnet', 'Private IP', 'Public IP', 'Security groups'].map((t) => h('th', {}, t)))),
      h('tbody', {}, s.instances.map((i) => h('tr', {},
        h('td', {}, i.name), h('td', {}, V.subnetOf(s, i.subnet).name), h('td', { class: 'mono' }, i.ip),
        h('td', {}, h('label', { class: 'toggle small' }, h('input', { type: 'checkbox', checked: i.publicIp, onchange: (e) => { i.publicIp = e.target.checked; log.info(`${i.name}: public IP ${i.publicIp ? 'assigned' : 'removed'}`); render(); } }), 'assign')),
        h('td', {}, h('select', { onchange: (e) => { i.sgs = [e.target.value]; render(); } }, s.securityGroups.map((g) => h('option', { value: g.id, selected: i.sgs.includes(g.id) }, g.id)))))))));
  }

  function check() {
    const out = V.runTests(s, V.THREE_TIER_TESTS);
    const passed = out.filter((t) => t.pass).length;
    clear(results);
    put(results,
      h('p', {}, h('span', { class: `badge ${passed === out.length ? 'good' : 'warn'}` }, `${passed}/${out.length} requirements met`)),
      h('table', { class: 'data' }, h('thead', {}, h('tr', {}, ['Requirement', 'Result', 'Why'].map((t) => h('th', {}, t)))),
        h('tbody', {}, out.map((t) => h('tr', {},
          h('td', {}, t.name),
          h('td', {}, h('span', { class: `badge ${t.pass ? 'good' : 'bad'}` }, t.pass ? 'met' : 'not met')),
          h('td', { class: 'small' }, t.result.reason, !t.pass && t.expect && t.result.ok && t.via ? ` (needs to go via ${t.via === 'endpoint' ? 'the gateway endpoint' : 'a NAT gateway'})` : ''))))));
    const byName = Object.fromEntries(out.map((t, i) => [i, t.pass]));
    if (byName[0] && byName[1]) flags.public = true;
    if (byName[2] && byName[4] && byName[5] && V.sg(s, 'sg-db').inbound.every((r) => r.source.startsWith('sg-'))) flags.tiers = true;
    if (byName[6]) flags.nat = true;
    if (passed === out.length) flags.all = true;
    ch.check(flags);
    log[passed === out.length ? 'ok' : 'info'](`Connectivity check: ${passed}/${out.length}`);
  }

  render();
  put(host, frame);
}
