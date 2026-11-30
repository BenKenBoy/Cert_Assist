// Pure IAM policy evaluation (identity-based policies only, simplified). Unit tested.
// Rules modelled: explicit Deny > explicit Allow > implicit deny; wildcards in Action/Resource;
// NotAction/NotResource; simple Condition operators (StringEquals, StringLike, Bool, IpAddress[exact/CIDR]).

export function wildcardToRegExp(pattern) {
  const esc = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
  return new RegExp(`^${esc}$`, 'i');
}

const arr = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const matchAny = (patterns, value) => arr(patterns).some((p) => wildcardToRegExp(p).test(value));

function ipInCidr(ip, cidr) {
  const toInt = (a) => a.split('.').reduce((n, o) => (n << 8) + (+o & 255), 0) >>> 0;
  const [base, bits = '32'] = cidr.split('/');
  const mask = bits === '0' ? 0 : (~0 << (32 - +bits)) >>> 0;
  return (toInt(ip) & mask) === (toInt(base) & mask);
}

export function conditionMatches(cond, ctx) {
  if (!cond) return true;
  for (const [op, kv] of Object.entries(cond)) {
    for (const [k, expected] of Object.entries(kv)) {
      const actual = ctx[k];
      if (actual === undefined) return false;
      const exp = arr(expected).map(String);
      const a = String(actual);
      let ok;
      switch (op) {
        case 'StringEquals': ok = exp.includes(a); break;
        case 'StringNotEquals': ok = !exp.includes(a); break;
        case 'StringLike': ok = exp.some((e) => wildcardToRegExp(e).test(a)); break;
        case 'Bool': ok = exp.map((e) => e.toLowerCase()).includes(a.toLowerCase()); break;
        case 'IpAddress': ok = exp.some((e) => ipInCidr(a, e)); break;
        case 'NotIpAddress': ok = !exp.some((e) => ipInCidr(a, e)); break;
        default: throw new Error(`Unsupported condition operator in simulator: ${op}`);
      }
      if (!ok) return false;
    }
  }
  return true;
}

function statementApplies(st, req) {
  const actionOk = st.Action ? matchAny(st.Action, req.action) : st.NotAction ? !matchAny(st.NotAction, req.action) : false;
  const resOk = st.Resource ? matchAny(st.Resource, req.resource) : st.NotResource ? !matchAny(st.NotResource, req.resource) : false;
  return actionOk && resOk && conditionMatches(st.Condition, req.context || {});
}

/**
 * Evaluate policies against a request.
 * @param {object[]} policies  parsed policy documents
 * @param {{action:string, resource:string, context?:object}} req
 * @returns {{decision:'Allow'|'ExplicitDeny'|'ImplicitDeny', matched: {policy:number, sid?:string, effect:string}[]}}
 */
export function evaluate(policies, req) {
  const matched = [];
  policies.forEach((p, pi) => {
    arr(p.Statement).forEach((st, si) => {
      if (statementApplies(st, req)) matched.push({ policy: pi, statement: si, sid: st.Sid, effect: st.Effect });
    });
  });
  const decision = matched.some((m) => m.effect === 'Deny') ? 'ExplicitDeny' : matched.some((m) => m.effect === 'Allow') ? 'Allow' : 'ImplicitDeny';
  return { decision, matched };
}
