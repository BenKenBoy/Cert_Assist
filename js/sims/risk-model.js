// Quantitative risk formulas used on Security+. Pure — unit tested.
//   SLE = Asset value (AV) × Exposure factor (EF)
//   ALE = SLE × Annualized rate of occurrence (ARO)
//   Control value = ALE(before) − ALE(after) − annual cost of control

export function sle(assetValue, exposureFactor) { return assetValue * exposureFactor; }
export function ale(sleValue, aro) { return sleValue * aro; }

export function analyze({ assetValue, ef, aro, controlCost = 0, efAfter = ef, aroAfter = aro }) {
  const before = { sle: sle(assetValue, ef), ale: 0 };
  before.ale = ale(before.sle, aro);
  const after = { sle: sle(assetValue, efAfter), ale: 0 };
  after.ale = ale(after.sle, aroAfter);
  const reduction = before.ale - after.ale;
  const net = reduction - controlCost;
  return { before, after, reduction, net, worthIt: net > 0 };
}

export const fmtMoney = (n) => (n < 0 ? '−' : '') + '$' + Math.abs(Math.round(n)).toLocaleString('en-US');
