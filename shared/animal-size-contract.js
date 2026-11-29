// The weight range a size of the municipality covers, as the forms show it under the size's name ("5–12 kg", "A partir de 12 kg").
/** @returns {string} */
export function sizeWeightLabel(size) {
  const unit = size?.weightUnit || "kg";
  const start = parseFloat(size?.weightStart ?? "");
  const end = parseFloat(size?.weightEnd ?? "");
  if (!isNaN(start) && !isNaN(end)) return `${size.weightStart}–${size.weightEnd} ${unit}`;
  if (!isNaN(start)) return `A partir de ${size.weightStart} ${unit}`;
  if (!isNaN(end)) return `Até ${size.weightEnd} ${unit}`;
  return "";
}
