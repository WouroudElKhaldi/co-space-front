/* Where each desk stands in the 3D room, in metres. s is the side the chair is on. */
export const DESKS = [
  [1, -5, -4.05, 1, 'window'], [2, -2.7, -4.05, 1, 'window'], [3, -0.4, -4.05, 1, 'window'], [4, 1.9, -4.05, 1, 'window'], [5, 4.2, -4.05, 1, 'window'],
  [6, -3.1, -0.75, -1, 'middle'], [7, -1.2, -0.75, -1, 'middle'], [8, 0.7, -0.75, -1, 'middle'], [9, -3.1, 0.15, 1, 'middle'], [10, -1.2, 0.15, 1, 'middle'], [11, 0.7, 0.15, 1, 'middle'],
  [12, -4.5, 3.7, -1, 'plants'], [14, -2.2, 3.7, -1, 'plants'], [15, 0.1, 3.7, -1, 'plants'],
].map(([id, x, z, s, zone]) => ({ id, x, z, s, zone }));
