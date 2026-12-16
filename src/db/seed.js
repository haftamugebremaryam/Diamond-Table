require('dotenv').config();
const repo = require('./database');

const CATEGORIES = [
  { name: 'Breakfast', slug: 'breakfast', sort_order: 1 },
  { name: 'Burger', slug: 'burger', sort_order: 2 },
  { name: 'Pizza', slug: 'pizza', sort_order: 3 },
  { name: 'Wrap', slug: 'wrap', sort_order: 4 },
  { name: 'Sandwich', slug: 'sandwich', sort_order: 5 },
  { name: 'Sides', slug: 'sides', sort_order: 6 },
  { name: 'Drinks', slug: 'drinks', sort_order: 7 },
];

// Full Diamond Table menu sourced directly from the restaurant menu card (prices in ETB, VAT + service charge included)
const MENU_ITEMS = [
  // Breakfast
  {
    category: 'Breakfast',
    name: 'Cheese Omelette',
    description: 'Fluffy farm-fresh eggs folded with melted cheddar & mozzarella, served warm with toasted bread.',
    price_etb: 300,
    image_url: '/images/food/rest-plate1.png',
    sort_order: 1,
  },
  {
    category: 'Breakfast',
    name: 'Normal Omelette',
    description: 'Classic seasoned three-egg omelette with fresh tomatoes, onions, and herbs.',
    price_etb: 250,
    image_url: '/images/food/rest-plate2.png',
    sort_order: 2,
  },
  {
    category: 'Breakfast',
    name: 'Buttermilk Pancake',
    description: 'Golden stack of fluffy buttermilk pancakes served with honey syrup and butter.',
    price_etb: 350,
    image_url: '/images/food/gallery-2.jpg',
    sort_order: 3,
  },
  {
    category: 'Breakfast',
    name: 'Crunchy French Toast',
    description: 'Thick-cut brioche dipped in spiced vanilla egg batter, pan-crisped and dusted with sugar.',
    price_etb: 350,
    image_url: '/images/food/gallery-3.jpg',
    sort_order: 4,
  },
  {
    category: 'Breakfast',
    name: 'Special Fetira',
    description: 'Crispy layered Ethiopian pan-fried pastry topped with egg, melted cheese, and pure honey.',
    price_etb: 300,
    image_url: '/images/food/gallery-4.jpg',
    sort_order: 5,
  },
  {
    category: 'Breakfast',
    name: 'Special Chechebsa',
    description: 'Shredded flatbread tossed in spiced berbere butter, served with scrambled egg and honey.',
    price_etb: 300,
    image_url: '/images/food/gallery-5.jpg',
    sort_order: 6,
  },
  {
    category: 'Breakfast',
    name: 'Normal Chechebsa',
    description: 'Traditional warm kitta flatbread sautéed in spiced kibbeh butter and berbere.',
    price_etb: 200,
    image_url: '/images/food/gallery-6.jpg',
    sort_order: 7,
  },
  {
    category: 'Breakfast',
    name: 'Egg Sandwich',
    description: 'Toasted artisan bread filled with seasoned egg omelette, fresh lettuce, and tomato.',
    price_etb: 350,
    image_url: '/images/food/rest-plate3.png',
    sort_order: 8,
  },

  // Burger
  {
    category: 'Burger',
    name: 'Beef Burger',
    description: 'Char-grilled pure beef patty on a toasted bun with crisp lettuce, tomato, onion, and house sauce.',
    price_etb: 650,
    image_url: '/images/food/beffy.jpg',
    sort_order: 10,
  },
  {
    category: 'Burger',
    name: 'Cheese Burger',
    description: 'Juicy grilled beef patty topped with double melted cheese, pickles, and signature dressing.',
    price_etb: 700,
    image_url: '/images/food/chicken-dam-1.png',
    sort_order: 11,
  },
  {
    category: 'Burger',
    name: 'BBQ Burger',
    description: 'Flame-grilled beef patty glazed in smoky BBQ sauce with caramelized onions and cheddar.',
    price_etb: 750,
    image_url: '/images/food/chicken-dam-2.png',
    sort_order: 12,
  },
  {
    category: 'Burger',
    name: 'Diamond Special Burger',
    description: 'Our signature double-stacked beef burger with melted cheese, crispy strips, egg, and house sauce.',
    price_etb: 970,
    image_url: '/images/food/combo-img.png',
    sort_order: 13,
  },

  // Pizza
  {
    category: 'Pizza',
    name: 'Margarita',
    description: 'Hand-stretched crust with rich tomato sauce, fresh mozzarella, and aromatic basil.',
    price_etb: 700,
    image_url: '/images/food/gallery-1.jpg',
    sort_order: 20,
  },
  {
    category: 'Pizza',
    name: 'Mexican Beef',
    description: 'Spiced minced beef, jalapeños, bell peppers, red onions, and melted mozzarella.',
    price_etb: 900,
    image_url: '/images/food/slide-1.jpg',
    sort_order: 21,
  },
  {
    category: 'Pizza',
    name: 'Vegetable Pizza',
    description: 'Garden-fresh mushrooms, olives, bell peppers, sweet corn, tomatoes, and mozzarella.',
    price_etb: 650,
    image_url: '/images/food/burrata-salad.jpg',
    sort_order: 22,
  },
  {
    category: 'Pizza',
    name: 'Chicken Pizza',
    description: 'Tender grilled seasoned chicken strips over tomato sauce, sweet peppers, and golden cheese.',
    price_etb: 950,
    image_url: '/images/food/slide-2.jpg',
    sort_order: 23,
  },
  {
    category: 'Pizza',
    name: 'Pizza Al Tuna',
    description: 'Flaked tuna, red onion rings, black olives, tomato sauce, and mozzarella cheese.',
    price_etb: 1000,
    image_url: '/images/food/slide-3.jpg',
    sort_order: 24,
  },
  {
    category: 'Pizza',
    name: 'Fasting Tuna Pizza',
    description: 'Dairy-free fasting favorite loaded with tuna, herbs, onions, olives, and rich tomato base.',
    price_etb: 750,
    image_url: '/images/food/greek-salad.jpg',
    sort_order: 25,
  },
  {
    category: 'Pizza',
    name: 'Diamond Special Pizza',
    description: 'Chef’s supreme feast with beef, grilled chicken, olives, peppers, mushrooms, and extra mozzarella.',
    price_etb: 1100,
    image_url: '/images/food/gallery-7.jpg',
    sort_order: 26,
  },

  // Wrap
  {
    category: 'Wrap',
    name: 'Special Wrap',
    description: 'Warm tortilla loaded with seasoned steak, grilled chicken, melted cheese, and Diamond sauce.',
    price_etb: 980,
    image_url: '/images/food/chicken-dam-3.png',
    sort_order: 30,
  },
  {
    category: 'Wrap',
    name: 'Marinated Steak Wrap',
    description: 'Tender herb-marinated beef steak strips, sautéed peppers, onions, and garlic cream in a wrap.',
    price_etb: 830,
    image_url: '/images/food/chicken-dam-4.png',
    sort_order: 31,
  },
  {
    category: 'Wrap',
    name: 'Chicken Fajita Wrap',
    description: 'Spiced fajita chicken, bell peppers, crisp lettuce, and creamy dressing wrapped warm.',
    price_etb: 800,
    image_url: '/images/food/chicken-dam-5.png',
    sort_order: 32,
  },

  // Sandwich
  {
    category: 'Sandwich',
    name: 'Steak Sandwich',
    description: 'Juicy grilled steak slices with sautéed onions, melted cheese, and mustard mayo on toasted bread.',
    price_etb: 750,
    image_url: '/images/food/caesar.jpg',
    sort_order: 40,
  },
  {
    category: 'Sandwich',
    name: 'Chicken Sandwich',
    description: 'Grilled chicken breast with crisp greens, fresh tomato, and house mayo on warm bread.',
    price_etb: 750,
    image_url: '/images/food/chicken-dam-6.png',
    sort_order: 41,
  },
  {
    category: 'Sandwich',
    name: 'Club Sandwich',
    description: 'Triple-decker toasted classic layered with chicken, egg, cheese, crisp veggies, and fries.',
    price_etb: 650,
    image_url: '/images/food/gallery-8.jpg',
    sort_order: 42,
  },
  {
    category: 'Sides',
    name: 'French Fries',
    description: 'Crispy golden hand-cut potatoes lightly salted and served piping hot.',
    price_etb: 300,
    image_url: '/images/food/home-img.png',
    sort_order: 43,
  },
];

