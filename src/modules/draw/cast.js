// The title chooses the cast. 3D models come from KayKit by Kay Lousberg (CC0).
export const HEROES = { toy: ['mage', 'knight'], clay: ['barbarian', 'rogue'], paper: ['fern', 'robin'] };

// The title of the script chooses, so the same script always has the same character.
// The second person in a conversation, speaker 1, gets the other one.
export function heroOf(kind, title, speaker = 0) {
  let mix = 2166136261;
  for (const letter of title) mix = Math.imul(mix ^ letter.codePointAt(0), 16777619);
  mix ^= mix >>> 15;
  return HEROES[kind][((mix >>> 0) + speaker) % HEROES[kind].length];
}

// Pictures that have a ready 3D model. Every other picture is cut out of its outline in 3D.
export const OBJECTS = {
  building: 'building_A_withoutBase',
  'building-skyscraper': 'building_G_withoutBase',
  bed: 'bed_single_A',
  armchair: 'armchair_pillows',
  sofa: 'couch_pillows',
  book: 'book_single',
  books: 'book_set',
  burger: 'food_burger',
  meat: 'food_ingredient_steak',
  cheese: 'food_ingredient_cheese',
  carrot: 'food_ingredient_carrot',
  soup: 'pot_A_stew',
  fridge: 'fridge_A',
  coffee: 'mug_full',
  mug: 'mug_full',
  cup: 'mug_full',
  beer: 'mug_full',
  car: 'car_sedan',
  tree: 'tree_single_A',
  trees: 'trees_A_medium',
  cactus: 'cactus_medium_A',
  plant: 'cactus_small_A',
  home: 'building_home_A_blue',
  mountain: 'mountain_A_grass_trees',
  tent: 'tent',
  'building-castle': 'building_castle_blue',
  windmill: 'windturbine_tall',
  'solar-panel': 'solarpanel',
  skull: 'skull',
  target: 'target',
  'traffic-lights': 'trafficlight_A',
  'tools-kitchen': 'food_dinner',
  bread: 'food_ingredient_bun',
  salad: 'food_ingredient_lettuce',
  bowl: 'bowl',
  'bowl-spoon': 'food_stew',
  cooker: 'stove_multi',
  microwave: 'oven',
  'building-church': 'building_church_blue',
  'building-store': 'building_market_blue',
  'building-fortress': 'building_tower_B_blue',
  'building-cottage': 'building_home_B_blue',
  'building-community': 'building_home_B_blue',
  buildings: 'building_D_withoutBase',
  package: 'box_A',
  cardboards: 'box_A',
  sword: 'sword_1handed',
  shield: 'shield_round',
  axe: 'axe_1handed',
  'archery-arrow': 'arrow_bundle',
  'pumpkin-scary': 'pumpkin_orange_jackolantern',
  grave: 'gravestone',
  bone: 'bone_A',
  wood: 'resource_lumber',
  door: 'door_A',
  desk: 'table_medium_long',
  pillow: 'pillow_A',
  'fire-hydrant': 'firehydrant',
  cloud: 'cloud_big',
};
