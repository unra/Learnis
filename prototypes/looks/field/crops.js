// 每个计划种一种庄稼，和编号一一对应。shades：背光、向光、穗或花（0–1）；ink 是面板上用的颜色
const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255);
export const CROPS = [
  { name: '麦', shades: ['#6b4413', '#d39a35', '#f6d27c'], ink: '#e8b04a' },
  { name: '苗', shades: ['#28330f', '#6b8a33', '#b3bd62'], ink: '#98b850' },
  { name: '紫云英', shades: ['#4a3340', '#b07fae', '#edbade'], ink: '#cf94c4' },
  { name: '荞麦', shades: ['#5c4a36', '#d2bba3', '#fff7ec'], ink: '#efdcc8' },
].map((c) => ({ ...c, shades: c.shades.map(hex) }));
export const cropOf = (planId) => (planId - 1) % CROPS.length;
export const inkOf = (planId) => CROPS[cropOf(planId)].ink;
