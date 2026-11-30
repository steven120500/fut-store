// 👟 Tallas de tacos (US / EU), SIEMPRE con COMAS. Deben coincidir con api/models/Product.js
export const TALLAS_TACOS_NINO = [
  '1 US (32)', '1,5 US (33)', '2 US (33,5)', '2,5 US (34)', '3 US (35)', '3,5 US (35,5)',
  '4 US (36)', '4,5 US (36,5)', '5 US (37,5)', '5,5 US (38)', '6 US (38,5)', '6,5 US (39)',
];

export const TALLAS_TACOS_ADULTO = [
  '7 US (40)', '7,5 US (40,5)', '8 US (41)', '8,5 US (42)', '9 US (42,5)', '9,5 US (43)',
  '10 US (44)', '10,5 US (44,5)', '11 US (45)', '11,5 US (45,5)', '12 US (46)', '12,5 US (46,5)', '13 US (47)',
];

export const TALLAS_TACOS = [...TALLAS_TACOS_NINO, ...TALLAS_TACOS_ADULTO];

export default TALLAS_TACOS;
