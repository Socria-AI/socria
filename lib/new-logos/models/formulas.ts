// lib/new-logos/models/formulas.ts — THE FORMULAS A FIRST COURSE KEEPS RETURNING TO, as living equations.
//
// "Show me how kinetic energy changes with mass and velocity": the equation, written as mathematics with its inputs
// ready to drag (the instrument chosen to suit each), the result as a large numeral, and the result plotted against
// the first input with the present point on the curve. Every value comes from the expression language: nothing is
// worked out here but the layout of the parts.
//
// Pure: no I/O.

export interface FormulaVar {
  name: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
}
export interface Formula {
  id: string;
  /** what asks for it */
  words: RegExp;
  title: string;
  result: { name: string; label: string; unit: string };
  expr: string;
  vars: FormulaVar[];
}

const V = (name: string, label: string, value: number, min: number, max: number, step: number, unit: string): FormulaVar => ({ name, label, value, min, max, step, unit });

export const FORMULAS: Formula[] = [
  { id: 'kinetic', words: /\bkinetic energy\b/i, title: 'Kinetic energy', result: { name: 'KE', label: 'Kinetic energy', unit: 'J' }, expr: '1/2 * m * v^2', vars: [V('m', 'Mass', 2, 0, 20, 0.1, 'kg'), V('v', 'Velocity', 3, 0, 30, 0.1, 'm/s')] },
  { id: 'potential', words: /\b(?:gravitational )?potential energy\b/i, title: 'Gravitational potential energy', result: { name: 'PE', label: 'Potential energy', unit: 'J' }, expr: 'm * g * h', vars: [V('m', 'Mass', 2, 0, 20, 0.1, 'kg'), V('h', 'Height', 5, 0, 100, 0.5, 'm'), V('g', 'Gravity', 9.81, 1, 25, 0.01, 'm/s²')] },
  { id: 'momentum', words: /\bmomentum\b/i, title: 'Momentum', result: { name: 'pm', label: 'Momentum', unit: 'kg·m/s' }, expr: 'm * v', vars: [V('m', 'Mass', 2, 0, 20, 0.1, 'kg'), V('v', 'Velocity', 3, -30, 30, 0.1, 'm/s')] },
  { id: 'newton2', words: /\bnet force\b|\bforce (?:and|with) (?:mass|acceleration)\b|\bf\s*=\s*m\s*a\b/i, title: 'Newton’s second law', result: { name: 'F', label: 'Net force', unit: 'N' }, expr: 'm * a', vars: [V('m', 'Mass', 2, 0, 50, 0.1, 'kg'), V('a', 'Acceleration', 3, -20, 20, 0.1, 'm/s²')] },
  { id: 'work', words: /\bwork done\b/i, title: 'Work', result: { name: 'W', label: 'Work done', unit: 'J' }, expr: 'F * d * cos(theta * pi / 180)', vars: [V('F', 'Force', 10, 0, 100, 0.5, 'N'), V('d', 'Distance', 5, 0, 50, 0.1, 'm'), V('theta', 'Angle between them', 0, 0, 180, 1, '°')] },
  { id: 'ohm', words: /\bohm'?s law\b|\bvoltage (?:and|with) (?:current|resistance)\b/i, title: 'Ohm’s law', result: { name: 'U', label: 'Voltage', unit: 'V' }, expr: 'I * R', vars: [V('I', 'Current', 0.5, 0, 5, 0.01, 'A'), V('R', 'Resistance', 10, 0, 1000, 1, 'Ω')] },
  { id: 'power', words: /\belectrical power\b|\bpower (?:and|with) (?:voltage|current)\b/i, title: 'Electrical power', result: { name: 'P', label: 'Power', unit: 'W' }, expr: 'U * I', vars: [V('U', 'Voltage', 12, 0, 240, 0.5, 'V'), V('I', 'Current', 0.5, 0, 10, 0.01, 'A')] },
  { id: 'gravity', words: /\bgravitational (?:force|attraction)\b|\bnewton'?s law of gravitation\b/i, title: 'Gravitational force', result: { name: 'Fg', label: 'Gravitational force', unit: 'N' }, expr: '6.674e-11 * m1 * m2 / r^2', vars: [V('m1', 'First mass', 5.97e24, 1e20, 2e30, 1e22, 'kg'), V('m2', 'Second mass', 1000, 1, 1e6, 1, 'kg'), V('r', 'Distance between centres', 6.37e6, 1e6, 1e9, 1e5, 'm')] },
  { id: 'hooke', words: /\bhooke'?s law\b|\bspring force\b/i, title: 'Hooke’s law', result: { name: 'Fs', label: 'Spring force', unit: 'N' }, expr: 'k * x0', vars: [V('k', 'Spring constant', 50, 1, 500, 1, 'N/m'), V('x0', 'Extension', 0.1, 0, 1, 0.005, 'm')] },
  { id: 'wave', words: /\bwave speed\b|\bspeed of a wave\b/i, title: 'Wave speed', result: { name: 'vw', label: 'Wave speed', unit: 'm/s' }, expr: 'f * lambda', vars: [V('f', 'Frequency', 440, 1, 2000, 1, 'Hz'), V('lambda', 'Wavelength', 0.78, 0.01, 10, 0.01, 'm')] },
  { id: 'pressure', words: /\bpressure\b(?! of a gas)/i, title: 'Pressure', result: { name: 'pr', label: 'Pressure', unit: 'Pa' }, expr: 'F / A', vars: [V('F', 'Force', 100, 0, 1000, 1, 'N'), V('A', 'Area', 0.5, 0.01, 10, 0.01, 'm²')] },
  { id: 'gas', words: /\bideal gas\b|\bpressure of a gas\b/i, title: 'Ideal gas', result: { name: 'pg', label: 'Pressure', unit: 'Pa' }, expr: 'n * 8.314 * T / Vol', vars: [V('n', 'Amount of gas', 1, 0.01, 10, 0.01, 'mol'), V('T', 'Temperature', 300, 1, 1000, 1, 'K'), V('Vol', 'Volume', 0.0224, 0.001, 0.1, 0.0001, 'm³')] },
  { id: 'compound', words: /\bcompound interest\b|\binvestment grows?\b/i, title: 'Compound interest', result: { name: 'Amt', label: 'Amount', unit: '$' }, expr: 'Pr * (1 + rate / 100 / nper)^(nper * yrs)', vars: [V('Pr', 'Principal', 1000, 0, 100000, 100, '$'), V('rate', 'Annual rate', 5, 0, 20, 0.1, '%'), V('yrs', 'Years', 10, 0, 50, 1, 'yr'), V('nper', 'Compounding per year', 12, 1, 365, 1, '')] },
  { id: 'density', words: /\bdensity\b/i, title: 'Density', result: { name: 'rho', label: 'Density', unit: 'kg/m³' }, expr: 'mass / vol', vars: [V('mass', 'Mass', 2, 0, 100, 0.1, 'kg'), V('vol', 'Volume', 0.002, 0.0001, 1, 0.0001, 'm³')] },
];

/** The formula some words ask about, if any. */
export const formulaFor = (words: string): Formula | null => FORMULAS.find((f) => f.words.test(words)) ?? null;
