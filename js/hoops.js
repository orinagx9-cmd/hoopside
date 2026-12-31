// Stitching fields in millimetres, as the makers publish them:
// Brother  https://download.brother.com/pub/com/home-sewing/newsolution/faq/pedbasicframe.pdf
// Janome   https://www.janome.com/wp-content/uploads/2024/12/mc500e-comparison.pdf
export const HOOPS = [
  { id: "brother-100x100", label: "Brother 100 × 100 mm (4×4 in)", widthMm: 100, heightMm: 100 },
  { id: "brother-130x180", label: "Brother 130 × 180 mm (5×7 in)", widthMm: 130, heightMm: 180 },
  { id: "brother-160x260", label: "Brother 160 × 260 mm (6×10 in)", widthMm: 160, heightMm: 260 },
  { id: "janome-126x110", label: "Janome 126 × 110 mm", widthMm: 126, heightMm: 110 },
  { id: "janome-140x140", label: "Janome 140 × 140 mm", widthMm: 140, heightMm: 140 },
  { id: "janome-140x200", label: "Janome 140 × 200 mm", widthMm: 140, heightMm: 200 },
  { id: "janome-200x200", label: "Janome 200 × 200 mm", widthMm: 200, heightMm: 200 },
  { id: "janome-200x280", label: "Janome 200 × 280 mm", widthMm: 200, heightMm: 280 },
];

/** Say whether a size fits a hoop: "yes", "turned" (only after a quarter turn) or "no". */
export function fit(widthMm, heightMm, hoop) {
  if (widthMm <= hoop.widthMm && heightMm <= hoop.heightMm) return "yes";
  if (heightMm <= hoop.widthMm && widthMm <= hoop.heightMm) return "turned";
  return "no";
}
