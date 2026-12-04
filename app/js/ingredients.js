export function ingredientOptions(mon, slot, data) {
 const countKey = `c${slot}`;
 const candidates = mon?.mythIng ?? mon?.ingredients ?? [];
 return candidates.filter(item => item[countKey] > 0).map(item => ({
  nameJa: item.nameJa ?? data.ingredients.find(ingredient => ingredient.key === item.name)?.nameJa,
  count: item[countKey],
 })).filter(item => item.nameJa);
}
