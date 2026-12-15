// Pesos are whole numbers. Peak hours use the court's peakRate, everything else offPeakRate.
export function isPeakHour(hour, settings) {
  return hour >= settings.peakStartHour && hour < settings.peakEndHour;
}

export function rateForHour(court, settings, hour) {
  return isPeakHour(hour, settings) ? court.peakRate : court.offPeakRate;
}

// Returns [{ hour, rate }] for startHour (inclusive) to endHour (exclusive).
export function ratesForRange(court, settings, startHour, endHour) {
  const out = [];
  for (let h = startHour; h < endHour; h += 1) {
    out.push({ hour: h, rate: rateForHour(court, settings, h) });
  }
  return out;
}
