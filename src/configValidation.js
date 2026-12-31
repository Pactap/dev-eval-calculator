import { isISODate } from "./utils.js";
import { DEFAULT_CONFIG, upgradeBands } from "./constants.js";

const BAND_KEYS = ["plannedHoursBands", "efficiencyBands", "issuePersistBands"];

// Public settings must never carry extra fields from a private usage export.
export function checkFields(value, allowed, path) {
  for (const field of Object.keys(value)) {
    if (!allowed.includes(field)) throw new Error(`Unknown field in ${path}: "${field}".`);
  }
}

/**
 * Strict finite-number check. Rejects "", null, [], booleans and whitespace,
 * all of which `Number(x)` would silently coerce to a finite 0.
 */
function isNum(x) {
  if (typeof x === "number") return Number.isFinite(x);
  if (typeof x === "string" && x.trim() !== "") return Number.isFinite(Number(x));
  return false;
}

/**
 * Structurally validate an imported config object. Throws a descriptive Error
 * so the UI can tell the user exactly what is wrong instead of silently
 * accepting malformed data (which would later surface as NaN or a crash).
 */
export function validateConfig(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Config must be a JSON object.");
  }
  checkFields(raw, Object.keys(DEFAULT_CONFIG), "config");
  if (!Object.keys(raw).some(key => key !== "bandsVersion")) {
    throw new Error("Config must contain at least one setting.");
  }
  if (raw.bandsVersion !== undefined && ![1, 2, "1", "2"].includes(raw.bandsVersion)) {
    throw new Error("Unsupported bandsVersion.");
  }
  if (raw.weights !== undefined) {
    if (!raw.weights || typeof raw.weights !== "object" || Array.isArray(raw.weights)) {
      throw new Error("`weights` must be an object.");
    }
    checkFields(raw.weights, Object.keys(DEFAULT_CONFIG.weights), "weights");
    for (const k of Object.keys(raw.weights)) {
      if (!isNum(raw.weights[k])) {
        throw new Error(`Weight "${k}" must be a number.`);
      }
    }
  }
  const checkBands = (arr, name) => {
    if (arr === undefined) return;
    if (!Array.isArray(arr) || arr.length === 0) {
      throw new Error(`\`${name}\` must be a non-empty array.`);
    }
    arr.forEach((b, i) => {
      if (!b || typeof b !== "object") throw new Error(`\`${name}[${i}]\` must be an object.`);
      checkFields(b, ["label", "min", "max", "exclusiveMax", "multiplier"], `${name}[${i}]`);
      if (typeof b.label !== "string") throw new Error(`\`${name}[${i}].label\` must be a string.`);
      if (!isNum(b.min)) throw new Error(`\`${name}[${i}].min\` must be a number.`);
      if (b.max !== null && b.max !== Infinity && !isNum(b.max)) throw new Error(`\`${name}[${i}].max\` must be a number or null.`);
      if (b.exclusiveMax !== undefined && typeof b.exclusiveMax !== "boolean") {
        throw new Error(`\`${name}[${i}].exclusiveMax\` must be a boolean.`);
      }
      if (!isNum(b.multiplier)) throw new Error(`\`${name}[${i}].multiplier\` must be a number.`);
    });
  };
  BAND_KEYS.forEach(k => checkBands(raw[k], k));
  if (raw.codeQualityOptions !== undefined) {
    if (!Array.isArray(raw.codeQualityOptions) || raw.codeQualityOptions.length === 0) {
      throw new Error("`codeQualityOptions` must be a non-empty array.");
    }
    raw.codeQualityOptions.forEach((o, i) => {
      if (typeof o?.label !== "string") throw new Error(`\`codeQualityOptions[${i}].label\` must be a string.`);
      checkFields(o, ["label", "multiplier"], `codeQualityOptions[${i}]`);
      if (!isNum(o.multiplier)) throw new Error(`\`codeQualityOptions[${i}].multiplier\` must be a number.`);
    });
  }
  if (raw.holidays !== undefined && (!Array.isArray(raw.holidays) || !raw.holidays.every(isISODate))) {
    throw new Error("`holidays` must be an array of valid YYYY-MM-DD date strings.");
  }
  if (raw.holidayNames !== undefined) {
    if (typeof raw.holidayNames !== "object" || Array.isArray(raw.holidayNames) || raw.holidayNames === null) {
      throw new Error("`holidayNames` must be an object of { date: name }.");
    }
    for (const k of Object.keys(raw.holidayNames)) {
      if (!isISODate(k)) throw new Error("`holidayNames` keys must be valid YYYY-MM-DD dates.");
      if (typeof raw.holidayNames[k] !== "string") throw new Error(`\`holidayNames["${k}"]\` must be a string.`);
    }
  }
  if (raw.restrictedHolidayPool !== undefined) {
    if (!Array.isArray(raw.restrictedHolidayPool)) {
      throw new Error("`restrictedHolidayPool` must be an array of { date, label }.");
    }
    raw.restrictedHolidayPool.forEach((e, i) => {
      if (!e || typeof e !== "object" || Array.isArray(e)) throw new Error(`\`restrictedHolidayPool[${i}]\` must be an object.`);
      if (!isISODate(e.date)) throw new Error(`\`restrictedHolidayPool[${i}].date\` must be a "YYYY-MM-DD" string.`);
      checkFields(e, ["date", "label"], `restrictedHolidayPool[${i}]`);
      if (e.label !== undefined && typeof e.label !== "string") throw new Error(`\`restrictedHolidayPool[${i}].label\` must be a string.`);
    });
  }
  return true;
}

export function configProblem(config) {
  const weights = Object.values(config.weights);
  if (weights.some(w => !Number.isFinite(w) || w < 0) || Math.abs(weights.reduce((a, b) => a + b, 0) - 1) > 1e-9) {
    return "Use non-negative scoring weights that total 100%.";
  }
  const grades = config.codeQualityOptions.map(g => g.label.trim().toLowerCase());
  if (grades.includes("") || new Set(grades).size !== grades.length) return "Give each code quality grade a unique name.";
  for (const key of BAND_KEYS) {
    if (config[key].some(b => !b.label.trim() || !(b.min < b.max))) {
      return "Name each scoring band and set its minimum below its maximum.";
    }
  }
  const holidays = new Set(config.holidays);
  const conflict = config.restrictedHolidayPool.find(h => holidays.has(h.date));
  if (conflict) return conflict.date + " cannot be both a company and a restricted holiday.";
  return "";
}

// Normalize once at each entry point (local storage, remote config and JSON imports).
export function reviveConfig(raw) {
  validateConfig(raw);
  const cfg = { ...DEFAULT_CONFIG, ...raw, bandsVersion: DEFAULT_CONFIG.bandsVersion };
  cfg.weights = { ...DEFAULT_CONFIG.weights, ...raw.weights };
  for (const key of Object.keys(cfg.weights)) cfg.weights[key] = Number(cfg.weights[key]);
  cfg.codeQualityOptions = cfg.codeQualityOptions.map(o => ({ ...o, multiplier: Number(o.multiplier) }));
  for (const key of BAND_KEYS) {
    const bands = cfg[key].map(b => ({
      ...b, min: Number(b.min), max: b.max === null ? Infinity : Number(b.max), multiplier: Number(b.multiplier),
    }));
    cfg[key] = raw.bandsVersion >= 2 ? bands : upgradeBands(key, bands);
  }
  return cfg;
}
