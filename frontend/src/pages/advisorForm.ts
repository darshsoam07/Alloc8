import type { RouteIn } from "../api";

export type AdvisorNumericField = "quality_floor" | "latency_ms" | "avg_in" | "avg_out";
export type AdvisorForm = Omit<RouteIn, AdvisorNumericField> & Record<AdvisorNumericField, string>;
export type AdvisorErrors = Partial<Record<AdvisorNumericField, string>>;

export function validateAdvisorForm(form: AdvisorForm): AdvisorErrors {
  const errors: AdvisorErrors = {};
  const quality = Number(form.quality_floor);
  if (!form.quality_floor.trim() || !Number.isFinite(quality) || quality < 0 || quality > 1) {
    errors.quality_floor = "Enter a quality floor from 0 to 1.";
  } else if (Math.abs(quality * 100 - Math.round(quality * 100)) > 1e-8) {
    errors.quality_floor = "Use increments of 0.01.";
  }

  const integers: Array<[AdvisorNumericField, string, string]> = [
    ["latency_ms", form.latency_ms, "Enter a positive whole number of milliseconds."],
    ["avg_in", form.avg_in, "Enter a positive whole number of input tokens."],
    ["avg_out", form.avg_out, "Enter a positive whole number of output tokens."]
  ];
  for (const [field, raw, message] of integers) {
    const value = Number(raw);
    if (!raw.trim() || !Number.isSafeInteger(value) || value < 1) errors[field] = message;
  }
  return errors;
}

export function toRouteInput(form: AdvisorForm): RouteIn {
  return {
    ...form,
    quality_floor: Number(form.quality_floor),
    latency_ms: Number(form.latency_ms),
    avg_in: Number(form.avg_in),
    avg_out: Number(form.avg_out)
  };
}
