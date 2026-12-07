/**
 * Returns balanced seat positions around the dining-table surface.
 * Coordinates are relative to the center of the table stage.
 */
export function getSeatLayout(count) {
  const total = Math.max(1, Math.min(30, Math.floor(Number(count) || 1)));

  if (total === 1) return [{ x: 0, y: -34 }];
  if (total === 2) return [{ x: -28, y: -34 }, { x: 28, y: 34 }];

  if (total === 3) {
    return Array.from({ length: total }, (_, index) => {
      const angle = (-90 + index * 120) * Math.PI / 180;
      return {
        x: Math.round(Math.cos(angle) * 47),
        y: Math.round(Math.sin(angle) * 47),
      };
    });
  }

  if (total === 4) {
    return [
      { x: -48, y: -31 },
      { x: 48, y: -31 },
      { x: 48, y: 31 },
      { x: -48, y: 31 },
    ];
  }

  const halfWidth = 58;
  const halfHeight = 34;
  const sideLengths = [halfWidth * 2, halfHeight * 2, halfWidth * 2, halfHeight * 2];
  const sideCounts = [1, 1, 1, 1];
  const extras = total - 4;
  const quotas = sideLengths.map((length) => extras * length / sideLengths.reduce((sum, value) => sum + value, 0));

  quotas.forEach((quota, index) => {
    const wholeSeats = Math.floor(quota);
    sideCounts[index] += wholeSeats;
  });

  const remaining = total - sideCounts.reduce((sum, value) => sum + value, 0);
  const priority = quotas
    .map((quota, index) => ({ index, remainder: quota - Math.floor(quota) }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);

  for (let index = 0; index < remaining; index += 1) {
    sideCounts[priority[index].index] += 1;
  }

  const positions = [];
  const addHorizontal = (side, y, reverse = false) => {
    for (let index = 0; index < sideCounts[side]; index += 1) {
      const fraction = (index + 1) / (sideCounts[side] + 1);
      const x = -halfWidth + fraction * halfWidth * 2;
      positions.push({ x: Math.round(reverse ? -x : x), y });
    }
  };
  const addVertical = (side, x, reverse = false) => {
    for (let index = 0; index < sideCounts[side]; index += 1) {
      const fraction = (index + 1) / (sideCounts[side] + 1);
      const y = -halfHeight + fraction * halfHeight * 2;
      positions.push({ x, y: Math.round(reverse ? -y : y) });
    }
  };

  addHorizontal(0, -halfHeight);
  addVertical(1, halfWidth);
  addHorizontal(2, halfHeight, true);
  addVertical(3, -halfWidth, true);
  return positions;
}