// Addis Ababa delivery zones around Diamond Table (Hayahulet in front of Tesheab Mall)
const DELIVERY_ZONES = [
  { name: 'Hayahulet / Atlas (Near Restaurant)', fee_etb: 80, sort_order: 1 },
  { name: 'Bole', fee_etb: 100, sort_order: 2 },
  { name: 'Kazanchis', fee_etb: 100, sort_order: 3 },
  { name: 'CMC', fee_etb: 150, sort_order: 4 },
  { name: 'Sarbet', fee_etb: 150, sort_order: 5 },
  { name: 'Other / Custom Area', fee_etb: 150, sort_order: 6 },
];

function seedIfEmpty({ force = false } = {}) {
  repo.initSchema();
  const { db } = repo;

  const insertCat = db.prepare('INSERT OR IGNORE INTO categories (name, slug, sort_order) VALUES (?, ?, ?)');
  for (const c of CATEGORIES) {
    insertCat.run(c.name, c.slug, c.sort_order);
  }
  db.prepare("UPDATE menu_items SET category = 'Sides' WHERE name = 'French Fries' AND category = 'Sandwich'").run();

  const existingItems = db.prepare('SELECT COUNT(*) as cnt FROM menu_items').get().cnt;
  if (force || existingItems === 0) {
    if (force) db.exec('DELETE FROM menu_items;');
    const insertItem = db.prepare(`
      INSERT INTO menu_items (category, name, description, price_etb, image_url, is_available, sort_order)
      VALUES (?, ?, ?, ?, ?, 1, ?)
    `);
    for (const item of MENU_ITEMS) {
      insertItem.run(item.category, item.name, item.description, item.price_etb, item.image_url, item.sort_order);
    }
  }

  const existingZones = db.prepare('SELECT COUNT(*) as cnt FROM delivery_zones').get().cnt;
  if (force || existingZones === 0) {
    if (force) db.exec('DELETE FROM delivery_zones;');
    const insertZone = db.prepare('INSERT INTO delivery_zones (name, fee_etb, is_active, sort_order) VALUES (?, ?, 1, ?)');
    for (const z of DELIVERY_ZONES) {
      insertZone.run(z.name, z.fee_etb, z.sort_order);
    }
  }
}

if (require.main === module) {
  const force = process.argv.includes('--force');
  seedIfEmpty({ force });
  console.log('Database seeded successfully for Diamond Table.');
}

module.exports = { seedIfEmpty, CATEGORIES, MENU_ITEMS, DELIVERY_ZONES };
